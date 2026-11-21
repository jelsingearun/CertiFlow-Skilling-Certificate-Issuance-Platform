// Helper to build the Express app for in‑memory testing without starting a real HTTP server.
// Used by the supertest‑based test suite.
import { createApiApp, type CreateAppOptions } from "./app";
import { createDatabaseHandle, runMigrations } from "../db/client";
import { createCacheAndBus } from "./cache";
import { WhatsAppStandinProvider } from "./whatsapp-standin";
import { CertiFlowWorker } from "./worker";

/**
 * Build an Express application instance wired with real (but in‑memory) dependencies.
 * The returned app can be passed directly to supertest.
 */
export async function buildTestApp(): Promise<import("express").Express> {
  // Initialise a fresh database handle (the test suite will run migrations on start‑up).
  const handle = await createDatabaseHandle();
  // Ensure the schema is present.
  await runMigrations(handle);

  const bus = await createCacheAndBus();
  const whatsapp = new WhatsAppStandinProvider();
  // Worker is required by the API but we do NOT start its background loop.
  const worker = new CertiFlowWorker({
    handle,
    bus,
    whatsapp,
    verifyBaseUrl: process.env.APP_URL || "http://localhost:3000",
    pollIntervalMs: 1000,
    slaSweepIntervalMs: 60_000,
  });

  const options: CreateAppOptions = {
    handle,
    bus,
    whatsapp,
    worker,
    // Disable rate limiting for fast tests.
    disableRateLimit: true,
  };
  return createApiApp(options);
}
