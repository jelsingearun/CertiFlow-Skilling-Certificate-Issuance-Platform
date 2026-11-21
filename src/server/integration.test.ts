import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import { createDatabaseHandle, runMigrations } from '../db/client';
import { createApiApp } from './app';
import { createCacheAndBus } from './cache';
import { createSignedDownloadToken } from './domain';
import { seedDemoData } from './seed';
import { WhatsAppStandinProvider } from './whatsapp-standin';
import { CertiFlowWorker } from './worker';

async function createTestHarness() {
  const tmpStorage = fs.mkdtempSync(path.join(os.tmpdir(), 'certiflow-test-'));
  const handle = await createDatabaseHandle({ pgliteDir: 'memory://' });
  await runMigrations(handle);
  await seedDemoData(handle, { storageDir: tmpStorage, verifyBaseUrl: 'http://localhost:3000' });

  const bus = await createCacheAndBus();
  const whatsapp = new WhatsAppStandinProvider({ mode: 'flaky', latencyRangeMs: [5, 12] });
  const worker = new CertiFlowWorker({
    handle,
    bus,
    whatsapp,
    verifyBaseUrl: 'http://localhost:3000',
    storageDir: tmpStorage,
    pollIntervalMs: 30,
    slaSweepIntervalMs: 60_000,
    retryBaseDelayMs: 20,
  });

  const app = createApiApp({ handle, bus, whatsapp, worker, disableRateLimit: true });
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const port = (server.address() as AddressInfo).port;
  const baseUrl = `http://127.0.0.1:${port}`;

  return {
    baseUrl,
    handle,
    bus,
    whatsapp,
    worker,
    cleanup: async () => {
      worker.stop();
      await new Promise<void>((resolve) => server.close(() => resolve()));
      await bus.close();
      await handle.close();
      fs.rmSync(tmpStorage, { recursive: true, force: true });
    },
  };
}

async function loginAs(baseUrl: string, email: string): Promise<string> {
  const res = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password: 'demo1234' }),
  });
  assert.equal(res.status, 200, `Expected 200 login for ${email}`);
  const data = (await res.json()) as { token: string };
  assert.ok(data.token);
  return data.token;
}

