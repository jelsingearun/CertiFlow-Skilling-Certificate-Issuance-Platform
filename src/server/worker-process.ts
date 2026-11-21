import 'dotenv/config';
import { createDatabaseHandle, runMigrations } from '../db/client';
import { createCacheAndBus } from './cache';
import { logger } from './logger';
import { WhatsAppStandinProvider } from './whatsapp-standin';
import { CertiFlowWorker } from './worker';

async function main() {
  const handle = await createDatabaseHandle();
  await runMigrations(handle);
  const bus = await createCacheAndBus();
  const whatsapp = new WhatsAppStandinProvider();
  const verifyBaseUrl = process.env.APP_URL || 'http://localhost:3000';

  const worker = new CertiFlowWorker({
    handle,
    bus,
    whatsapp,
    verifyBaseUrl,
    pollIntervalMs: 300,
    slaSweepIntervalMs: 10_000,
  });

  worker.start();
  logger.info(
    { db: handle.dialect, bus: bus.mode, whatsapp: whatsapp.getMode() },
    'CertiFlow worker started'
  );

  const shutdown = async () => {
    worker.stop();
    await bus.close();
    await handle.close();
    process.exit(0);
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

main().catch((err) => {
  logger.error({ err: String(err) }, 'Worker fatal startup error');
  process.exit(1);
});
