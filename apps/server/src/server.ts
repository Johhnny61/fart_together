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
      app.get('/health', (_request: unknown, response: { status(code: number): { json(body: ServerHealth): void } }) => {
        const health: ServerHealth = { status: 'ok', protocolVersion: PROTOCOL_VERSION };
        response.status(200).json(health);
      });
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
