import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import { createServer as createViteServer } from 'vite';
import { createDatabaseHandle, runMigrations } from './src/db/client';
import { createApiApp } from './src/server/app';
import { createCacheAndBus } from './src/server/cache';
import { logger } from './src/server/logger';
import { seedDemoData } from './src/server/seed';
import { WhatsAppStandinProvider } from './src/server/whatsapp-standin';
import { CertiFlowWorker } from './src/server/worker';

async function startServer() {
  const PORT = Number(process.env.PORT || 3000);
  const handle = await createDatabaseHandle();
  await runMigrations(handle);

  const verifyBaseUrl = process.env.APP_URL || `http://localhost:${PORT}`;
  await seedDemoData(handle, { verifyBaseUrl });

  const bus = await createCacheAndBus();
  const whatsapp = new WhatsAppStandinProvider();
  const worker = new CertiFlowWorker({
    handle,
    bus,
    whatsapp,
    verifyBaseUrl,
    pollIntervalMs: 250,
    slaSweepIntervalMs: 15_000,
  });

  if (process.env.RUN_EMBEDDED_WORKER !== 'false') {
    worker.start();
  }

  const app = createApiApp({ handle, bus, whatsapp, worker });

  const distDir = path.resolve(process.cwd(), 'dist');
  const isProd = process.env.NODE_ENV === 'production' && fs.existsSync(distDir);

  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const server = app.listen(PORT, '0.0.0.0', () => {
    logger.info(
      { port: PORT, db: handle.dialect, bus: bus.mode, mode: isProd ? 'production' : 'development' },
      'CertiFlow server listening'
    );
  });

  const shutdown = async () => {
    worker.stop();
    server.close();
    await bus.close();
    await handle.close();
    process.exit(0);
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

startServer().catch((err) => {
  logger.error({ err: String(err) }, 'Failed to start CertiFlow server');
  process.exit(1);
});
