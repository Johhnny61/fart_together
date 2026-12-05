import { Server } from '@colyseus/core';
import { WebSocketTransport } from '@colyseus/ws-transport';
import RAPIER from '@dimforge/rapier3d-compat';
import { createServer, type Server as HttpServer } from 'node:http';
import { PROTOCOL_VERSION, type ServerHealth } from '@fart-together/shared';
import { GameRoom } from './rooms/GameRoom.js';
import { LobbyRoom } from './rooms/LobbyRoom.js';

export interface FartServer {
  httpServer: HttpServer;
  gameServer: Server;
  listen(port: number, host?: string): Promise<number>;
  stop(): Promise<void>;
}

let rapierReady: Promise<void> | undefined;

export async function createFartServer(): Promise<FartServer> {
  rapierReady ??= RAPIER.init();
  await rapierReady;
  const httpServer = createServer();
  const gameServer = new Server({
    transport: new WebSocketTransport({ server: httpServer }),
    gracefullyShutdown: false,
    express: (app) => {
      app.use(
        (
          request: { method?: string },
          response: { setHeader(name: string, value: string): void; sendStatus(code: number): void },
          next: () => void
        ) => {
          response.setHeader('Access-Control-Allow-Origin', '*');
          response.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,DELETE,OPTIONS');
          response.setHeader('Access-Control-Allow-Headers', 'Content-Type,Authorization');
          if (request.method === 'OPTIONS') {
            response.sendStatus(204);
            return;
          }
          next();
        }
      );

      const sendHealth = (_request: unknown, response: { status(code: number): { json(body: ServerHealth): void } }) => {
        const health: ServerHealth = { status: 'ok', protocolVersion: PROTOCOL_VERSION };
        response.status(200).json(health);
      };

      app.get('/', sendHealth);
      app.get('/health', sendHealth);
    }
  });
  gameServer.define('lobby', LobbyRoom);
  gameServer.define('game', GameRoom);

  return {
    httpServer,
    gameServer,
    listen: async (port, host = '0.0.0.0') => {
      await gameServer.listen(port, host);
      return (httpServer.address() as { port: number }).port;
    },
    stop: () => gameServer.gracefullyShutdown(false)
  };
}
