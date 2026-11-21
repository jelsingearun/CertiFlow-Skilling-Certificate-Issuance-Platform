import { and, asc, eq, lt, lte, sql } from 'drizzle-orm';
import type { DatabaseHandle } from '../db/client';
import {
  auditEvents,
  backgroundJobs,
  batchCandidates,
  batches,
  certificates,
  whatsappDeliveries,
} from '../db/schema';
import { WHATSAPP_MAX_RETRIES } from '../shared/types';
import type { CacheAndBus } from './cache';
import { createSignedDownloadToken, generateCertificateNumber } from './domain';
import { logger } from './logger';
import { generateCertificatePdf } from './pdf';
import type { WhatsAppStandinProvider } from './whatsapp-standin';

export interface WorkerRuntimeOptions {
  handle: DatabaseHandle;
  bus: CacheAndBus;
  whatsapp: WhatsAppStandinProvider;
  verifyBaseUrl: string;
  storageDir?: string;
  pollIntervalMs?: number;
  slaSweepIntervalMs?: number;
  retryBaseDelayMs?: number;
}

export class CertiFlowWorker {
  private handle: DatabaseHandle;
  private bus: CacheAndBus;
  private whatsapp: WhatsAppStandinProvider;
  private verifyBaseUrl: string;
  private storageDir?: string;
  private pollIntervalMs: number;
  private slaSweepIntervalMs: number;
  private retryBaseDelayMs: number;
  private jobTimer: NodeJS.Timeout | null = null;
  private slaTimer: NodeJS.Timeout | null = null;
  private processing = false;
  private stopped = false;

  constructor(options: WorkerRuntimeOptions) {
    this.handle = options.handle;
    this.bus = options.bus;
    this.whatsapp = options.whatsapp;
    this.verifyBaseUrl = options.verifyBaseUrl;
    this.storageDir = options.storageDir;
    this.pollIntervalMs = options.pollIntervalMs ?? 250;
    this.slaSweepIntervalMs = options.slaSweepIntervalMs ?? 15_000;
    this.retryBaseDelayMs = options.retryBaseDelayMs ?? 180;
  }

  public start(): void {
    this.stopped = false;
    this.jobTimer = setInterval(() => {
      void this.tickJobs();
    }, this.pollIntervalMs);
    this.slaTimer = setInterval(() => {
      void this.runSlaSweep();
    }, this.slaSweepIntervalMs);
  }

  public stop(): void {
    this.stopped = true;
    if (this.jobTimer) {
      clearInterval(this.jobTimer);
      this.jobTimer = null;
    }
    if (this.slaTimer) {
      clearInterval(this.slaTimer);
      this.slaTimer = null;
    }
  }

  public triggerSoon(): void {
    setImmediate(() => {
      void this.tickJobs();
    });
  }

  public async drainAll(maxCycles = 250): Promise<void> {
    for (let i = 0; i < maxCycles; i++) {
      const processed = await this.processAvailableBatchOfJobs();
      const [pending] = await this.handle.db
        .select({ count: sql<number>`count(*)::int` })
        .from(backgroundJobs)
        .where(sql`${backgroundJobs.status} IN ('PENDING', 'PROCESSING')`);
      if ((pending?.count ?? 0) === 0 && processed === 0) {
        return;
      }
      if (processed === 0) {
        await new Promise((r) => setTimeout(r, 40));
      }
    }
  }

  private async tickJobs(): Promise<void> {
    if (this.processing || this.stopped) return;
    this.processing = true;
    try {
      await this.processAvailableBatchOfJobs();
    } catch (err) {
      logger.error({ err: String(err) }, 'Worker tick error');
    } finally {
      this.processing = false;
    }
  }

