CREATE SEQUENCE IF NOT EXISTS batch_code_seq START 106;

CREATE TABLE IF NOT EXISTS users (
  id text PRIMARY KEY,
  name text NOT NULL,
  role text NOT NULL,
  role_label text NOT NULL,
  district text NOT NULL,
  centre_id text,
  centre_name text,
  email text NOT NULL UNIQUE,
  password_hash text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS batches (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  batch_code text NOT NULL UNIQUE,
  batch_name text NOT NULL,
  centre_id text NOT NULL,
  centre_name text NOT NULL,
  district text NOT NULL,
  course_name text NOT NULL,
  course_code text NOT NULL,
  cohort_end_date text NOT NULL,
  status text NOT NULL,
  revision_round integer NOT NULL DEFAULT 1,
  version integer NOT NULL DEFAULT 1,
  candidate_count integer NOT NULL DEFAULT 0,
  requires_quality_review boolean NOT NULL DEFAULT false,
  stage_entered_at timestamptz NOT NULL DEFAULT now(),
  sla_deadline_at timestamptz NOT NULL,
  sla_breached boolean NOT NULL DEFAULT false,
  sla_escalated_at timestamptz,
  created_by text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS batch_candidates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  batch_id uuid NOT NULL REFERENCES batches(id) ON DELETE CASCADE,
  row_number integer NOT NULL,
  full_name text NOT NULL,
  phone text NOT NULL,
  dob text NOT NULL,
  course_name text NOT NULL,
  course_code text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_batch_candidate_phone
  ON batch_candidates(batch_id, phone);

CREATE TABLE IF NOT EXISTS batch_approvals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  batch_id uuid NOT NULL REFERENCES batches(id) ON DELETE CASCADE,
  revision_round integer NOT NULL,
  officer_id text NOT NULL,
  officer_name text NOT NULL,
  officer_role text NOT NULL,
  decision text NOT NULL,
  reason text,
  superseded boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_batch_round_officer
  ON batch_approvals(batch_id, revision_round, officer_id);

CREATE TABLE IF NOT EXISTS certificates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  certificate_number text NOT NULL UNIQUE,
  batch_id uuid NOT NULL REFERENCES batches(id) ON DELETE CASCADE,
  candidate_id uuid NOT NULL REFERENCES batch_candidates(id) ON DELETE CASCADE,
  candidate_name text NOT NULL,
  candidate_phone text NOT NULL,
  course_name text NOT NULL,
  course_code text NOT NULL,
  centre_name text NOT NULL,
  district text NOT NULL,
  status text NOT NULL DEFAULT 'VALID',
  pdf_path text NOT NULL,
  pdf_sha256 text NOT NULL,
  download_token text NOT NULL,
  issued_at timestamptz NOT NULL DEFAULT now(),
  cancelled_at timestamptz,
  cancelled_by text,
  cancelled_by_name text,
  cancellation_reason text
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_cert_batch_candidate
  ON certificates(batch_id, candidate_id);

CREATE TABLE IF NOT EXISTS whatsapp_deliveries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  certificate_id uuid NOT NULL REFERENCES certificates(id) ON DELETE CASCADE,
  batch_id uuid NOT NULL REFERENCES batches(id) ON DELETE CASCADE,
  recipient_phone text NOT NULL,
  recipient_name text NOT NULL,
  status text NOT NULL DEFAULT 'PENDING',
  attempts integer NOT NULL DEFAULT 0,
  max_attempts integer NOT NULL DEFAULT 3,
  last_error text,
  provider_message_id text,
  message_body text NOT NULL,
  next_retry_at timestamptz,
  delivered_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_wa_certificate
  ON whatsapp_deliveries(certificate_id);

CREATE TABLE IF NOT EXISTS audit_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id text NOT NULL DEFAULT 'system',
  batch_id uuid REFERENCES batches(id) ON DELETE SET NULL,
  certificate_id uuid REFERENCES certificates(id) ON DELETE SET NULL,
  actor_id text NOT NULL,
  actor_name text NOT NULL,
  actor_role text NOT NULL,
  action text NOT NULL,
  reason text,
  details jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_audit_events_batch ON audit_events(batch_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_events_cert ON audit_events(certificate_id, created_at DESC);

CREATE TABLE IF NOT EXISTS background_jobs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  type text NOT NULL,
  idempotency_key text NOT NULL UNIQUE,
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  status text NOT NULL DEFAULT 'PENDING',
  attempts integer NOT NULL DEFAULT 0,
  max_attempts integer NOT NULL DEFAULT 3,
  run_after timestamptz NOT NULL DEFAULT now(),
  last_error text,
  locked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_jobs_pending ON background_jobs(status, run_after);
