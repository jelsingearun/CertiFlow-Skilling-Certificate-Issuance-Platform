import crypto from 'node:crypto';
import fs from 'node:fs';
import { isIP } from 'node:net';
import express, { type NextFunction, type Request, type Response } from 'express';
import rateLimit, { ipKeyGenerator } from 'express-rate-limit';
import helmet from 'helmet';
import { and, desc, eq, inArray, sql } from 'drizzle-orm';
import { z } from 'zod';
import type { DatabaseHandle } from '../db/client';
import {
  auditEvents,
  backgroundJobs,
  batchApprovals,
  batchCandidates,
  batches,
  certificates,
  users,
  whatsappDeliveries,
} from '../db/schema';
import {
  type BatchStatus,
  type DemoUser,
  DISTRICT_APPROVAL_QUORUM,
  MAX_SPREADSHEET_BYTES,
  OVERDUE_THRESHOLD_HOURS,
  type UserRole,
  type WhatsAppProviderMode,
} from '../shared/types';
import {
  AUTH_COOKIE_NAME,
  type JwtClaims,
  parseCookies,
  revokeAuthToken,
  signAuthToken,
  verifyAuthToken,
  verifyPassword,
} from './auth';
import type { CacheAndBus } from './cache';
import {
  evaluateBatchTransition,
  extractRawRowsFromBuffer,
  extractRawRowsFromCsv,
  isValidCertificateNumberFormat,
  requiresQualityScrutiny,
  sanitizePublicVerification,
  validateSpreadsheetMatrix,
  verifySignedDownloadToken,
} from './domain';
import { logger } from './logger';
import type { WhatsAppStandinProvider } from './whatsapp-standin';
import type { CertiFlowWorker } from './worker';

interface AuthedRequest extends Request {
  requestId?: string;
  authClaims?: JwtClaims;
  authUser?: DemoUser;
}

export interface CreateAppOptions {
  handle: DatabaseHandle;
  bus: CacheAndBus;
  whatsapp: WhatsAppStandinProvider;
  worker: CertiFlowWorker;
  disableRateLimit?: boolean;
}

const loginSchema = z
  .object({
    email: z.string().email(),
    password: z.string().min(4).max(128),
  })
  .strict();

const createBatchSchema = z
  .object({
    batchName: z.string().min(3).max(120),
    courseName: z.string().min(2).max(100),
    courseCode: z.string().regex(/^[A-Za-z0-9]{2,20}$/),
    cohortEndDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  })
  .strict();

const uploadSpreadsheetSchema = z
  .object({
    csvText: z.string().optional(),
    fileBase64: z.string().optional(),
    filename: z.string().max(120).optional(),
    submitImmediately: z.boolean().optional(),
  })
  .strict();

const reasonSchema = z
  .object({
    reason: z.string().min(5).max(500),
  })
  .strict();

const optionalReasonSchema = z
  .object({
    reason: z.string().max(500).optional(),
  })
  .strict();

const whatsappModeSchema = z
  .object({
    mode: z.enum(['healthy', 'flaky', 'outage']),
  })
  .strict();

const slaSweepSchema = z
  .object({
    simulateBreachBatchId: z.string().uuid().optional(),
  })
  .strict();