  public async processAvailableBatchOfJobs(limit = 10): Promise<number> {
    const now = new Date();
    const dueJobs = await this.handle.db
      .select()
      .from(backgroundJobs)
      .where(and(eq(backgroundJobs.status, 'PENDING'), lte(backgroundJobs.runAfter, now)))
      .orderBy(asc(backgroundJobs.runAfter), asc(backgroundJobs.createdAt))
      .limit(limit);

    let count = 0;
    for (const job of dueJobs) {
      if (this.stopped) break;
      const claimed = await this.handle.db
        .update(backgroundJobs)
        .set({
          status: 'PROCESSING',
          lockedAt: new Date(),
          updatedAt: new Date(),
        })
        .where(and(eq(backgroundJobs.id, job.id), eq(backgroundJobs.status, 'PENDING')))
        .returning();

      if (claimed.length === 0) continue;
      count++;

      try {
        if (job.type === 'BATCH_APPROVED') {
          await this.handleBatchApproved(
            job.payload as { batchId: string; requestId?: string }
          );
        } else if (job.type === 'WHATSAPP_DELIVER') {
          await this.handleWhatsAppDeliver(
            job.id,
            job.attempts,
            job.maxAttempts,
            job.payload as {
              deliveryId: string;
              certificateId: string;
              batchId: string;
              requestId?: string;
            }
          );
          continue;
        }

        await this.handle.db
          .update(backgroundJobs)
          .set({ status: 'COMPLETED', updatedAt: new Date() })
          .where(eq(backgroundJobs.id, job.id));
      } catch (err) {
        const nextAttempts = job.attempts + 1;
        const errMsg = err instanceof Error ? err.message : String(err);
        if (nextAttempts >= job.maxAttempts) {
          await this.handle.db
            .update(backgroundJobs)
            .set({
              status: 'DLQ',
              attempts: nextAttempts,
              lastError: errMsg,
              updatedAt: new Date(),
            })
            .where(eq(backgroundJobs.id, job.id));
        } else {
          const delayMs = this.retryBaseDelayMs * Math.pow(2, nextAttempts - 1);
          await this.handle.db
            .update(backgroundJobs)
            .set({
              status: 'PENDING',
              attempts: nextAttempts,
              lastError: errMsg,
              runAfter: new Date(Date.now() + delayMs),
              updatedAt: new Date(),
            })
            .where(eq(backgroundJobs.id, job.id));
        }
      }
    }
    return count;
  }

  private async handleBatchApproved(payload: {
    batchId: string;
    requestId?: string;
  }): Promise<void> {
    const [batch] = await this.handle.db
      .select()
      .from(batches)
      .where(eq(batches.id, payload.batchId));

    if (!batch || (batch.status !== 'APPROVED' && batch.status !== 'PROCESSING' && batch.status !== 'ISSUED')) {
      return;
    }

    const candidates = await this.handle.db
      .select()
      .from(batchCandidates)
      .where(eq(batchCandidates.batchId, batch.id))
      .orderBy(asc(batchCandidates.rowNumber));

    for (const candidate of candidates) {
      // Idempotency check: never issue two certificates for the same batch candidate
      const existing = await this.handle.db
        .select()
        .from(certificates)
        .where(
          and(
            eq(certificates.batchId, batch.id),
            eq(certificates.candidateId, candidate.id)
          )
        );

      if (existing.length > 0) {
        continue;
      }

      const certificateNumber = generateCertificateNumber();
      const issuedAt = new Date();
      const downloadToken = createSignedDownloadToken(certificateNumber, candidate.id);

      const pdfResult = await generateCertificatePdf(
        {
          certificateNumber,
          candidateName: candidate.fullName,
          courseName: candidate.courseName,
          completionDate: issuedAt,
          verifyBaseUrl: this.verifyBaseUrl,
        },
        this.storageDir
      );

      const insertedCerts = await this.handle.db
        .insert(certificates)
        .values({
          certificateNumber,
          batchId: batch.id,
          candidateId: candidate.id,
          candidateName: candidate.fullName,
          candidatePhone: candidate.phone,
          courseName: candidate.courseName,
          courseCode: candidate.courseCode,
          centreName: batch.centreName,
          district: batch.district,
          status: 'VALID',
          pdfPath: pdfResult.pdfPath,
          pdfSha256: pdfResult.sha256,
          downloadToken,
          issuedAt,
        })
        .onConflictDoNothing()
        .returning();

      if (insertedCerts.length === 0) continue;
      const cert = insertedCerts[0];

      const downloadPath = `/certificates/${cert.certificateNumber}/download?token=${cert.downloadToken}`;
      const messageBody = `Your Pragati Skills Mission certificate (${cert.certificateNumber}) for ${candidate.courseName} is ready. Open to download: ${downloadPath}`;

      const [delivery] = await this.handle.db
        .insert(whatsappDeliveries)
        .values({
          certificateId: cert.id,
          batchId: batch.id,
          recipientPhone: candidate.phone,
          recipientName: candidate.fullName,
          status: 'PENDING',
          attempts: 0,
          maxAttempts: WHATSAPP_MAX_RETRIES,
          messageBody,
        })
        .onConflictDoNothing()
        .returning();

      await this.handle.db.insert(auditEvents).values({
        requestId: payload.requestId || 'system-worker',
        batchId: batch.id,
        certificateId: cert.id,
        actorId: 'system-worker',
        actorName: 'Issuance Worker',
        actorRole: 'system',
        action: 'CERTIFICATE_ISSUED',
        details: {
          certificateNumber: cert.certificateNumber,
          pdfSha256: cert.pdfSha256,
        },
      });

      if (delivery) {
        await this.handle.db
          .insert(backgroundJobs)
          .values({
            type: 'WHATSAPP_DELIVER',
            idempotencyKey: `wa:deliver:${cert.id}`,
            payload: {
              deliveryId: delivery.id,
              certificateId: cert.id,
              batchId: batch.id,
              requestId: payload.requestId || 'system-worker',
            },
            status: 'PENDING',
            attempts: 0,
            maxAttempts: WHATSAPP_MAX_RETRIES,
            runAfter: new Date(),
          })
          .onConflictDoNothing();
      }

      await this.bus.publishEvent({
        type: 'certificate.issued',
        batchId: batch.id,
        certificateNumber: cert.certificateNumber,
        payload: {
          batchId: batch.id,
          certificateNumber: cert.certificateNumber,
        },
        timestamp: new Date().toISOString(),
      });
    }

    // Mark batch as ISSUED once all candidates have certificates generated
    await this.handle.db
      .update(batches)
      .set({ status: 'ISSUED', updatedAt: new Date() })
      .where(and(eq(batches.id, batch.id), sql`${batches.status} IN ('APPROVED', 'PROCESSING')`));

    await this.bus.publishEvent({
      type: 'batch.updated',
      batchId: batch.id,
      payload: { batchId: batch.id, status: 'ISSUED' },
      timestamp: new Date().toISOString(),
    });
  }

