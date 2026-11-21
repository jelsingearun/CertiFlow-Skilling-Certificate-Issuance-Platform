import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createDatabaseHandle, runMigrations } from '../src/db/client';

test('opens a connection and runs migrations', async () => {
  const db = await createDatabaseHandle();
  await runMigrations(db);
  const result = await db.selectFrom('certificates').selectAll().executeTakeFirst();
  assert.equal(result, null);
  await db.destroy();
});