async function apiJson(
  baseUrl: string,
  pathStr: string,
  options?: { method?: string; token?: string; body?: unknown; extraHeaders?: Record<string, string> }
) {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(options?.extraHeaders || {}),
  };
  if (options?.token) headers['Authorization'] = `Bearer ${options.token}`;
  const res = await fetch(`${baseUrl}${pathStr}`, {
    method: options?.method ?? 'GET',
    headers,
    body: options?.body !== undefined ? JSON.stringify(options.body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  return { status: res.status, data };
}

test('Integration: JWT Auth, Moments 1-6, Quality Clear-Only, Certificate Cancellation & Security Invariants', async () => {
  const h = await createTestHarness();
  try {
    // --- AUTH & SECURITY: unauthenticated access rejected, wrong password fails, logout revokes token ---
    const unauthRes = await apiJson(h.baseUrl, '/api/batches');
    assert.equal(unauthRes.status, 401);

    const badLogin = await apiJson(h.baseUrl, '/api/auth/login', {
      method: 'POST',
      body: { email: 'anika@certiflow.in', password: 'wrongpassword' },
    });
    assert.equal(badLogin.status, 401);

    const anikaToken = await loginAs(h.baseUrl, 'anika@certiflow.in');
    const devToken = await loginAs(h.baseUrl, 'dev@certiflow.in');
    const meeraToken = await loginAs(h.baseUrl, 'meera@certiflow.in');
    const kabirToken = await loginAs(h.baseUrl, 'kabir@certiflow.in');
    const nehaToken = await loginAs(h.baseUrl, 'neha@certiflow.in');
    const farahToken = await loginAs(h.baseUrl, 'farah@certiflow.in');

    // AC-13: Client cannot spoof userId/role via body or x-demo-user-id header
    const spoofedBody = await apiJson(h.baseUrl, '/api/batches/draft', {
      method: 'POST',
      token: anikaToken,
      extraHeaders: { 'x-demo-user-id': 'farah' },
      body: {
        batchName: 'Spoof Test',
        courseName: 'Solar',
        courseCode: 'SOL101',
        cohortEndDate: '2026-11-20',
        userId: 'farah',
      },
    });
    assert.equal(spoofedBody.status, 422, 'Zod .strict() rejects unknown userId field');

    // --- MOMENT 1: Bad rows CSV fails atomically, 0 rows saved ---
    const badCsvRes = await fetch(`${h.baseUrl}/api/samples/csv?kind=bad-rows`);
    const badCsvText = await badCsvRes.text();

    const beforeBatches = await apiJson(h.baseUrl, '/api/batches', { token: anikaToken });
    const initialCount = beforeBatches.data.batches.length;

    const failValidate = await apiJson(h.baseUrl, '/api/spreadsheets/validate', {
      method: 'POST',
      token: anikaToken,
      body: { csvText: badCsvText },
    });
    assert.equal(failValidate.status, 422);
    assert.ok(failValidate.data.validationErrors.length >= 4);

    const failUpload = await apiJson(h.baseUrl, '/api/batches', {
      method: 'POST',
      token: anikaToken,
      body: {
        batchName: 'Atomic Fail Batch',
        courseName: 'Plumbing & Sanitation',
        courseCode: 'PLM102',
        cohortEndDate: '2026-11-18',
        csvText: badCsvText,
        submitImmediately: true,
      },
    });
    assert.equal(failUpload.status, 422);

    const afterFailBatches = await apiJson(h.baseUrl, '/api/batches', { token: anikaToken });
    assert.equal(afterFailBatches.data.batches.length, initialCount, 'Nothing half-saved on failed upload');

    // --- MOMENT 3 + MOMENT 2 (Concurrent Approvals) on 60-candidate batch via A-2 -> A-3 -> Submit ---
    const draftRes = await apiJson(h.baseUrl, '/api/batches/draft', {
      method: 'POST',
      token: anikaToken,
      body: {
        batchName: 'EV Battery Cohort 60',
        courseName: 'EV Battery Assembly Technician',
        courseCode: 'EVB301',
        cohortEndDate: '2026-11-19',
      },
    });
    assert.equal(draftRes.status, 201);
    const batch60Id = draftRes.data.batch.id;

    const valid60Res = await fetch(`${h.baseUrl}/api/samples/csv?kind=valid-60`);
    const valid60Csv = await valid60Res.text();

    const import60 = await apiJson(h.baseUrl, `/api/batches/${batch60Id}/candidates`, {
      method: 'PUT',
      token: anikaToken,
      body: { csvText: valid60Csv },
    });
    assert.equal(import60.status, 200);
    assert.equal(import60.data.batch.candidateCount, 60);
    assert.equal(import60.data.batch.requiresQualityReview, true);

    const submit60 = await apiJson(h.baseUrl, `/api/batches/${batch60Id}/submit`, {
      method: 'POST',
      token: anikaToken,
    });
    assert.equal(submit60.status, 200);
    assert.equal(submit60.data.batch.status, 'DISTRICT_REVIEW');

    // Security check: Farah cannot approve before District & Quality review
    const earlyFarah = await apiJson(h.baseUrl, `/api/batches/${batch60Id}/approve`, {
      method: 'POST',
      token: farahToken,
    });
    assert.equal(earlyFarah.status, 403);

    // Officer 1 (Dev) approves -> 1/2
    const devApprove = await apiJson(h.baseUrl, `/api/batches/${batch60Id}/approve`, {
      method: 'POST',
      token: devToken,
    });
    assert.equal(devApprove.status, 200);
    assert.equal(devApprove.data.batch.status, 'DISTRICT_REVIEW');

    // MOMENT 2: Meera and Kabir click Approve at the exact same millisecond
    const [meeraRace, kabirRace] = await Promise.all([
      apiJson(h.baseUrl, `/api/batches/${batch60Id}/approve`, { method: 'POST', token: meeraToken }),
      apiJson(h.baseUrl, `/api/batches/${batch60Id}/approve`, { method: 'POST', token: kabirToken }),
    ]);
    assert.deepEqual([meeraRace.status, kabirRace.status].sort(), [200, 403]);

    const detailAfterRace = await apiJson(h.baseUrl, `/api/batches/${batch60Id}`, { token: nehaToken });
    assert.equal(detailAfterRace.data.batch.status, 'QUALITY_REVIEW');
    assert.equal(detailAfterRace.data.approvals.length, 2, 'Exactly 2 district approvals recorded');

    // Quality Team (Neha) cannot reject or return (403); clears via /clear -> STATE_REVIEW
    const nehaReject = await apiJson(h.baseUrl, `/api/batches/${batch60Id}/reject`, {
      method: 'POST',
      token: nehaToken,
      body: { reason: 'Not allowed' },
    });
    assert.equal(nehaReject.status, 403);

    const nehaClear = await apiJson(h.baseUrl, `/api/batches/${batch60Id}/clear`, {
      method: 'POST',
      token: nehaToken,
      body: { reason: 'Sampling verified cleanly' },
    });
    assert.equal(nehaClear.status, 200);
    assert.equal(nehaClear.data.batch.status, 'STATE_REVIEW');

    // State Office (Farah) grants final approval -> PROCESSING
    const farahApprove = await apiJson(h.baseUrl, `/api/batches/${batch60Id}/approve`, {
      method: 'POST',
      token: farahToken,
    });
    assert.equal(farahApprove.status, 200);
    assert.equal(farahApprove.data.batch.status, 'PROCESSING');

    // Run worker until all 60 PDFs and flaky WhatsApp retries complete
    h.worker.start();
    await h.worker.drainAll(400);
    h.worker.stop();

    const detail60 = await apiJson(h.baseUrl, `/api/batches/${batch60Id}`, { token: farahToken });
    assert.equal(detail60.data.batch.status, 'ISSUED');
    assert.equal(detail60.data.certificates.length, 60);
    const uniqueNumbers = new Set(
      detail60.data.certificates.map((c: { certificateNumber: string }) => c.certificateNumber)
    );
    assert.equal(uniqueNumbers.size, 60);
    for (const num of uniqueNumbers) {
      assert.match(String(num), /^CERT-\d{6}-[A-F0-9]{8}$/);
    }

    // Candidate download C-1: anonymous fails (403), valid token returns PDF (200), expired returns 410
    const sampleCert = detail60.data.certificates[0];
    const unauthPdf = await fetch(`${h.baseUrl}/api/certificates/${sampleCert.certificateNumber}/download`);
    assert.equal(unauthPdf.status, 403);

    const authPdf = await fetch(
      `${h.baseUrl}/api/certificates/${sampleCert.certificateNumber}/download?token=${sampleCert.downloadToken}`
    );
    assert.equal(authPdf.status, 200);
    assert.equal(authPdf.headers.get('content-type'), 'application/pdf');

    const expiredToken = createSignedDownloadToken(sampleCert.certificateNumber, sampleCert.candidateId, -60);
    const expiredRes = await fetch(
      `${h.baseUrl}/api/certificates/${sampleCert.certificateNumber}/download?token=${expiredToken}`
    );
    assert.equal(expiredRes.status, 410);

    // --- MOMENT 4: Public Verify -> Cancel -> Immediate Uncached CANCELLED + 410 Download ---
    const badFormatVerify = await apiJson(h.baseUrl, '/api/public/verify/INVALID-CERT');
    assert.equal(badFormatVerify.status, 400);

    const verifyValid1 = await apiJson(
      h.baseUrl,
      `/api/public/verify/${sampleCert.certificateNumber}`
    );
    assert.equal(verifyValid1.status, 200);
    assert.equal(verifyValid1.data.status, 'VALID');
    assert.equal(verifyValid1.data.cacheHit, false);
    assert.equal('candidateName' in verifyValid1.data, false, 'PII candidateName never exposed publicly');
    assert.equal('candidatePhone' in verifyValid1.data, false, 'PII candidatePhone never exposed publicly');

    const verifyCached = await apiJson(
      h.baseUrl,
      `/api/public/verify/${sampleCert.certificateNumber}`
    );
    assert.equal(verifyCached.data.cacheHit, true);

    const anikaCancel = await apiJson(
      h.baseUrl,
      `/api/certificates/${sampleCert.certificateNumber}/cancel`,
      { method: 'POST', token: anikaToken, body: { reason: 'Unauthorized attempt' } }
    );
    assert.equal(anikaCancel.status, 403);

    const farahCancel = await apiJson(
      h.baseUrl,
      `/api/certificates/${sampleCert.certificateNumber}/cancel`,
      { method: 'POST', token: farahToken, body: { reason: 'Candidate forged attendance log' } }
    );
    assert.equal(farahCancel.status, 200);

    // CANCELLED is NEVER cached and returns fresh status immediately
    const verifyCancelled1 = await apiJson(
      h.baseUrl,
      `/api/public/verify/${sampleCert.certificateNumber}`
    );
    assert.equal(verifyCancelled1.status, 200);
    assert.equal(verifyCancelled1.data.status, 'CANCELLED');
    assert.equal(verifyCancelled1.data.cacheHit, false);

    const verifyCancelled2 = await apiJson(
      h.baseUrl,
      `/api/public/verify/${sampleCert.certificateNumber}`
    );
    assert.equal(verifyCancelled2.data.cacheHit, false, 'CANCELLED is never cached');

    const cancelledPdf = await fetch(
      `${h.baseUrl}/api/certificates/${sampleCert.certificateNumber}/download?token=${sampleCert.downloadToken}`
    );
    assert.equal(cancelledPdf.status, 410, 'Cancelled cert download must return 410 Gone');

    // --- MOMENT 5: SLA Sweep detects untouched batch ---
    const batchesAll = await apiJson(h.baseUrl, '/api/batches', { token: farahToken });
    const batch104 = batchesAll.data.batches.find(
      (b: { batchCode: string }) => b.batchCode === 'PSM-B-2026-104'
    );
    assert.ok(batch104);
    const sweepRes = await apiJson(h.baseUrl, '/api/sla/sweep', {
      method: 'POST',
      token: farahToken,
      body: { simulateBreachBatchId: batch104.id },
    });
    assert.equal(sweepRes.status, 200);
    assert.ok(sweepRes.data.escalated >= 1);

    // --- MOMENT 6: RETURNED batch resubmission resets prior approvals ---
    const batch100 = batchesAll.data.batches.find(
      (b: { batchCode: string }) => b.batchCode === 'PSM-B-2026-100'
    );
    assert.ok(batch100);
    assert.equal(batch100.status, 'RETURNED');

    const resubmit = await apiJson(h.baseUrl, `/api/batches/${batch100.id}/submit`, {
      method: 'POST',
      token: anikaToken,
    });
    assert.equal(resubmit.status, 200);
    assert.equal(resubmit.data.batch.status, 'DISTRICT_REVIEW');
    assert.equal(resubmit.data.batch.revisionRound, 2);

    const detail100 = await apiJson(h.baseUrl, `/api/batches/${batch100.id}`, { token: devToken });
    assert.equal(detail100.data.batch.districtApprovalsCount, 0);
    assert.ok(detail100.data.approvals.every((a: { superseded: boolean }) => a.superseded === true));

    // --- WHATSAPP GATEWAY RBAC & SCOPED DELIVERIES ---
    const anikaWaMode = await apiJson(h.baseUrl, '/api/whatsapp/mode', {
      method: 'POST',
      token: anikaToken,
      body: { mode: 'healthy' },
    });
    assert.equal(anikaWaMode.status, 403, 'Training Centre cannot mutate gateway mode');

    const anikaRetryDlq = await apiJson(h.baseUrl, '/api/whatsapp/retry-dlq', {
      method: 'POST',
      token: anikaToken,
    });
    assert.equal(anikaRetryDlq.status, 403, 'Training Centre cannot replay global DLQ');

    const farahWaMode = await apiJson(h.baseUrl, '/api/whatsapp/mode', {
      method: 'POST',
      token: farahToken,
      body: { mode: 'healthy' },
    });
    assert.equal(farahWaMode.status, 200);
    assert.equal(farahWaMode.data.providerMode, 'healthy');

    const anikaDeliveries = await apiJson(h.baseUrl, '/api/whatsapp/deliveries', {
      token: anikaToken,
    });
    assert.equal(anikaDeliveries.status, 200);
    assert.ok(anikaDeliveries.data.deliveries.length >= 4);

    // --- LOGOUT REVOCATION ---
    const logoutRes = await apiJson(h.baseUrl, '/api/auth/logout', {
      method: 'POST',
      token: anikaToken,
    });
    assert.equal(logoutRes.status, 200);
    const afterLogout = await apiJson(h.baseUrl, '/api/auth/me', { token: anikaToken });
    assert.equal(afterLogout.status, 401, 'Logged-out JWT must be rejected by Redis blocklist');
  } finally {
    await h.cleanup();
  }
});
