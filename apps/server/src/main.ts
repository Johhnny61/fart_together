import 'dotenv/config';
import { GAME_CONFIG } from '@fart-together/game-config';
import { createFartServer } from './server.js';

const rawPort = process.env.PORT ?? process.env.SERVER_PORT ?? '2567';
const port = Number.parseInt(rawPort, 10);
const host = process.env.SERVER_HOST ?? '0.0.0.0';
if (!Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error('PORT must be an integer between 1 and 65535.');
}

process.on('uncaughtException', (error) => {
  console.error('[server] Uncaught exception:', error);
});

process.on('unhandledRejection', (reason) => {
  console.error('[server] Unhandled promise rejection:', reason);
});

const server = await createFartServer();
await server.listen(port, host);
console.info(
  `Fart Together authoritative server listening on http://${host}:${port} (simulation: ${GAME_CONFIG.simulation.tickRateHz}Hz)`
);

const shutdown = async (signal: string) => {
  console.info(`[server] Received ${signal}, shutting down gracefully...`);
  try {
    await server.stop();
    process.exit(0);
  } catch (error) {
    console.error('[server] Error during shutdown:', error);
    process.exit(1);
  }
};

process.on('SIGINT', () => void shutdown('SIGINT'));
process.on('SIGTERM', () => void shutdown('SIGTERM'));