export function createApiApp(options: CreateAppOptions): express.Express {
  const { handle, bus, whatsapp, worker, disableRateLimit } = options;
  const app = express();
  app.set('trust proxy', Number(process.env.TRUST_PROXY_HOPS || 1));

  app.use(
    helmet({
      referrerPolicy: { policy: 'no-referrer' },
      xFrameOptions: process.env.NODE_ENV === 'production' ? { action: 'deny' } : false,
      contentSecurityPolicy:
        process.env.NODE_ENV === 'production'
          ? {
              directives: {
                defaultSrc: ["'self'"],
                scriptSrc: ["'self'"],
                styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
                fontSrc: ["'self'", 'https://fonts.gstatic.com'],
                imgSrc: ["'self'", 'data:'],
                objectSrc: ["'none'"],
              },
            }
          : false,
    })
  );

  // Request ID & redacted request logging
  app.use((req: AuthedRequest, res, next) => {
    const requestId = crypto.randomUUID();
    req.requestId = requestId;
    res.setHeader('X-Request-Id', requestId);
    next();
  });

  // 5MB JSON limit ONLY for spreadsheet upload/validation endpoints; 100KB everywhere else per SECURITY.md §4
  app.use((req, res, next) => {
    if (
      (req.path === '/api/batches' && req.method === 'POST') ||
      (req.path === '/api/spreadsheets/validate' && req.method === 'POST') ||
      (/^\/api\/batches\/[^/]+\/(upload|candidates|resubmit)$/.test(req.path) &&
        (req.method === 'POST' || req.method === 'PUT'))
    ) {
      express.json({ limit: '7mb' })(req, res, next);
      return;
    }
    express.json({ limit: '100kb' })(req, res, next);
  });

  const extractForwardedIp = (forwardedHeader: string | undefined): string | null => {
    if (!forwardedHeader) return null;
    const hops = forwardedHeader.split(',').map((h) => h.trim()).filter(Boolean);
    const hopCount = Math.max(1, Number(process.env.TRUST_PROXY_HOPS || 1));
    const targetHop = hops.length >= hopCount ? hops[hops.length - hopCount] : hops[0];
    if (!targetHop) return null;
    const match = targetHop.match(/(?:^|;)\s*for=([^;,\s]+)/i);
    if (!match) return null;
    let raw = match[1].replace(/^"|"$/g, '');
    if (raw.startsWith('[')) {
      const endBracket = raw.indexOf(']');
      if (endBracket > 1) raw = raw.slice(1, endBracket);
    } else if (/^\d+\.\d+\.\d+\.\d+:\d+$/.test(raw)) {
      raw = raw.split(':')[0];
    }
    return isIP(raw) ? raw : null;
  };

  const rateLimitKeyGenerator = (req: Request): string => {
    const expressIp = req.ip;
    const socketIp = req.socket?.remoteAddress;
    let candidateIp = expressIp;
    if (!candidateIp || candidateIp === socketIp) {
      const forwardedIp = extractForwardedIp(req.header('forwarded'));
      if (forwardedIp) candidateIp = forwardedIp;
    }
    const normalized = candidateIp || socketIp || '127.0.0.1';
    return isIP(normalized) ? ipKeyGenerator(normalized, 56) : normalized;
  };

  const noopLimiter = (_req: Request, _res: Response, next: NextFunction) => next();

  const globalLimiter = disableRateLimit
    ? noopLimiter
    : rateLimit({
        windowMs: 60_000,
        max: 200,
        standardHeaders: true,
        legacyHeaders: false,
        keyGenerator: rateLimitKeyGenerator,
      });

  const loginLimiter = disableRateLimit
    ? noopLimiter
    : rateLimit({
        windowMs: 10 * 60_000,
        max: 5,
        skipSuccessfulRequests: true,
        standardHeaders: true,
        legacyHeaders: false,
        keyGenerator: rateLimitKeyGenerator,
        message: { error: 'Too many failed login attempts. Try again in 10 minutes.' },
      });

  const verifyLimiter = disableRateLimit
    ? noopLimiter
    : rateLimit({
        windowMs: 60_000,
        max: 60,
        standardHeaders: true,
        legacyHeaders: false,
        keyGenerator: rateLimitKeyGenerator,
        message: { error: 'Too many verification requests. Please wait a moment and try again.' },
      });

  app.use('/api', globalLimiter);

  const requireRole = (...allowedRoles: UserRole[]) => {
    return async (req: AuthedRequest, res: Response, next: NextFunction) => {
      const cookies = parseCookies(req.headers.cookie);
      const authHeader = req.header('authorization');
      const bearer = authHeader?.startsWith('Bearer ') ? authHeader.slice(7).trim() : undefined;
      const token = bearer || cookies[AUTH_COOKIE_NAME];

      if (!token) {
        res.status(401).json({ error: 'Authentication required.' });
        return;
      }

      const claims = await verifyAuthToken(token, bus);
      if (!claims) {
        res.status(401).json({ error: 'Invalid or expired session token.' });
        return;
      }

      const [found] = await handle.db.select().from(users).where(eq(users.id, claims.sub));
      if (!found) {
        res.status(401).json({ error: 'Authenticated user no longer exists.' });
        return;
      }

      const userRole = found.role as UserRole;
      if (allowedRoles.length > 0 && !allowedRoles.includes(userRole)) {
        res.status(403).json({
          error: `Forbidden: role ${userRole} is not permitted for this action.`,
        });
        return;
      }

      req.authClaims = claims;
      req.authUser = {
        id: found.id,
        name: found.name,
        role: userRole,
        roleLabel: found.roleLabel,
        district: found.district,
        centreId: found.centreId,
        centreName: found.centreName,
        email: found.email,
      };
      next();
    };
  };

  // Health endpoint
  app.get('/api/health', async (_req, res) => {
    try {
      await handle.executeRaw('SELECT 1');
      res.json({
        status: 'ok',
        dbDialect: handle.dialect,
        cacheMode: bus.mode,
        whatsappMode: whatsapp.getMode(),
      });
    } catch {
      res.status(500).json({ status: 'error' });
    }
  });

  // Public list of demo persona labels/emails (no password hashes!) for /login demo cards
  app.get('/api/auth/demo-personas', async (_req, res) => {
    const rows = await handle.db
      .select({
        id: users.id,
        name: users.name,
        role: users.role,
        roleLabel: users.roleLabel,
        district: users.district,
        centreId: users.centreId,
        centreName: users.centreName,
        email: users.email,
      })
      .from(users);
    res.json({ personas: rows });
  });

  // Real bcrypt + HS256 JWT login (cookie + token)
  app.post('/api/auth/login', loginLimiter, async (req: AuthedRequest, res) => {
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Valid email and password are required.' });
      return;
    }

    const email = parsed.data.email.trim().toLowerCase();
    const [found] = await handle.db.select().from(users).where(eq(users.email, email));
    if (!found || !(await verifyPassword(parsed.data.password, found.passwordHash))) {
      res.status(401).json({ error: 'Incorrect email or password.' });
      return;
    }

    const user: DemoUser = {
      id: found.id,
      name: found.name,
      role: found.role as UserRole,
      roleLabel: found.roleLabel,
      district: found.district,
      centreId: found.centreId,
      centreName: found.centreName,
      email: found.email,
    };

    const token = signAuthToken(user);
    res.cookie(AUTH_COOKIE_NAME, token, {
      httpOnly: true,
      sameSite: 'strict',
      secure: process.env.NODE_ENV === 'production',
      maxAge: 15 * 60 * 1000,
    });

    logger.info({ requestId: req.requestId, userId: user.id, role: user.role }, 'User logged in');
    res.json({ user, token });
  });

  app.post('/api/auth/logout', requireRole(), async (req: AuthedRequest, res) => {
    if (req.authClaims) {
      await revokeAuthToken(req.authClaims, bus);
    }
    res.clearCookie(AUTH_COOKIE_NAME);
    res.json({ ok: true });
  });

  app.get('/api/auth/me', requireRole(), (req: AuthedRequest, res) => {
    res.json({ user: req.authUser });
  });

  // Sample CSV presets matching Decision 1 columns: Name, Phone Number, Date of Birth, Course Name, Course Code
  app.get('/api/samples/csv', (req, res) => {
    const kind = String(req.query.kind || 'valid-8');
    const headers = 'Name,Phone Number,Date of Birth,Course Name,Course Code';

    if (kind === 'bad-rows') {
      const lines = [
        headers,
        'Rohan Kulkarni,9823011101,15/06/2001,Plumbing & Sanitation,PLM102',
        'Sneha Patil,12345,1999-04-20,Plumbing & Sanitation,PLM102',
        'Amit Shinde,9823011103,2030-01-01,Plumbing & Sanitation,PLM102',
        'Priya More,9823011101,12/08/2000,Plumbing & Sanitation,PLM102',
        'Karan Desai,9823011105,2002-03-11,Plumbing & Sanitation,P!',
      ];
      res.type('text/plain').send(lines.join('\n'));
      return;
    }

    const total = kind === 'valid-60' ? 60 : 8;
    const courseName = kind === 'valid-60' ? 'EV Battery Assembly Technician' : 'Solar PV System Installer';
    const courseCode = kind === 'valid-60' ? 'EVB301' : 'SOL101';
    const firstNames = ['Aarav', 'Diya', 'Kabir', 'Tanvi', 'Rohan', 'Ananya', 'Pranav', 'Kavya', 'Siddharth', 'Meera'];
    const lastNames = ['Jadhav', 'Shinde', 'More', 'Pawar', 'Kadam', 'Patil', 'Bhosale', 'Desai'];
    const rows = [headers];
    const basePhone = kind === 'valid-60' ? 9890100000 : 9823500000;
    for (let i = 0; i < total; i++) {
      const f = firstNames[i % firstNames.length];
      const l = lastNames[(i * 3) % lastNames.length];
      const phone = `+91${basePhone + i}`;
      const year = 1999 + (i % 6);
      const month = String(1 + (i % 12)).padStart(2, '0');
      const day = String(1 + ((i * 5) % 27)).padStart(2, '0');
      rows.push(`${f} ${l},${phone},${day}/${month}/${year},${courseName},${courseCode}`);
    }
    res.type('text/plain').send(rows.join('\n'));
  });

  // Server-Sent Events (SSE) for real-time updates (emits batchId/status only — zero PII!)
  app.get('/api/events', (req, res) => {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders();

    res.write(`event: connected\ndata: ${JSON.stringify({ ok: true })}\n\n`);

    const unsubscribe = bus.subscribeEvents((evt) => {
      res.write(`event: ${evt.type}\ndata: ${JSON.stringify(evt)}\n\n`);
    });

    const keepAlive = setInterval(() => {
      res.write(': keepalive\n\n');
    }, 20_000);

    req.on('close', () => {
      clearInterval(keepAlive);
      unsubscribe();
    });
  });

  // List batches scoped to actor role & ownership
  app.get('/api/batches', requireRole(), async (req: AuthedRequest, res) => {
    const actor = req.authUser!;
    let allBatches = await handle.db
      .select()
      .from(batches)
      .orderBy(desc(batches.updatedAt));

    if (actor.role === 'TRAINING_CENTRE') {
      allBatches = allBatches.filter((b) => b.centreId === actor.centreId);
    }

    const batchIds = allBatches.map((b) => b.id);
    const approvals =
      batchIds.length > 0
        ? await handle.db
            .select()
            .from(batchApprovals)
            .where(inArray(batchApprovals.batchId, batchIds))
        : [];
    const certs =
      batchIds.length > 0
        ? await handle.db
            .select()
            .from(certificates)
            .where(inArray(certificates.batchId, batchIds))
        : [];
    const deliveries =
      batchIds.length > 0
        ? await handle.db
            .select()
            .from(whatsappDeliveries)
            .where(inArray(whatsappDeliveries.batchId, batchIds))
        : [];

    const enriched = allBatches.map((b) => {
      const currentRoundApprovals = approvals.filter(
        (a) =>
          a.batchId === b.id &&
          a.revisionRound === b.revisionRound &&
          !a.superseded &&
          a.decision === 'APPROVED' &&
          a.officerRole === 'DISTRICT_OFFICER'
      );
      const batchCerts = certs.filter((c) => c.batchId === b.id);
      const batchDeliveries = deliveries.filter((d) => d.batchId === b.id);
      return {
        ...b,
        stageEnteredAt: b.stageEnteredAt.toISOString(),
        slaDeadlineAt: b.slaDeadlineAt.toISOString(),
        slaEscalatedAt: b.slaEscalatedAt ? b.slaEscalatedAt.toISOString() : null,
        createdAt: b.createdAt.toISOString(),
        updatedAt: b.updatedAt.toISOString(),
        districtApprovalsCount: currentRoundApprovals.length,
        districtApprovalsRequired: DISTRICT_APPROVAL_QUORUM,
        currentRoundApprovers: currentRoundApprovals.map((a) => a.officerName),
        issuedCount: batchCerts.length,
        deliveredCount: batchDeliveries.filter((d) => d.status === 'DELIVERED').length,
        retryingCount: batchDeliveries.filter(
          (d) => d.status === 'RETRY_PENDING' || d.status === 'PENDING' || d.status === 'PROCESSING'
        ).length,
        failedCount: batchDeliveries.filter((d) => d.status === 'FAILED').length,
      };
    });

    res.json({ batches: enriched });
  });

  // Get single batch detail (object-level ownership check)
  app.get('/api/batches/:id', requireRole(), async (req: AuthedRequest, res) => {
    const actor = req.authUser!;
    const batchId = String(req.params.id);
    if (!z.string().uuid().safeParse(batchId).success) {
      res.status(400).json({ error: 'Invalid batch ID.' });
      return;
    }

    const [batch] = await handle.db.select().from(batches).where(eq(batches.id, batchId));
    if (!batch) {
      res.status(404).json({ error: 'Batch not found.' });
      return;
    }

    if (actor.role === 'TRAINING_CENTRE' && batch.centreId !== actor.centreId) {
      res.status(403).json({ error: 'Access denied to another training centre batch.' });
      return;
    }

    const candidates = await handle.db
      .select()
      .from(batchCandidates)
      .where(eq(batchCandidates.batchId, batch.id))
      .orderBy(batchCandidates.rowNumber);

    const approvals = await handle.db
      .select()
      .from(batchApprovals)
      .where(eq(batchApprovals.batchId, batch.id))
      .orderBy(desc(batchApprovals.createdAt));

    const batchCerts = await handle.db
      .select()
      .from(certificates)
      .where(eq(certificates.batchId, batch.id))
      .orderBy(certificates.certificateNumber);

    const deliveries = await handle.db
      .select()
      .from(whatsappDeliveries)
      .where(eq(whatsappDeliveries.batchId, batch.id));

    const events = await handle.db
      .select()
      .from(auditEvents)
      .where(eq(auditEvents.batchId, batch.id))
      .orderBy(desc(auditEvents.createdAt));

    const deliveryByCertId = new Map(deliveries.map((d) => [d.certificateId, d]));
    const currentRoundDistrictApprovals = approvals.filter(
      (a) =>
        a.revisionRound === batch.revisionRound &&
        !a.superseded &&
        a.decision === 'APPROVED' &&
        a.officerRole === 'DISTRICT_OFFICER'
    );

    res.json({
      batch: {
        ...batch,
        stageEnteredAt: batch.stageEnteredAt.toISOString(),
        slaDeadlineAt: batch.slaDeadlineAt.toISOString(),
        slaEscalatedAt: batch.slaEscalatedAt ? batch.slaEscalatedAt.toISOString() : null,
        createdAt: batch.createdAt.toISOString(),
        updatedAt: batch.updatedAt.toISOString(),
        districtApprovalsCount: currentRoundDistrictApprovals.length,
        districtApprovalsRequired: DISTRICT_APPROVAL_QUORUM,
        currentRoundApprovers: currentRoundDistrictApprovals.map((a) => a.officerName),
        issuedCount: batchCerts.length,
        deliveredCount: deliveries.filter((d) => d.status === 'DELIVERED').length,
        retryingCount: deliveries.filter(
          (d) => d.status === 'RETRY_PENDING' || d.status === 'PENDING' || d.status === 'PROCESSING'
        ).length,
        failedCount: deliveries.filter((d) => d.status === 'FAILED').length,
      },
      candidates,
      approvals: approvals.map((a) => ({
        ...a,
        officerRole: a.officerRole as UserRole,
        createdAt: a.createdAt.toISOString(),
      })),
      certificates: batchCerts.map((c) => {
        const d = deliveryByCertId.get(c.id);
        return {
          ...c,
          issuedAt: c.issuedAt.toISOString(),
          cancelledAt: c.cancelledAt ? c.cancelledAt.toISOString() : null,
          whatsappStatus: d?.status ?? null,
          whatsappAttempts: d?.attempts ?? 0,
        };
      }),
      auditEvents: events.map((e) => ({ ...e, createdAt: e.createdAt.toISOString() })),
    });
  });

  // Page A-2: Create empty DRAFT batch
  app.post('/api/batches/draft', requireRole('TRAINING_CENTRE'), async (req: AuthedRequest, res) => {
    const actor = req.authUser!;
    const parsed = createBatchSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(422).json({ error: 'Invalid batch details. Batch name, course name, alphanumeric course code, and date are required.' });
      return;
    }

    const duplicate = await handle.db
      .select({ id: batches.id })
      .from(batches)
      .where(
        and(
          eq(batches.centreId, actor.centreId!),
          eq(batches.batchName, parsed.data.batchName.trim())
        )
      );
    if (duplicate.length > 0) {
      res.status(409).json({ error: 'A batch with this name already exists for your centre.' });
      return;
    }

    const created = await handle.db.transaction(async (tx) => {
      const seqRes = await tx.execute(sql`SELECT nextval('batch_code_seq')::int AS seq`);
      const seqVal = Number((seqRes as unknown as { rows: { seq: number }[] }).rows[0]?.seq ?? 106);
      const batchCode = `PSM-B-2026-${String(seqVal).padStart(3, '0')}`;
      const now = new Date();
      const slaDeadlineAt = new Date(now.getTime() + OVERDUE_THRESHOLD_HOURS * 3600_000);

      const [inserted] = await tx
        .insert(batches)
        .values({
          batchCode,
          batchName: parsed.data.batchName.trim(),
          centreId: actor.centreId!,
          centreName: actor.centreName!,
          district: actor.district,
          courseName: parsed.data.courseName.trim(),
          courseCode: parsed.data.courseCode.trim().toUpperCase(),
          cohortEndDate: parsed.data.cohortEndDate,
          status: 'DRAFT',
          revisionRound: 1,
          version: 1,
          candidateCount: 0,
          requiresQualityReview: false,
          stageEnteredAt: now,
          slaDeadlineAt,
          slaBreached: false,
          createdBy: actor.id,
          createdAt: now,
          updatedAt: now,
        })
        .returning();

      await tx.insert(auditEvents).values({
        requestId: req.requestId || 'api',
        batchId: inserted.id,
        actorId: actor.id,
        actorName: actor.name,
        actorRole: actor.role,
        action: 'BATCH_DRAFT_CREATED',
        details: { batchCode },
      });

      return inserted;
    });

    res.status(201).json({ batch: created });
  });

  // Dry-run spreadsheet validator for Pages A-3 / A-5 (zero DB writes)
  app.post('/api/spreadsheets/validate', requireRole('TRAINING_CENTRE'), (req: AuthedRequest, res) => {
    const parsed = uploadSpreadsheetSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(422).json({ error: 'Invalid spreadsheet payload.' });
      return;
    }

    let rawMatrix: string[][] = [];
    try {
      if (parsed.data.fileBase64) {
        const buf = Buffer.from(parsed.data.fileBase64, 'base64');
        if (buf.length > MAX_SPREADSHEET_BYTES) {
          res.status(413).json({ error: 'File too large. Maximum size is 5 MB.' });
          return;
        }
        rawMatrix = extractRawRowsFromBuffer(buf, parsed.data.filename);
      } else if (typeof parsed.data.csvText === 'string') {
        if (Buffer.byteLength(parsed.data.csvText, 'utf-8') > MAX_SPREADSHEET_BYTES) {
          res.status(413).json({ error: 'Spreadsheet exceeds 5 MB limit.' });
          return;
        }
        rawMatrix = extractRawRowsFromCsv(parsed.data.csvText);
      } else {
        res.status(422).json({ error: 'Spreadsheet content is required.' });
        return;
      }
    } catch {
      res.status(422).json({ error: 'File could not be read. Check it is a valid spreadsheet.' });
      return;
    }

    const validation = validateSpreadsheetMatrix(rawMatrix);
    if (!validation.valid) {
      res.status(422).json({
        error: `Spreadsheet validation failed with ${validation.errors.length} error(s). Nothing was imported.`,
        validationErrors: validation.errors,
      });
      return;
    }

    res.json({ valid: true, rows: validation.rows, count: validation.rows.length });
  });

  // Upload spreadsheet to create a new batch atomically (AC-01)
  app.post('/api/batches', requireRole('TRAINING_CENTRE'), async (req: AuthedRequest, res) => {
    const actor = req.authUser!;
    const bodySchema = createBatchSchema.merge(uploadSpreadsheetSchema);
    const parsed = bodySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(422).json({ error: 'Invalid batch metadata or spreadsheet payload.' });
      return;
    }

    let rawMatrix: string[][] = [];
    if (parsed.data.fileBase64) {
      const buf = Buffer.from(parsed.data.fileBase64, 'base64');
      if (buf.length > MAX_SPREADSHEET_BYTES) {
        res.status(413).json({ error: 'File too large. Maximum size is 5 MB.' });
        return;
      }
      rawMatrix = extractRawRowsFromBuffer(buf, parsed.data.filename);
    } else if (typeof parsed.data.csvText === 'string') {
      if (Buffer.byteLength(parsed.data.csvText, 'utf-8') > MAX_SPREADSHEET_BYTES) {
        res.status(413).json({ error: 'Spreadsheet exceeds 5 MB limit.' });
        return;
      }
      rawMatrix = extractRawRowsFromCsv(parsed.data.csvText);
    } else {
      res.status(422).json({ error: 'Spreadsheet content (csvText or fileBase64) is required.' });
      return;
    }

    const validation = validateSpreadsheetMatrix(rawMatrix);
    if (!validation.valid) {
      res.status(422).json({
        error: `Spreadsheet validation failed with ${validation.errors.length} error(s). No batch or candidate rows were saved.`,
        validationErrors: validation.errors,
      });
      return;
    }

    const duplicate = await handle.db
      .select({ id: batches.id })
      .from(batches)
      .where(
        and(
          eq(batches.centreId, actor.centreId!),
          eq(batches.batchName, parsed.data.batchName.trim())
        )
      );
    if (duplicate.length > 0) {
      res.status(409).json({ error: 'A batch with this name already exists for your centre.' });
      return;
    }

    const createdBatch = await handle.db.transaction(async (tx) => {
      const seqRes = await tx.execute(sql`SELECT nextval('batch_code_seq')::int AS seq`);
      const seqVal = Number((seqRes as unknown as { rows: { seq: number }[] }).rows[0]?.seq ?? 106);
      const batchCode = `PSM-B-2026-${String(seqVal).padStart(3, '0')}`;
      const now = new Date();
      const slaDeadlineAt = new Date(now.getTime() + OVERDUE_THRESHOLD_HOURS * 3600_000);
      const initialStatus: BatchStatus = parsed.data.submitImmediately ? 'DISTRICT_REVIEW' : 'DRAFT';

      const [inserted] = await tx
        .insert(batches)
        .values({
          batchCode,
          batchName: parsed.data.batchName.trim(),
          centreId: actor.centreId!,
          centreName: actor.centreName!,
          district: actor.district,
          courseName: parsed.data.courseName.trim(),
          courseCode: parsed.data.courseCode.trim().toUpperCase(),
          cohortEndDate: parsed.data.cohortEndDate,
          status: initialStatus,
          revisionRound: 1,
          version: 1,
          candidateCount: validation.rows.length,
          requiresQualityReview: requiresQualityScrutiny(validation.rows.length),
          stageEnteredAt: now,
          slaDeadlineAt,
          slaBreached: false,
          createdBy: actor.id,
          createdAt: now,
          updatedAt: now,
        })
        .returning();

      await tx.insert(batchCandidates).values(
        validation.rows.map((row) => ({
          batchId: inserted.id,
          rowNumber: row.rowNumber,
          fullName: row.fullName,
          phone: row.phone,
          dob: row.dob,
          courseName: row.courseName,
          courseCode: row.courseCode,
        }))
      );

      await tx.insert(auditEvents).values({
        requestId: req.requestId || 'api',
        batchId: inserted.id,
        actorId: actor.id,
        actorName: actor.name,
        actorRole: actor.role,
        action: parsed.data.submitImmediately ? 'BATCH_SUBMITTED' : 'BATCH_DRAFT_CREATED',
        details: {
          batchCode,
          candidateCount: validation.rows.length,
          requiresQualityReview: requiresQualityScrutiny(validation.rows.length),
        },
      });

      return inserted;
    });

    await bus.publishEvent({
      type: 'batch.updated',
      batchId: createdBatch.id,
      payload: { batchId: createdBatch.id, status: createdBatch.status },
      timestamp: new Date().toISOString(),
    });

    res.status(201).json({ batch: createdBatch });
  });

  // Upload / replace candidates on a DRAFT or RETURNED batch atomically (Pages A-3, A-5)
  app.put('/api/batches/:id/candidates', requireRole('TRAINING_CENTRE'), async (req: AuthedRequest, res) => {
    const actor = req.authUser!;
    const batchId = String(req.params.id);
    if (!z.string().uuid().safeParse(batchId).success) {
      res.status(400).json({ error: 'Invalid batch ID.' });
      return;
    }

    const parsed = uploadSpreadsheetSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(422).json({ error: 'Invalid upload payload.' });
      return;
    }

    let rawMatrix: string[][] = [];
    if (parsed.data.fileBase64) {
      const buf = Buffer.from(parsed.data.fileBase64, 'base64');
      if (buf.length > MAX_SPREADSHEET_BYTES) {
        res.status(413).json({ error: 'File too large. Maximum size is 5 MB.' });
        return;
      }
      rawMatrix = extractRawRowsFromBuffer(buf, parsed.data.filename);
    } else if (typeof parsed.data.csvText === 'string') {
      if (Buffer.byteLength(parsed.data.csvText, 'utf-8') > MAX_SPREADSHEET_BYTES) {
        res.status(413).json({ error: 'Spreadsheet exceeds 5 MB limit.' });
        return;
      }
      rawMatrix = extractRawRowsFromCsv(parsed.data.csvText);
    } else {
      res.status(422).json({ error: 'Updated spreadsheet content is required.' });
      return;
    }

    const validation = validateSpreadsheetMatrix(rawMatrix);
    if (!validation.valid) {
      res.status(422).json({
        error: `Validation failed with ${validation.errors.length} error(s). Existing batch candidates were left untouched.`,
        validationErrors: validation.errors,
      });
      return;
    }

    const result = await handle.db.transaction(async (tx) => {
      const locked = await tx.execute(
        sql`SELECT id, centre_id, status, version FROM batches WHERE id = ${batchId} FOR UPDATE`
      );
      const row = (locked as unknown as { rows: Record<string, unknown>[] }).rows[0];
      if (!row) return { error: 'Batch not found.', status: 404 };
      if (row.centre_id !== actor.centreId) {
        return { error: 'Cannot edit another centre batch.', status: 403 };
      }
      if (row.status !== 'DRAFT' && row.status !== 'RETURNED') {
        return { error: `Cannot edit candidates while batch is in "${row.status}".`, status: 409 };
      }

      await tx.delete(batchCandidates).where(eq(batchCandidates.batchId, batchId));
      await tx.insert(batchCandidates).values(
        validation.rows.map((r) => ({
          batchId,
          rowNumber: r.rowNumber,
          fullName: r.fullName,
          phone: r.phone,
          dob: r.dob,
          courseName: r.courseName,
          courseCode: r.courseCode,
        }))
      );

      const [updated] = await tx
        .update(batches)
        .set({
          candidateCount: validation.rows.length,
          requiresQualityReview: requiresQualityScrutiny(validation.rows.length),
          version: Number(row.version) + 1,
          updatedAt: new Date(),
        })
        .where(eq(batches.id, batchId))
        .returning();

      await tx.insert(auditEvents).values({
        requestId: req.requestId || 'api',
        batchId,
        actorId: actor.id,
        actorName: actor.name,
        actorRole: actor.role,
        action: 'BATCH_CANDIDATES_UPDATED',
        details: { candidateCount: validation.rows.length },
      });

      return { batch: updated, status: 200 };
    });

    if ('error' in result) {
      res.status(result.status).json({ error: result.error });
      return;
    }

    await bus.publishEvent({
      type: 'batch.updated',
      batchId,
      payload: { batchId, status: result.batch.status },
      timestamp: new Date().toISOString(),
    });

    res.json({ batch: result.batch });
  });

  // Submit or Resubmit batch (AC-06 / BR-08: Resubmission resets all prior approvals)
  app.post('/api/batches/:id/submit', requireRole('TRAINING_CENTRE'), async (req: AuthedRequest, res) => {
    const actor = req.authUser!;
    const batchId = String(req.params.id);
    if (!z.string().uuid().safeParse(batchId).success) {
      res.status(400).json({ error: 'Invalid batch ID.' });
      return;
    }

    const outcome = await handle.db.transaction(async (tx) => {
      const locked = await tx.execute(
        sql`SELECT * FROM batches WHERE id = ${batchId} FOR UPDATE`
      );
      const b = (locked as unknown as { rows: Record<string, unknown>[] }).rows[0];
      if (!b) return { httpStatus: 404, error: 'Batch not found.' };

      const decision = evaluateBatchTransition({
        actor,
        batch: {
          status: b.status as BatchStatus,
          district: String(b.district),
          centreId: String(b.centre_id),
          candidateCount: Number(b.candidate_count),
          requiresQualityReview: Boolean(b.requires_quality_review),
        },
        action: 'SUBMIT',
        currentRoundApprovalsCount: 0,
        actorAlreadyApprovedCurrentRound: false,
      });

      if (!decision.allowed) {
        return { httpStatus: decision.httpStatus || 400, error: decision.error };
      }

      const oldRound = Number(b.revision_round);
      const nextRound = oldRound + (decision.newRevisionRoundIncrement || 0);
      const now = new Date();
      const newSlaDeadline = new Date(now.getTime() + OVERDUE_THRESHOLD_HOURS * 3600_000);

      if (decision.supersedePriorApprovals) {
        await tx
          .update(batchApprovals)
          .set({ superseded: true })
          .where(eq(batchApprovals.batchId, batchId));
      }

      const [updated] = await tx
        .update(batches)
        .set({
          status: decision.nextStatus!,
          revisionRound: nextRound,
          version: Number(b.version) + 1,
          stageEnteredAt: now,
          slaDeadlineAt: newSlaDeadline,
          slaBreached: false,
          slaEscalatedAt: null,
          updatedAt: now,
        })
        .where(eq(batches.id, batchId))
        .returning();

      await tx.insert(auditEvents).values({
        requestId: req.requestId || 'api',
        batchId,
        actorId: actor.id,
        actorName: actor.name,
        actorRole: actor.role,
        action: decision.supersedePriorApprovals ? 'BATCH_RESUBMITTED' : 'BATCH_SUBMITTED',
        details: {
          revisionRound: nextRound,
          priorApprovalsSuperseded: Boolean(decision.supersedePriorApprovals),
        },
      });

      return { httpStatus: 200, batch: updated };
    });

    if (outcome.httpStatus !== 200) {
      res.status(outcome.httpStatus).json({ error: outcome.error });
      return;
    }

    await bus.publishEvent({
      type: 'batch.updated',
      batchId,
      payload: { batchId, status: outcome.batch!.status },
      timestamp: new Date().toISOString(),
    });

    res.json({ batch: outcome.batch });
  });

  // Shared transactional handler for District Approve/Return/Reject, Quality Clear, and State Final Approve
  const handleDecision = (action: 'APPROVE' | 'CLEAR' | 'RETURN' | 'REJECT') => {
    return async (req: AuthedRequest, res: Response) => {
      const actor = req.authUser!;
      const batchId = String(req.params.id);
      if (!z.string().uuid().safeParse(batchId).success) {
        res.status(400).json({ error: 'Invalid batch ID.' });
        return;
      }

      let reason: string | undefined;
      if (action === 'RETURN' || action === 'REJECT') {
        const parsed = reasonSchema.safeParse(req.body);
        if (!parsed.success) {
          res.status(422).json({ error: 'A clear reason (at least 5 characters) is required.' });
          return;
        }
        reason = parsed.data.reason.trim();
      } else {
        const parsed = optionalReasonSchema.safeParse(req.body ?? {});
        if (!parsed.success) {
          res.status(422).json({ error: 'Invalid request body.' });
          return;
        }
        reason = parsed.data.reason?.trim() || undefined;
      }

      const outcome = await handle.db.transaction(async (tx) => {
        const locked = await tx.execute(
          sql`SELECT * FROM batches WHERE id = ${batchId} FOR UPDATE`
        );
        const b = (locked as unknown as { rows: Record<string, unknown>[] }).rows[0];
        if (!b) return { httpStatus: 404, error: 'Batch not found.' };

        const currentRound = Number(b.revision_round);
        const roundApprovals = await tx
          .select()
          .from(batchApprovals)
          .where(
            and(
              eq(batchApprovals.batchId, batchId),
              eq(batchApprovals.revisionRound, currentRound),
              eq(batchApprovals.superseded, false)
            )
          );

        const districtApprovedCount = roundApprovals.filter(
          (a) => a.officerRole === 'DISTRICT_OFFICER' && a.decision === 'APPROVED'
        ).length;
        const actorAlreadyActed = roundApprovals.some((a) => a.officerId === actor.id);

        const decision = evaluateBatchTransition({
          actor,
          batch: {
            status: b.status as BatchStatus,
            district: String(b.district),
            centreId: String(b.centre_id),
            candidateCount: Number(b.candidate_count),
            requiresQualityReview: Boolean(b.requires_quality_review),
          },
          action,
          currentRoundApprovalsCount: districtApprovedCount,
          actorAlreadyApprovedCurrentRound: actorAlreadyActed,
          reason,
        });

        if (!decision.allowed) {
          return { httpStatus: decision.httpStatus || 400, error: decision.error };
        }

        const decisionValue =
          action === 'CLEAR'
            ? 'CLEARED'
            : action === 'APPROVE'
              ? 'APPROVED'
              : action === 'RETURN'
                ? 'RETURNED'
                : 'REJECTED';

        await tx.insert(batchApprovals).values({
          batchId,
          revisionRound: currentRound,
          officerId: actor.id,
          officerName: actor.name,
          officerRole: actor.role,
          decision: decisionValue,
          reason: reason || null,
          superseded: false,
        });

        const nextStatus = decision.nextStatus!;
        const statusChanged = nextStatus !== b.status;
        const now = new Date();

        const [updated] = await tx
          .update(batches)
          .set({
            status: nextStatus,
            version: Number(b.version) + 1,
            stageEnteredAt: statusChanged ? now : new Date(String(b.stage_entered_at)),
            slaDeadlineAt: statusChanged
              ? new Date(now.getTime() + OVERDUE_THRESHOLD_HOURS * 3600_000)
              : new Date(String(b.sla_deadline_at)),
            slaBreached: statusChanged ? false : Boolean(b.sla_breached),
            slaEscalatedAt: statusChanged
              ? null
              : b.sla_escalated_at
                ? new Date(String(b.sla_escalated_at))
                : null,
            updatedAt: now,
          })
          .where(eq(batches.id, batchId))
          .returning();

        const auditAction =
          action === 'CLEAR'
            ? 'QUALITY_CLEARED'
            : action === 'APPROVE'
              ? nextStatus === 'PROCESSING'
                ? 'STATE_FINAL_APPROVED'
                : statusChanged
                  ? 'DISTRICT_QUORUM_REACHED'
                  : 'DISTRICT_APPROVED'
              : action === 'RETURN'
                ? 'BATCH_RETURNED'
                : 'BATCH_REJECTED';

        await tx.insert(auditEvents).values({
          requestId: req.requestId || 'api',
          batchId,
          actorId: actor.id,
          actorName: actor.name,
          actorRole: actor.role,
          action: auditAction,
          reason: reason || null,
          details: {
            fromStatus: b.status,
            toStatus: nextStatus,
            revisionRound: currentRound,
          },
        });

        if (nextStatus === 'PROCESSING') {
          await tx
            .insert(backgroundJobs)
            .values({
              type: 'BATCH_APPROVED',
              idempotencyKey: `batch:approved:${batchId}`,
              payload: { batchId, requestId: req.requestId || 'api' },
              status: 'PENDING',
              attempts: 0,
              maxAttempts: 3,
              runAfter: now,
            })
            .onConflictDoNothing();
        }

        return { httpStatus: 200, batch: updated, nextStatus };
      });

      if (outcome.httpStatus !== 200) {
        res.status(outcome.httpStatus).json({ error: outcome.error });
        return;
      }

      if (outcome.nextStatus === 'PROCESSING') {
        worker.triggerSoon();
      }

      await bus.publishEvent({
        type: 'batch.updated',
        batchId,
        payload: { batchId, status: outcome.batch!.status },
        timestamp: new Date().toISOString(),
      });

      res.json({ batch: outcome.batch });
    };
  };

  app.post(
    '/api/batches/:id/approve',
    requireRole('DISTRICT_OFFICER', 'STATE_OFFICE'),
    handleDecision('APPROVE')
  );
  app.post('/api/batches/:id/clear', requireRole('QUALITY_TEAM'), handleDecision('CLEAR'));
  app.post('/api/batches/:id/return', requireRole('DISTRICT_OFFICER'), handleDecision('RETURN'));
  app.post('/api/batches/:id/reject', requireRole('DISTRICT_OFFICER'), handleDecision('REJECT'));

  // State Office cancels an issued certificate -> immediately reflected in /verify
  const handleCancelCertificate = async (req: AuthedRequest, res: Response) => {
    const actor = req.authUser!;
    const certNumber = String(req.params.certNumber).trim().toUpperCase();
    if (!isValidCertificateNumberFormat(certNumber)) {
      res.status(400).json({ error: 'Invalid certificate number format.' });
      return;
    }

    const parsed = reasonSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(422).json({ error: 'A cancellation reason (at least 5 characters) is required.' });
      return;
    }

    const [existing] = await handle.db
      .select()
      .from(certificates)
      .where(eq(certificates.certificateNumber, certNumber));

    if (!existing) {
      res.status(404).json({ error: `Certificate ${certNumber} not found.` });
      return;
    }
    if (existing.status === 'CANCELLED') {
      res.status(409).json({ error: `Certificate ${certNumber} has already been cancelled.` });
      return;
    }

    const cancelledAt = new Date();
    const [updated] = await handle.db
      .update(certificates)
      .set({
        status: 'CANCELLED',
        cancelledAt,
        cancelledBy: actor.id,
        cancelledByName: actor.name,
        cancellationReason: parsed.data.reason.trim(),
      })
      .where(eq(certificates.id, existing.id))
      .returning();

    await handle.db.insert(auditEvents).values({
      requestId: req.requestId || 'api',
      batchId: existing.batchId,
      certificateId: existing.id,
      actorId: actor.id,
      actorName: actor.name,
      actorRole: actor.role,
      action: 'CERTIFICATE_CANCELLED',
      reason: parsed.data.reason.trim(),
      details: { certificateNumber: certNumber },
    });

    // Delete Redis verification cache immediately; CANCELLED is never cached
    await bus.del(`verify:cert:${certNumber}`);

    await bus.publishEvent({
      type: 'certificate.cancelled',
      batchId: existing.batchId,
      certificateNumber: certNumber,
      payload: { certificateNumber: certNumber, status: 'CANCELLED' },
      timestamp: cancelledAt.toISOString(),
    });

    res.json({ certificate: updated });
  };

  app.post('/api/certificates/:certNumber/cancel', requireRole('STATE_OFFICE'), handleCancelCertificate);
  app.post('/api/certificates/:certNumber/revoke', requireRole('STATE_OFFICE'), handleCancelCertificate);

  // Public unauthenticated certificate verification (SECURITY.md §15)
  app.get('/api/public/verify/:certNumber', verifyLimiter, async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const certNumber = String(req.params.certNumber).trim().toUpperCase();

    if (!isValidCertificateNumberFormat(certNumber)) {
      res.status(400).json({ error: 'Please enter a valid certificate number (e.g. CERT-202611-A1B2C301).' });
      return;
    }

    const cacheKey = `verify:cert:${certNumber}`;
    const cached = await bus.getJson<{
      certificateNumber: string;
      courseName?: string;
      status: string;
      issuedAt?: string;
    }>(cacheKey);

    if (cached && cached.status === 'VALID' && cached.courseName && cached.issuedAt) {
      res.json(
        sanitizePublicVerification(
          {
            certificateNumber: cached.certificateNumber,
            courseName: cached.courseName,
            status: cached.status,
            issuedAt: cached.issuedAt,
          },
          certNumber,
          true
        )
      );
      return;
    }
    if (cached && cached.status === 'NOT_FOUND') {
      res.json(sanitizePublicVerification(null, certNumber, true));
      return;
    }

    const [cert] = await handle.db
      .select({
        certificateNumber: certificates.certificateNumber,
        courseName: certificates.courseName,
        status: certificates.status,
        issuedAt: certificates.issuedAt,
      })
      .from(certificates)
      .where(eq(certificates.certificateNumber, certNumber));

    if (!cert) {
      await bus.setJson(
        cacheKey,
        { certificateNumber: certNumber, status: 'NOT_FOUND' },
        10
      );
      res.json(sanitizePublicVerification(null, certNumber, false));
      return;
    }

    // Per SECURITY.md §15: Cache VALID for 60s, NOT_FOUND for 10s, NEVER cache CANCELLED
    if (cert.status === 'VALID') {
      await bus.setJson(
        cacheKey,
        {
          certificateNumber: cert.certificateNumber,
          courseName: cert.courseName,
          status: cert.status,
          issuedAt: cert.issuedAt.toISOString(),
        },
        60
      );
    }

    res.json(sanitizePublicVerification(cert, certNumber, false));
  });

  // List issued certificates (STATE_OFFICE, QUALITY_TEAM, DISTRICT_OFFICER, TRAINING_CENTRE scoped)
  app.get('/api/certificates', requireRole(), async (req: AuthedRequest, res) => {
    const actor = req.authUser!;
    let rows = await handle.db
      .select()
      .from(certificates)
      .orderBy(desc(certificates.issuedAt));

    if (actor.role === 'TRAINING_CENTRE') {
      rows = rows.filter((r) => r.centreName === actor.centreName);
    }

    const deliveries = await handle.db.select().from(whatsappDeliveries);
    const dMap = new Map(deliveries.map((d) => [d.certificateId, d]));

    res.json({
      certificates: rows.map((c) => {
        const d = dMap.get(c.id);
        return {
          ...c,
          issuedAt: c.issuedAt.toISOString(),
          cancelledAt: c.cancelledAt ? c.cancelledAt.toISOString() : null,
          whatsappStatus: d?.status ?? null,
          whatsappAttempts: d?.attempts ?? 0,
        };
      }),
    });
  });

  // Candidate download metadata (Page C-1)
  app.get('/api/certificates/:certNumber/metadata', async (req, res) => {
    const certNumber = String(req.params.certNumber).trim().toUpperCase();
    const token = typeof req.query.token === 'string' ? req.query.token : undefined;

    if (!isValidCertificateNumberFormat(certNumber)) {
      res.status(400).json({ status: 'INVALID', certificateNumber: certNumber, message: 'This link is invalid. Contact your training centre.' });
      return;
    }

    const [cert] = await handle.db
      .select()
      .from(certificates)
      .where(eq(certificates.certificateNumber, certNumber));

    if (!cert) {
      res.status(404).json({ status: 'NOT_FOUND', certificateNumber: certNumber, message: 'Certificate not found.' });
      return;
    }

    const tokenState = verifySignedDownloadToken(token, cert.certificateNumber, cert.candidateId);
    if (tokenState === 'INVALID') {
      res.status(403).json({ status: 'INVALID', certificateNumber: certNumber, message: 'This link is invalid. Contact your training centre.' });
      return;
    }
    if (tokenState === 'EXPIRED') {
      res.status(410).json({ status: 'EXPIRED', certificateNumber: certNumber, message: 'This link has expired. Contact your training centre.' });
      return;
    }
    if (cert.status === 'CANCELLED') {
      res.status(410).json({ status: 'CANCELLED', certificateNumber: certNumber, message: 'This certificate has been cancelled and is no longer valid.' });
      return;
    }

    res.json({
      status: 'READY',
      certificateNumber: cert.certificateNumber,
      candidateName: cert.candidateName,
      courseName: cert.courseName,
      issuedAt: cert.issuedAt.toISOString(),
    });
  });

  // Candidate PDF download (SECURITY.md §6: 410 Gone if CANCELLED, signed token or authorized owner/staff)
  app.get('/api/certificates/:certNumber/download', async (req, res) => {
    const certNumber = String(req.params.certNumber).trim().toUpperCase();
    if (!isValidCertificateNumberFormat(certNumber)) {
      res.status(400).json({ error: 'Invalid certificate number format.' });
      return;
    }

    const token = typeof req.query.token === 'string' ? req.query.token : undefined;
    const cookies = parseCookies(req.headers.cookie);
    const bearer = req.header('authorization')?.startsWith('Bearer ')
      ? req.header('authorization')!.slice(7).trim()
      : undefined;
    const authToken = bearer || cookies[AUTH_COOKIE_NAME];

    const [cert] = await handle.db
      .select()
      .from(certificates)
      .where(eq(certificates.certificateNumber, certNumber));

    if (!cert) {
      res.status(404).json({ error: 'Certificate not found.' });
      return;
    }

    if (cert.status === 'CANCELLED') {
      res.status(410).json({ error: 'This certificate has been cancelled and is no longer valid.' });
      return;
    }

    const tokenState = verifySignedDownloadToken(token, cert.certificateNumber, cert.candidateId);
    let authorized = tokenState === 'VALID';

    if (!authorized && authToken) {
      const claims = await verifyAuthToken(authToken, bus);
      if (claims) {
        const [u] = await handle.db.select().from(users).where(eq(users.id, claims.sub));
        if (
          u &&
          (u.role === 'STATE_OFFICE' ||
            u.role === 'QUALITY_TEAM' ||
            u.role === 'DISTRICT_OFFICER' ||
            (u.role === 'TRAINING_CENTRE' && u.centreName === cert.centreName))
        ) {
          authorized = true;
        }
      }
    }

    if (!authorized) {
      res.status(tokenState === 'EXPIRED' ? 410 : 403).json({
        error:
          tokenState === 'EXPIRED'
            ? 'This download link has expired. Contact your training centre.'
            : 'Valid candidate download link or programme authorization is required.',
      });
      return;
    }

    if (!fs.existsSync(cert.pdfPath)) {
      res.status(404).json({ error: 'Certificate PDF file not available.' });
      return;
    }

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename="${cert.certificateNumber}.pdf"`);
    fs.createReadStream(cert.pdfPath).pipe(res);
  });

  // WhatsApp Stand-in Deliveries Monitor (authenticated, centre-scoped for TRAINING_CENTRE)
  app.get('/api/whatsapp/deliveries', requireRole(), async (req: AuthedRequest, res) => {
    const actor = req.authUser!;
    const baseQuery = handle.db
      .select({
        id: whatsappDeliveries.id,
        certificateId: whatsappDeliveries.certificateId,
        certificateNumber: certificates.certificateNumber,
        batchId: whatsappDeliveries.batchId,
        batchCode: batches.batchCode,
        courseName: certificates.courseName,
        recipientPhone: whatsappDeliveries.recipientPhone,
        recipientName: whatsappDeliveries.recipientName,
        status: whatsappDeliveries.status,
        attempts: whatsappDeliveries.attempts,
        maxAttempts: whatsappDeliveries.maxAttempts,
        lastError: whatsappDeliveries.lastError,
        providerMessageId: whatsappDeliveries.providerMessageId,
        messageBody: whatsappDeliveries.messageBody,
        downloadToken: certificates.downloadToken,
        deliveredAt: whatsappDeliveries.deliveredAt,
        createdAt: whatsappDeliveries.createdAt,
        updatedAt: whatsappDeliveries.updatedAt,
      })
      .from(whatsappDeliveries)
      .innerJoin(certificates, eq(whatsappDeliveries.certificateId, certificates.id))
      .innerJoin(batches, eq(whatsappDeliveries.batchId, batches.id));

    const rows =
      actor.role === 'TRAINING_CENTRE'
        ? await baseQuery
            .where(eq(batches.centreId, actor.centreId!))
            .orderBy(desc(whatsappDeliveries.updatedAt))
            .limit(200)
        : await baseQuery.orderBy(desc(whatsappDeliveries.updatedAt)).limit(200);

    res.json({
      providerMode: whatsapp.getMode(),
      deliveries: rows.map((r) => ({
        ...r,
        deliveredAt: r.deliveredAt ? r.deliveredAt.toISOString() : null,
        createdAt: r.createdAt.toISOString(),
        updatedAt: r.updatedAt.toISOString(),
      })),
    });
  });

  app.post('/api/whatsapp/mode', requireRole('STATE_OFFICE'), (req: AuthedRequest, res) => {
    const parsed = whatsappModeSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(422).json({ error: 'Mode must be healthy, flaky, or outage.' });
      return;
    }
    whatsapp.setMode(parsed.data.mode as WhatsAppProviderMode);
    res.json({ providerMode: whatsapp.getMode() });
  });

  app.post('/api/whatsapp/retry-dlq', requireRole('STATE_OFFICE'), async (_req, res) => {
    const dlqRows = await handle.db
      .select()
      .from(whatsappDeliveries)
      .where(eq(whatsappDeliveries.status, 'FAILED'));

    for (const d of dlqRows) {
      await handle.db
        .update(whatsappDeliveries)
        .set({ status: 'RETRY_PENDING', lastError: null, updatedAt: new Date() })
        .where(eq(whatsappDeliveries.id, d.id));

      await handle.db
        .update(backgroundJobs)
        .set({
          status: 'PENDING',
          attempts: 0,
          runAfter: new Date(),
          lastError: null,
          updatedAt: new Date(),
        })
        .where(eq(backgroundJobs.idempotencyKey, `wa:deliver:${d.certificateId}`));
    }

    worker.triggerSoon();
    res.json({ requeued: dlqRows.length });
  });

  app.post('/api/sla/sweep', requireRole('STATE_OFFICE'), async (req: AuthedRequest, res) => {
    const parsed = slaSweepSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(422).json({ error: 'Invalid SLA sweep parameters.' });
      return;
    }
    if (parsed.data.simulateBreachBatchId) {
      await handle.db
        .update(batches)
        .set({
          slaDeadlineAt: new Date(Date.now() - 3600_000),
          slaBreached: false,
        })
        .where(eq(batches.id, parsed.data.simulateBreachBatchId));
    }

    const escalated = await worker.runSlaSweep();
    res.json({ escalated });
  });

  // Global error handler — never leak stack traces in production (SECURITY.md §4)
  app.use((err: unknown, req: AuthedRequest, res: Response, _next: NextFunction) => {
    logger.error({ requestId: req.requestId, err: String(err) }, 'Unhandled Express error');
    res.status(500).json({ error: 'Internal server error.' });
  });

  return app;
}
