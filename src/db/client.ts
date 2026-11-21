import fs from 'node:fs';
import path from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { drizzle as drizzlePg, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import { drizzle as drizzlePglite, type PgliteDatabase } from 'drizzle-orm/pglite';
import { Pool } from 'pg';
import * as schema from './schema';

export type AppDatabase = NodePgDatabase<typeof schema> | PgliteDatabase<typeof schema>;

export interface DatabaseHandle {
  db: AppDatabase;
  dialect: 'postgres' | 'pglite';
  executeRaw: (sqlText: string, params?: unknown[]) => Promise<{ rows: Record<string, unknown>[] }>;
  close: () => Promise<void>;
}

export async function createDatabaseHandle(options?: {
  databaseUrl?: string;
  pgliteDir?: string;
}): Promise<DatabaseHandle> {
  const databaseUrl = options?.databaseUrl ?? process.env.DATABASE_URL;

  if (databaseUrl && !options?.pgliteDir) {
    const pool = new Pool({
      connectionString: databaseUrl,
      max: 20,
      idleTimeoutMillis: 30_000,
    });
    const db = drizzlePg(pool, { schema });
    return {
      db,
      dialect: 'postgres',
      executeRaw: async (sqlText: string, params?: unknown[]) => {
        const res = await pool.query(sqlText, params);
        return { rows: res.rows as Record<string, unknown>[] };
      },
      close: async () => {
        await pool.end();
      },
    };
  }

  const targetDir = options?.pgliteDir ?? path.resolve(process.cwd(), '.certiflow-pgdata');
  if (targetDir !== 'memory://') {
    fs.mkdirSync(targetDir, { recursive: true });
  }
  const client = new PGlite(targetDir);
  await client.waitReady;
  const db = drizzlePglite(client, { schema });
  return {
    db,
    dialect: 'pglite',
    executeRaw: async (sqlText: string, params?: unknown[]) => {
      const res = await client.query(sqlText, params);
      return { rows: res.rows as Record<string, unknown>[] };
    },
    close: async () => {
      await client.close();
    },
  };
}

export async function runMigrations(handle: DatabaseHandle): Promise<void> {
  const migrationPath = path.resolve(process.cwd(), 'drizzle/0000_initial.sql');
  const sqlContent = fs.readFileSync(migrationPath, 'utf-8');
  const statements = sqlContent
    .split(/;\s*\n/)
    .map((s) => s.trim())
    .filter(Boolean);

  for (const stmt of statements) {
    await handle.executeRaw(stmt);
  }
}
