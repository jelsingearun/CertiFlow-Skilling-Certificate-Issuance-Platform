import 'dotenv/config';
import { logger } from '../server/logger';
import { createDatabaseHandle, runMigrations } from './client';

async function main() {
  const handle = await createDatabaseHandle();
  try {
    await runMigrations(handle);
    logger.info({ dialect: handle.dialect }, 'Migrations applied successfully');
  } finally {
    await handle.close();
  }
}

main().catch((err) => {
  logger.error({ err: String(err) }, 'Database migration failed');
  process.exit(1);
});
