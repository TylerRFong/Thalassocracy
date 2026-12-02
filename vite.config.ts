/// <reference types="vitest/config" />
import type { Server } from 'node:http';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';
import { attachGameServer } from './server/gameServer.ts';

/** Runs the WebSocket game server inside `vite` / `vite preview`, so one command serves everything. */
function gameServer(): Plugin {
  return {
    name: 'thalassocracy-game-server',
    configureServer(server) {
      if (server.httpServer) {
        attachGameServer(server.httpServer as Server, { log: (msg) => server.config.logger.info(`[game] ${msg}`) });
      }
    },
    configurePreviewServer(server) {
      attachGameServer(server.httpServer as Server, { log: (msg) => server.config.logger.info(`[game] ${msg}`) });
    },
  };
}

export default defineConfig({
  plugins: [react(), gameServer()],
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 1000,
  },
  test: {
    include: ['tests/**/*.test.ts'],
    testTimeout: 60_000,
  },
});