  private async handleWhatsAppDeliver(
    jobId: string,
    currentJobAttempts: number,
    maxAttempts: number,
    payload: {
      deliveryId: string;
      certificateId: string;
      batchId: string;
      requestId?: string;
    }
  ): Promise<void> {
    const [delivery] = await this.handle.db
      .select()
      .from(whatsappDeliveries)
      .where(eq(whatsappDeliveries.id, payload.deliveryId));

    if (!delivery || delivery.status === 'DELIVERED') {
      await this.handle.db
        .update(backgroundJobs)
        .set({ status: 'COMPLETED', updatedAt: new Date() })
        .where(eq(backgroundJobs.id, jobId));
      return;
    }

    const [cert] = await this.handle.db
      .select()
      .from(certificates)
      .where(eq(certificates.id, payload.certificateId));

    if (!cert) return;

    await this.handle.db
      .update(whatsappDeliveries)
      .set({ status: 'PROCESSING', updatedAt: new Date() })
      .where(eq(whatsappDeliveries.id, delivery.id));

    const attemptNumber = delivery.attempts + 1;
    const response = await this.whatsapp.sendMessage({
      idempotencyKey: `cert:${cert.id}`,
      toPhone: delivery.recipientPhone,
      recipientName: delivery.recipientName,
      certificateNumber: cert.certificateNumber,
      messageBody: delivery.messageBody,
    });

    if (response.ok) {
      const deliveredAt = new Date();
      await this.handle.db
        .update(whatsappDeliveries)
        .set({
          status: 'DELIVERED',
          attempts: attemptNumber,
          providerMessageId: response.providerMessageId ?? null,
          lastError: null,
          nextRetryAt: null,
          deliveredAt,
          updatedAt: deliveredAt,
        })
        .where(eq(whatsappDeliveries.id, delivery.id));

      await this.handle.db
        .update(backgroundJobs)
        .set({
          status: 'COMPLETED',
          attempts: attemptNumber,
          lastError: null,
          updatedAt: deliveredAt,
        })
        .where(eq(backgroundJobs.id, jobId));

      await this.handle.db.insert(auditEvents).values({
        requestId: payload.requestId || 'system-whatsapp-worker',
        batchId: payload.batchId,
        certificateId: cert.id,
        actorId: 'system-whatsapp-worker',
        actorName: 'WhatsApp Dispatcher',
        actorRole: 'system',
        action: 'WHATSAPP_DELIVERED',
        details: {
          certificateNumber: cert.certificateNumber,
          providerMessageId: response.providerMessageId,
          attempts: attemptNumber,
        },
      });

      await this.bus.publishEvent({
        type: 'whatsapp.updated',
        batchId: payload.batchId,
        certificateNumber: cert.certificateNumber,
        payload: {
          batchId: payload.batchId,
          certificateNumber: cert.certificateNumber,
          status: 'DELIVERED',
          attempts: attemptNumber,
        },
        timestamp: deliveredAt.toISOString(),
      });
      return;
    }

    const nextJobAttempt = currentJobAttempts + 1;
    const exhausted = !response.retryable || nextJobAttempt >= maxAttempts;
    const backoffMs = this.retryBaseDelayMs * Math.pow(2, nextJobAttempt - 1);
    const nextRetryAt = exhausted ? null : new Date(Date.now() + backoffMs);

    await this.handle.db
      .update(whatsappDeliveries)
      .set({
        status: exhausted ? 'FAILED' : 'RETRY_PENDING',
        attempts: attemptNumber,
        lastError: `${response.errorCode}: ${response.errorMessage}`,
        nextRetryAt,
        updatedAt: new Date(),
      })
      .where(eq(whatsappDeliveries.id, delivery.id));

    await this.handle.db
      .update(backgroundJobs)
      .set({
        status: exhausted ? 'DLQ' : 'PENDING',
        attempts: nextJobAttempt,
        lastError: `${response.errorCode}: ${response.errorMessage}`,
        runAfter: nextRetryAt ?? new Date(),
        updatedAt: new Date(),
      })
      .where(eq(backgroundJobs.id, jobId));

    await this.handle.db.insert(auditEvents).values({
      requestId: payload.requestId || 'system-whatsapp-worker',
      batchId: payload.batchId,
      certificateId: cert.id,
      actorId: 'system-whatsapp-worker',
      actorName: 'WhatsApp Dispatcher',
      actorRole: 'system',
      action: exhausted ? 'WHATSAPP_DLQ' : 'WHATSAPP_RETRY_SCHEDULED',
      reason: response.errorMessage,
      details: {
        certificateNumber: cert.certificateNumber,
        attempts: attemptNumber,
      },
    });

    await this.bus.publishEvent({
      type: 'whatsapp.updated',
      batchId: payload.batchId,
      certificateNumber: cert.certificateNumber,
      payload: {
        batchId: payload.batchId,
        certificateNumber: cert.certificateNumber,
        status: exhausted ? 'FAILED' : 'RETRY_PENDING',
        attempts: attemptNumber,
      },
      timestamp: new Date().toISOString(),
    });
  }

