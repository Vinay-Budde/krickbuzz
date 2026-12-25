import http from 'node:http';
import { createApp } from './app.js';
import { env } from './config/env.js';
import { disconnectPrisma } from './config/prisma.js';
import { bootstrapAdminUser } from './services/authService.js';
import { matchSimulator } from './simulator/matchSimulator.js';
import { wsHub } from './websocket/wsHub.js';

async function bootstrap() {
  const app = createApp();
  const server = http.createServer(app);

  // Attach native WebSocket server at /ws
  wsHub.attach(server);

  server.listen(env.PORT, () => {
    console.log(`🚀 Krikbuzz Live API listening on http://localhost:${env.PORT}`);
    console.log(`🔌 WebSocket endpoint ready at ws://localhost:${env.PORT}/ws?matchId=demo&since=0`);
  });

  // Bootstrap admin user and demo match simulator
  try {
    await bootstrapAdminUser();
    await matchSimulator.ensureDemoStarted();
  } catch (err) {
    console.error('⚠️ Startup initialization error (retrying simulator when DB is ready):', err);
  }

  const shutdown = async (signal: string) => {
    console.log(`\nReceived ${signal}. Shutting down gracefully...`);
    matchSimulator.stopAll();
    await wsHub.close();
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await disconnectPrisma();
    process.exit(0);
  };

  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
}

void bootstrap();
