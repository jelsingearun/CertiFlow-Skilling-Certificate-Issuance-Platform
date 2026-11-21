# CertiFlow — Security Rules & Checkpoints

**Project:** CertiFlow – Skilling Certificate Issuance Platform
**Author role:** Top-Level Security Expert (Web · Database · Infrastructure · Networking)
**Version:** 1.0
**Applies to:** Every line of code, every config file, every migration, every Dockerfile

> [!CAUTION]
> This document is **mandatory**. Every rule here must be checked before a feature is merged. If a rule cannot be met, it must be documented as a known risk with a mitigation plan — never silently skipped.

---

## Table of Contents

1. [Identity & Authentication](#1-identity--authentication)
2. [Authorisation & Role Enforcement](#2-authorisation--role-enforcement)
3. [Input Validation & Injection Prevention](#3-input-validation--injection-prevention)
4. [API Security](#4-api-security)
5. [File Upload Security](#5-file-upload-security)
6. [Certificate & PDF Security](#6-certificate--pdf-security)
7. [Database Security](#7-database-security)
8. [Queue & Worker Security](#8-queue--worker-security)
9. [WebSocket & Real-Time Security](#9-websocket--real-time-security)
10. [Secrets & Environment Variables](#10-secrets--environment-variables)
11. [Container & Docker Security](#11-container--docker-security)
12. [Network & Infrastructure Security](#12-network--infrastructure-security)
13. [Dependency Security](#13-dependency-security)
14. [Logging, Audit & Observability](#14-logging-audit--observability)
15. [Public Verification Endpoint](#15-public-verification-endpoint)
16. [WhatsApp Delivery Security](#16-whatsapp-delivery-security)
17. [Frontend Security](#17-frontend-security)
18. [Pre-Merge Security Checklist](#18-pre-merge-security-checklist)

---

## 1. Identity & Authentication

### Rules

- **JWT is the only identity source.** Never trust `userId`, `role`, or any identity field passed in the request body, query string, or header by the client. The decoded JWT is authoritative.
- **Sign JWTs with a strong secret.** Minimum 256-bit random secret (`openssl rand -hex 32`). Never use `"secret"`, `"password"`, or any dictionary word.
- **Set short JWT expiry.** Access tokens: ≤ 15 minutes. Refresh tokens (if used): ≤ 7 days, stored in an `HttpOnly`, `Secure`, `SameSite=Strict` cookie — never in `localStorage`.
- **Verify algorithm explicitly.** Pin the expected algorithm (`HS256` or `RS256`) in `jwt.verify()`. Never allow `alg: none`.
- **Demo account passwords** must be hashed with `bcrypt` (cost factor ≥ 12) even in seed data. Never store plaintext passwords.
- **Failed login attempts** must be rate-limited: ≤ 5 attempts per 10 minutes per IP, then temporary lock.
- **Logout** must invalidate the token server-side (blocklist in Redis with TTL = remaining token lifetime).

### Code Checkpoints

```
□ jwt.verify(token, secret, { algorithms: ['HS256'] }) — algorithm pinned
□ No identity data read from req.body or req.query for auth decisions
□ Passwords hashed with bcrypt, saltRounds >= 12
□ JWT secret loaded from process.env — not hardcoded
□ Token expiry set: expiresIn: '15m'
□ HttpOnly + Secure + SameSite=Strict on any auth cookie
□ Rate limiter middleware on /auth/login
```

---

## 2. Authorisation & Role Enforcement

### Rules

- **Every mutating endpoint** must check the caller's role before doing any work. The check happens in middleware — not inside the handler.
- **Role hierarchy is flat and explicit.** There are exactly 4 internal roles: `TRAINING_CENTRE`, `DISTRICT_OFFICER`, `QUALITY_TEAM`, `STATE_OFFICE`. No wildcard roles.
- **A user cannot act as another user.** If a request includes an `actorId` or `officerId` field, it must be ignored — replace it with `req.user.id` from the JWT.
- **Object-level authorisation (IDOR prevention).** Before reading or writing any resource, verify the authenticated user owns or has permission on that specific resource — not just their role.
  - Example: Anika can only view/edit her own batches, not other centres' batches.
  - Example: A district officer can only review batches in their assigned district.
- **Rejected states are terminal.** No endpoint may move a `REJECTED` batch back into the approval flow without an explicit `STATE_OFFICE` override with a recorded reason.
- **Public endpoints** (`/verify/:certNumber`) must have zero role checks — but also zero access to anything requiring authentication.

### Code Checkpoints

```
□ requireRole('DISTRICT_OFFICER') middleware on every district approval route
□ requireRole('STATE_OFFICE') middleware on cancel certificate, state approve
□ requireRole('TRAINING_CENTRE') middleware on batch create, upload, submit, resubmit
□ requireRole('QUALITY_TEAM') middleware on quality review routes
□ Every DB query that fetches a batch includes WHERE centreId = req.user.id (or equivalent)
□ No req.body.userId used for access decisions anywhere in the codebase
□ grep -r "req.body.userId\|req.body.role\|req.query.userId" src/ → zero results
```

---

## 3. Input Validation & Injection Prevention

### Rules

- **Validate at every trust boundary.** Trust boundaries are: HTTP request body, query params, headers, uploaded files, queue job payloads, and environment variables read at runtime.
- **Use a schema validator** (`zod` or `joi`) on every request body. Reject unknown fields (`stripUnknown` / `.strict()`). Never let raw `req.body` reach the database layer.
- **Parameterised queries only.** Prisma's query builder is parameterised by default — never use `$queryRawUnsafe` or string interpolation in raw SQL.
- **Spreadsheet parsing.** Parse only expected columns. Discard unexpected columns silently. Validate each cell type strictly (string, date, phone number format). Maximum file size: 5 MB. Maximum rows: 500.
- **Certificate number lookup.** The public `/verify/:certNumber` endpoint must validate the format of `certNumber` before querying (regex: alphanumeric, fixed length). An oversized or malformed input must return 400 — not hit the database.
- **No `eval`, `new Function`, or dynamic `require`** anywhere in the codebase.
- **Prototype pollution prevention.** Use `Object.create(null)` for key-value maps built from user input. Never merge user-supplied objects into application objects with `Object.assign` or spread without schema validation first.

### Code Checkpoints

```
□ Every POST/PUT/PATCH route has a zod/joi schema middleware
□ Unknown fields stripped before data reaches the service layer
□ No $queryRawUnsafe in the codebase: grep -r "queryRawUnsafe" src/ → zero results
□ File upload: size limit enforced at multer/middleware level, not just in handler
□ certNumber route param validated with regex before DB query
□ No eval / new Function: grep -r "eval(" src/ → zero results
```

---

## 4. API Security

### Rules

- **HTTPS only in production.** All HTTP traffic must redirect to HTTPS. Set `Strict-Transport-Security: max-age=31536000; includeSubDomains`.
- **CORS.** Whitelist only known origins. Never use `origin: '*'` on authenticated endpoints. Set `credentials: true` only on the exact frontend origin.
- **Rate limiting.** Apply at three levels:
  - Global: 200 req/min per IP (nginx or express-rate-limit)
  - Auth endpoints: 5 req/10 min per IP
  - Public verification: 60 req/min per IP (high-volume but unauthenticated)
- **HTTP security headers** (use `helmet`):
  - `Content-Security-Policy`
  - `X-Content-Type-Options: nosniff`
  - `X-Frame-Options: DENY`
  - `Referrer-Policy: no-referrer`
  - `Permissions-Policy: geolocation=(), microphone=()`
- **Request size limit.** Set `express.json({ limit: '100kb' })`. File uploads handled by multer with its own limit.
- **Idempotency keys** on certificate generation and WhatsApp delivery endpoints — prevents duplicate processing from client retries.
- **No stack traces in production responses.** Errors must return a sanitised message. Log the stack internally.

### Code Checkpoints

```
□ app.use(helmet()) in Express setup
□ cors({ origin: process.env.FRONTEND_URL, credentials: true })
□ express.json({ limit: '100kb' })
□ express-rate-limit on global, /auth, and /verify routes
□ No error.stack in JSON responses when NODE_ENV=production
□ HTTPS redirect enforced at nginx/load balancer level
```

---

## 5. File Upload Security

### Rules

- **Validate MIME type server-side** using magic bytes (`file-type` library), not the `Content-Type` header sent by the client — which can be spoofed.
- **Allowed types:** `.xlsx`, `.csv` only.
- **Rename uploaded files** immediately on receipt. Never use the client-supplied filename. Generate a UUID filename.
- **Store uploads outside the web root.** Never serve raw uploaded files from a public static path.
- **Scan for malicious content.** For a hackathon: validate the file parses cleanly as a spreadsheet (the parsing itself will reject non-spreadsheet content). In production: integrate ClamAV.
- **Delete the file** after successful or failed processing. Do not accumulate uploaded files on disk.
- **Temporary directory** for uploads, not the application directory. Use `os.tmpdir()`.

### Code Checkpoints

```
□ multer({ limits: { fileSize: 5 * 1024 * 1024 } }) — 5 MB hard limit
□ file-type or mime validation after upload, before processing
□ Uploaded file renamed to UUID immediately
□ Upload path is NOT served by any static middleware
□ File deleted in finally block after import attempt (success or failure)
□ Client filename never used in any file operation
```

---

## 6. Certificate & PDF Security

### Rules

- **Certificate PDFs are private documents.** A candidate may download only their own certificate. A signed, time-limited URL (or a JWT-scoped download token) is required — not a public static path.
- **Certificate numbers** must be generated using a cryptographically unpredictable method. Use UUID v4 or a database sequence combined with a checksum — not a sequential integer.
- **Unique constraint at the database level.** The `certNumber` column must have a `UNIQUE` index. The application-layer uniqueness check is defence-in-depth, not the primary guard.
- **Idempotent generation.** The job that generates certificates must check for an existing certificate with `SELECT ... FOR UPDATE` before inserting. If one exists, skip generation and log a warning.
- **Cancelled certificates** must never be served for download. Check `status = 'VALID'` before generating a download link.

### Code Checkpoints

```
□ certNumber column: @unique in Prisma schema + DB UNIQUE INDEX in migration
□ Certificate download route: checks req.user.id === certificate.candidateId
□ Cancelled certificates return 410 Gone on download attempt
□ Certificate generation worker: SELECT FOR UPDATE before INSERT
□ Download URLs are signed and time-limited (not permanent public S3 links)
```

---

## 7. Database Security

### Rules

- **Principle of least privilege.** The application DB user must have only `SELECT`, `INSERT`, `UPDATE`, `DELETE` on application tables. No `DROP`, `CREATE`, `TRUNCATE`, `GRANT` permissions.
- **A separate migration user** runs `prisma migrate deploy`. The app user cannot run migrations.
- **Never connect as `postgres` superuser** from the application.
- **Encrypt at rest.** PostgreSQL data directory must be on an encrypted volume (LUKS on Linux, encrypted EBS on AWS) in production.
- **Encrypt in transit.** The connection string must include `sslmode=require` in production.
- **No credentials in connection strings committed to version control.** Use environment variables only. `.env` is in `.gitignore`.
- **Row-level security (RLS)** consideration: for the hackathon, enforce ownership in the query layer. In production, add PostgreSQL RLS as defence-in-depth.
- **Backups.** In production: automated daily snapshots with 30-day retention. Point-in-time recovery enabled.
- **`SELECT FOR UPDATE`** on batch status transitions to prevent race conditions (AC-02).
- **Database migrations** must be reviewed: never `DROP COLUMN` without a two-phase migration (add new → migrate data → drop old).

### Code Checkpoints

```
□ DATABASE_URL in .env, not in source code
□ DB user has no DDL permissions
□ prisma/schema.prisma: certNumber @unique
□ All batch status transitions wrapped in prisma.$transaction()
□ All approval-count checks use SELECT FOR UPDATE (raw SQL or serializable transaction)
□ No hardcoded credentials in any migration file
□ sslmode=require in production DATABASE_URL
```

---

## 8. Queue & Worker Security

### Rules

- **BullMQ Redis connection** must be authenticated (`requirepass` in Redis config). The connection string must include the password via environment variable.
- **Job payloads must not contain sensitive data.** A certificate generation job carries only `batchId` and `candidateId` — not personal data, tokens, or passwords. The worker fetches data from the DB itself.
- **Validate job payloads** in the worker before processing. A malformed payload must be moved to the dead-letter queue, not crash the worker.
- **Idempotency is mandatory.** Every worker must be safe to run twice on the same job without double-processing. Use a database `SELECT FOR UPDATE` or an idempotency key stored in Redis.
- **Worker crash isolation.** A worker crash must not corrupt database state. All DB writes in a worker are wrapped in transactions. On crash, the job returns to the queue (BullMQ handles this automatically with `lockDuration`).
- **Dead-letter queue (DLQ).** Failed jobs after `maxAttempts` retries go to a DLQ, not silently dropped. Alert on DLQ depth > 0.
- **Never process a job that belongs to a different environment.** Prefix queue names with the environment: `certiflow:prod:cert-generation`, `certiflow:dev:cert-generation`.

### Code Checkpoints

```
□ Redis REDIS_URL includes password from env var
□ Job payloads: only IDs, no PII or tokens
□ Worker: zod/joi validation of job.data before processing
□ Worker: SELECT FOR UPDATE before any INSERT to prevent duplicate certs
□ BullMQ: attempts: 3, backoff: { type: 'exponential', delay: 5000 }
□ Dead-letter queue configured: removeOnFail: false
□ Queue names prefixed with environment
```

---

## 9. WebSocket & Real-Time Security

### Rules

- **Authenticate WebSocket connections.** On `connection` event, verify the JWT from the handshake auth token. Disconnect unauthenticated sockets immediately.
- **Namespace by role.** Training centres, officers, state office, and quality team join separate Socket.io namespaces or rooms. A district officer must never receive events scoped to the state office.
- **Never broadcast sensitive data** in WebSocket events. Emit only the batch ID and new status — the client fetches the full detail via an authenticated REST call.
- **Validate all messages received from the client** over WebSocket. Never trust any event data for mutations — WebSocket events are for real-time notifications only, not for triggering state changes.
- **Rate limit** WebSocket connections per IP. Reject connections from IPs exceeding the limit.

### Code Checkpoints

```
□ io.use(authMiddleware) — JWT checked on every new socket connection
□ socket.join(`user:${userId}`) — events scoped to individual users or roles
□ Emitted events contain: { batchId, status } only — no PII
□ No socket.on() handler triggers a database write
□ Connection rate limiting via io.engine.use() or nginx upstream
```

---

## 10. Secrets & Environment Variables

### Rules

- **Never commit secrets.** `.env`, `.env.local`, `.env.production` are in `.gitignore`. Run `git secrets` or `truffleHog` as a pre-commit hook.
- **`.env.example`** contains only placeholder values (`your-secret-here`), never real values.
- **All secrets loaded from `process.env`** at startup. The application fails to start if a required secret is missing (use a startup validation function).
- **Secrets in Docker Compose (local dev).** Use environment variable substitution from `.env` — never hardcode values in `docker-compose.yml`.
- **Secrets in production.** Use a secrets manager (AWS Secrets Manager, GCP Secret Manager, HashiCorp Vault). Never pass secrets as plain environment variables in a production Kubernetes manifest.
- **JWT secret rotation plan.** Document how to rotate the JWT secret without invalidating all active sessions (dual-key validation window).
- **Minimum secret lengths:**
  - JWT secret: 64 hex characters (256 bits)
  - Redis password: 32 characters
  - Database password: 20 characters, mixed case + symbols

### Code Checkpoints

```
□ .gitignore includes: .env, .env.*, *.pem, *.key, secrets/
□ src/config.ts validates all required env vars at startup; throws if missing
□ docker-compose.yml uses ${VAR} syntax — no inline secrets
□ grep -r "password\|secret\|token" src/ — review every match for hardcoding
□ .env.example committed with placeholder values only
□ git log --all --full-history -- "**/.env" → no .env in git history
```

---

## 11. Container & Docker Security

### Rules

- **Non-root user inside every container.** Add `USER node` (or a custom non-root user) in every Dockerfile. Never run application processes as `root`.
- **Minimal base images.** Use `node:20-alpine` over `node:20`. Fewer packages = smaller attack surface.
- **Multi-stage builds.** Build stage installs dev dependencies and compiles TypeScript. Production stage copies only the compiled output and production `node_modules`.
- **No secrets in Dockerfile or image layers.** Never `COPY .env` into an image. Never use `ARG` for secrets (they appear in image history).
- **Read-only filesystem** where possible. Mount only the directories the container needs to write to.
- **Pin image versions.** Use `node:20.11.0-alpine3.19` not `node:alpine` — unpinned tags can change silently.
- **Scan images for vulnerabilities.** Run `docker scout cves` or `trivy image` as part of CI. Block images with critical CVEs.
- **Limit container capabilities.** In `docker-compose.yml`: `cap_drop: [ALL]`, add back only what is needed.
- **Health checks.** Every service in `docker-compose.yml` must have a `HEALTHCHECK`.
- **Resource limits.** Set `mem_limit` and `cpus` per service to prevent a runaway container from starving others.

### Code Checkpoints (Dockerfile per service)

```
□ FROM node:20-alpine (pinned minor version)
□ Multi-stage build: builder + production stages
□ RUN addgroup -S certiflow && adduser -S certiflow -G certiflow
□ USER certiflow (before ENTRYPOINT)
□ No COPY .env or ARG SECRET in any Dockerfile
□ HEALTHCHECK CMD curl -f http://localhost:PORT/health || exit 1
□ docker-compose.yml: mem_limit, cpus, cap_drop: [ALL]
□ trivy image certiflow-backend → 0 critical CVEs before submission
```

---

## 12. Network & Infrastructure Security

### Rules

- **Internal services are not exposed to the host.** Only the frontend (port 80/443) and the backend API (if accessed directly) are exposed. PostgreSQL, Redis, and BullMQ must have no public port bindings.
- **Docker network isolation.** Each service communicates over a named Docker network. Redis and PostgreSQL are on a `backend` network not shared with the frontend.
- **Firewall rules (production).** Inbound: 80, 443 only. All other ports blocked at the host/cloud firewall level.
- **PostgreSQL.** Must not be exposed on port 5432 to any public IP. Access only from the backend network.
- **Redis.** Must not be exposed on port 6379 to any public IP. `requirepass` must be set. `bind 127.0.0.1` or the internal Docker network interface only.
- **TLS everywhere in production.** Backend ↔ DB, Backend ↔ Redis, Backend ↔ WhatsApp provider — all over TLS.
- **DDoS protection.** In production: put a CDN (Cloudflare) in front of the public verification endpoint. It is the only unauthenticated endpoint and the most DDoS-attractive.
- **SSH.** Disable password auth. Key-based auth only. Disable root login (`PermitRootLogin no`).

### Code Checkpoints (docker-compose.yml)

```
□ postgres: ports block absent (or 127.0.0.1:5432:5432 for local dev only)
□ redis: ports block absent (or 127.0.0.1:6379:6379 for local dev only)
□ networks: backend (db + redis + worker + api), frontend (api + react)
□ No service uses network_mode: host
□ Redis: command: redis-server --requirepass ${REDIS_PASSWORD}
□ whatsapp-stub: internal: true (not reachable from outside Docker network)
```

---

## 13. Dependency Security

### Rules

- **Audit dependencies before adding them.** Check npm audit, Snyk, or OSV for known CVEs before `npm install <package>`.
- **Lock file committed.** `package-lock.json` or `yarn.lock` must be committed and up to date. `npm ci` used in Dockerfiles, not `npm install`.
- **No unnecessary dependencies.** A package used for ≤ 5 lines of code should be replaced with the standard library equivalent.
- **Pin major versions** in `package.json` for security-sensitive packages (e.g., `"jsonwebtoken": "9.0.2"` not `"^9"`).
- **Run `npm audit --audit-level=high`** before submission. Zero high or critical vulnerabilities.
- **Review transitive dependencies** for packages that touch auth, crypto, or file parsing.

### Code Checkpoints

```
□ npm audit --audit-level=high → 0 high/critical findings
□ package-lock.json committed
□ Dockerfile uses: RUN npm ci --only=production
□ No package where the stdlib does the same job
□ jsonwebtoken, bcrypt, multer, zod pinned to exact versions
```

---

## 14. Logging, Audit & Observability

### Rules

- **Never log PII.** Phone numbers, candidate names, national IDs must never appear in application logs. Log IDs (batchId, candidateId, certId) only.
- **Never log credentials.** Passwords, JWT tokens, API keys must never be logged. Sanitise request logging middleware to redact the `Authorization` header and body fields named `password`, `token`, `secret`.
- **Structured logging.** Use a structured logger (`pino` or `winston`) that outputs JSON. Never `console.log` in production code.
- **Audit log is append-only.** The `AuditLog` table must have no `UPDATE` or `DELETE` permissions for the application user. Rows are inserted only.
- **Log levels in production:** `INFO` for important events, `WARN` for recoverable issues, `ERROR` for failures. `DEBUG` disabled in production.
- **Correlate logs.** Add a `requestId` (UUID) to every incoming request and pass it through to service calls, queue jobs, and log lines. This enables end-to-end trace of any batch or certificate.
- **Sensitive operations** that must always produce an audit log entry:
  - Batch submitted, returned, rejected, resubmitted
  - Each district officer approval
  - Quality clearance
  - State approval
  - Certificate generated
  - WhatsApp delivery attempted (each attempt)
  - Certificate cancelled
  - Escalation triggered

### Code Checkpoints

```
□ pino/winston configured: JSON output, level from env var
□ No console.log in src/ (grep -r "console\.log" src/ → review every match)
□ Request logger middleware redacts Authorization header and password fields
□ AuditLog: application DB user has INSERT only on this table (no UPDATE/DELETE)
□ Every service function accepts and passes requestId
□ All 10 audit events listed above produce an AuditLog INSERT
□ No PII in any log line: grep -r "phone\|name\|dob" src/ → review for log calls
```

---

## 15. Public Verification Endpoint

### Rules — highest scrutiny, unauthenticated and internet-facing

- **Read-only.** The endpoint performs a single SELECT. It must touch no other table, trigger no jobs, and write nothing.
- **Minimal response.** Return only: certificate status (VALID / CANCELLED / NOT_FOUND), course name, issuing date. Never return: candidate phone, address, national ID, internal batch IDs, officer names, approval history.
- **Input validation.** `certNumber` must match a strict regex (`^[A-Z0-9]{8,20}$` or similar). Reject anything outside the pattern with 400 before touching the database.
- **Cache valid results.** Cache `VALID` lookups in Redis for 60 seconds. Cache `NOT_FOUND` for 10 seconds. `CANCELLED` must never be cached (must always be fresh).
- **Rate limit aggressively.** 60 requests/minute per IP. Burst of 10. Respond with 429 and a `Retry-After` header.
- **No authentication required.** No `Authorization` header, no session, no cookie.
- **HTTPS only.** Even though there is no auth, certificate verification over HTTP leaks which certificates employers are checking.

### Code Checkpoints

```
□ GET /verify/:certNumber — no auth middleware, no mutation
□ certNumber validated with regex before DB query
□ Response contains: { status, courseName, issuedAt } — nothing else
□ CANCELLED status: no cache, real-time DB read
□ Redis cache: VALID → 60s TTL, NOT_FOUND → 10s TTL
□ Rate limiter: 60 req/min per IP on this route
□ Response headers: Cache-Control: no-store (browser must not cache)
```

---

## 16. WhatsApp Delivery Security

### Rules

- **The stub URL is an internal service.** Never expose the WhatsApp stub on a public port. Backend reaches it via Docker internal network only.
- **Delivery payloads contain only the minimum.** Send: phone number, certificate download URL. Never send: the PDF bytes inline, passwords, or JWT tokens.
- **Signed, time-limited download URLs.** The URL sent over WhatsApp must expire (e.g., 7 days). After expiry, the candidate authenticates to get a fresh link.
- **Retry is idempotent.** Use a delivery-attempt record keyed on `(certificateId, attemptNumber)`. A retry creates a new attempt record — it never re-runs certificate generation.
- **Delivery status is recorded.** Every attempt — success, failure, timeout — produces a `WhatsAppDelivery` row. This is the audit trail for delivery.
- **Phone number validation.** Validate E.164 format (`+91XXXXXXXXXX`) before attempting delivery. Reject invalid numbers at import time, not at delivery time.

### Code Checkpoints

```
□ WHATSAPP_STUB_URL is an internal Docker hostname, not localhost or public IP
□ WhatsApp delivery payload: { to: phone, certificateUrl: signedUrl } only
□ signedUrl has expiry: 7 days
□ WhatsApp worker: checks existing WhatsAppDelivery record before attempting
□ Every attempt logs a WhatsAppDelivery row (status + response)
□ Phone number E.164 validation in spreadsheet import validator
```

---

## 17. Frontend Security

### Rules

- **Content Security Policy (CSP).** Set a strict CSP header from the backend. Disallow `unsafe-inline` scripts. Use nonces for any inline scripts.
- **Never store tokens in `localStorage`.** Use `HttpOnly` cookies or in-memory state only.
- **Sanitise any user-supplied content** before rendering. Even officer return reasons or rejection reasons must be rendered as text, not HTML (`textContent`, not `innerHTML`).
- **React is safe by default** (JSX escapes output). Never use `dangerouslySetInnerHTML` with user data.
- **Environment variables exposed to Vite** (`VITE_*`) must contain no secrets — they are bundled into the client JS and visible to anyone.
- **Subresource Integrity (SRI)** for any CDN-hosted assets.
- **No sensitive data in URL query params.** Batch IDs are fine. JWT tokens, certificate numbers being actioned — never in the URL.

### Code Checkpoints

```
□ No localStorage.setItem('token', ...) anywhere in frontend code
□ No dangerouslySetInnerHTML with user data
□ VITE_* env vars: only public API URLs, no secrets
□ All user-supplied strings rendered via {variable} JSX (not innerHTML)
□ CSP header set by backend: script-src 'self'; object-src 'none'
□ No sensitive data in URL params: grep -r "token\|password\|secret" src/frontend → review
```

---

## 18. Pre-Merge Security Checklist

> Run this checklist on every feature branch before merging to main.

### Authentication & Authorisation
- [ ] Every new route has a `requireRole(...)` middleware (or is explicitly marked public with justification)
- [ ] No identity fields accepted from `req.body` / `req.query`
- [ ] Object-level ownership check on every resource fetch or mutation

### Input & Output
- [ ] New request body has a zod/joi schema and middleware
- [ ] No new use of `$queryRawUnsafe` or string-interpolated SQL
- [ ] New response does not include fields beyond what the client needs
- [ ] No PII in log lines added in this change

### Secrets & Config
- [ ] No new hardcoded secrets, passwords, or tokens
- [ ] New environment variables documented in `.env.example` with placeholder values
- [ ] `npm audit --audit-level=high` passes after any new dependency

### Data Integrity
- [ ] New batch status transitions are wrapped in a database transaction
- [ ] New worker logic is idempotent (safe to run twice)
- [ ] New certificate-touching code checks for existing certificate before inserting

### Containers & Infrastructure
- [ ] No new public port bindings for internal services
- [ ] No secrets in Dockerfile or docker-compose.yml

### Audit
- [ ] New important actions produce an `AuditLog` INSERT
- [ ] No `UPDATE` or `DELETE` on `AuditLog`

### Final commands before merge
```bash
npm audit --audit-level=high          # zero high/critical
grep -r "console\.log" src/           # review every hit
grep -r "queryRawUnsafe" src/         # must be zero
grep -r "dangerouslySetInnerHTML" src/ # must be zero
grep -rE "(password|secret|token)\s*=" src/ # review every hit for hardcoding
docker scout cves certiflow-backend   # zero critical CVEs
```

---

## Threat Model Summary (CertiFlow-Specific)

| Threat | Attack Vector | Mitigation |
|---|---|---|
| Fake certificate fraud | Employer checks forged cert number | Cryptographic cert numbers, real-time DB lookup, CANCELLED status always fresh |
| Privilege escalation | Officer acts as state office | Role checked in JWT, enforced in middleware, never trusted from request body |
| Duplicate certificate issuance | Worker restarts during cert generation | SELECT FOR UPDATE + UNIQUE constraint on certNumber |
| Certificate data leak | Employer sees other candidates' details | /verify returns minimal fields only; download requires ownership check |
| Spreadsheet injection | Malicious formula in .xlsx cell | Parse only expected columns as typed values, never execute cell content |
| Race condition double-approval | Two officers approve simultaneously | Serialisable transaction or SELECT FOR UPDATE on batch status |
| JWT tampering | User changes role claim | Algorithm pinned in verify(), secret not exposed |
| Redis queue poisoning | Malformed job crashes worker | zod validation of job payload before processing |
| DDoS on /verify | Burst of verification requests | Rate limit 60/min + Redis cache for VALID results |
| Secret leakage via git | .env committed | .gitignore + git secrets pre-commit hook |
| Container escape | App runs as root | Non-root USER in every Dockerfile |
| Insider data access | DB user has DROP rights | Least-privilege DB user, no DDL permissions |

---

*This document is part of the CertiFlow project. Update it whenever a new attack surface is introduced.*
*Source of truth for security: this file. Conflicts with other documents: this file wins.*