  public async runSlaSweep(referenceTime = new Date()): Promise<number> {
    const overdueBatches = await this.handle.db
      .select()
      .from(batches)
      .where(
        and(
          eq(batches.slaBreached, false),
          lt(batches.slaDeadlineAt, referenceTime),
          sql`${batches.status} IN ('DISTRICT_REVIEW', 'QUALITY_REVIEW', 'STATE_REVIEW')`
        )
      );

    let escalatedCount = 0;
    for (const batch of overdueBatches) {
      const updated = await this.handle.db
        .update(batches)
        .set({
          slaBreached: true,
          slaEscalatedAt: referenceTime,
          updatedAt: referenceTime,
        })
        .where(and(eq(batches.id, batch.id), eq(batches.slaBreached, false)))
        .returning();

      if (updated.length === 0) continue;
      escalatedCount++;

      await this.handle.db.insert(auditEvents).values({
        requestId: 'system-sla-monitor',
        batchId: batch.id,
        actorId: 'system-sla-monitor',
        actorName: 'SLA Monitor',
        actorRole: 'system',
        action: 'SLA_BREACHED',
        details: {
          batchCode: batch.batchCode,
          stalledStage: batch.status,
          district: batch.district,
          slaDeadlineAt: batch.slaDeadlineAt.toISOString(),
        },
      });

      await this.bus.publishEvent({
        type: 'sla.breached',
        batchId: batch.id,
        payload: {
          batchId: batch.id,
          batchCode: batch.batchCode,
          stalledStage: batch.status,
        },
        timestamp: referenceTime.toISOString(),
      });
    }

    return escalatedCount;
  }
}
