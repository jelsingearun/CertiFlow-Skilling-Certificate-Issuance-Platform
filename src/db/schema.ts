import {
  boolean,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';

export const users = pgTable('users', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  role: text('role').notNull(),
  roleLabel: text('role_label').notNull(),
  district: text('district').notNull(),
  centreId: text('centre_id'),
  centreName: text('centre_name'),
  email: text('email').notNull().unique(),
  passwordHash: text('password_hash').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export const batches = pgTable('batches', {
  id: uuid('id').defaultRandom().primaryKey(),
  batchCode: text('batch_code').notNull().unique(),
  batchName: text('batch_name').notNull(),
  centreId: text('centre_id').notNull(),
  centreName: text('centre_name').notNull(),
  district: text('district').notNull(),
  courseName: text('course_name').notNull(),
  courseCode: text('course_code').notNull(),
  cohortEndDate: text('cohort_end_date').notNull(),
  status: text('status').notNull(),
  revisionRound: integer('revision_round').notNull().default(1),
  version: integer('version').notNull().default(1),
  candidateCount: integer('candidate_count').notNull().default(0),
  requiresQualityReview: boolean('requires_quality_review').notNull().default(false),
  stageEnteredAt: timestamp('stage_entered_at', { withTimezone: true }).defaultNow().notNull(),
  slaDeadlineAt: timestamp('sla_deadline_at', { withTimezone: true }).notNull(),
  slaBreached: boolean('sla_breached').notNull().default(false),
  slaEscalatedAt: timestamp('sla_escalated_at', { withTimezone: true }),
  createdBy: text('created_by').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

export const batchCandidates = pgTable(
  'batch_candidates',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    batchId: uuid('batch_id')
      .notNull()
      .references(() => batches.id, { onDelete: 'cascade' }),
    rowNumber: integer('row_number').notNull(),
    fullName: text('full_name').notNull(),
    phone: text('phone').notNull(),
    dob: text('dob').notNull(),
    courseName: text('course_name').notNull(),
    courseCode: text('course_code').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [uniqueIndex('uq_batch_candidate_phone').on(table.batchId, table.phone)]
);

export const batchApprovals = pgTable(
  'batch_approvals',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    batchId: uuid('batch_id')
      .notNull()
      .references(() => batches.id, { onDelete: 'cascade' }),
    revisionRound: integer('revision_round').notNull(),
    officerId: text('officer_id').notNull(),
    officerName: text('officer_name').notNull(),
    officerRole: text('officer_role').notNull(),
    decision: text('decision').notNull(),
    reason: text('reason'),
    superseded: boolean('superseded').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('uq_batch_round_officer').on(table.batchId, table.revisionRound, table.officerId),
  ]
);

export const certificates = pgTable(
  'certificates',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    certificateNumber: text('certificate_number').notNull().unique(),
    batchId: uuid('batch_id')
      .notNull()
      .references(() => batches.id, { onDelete: 'cascade' }),
    candidateId: uuid('candidate_id')
      .notNull()
      .references(() => batchCandidates.id, { onDelete: 'cascade' }),
    candidateName: text('candidate_name').notNull(),
    candidatePhone: text('candidate_phone').notNull(),
    courseName: text('course_name').notNull(),
    courseCode: text('course_code').notNull(),
    centreName: text('centre_name').notNull(),
    district: text('district').notNull(),
    status: text('status').notNull().default('VALID'),
    pdfPath: text('pdf_path').notNull(),
    pdfSha256: text('pdf_sha256').notNull(),
    downloadToken: text('download_token').notNull(),
    issuedAt: timestamp('issued_at', { withTimezone: true }).defaultNow().notNull(),
    cancelledAt: timestamp('cancelled_at', { withTimezone: true }),
    cancelledBy: text('cancelled_by'),
    cancelledByName: text('cancelled_by_name'),
    cancellationReason: text('cancellation_reason'),
  },
  (table) => [uniqueIndex('uq_cert_batch_candidate').on(table.batchId, table.candidateId)]
);

export const whatsappDeliveries = pgTable(
  'whatsapp_deliveries',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    certificateId: uuid('certificate_id')
      .notNull()
      .references(() => certificates.id, { onDelete: 'cascade' }),
    batchId: uuid('batch_id')
      .notNull()
      .references(() => batches.id, { onDelete: 'cascade' }),
    recipientPhone: text('recipient_phone').notNull(),
    recipientName: text('recipient_name').notNull(),
    status: text('status').notNull().default('PENDING'),
    attempts: integer('attempts').notNull().default(0),
    maxAttempts: integer('max_attempts').notNull().default(3),
    lastError: text('last_error'),
    providerMessageId: text('provider_message_id'),
    messageBody: text('message_body').notNull(),
    nextRetryAt: timestamp('next_retry_at', { withTimezone: true }),
    deliveredAt: timestamp('delivered_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [uniqueIndex('uq_wa_certificate').on(table.certificateId)]
);

export const auditEvents = pgTable('audit_events', {
  id: uuid('id').defaultRandom().primaryKey(),
  requestId: text('request_id').notNull().default('system'),
  batchId: uuid('batch_id').references(() => batches.id, { onDelete: 'set null' }),
  certificateId: uuid('certificate_id').references(() => certificates.id, { onDelete: 'set null' }),
  actorId: text('actor_id').notNull(),
  actorName: text('actor_name').notNull(),
  actorRole: text('actor_role').notNull(),
  action: text('action').notNull(),
  reason: text('reason'),
  details: jsonb('details').$type<Record<string, unknown>>().notNull().default({}),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export const backgroundJobs = pgTable('background_jobs', {
  id: uuid('id').defaultRandom().primaryKey(),
  type: text('type').notNull(),
  idempotencyKey: text('idempotency_key').notNull().unique(),
  payload: jsonb('payload').$type<Record<string, unknown>>().notNull().default({}),
  status: text('status').notNull().default('PENDING'),
  attempts: integer('attempts').notNull().default(0),
  maxAttempts: integer('max_attempts').notNull().default(3),
  runAfter: timestamp('run_after', { withTimezone: true }).defaultNow().notNull(),
  lastError: text('last_error'),
  lockedAt: timestamp('locked_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});
