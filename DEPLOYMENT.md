# CertiFlow Production Deployment Plan

Target Scale:
- **100,000 registered users**, **~10,000 daily active users (DAU)**
- **Peak Results Day**: **~500 batches approved in 1 hour** (~30,000 PDFs generated + ~30,000 WhatsApp messages delivered)
- **Public Verification**: Thousands of employer lookups per day arriving in sharp bursts

---

## 1. Architecture Diagram

```
                     +---------------------------+
                     |  Cloudflare CDN / WAF     |
                     |  (TLS, Rate Limiting)     |
                     +-------------+-------------+
                                   |
                                   v
                     +---------------------------+
                     |  Application Load Balancer|
                     +-------------+-------------+
                                   |
            +----------------------+----------------------+
            |                                             |
            v                                             v
+-----------------------+                     +-----------------------+
|  API / SSE Pods (x3+) |                     |  Static SPA Assets    |
|  Node.js + Express    |                     |  (Object Storage/CDN) |
+-----+-----------+-----+                     +-----------------------+
      |           |
      |           +-----------------------------+
      |                                         |
      v                                         v
+-----------------------+             +-----------------------+
|  Redis Cluster        |             |  PostgreSQL 16 Primary|
|  - Verify Cache (TTL) |             |  + Read Replica       |
|  - Pub/Sub (SSE)      |             |  (Outbox, Batches,    |
|  - BullMQ / Streams   |             |   Audit, Certificates)|
+-----------+-----------+             +-----------+-----------+
            |                                     ^
            |                                     |
            v                                     |
+-----------------------+                         |
|  Worker Pool (x4–x20) |-------------------------+
|  - PDFKit + QR Gen    |
|  - WhatsApp Dispatch  |----> [ Private S3 / GCS Bucket ] (Encrypted PDFs)
|  - SLA Cron Sweep     |----> [ WhatsApp Business BSP API ]
+-----------------------+
```

**Event Flow on Peak Approval:**
1. State Officer clicks **Final Approve** -> API Pod commits batch status `APPROVED` + inserts `BATCH_APPROVED` outbox job in PostgreSQL + pushes job ID to Redis queue -> responds in `< 40ms`.
2. Autoscaled **PDF/Issuance Workers** pull `BATCH_APPROVED`, generate 60 PDFs per batch in parallel streams, upload encrypted PDFs to Private Object Storage (S3/GCS), insert idempotent `certificates` rows, and enqueue `WHATSAPP_DELIVER` jobs.
3. **WhatsApp Dispatcher Workers** consume `WHATSAPP_DELIVER` with token-bucket rate limiting matching the BSP quota (e.g., 80–250 msgs/sec), retrying transient `429/504/503` errors with exponential backoff + jitter and routing exhausted jobs to a DLQ.
4. Workers publish progress over **Redis Pub/Sub**, which all API Pods fan out to connected browsers over **SSE** without page reloads.

---

## 2. Hosting Choices & Rationale

| Component | Hosting Choice | Why |
| :--- | :--- | :--- |
| **API / SSE Servers** | Cloud Run / AWS ECS Fargate (2–6 vCPU tasks behind ALB) | Stateless containers scale horizontally on CPU/RPS; supports long-lived SSE connections with graceful drain. |
| **Background Workers** | ECS Fargate / Kubernetes Deployment with KEDA autoscaling on queue depth | Decouples heavy PDF generation & flaky external I/O from user-facing latency; scales up to 20+ replicas on Results Day and back to 2 off-peak. |
| **Database** | Managed PostgreSQL 16 (RDS Multi-AZ / Cloud SQL HA) + 1 Read Replica + PgBouncer | Strong ACID transactions, `SELECT ... FOR UPDATE` row locks for concurrent district quorum, unique constraints preventing duplicate certificates, and read-replica offloading for heavy audit/list queries. |
| **Cache & Event Bus** | Managed Redis (ElastiCache / Memorystore HA with AOF) | Sub-millisecond public verification burst cache, cross-pod SSE Pub/Sub fan-out, and BullMQ job triggers. |
| **Certificate PDFs** | Private S3 / GCS Bucket with SSE-KMS encryption | Durable, infinitely scalable blob storage (`30,000 PDFs * ~120KB ≈ 3.6 GB/peak hour`), zero local disk dependency across ephemeral worker pods. |
| **Frontend Static Assets** | CDN (Cloudflare / CloudFront) | Offloads JS/CSS bundle delivery completely from Node.js API servers. |

---

## 3. Scaling & Peak Throughput Analysis (500 Batches/Hr = 30,000 Certs/Hr)

- **Required Throughput**: `30,000 certs / 3,600s ≈ 8.33 certs/sec` sustained (bursting higher right after approvals).
- **PDF Generation Budget**: Each `PDFKit` + `QRCode` render takes ~25–45ms on 1 vCPU (~25 PDFs/sec per worker core). **4 worker instances (2 vCPU each)** can generate ~200 PDFs/sec—clearing 30,000 PDFs in **~2.5 minutes**, well inside the 1-hour SLA.
- **Bottleneck at Peak**: The **external WhatsApp Business API (BSP) rate limit** (typically 50–100 messages/sec per WABA tier) and **PostgreSQL connection pool** under worker concurrency.
  - Mitigation 1: Route workers through **PgBouncer** in transaction pooling mode (`max_client_conn=1000`, `default_pool_size=40`).
  - Mitigation 2: Separate `pdf-generation` queue from `whatsapp-dispatch` queue with a Redis-backed rate limiter so PDFs finish immediately and WhatsApp backlogs drain smoothly within provider quotas.
- **Public Verification Bursts**: Redis caches `verify:cert:<id>` for 60s on `VALID` results and 10s on `NOT_FOUND`. `CANCELLED` certificates are never cached and always served fresh from PostgreSQL. Redis easily serves `50,000+ req/sec` with `< 2ms` latency, shielding PostgreSQL during employer verification spikes.

---

## 4. Failure Handling Matrix

| Failure Scenario | Impact Without Mitigation | How CertiFlow Handles It |
| :--- | :--- | :--- |
| **Worker Crash Mid-Batch** | Half-generated batch or duplicate certificates on restart | `certificates` enforces `UNIQUE(batch_id, candidate_id)` and jobs use `idempotency_key`. On restart/reclaim, unissued candidates are generated cleanly and already-issued candidates are skipped without duplicates. |
| **Redis Restart / Eviction** | Lost in-flight queued jobs or stale verification cache | PostgreSQL `background_jobs` acts as the durable Transactional Outbox—a reconciliation sweep re-enqueues any `PENDING` DB jobs older than 30s into Redis. Public verify cache misses fall through safely to PostgreSQL. |
| **WhatsApp Outage** | Messages fail, worker threads block, or candidates lose certs | Workers never block API requests. Transient `5xx/429/timeout` errors enter exponential backoff (`1m, 2m, 4m, 8m, 16m, 32m`). Exhausted jobs land in `FAILED` (DLQ); once WhatsApp recovers, operators click **Replay Failed** without regenerating PDFs. |
| **Slow Database / Lock Contention** | API timeouts and connection exhaustion | Short transactions only around state transitions; PDF rendering & S3 uploads happen **outside** DB transactions; `PgBouncer` prevents connection storms; Read Replica serves heavy list/audit queries; statement timeouts (`5s`) protect API latency. |

---

## 5. Certificate File Storage & Access Control

- **Private Bucket**: PDFs are stored in a private object storage bucket (`s3://pragati-certs-prod/YYYY/MM/<certNumber>.pdf`) with public access **blocked at the bucket policy**.
- **Access Control**:
  - Candidates receive an **HMAC-SHA256 signed download link** (or time-limited S3 pre-signed URL served after verifying the candidate's HMAC token on `/api/certificates/:certNumber/download?token=...`).
  - Public verification (`GET /api/public/verify/:certNumber`) **never** returns the PDF URL, phone number, Aadhaar/ID digits, or scores.
  - Authenticated officers/centres can download PDFs only within their RBAC district/centre scope.

---

## 6. Monitoring & Alerting

- **Key Metrics (Prometheus / OpenTelemetry -> Grafana / CloudWatch)**:
  - `certiflow_http_request_duration_ms` (p50, p95, p99) — Alert if p95 > 500ms.
  - `certiflow_queue_depth{queue="pdf|whatsapp"}` and `certiflow_dlq_count` — Alert if DLQ > 50 or PDF queue age > 5 mins.
  - `certiflow_whatsapp_error_rate` — Page on-call if 5xx/timeout rate > 20% for 5 mins.
  - `certiflow_sla_breaches_total` — Real-time alert to State Office dashboard & email/Slack digest.
  - `certiflow_db_pool_waiting` & `redis_evicted_keys_total` — Infrastructure saturation alerts.
- **Structured Auditability**: Every state change, PDF hash, WhatsApp provider ID, and certificate cancellation writes an immutable row in `audit_events` correlated by `request_id`, `batch_id`, and `certificate_id`.

---

## 7. Rough Monthly Cost Estimate (Production Baseline)

| Service | Spec | Est. Monthly Cost (USD) |
| :--- | :--- | :--- |
| **Managed PostgreSQL (Multi-AZ)** | `db.t4g.medium` (2 vCPU, 4 GB RAM, 100 GB gp3) + Read Replica | ~$165 / mo |
| **Managed Redis (HA)** | `cache.t4g.small` (2 nodes, 1.5 GB) | ~$55 / mo |
| **API + Worker Compute (Fargate/Cloud Run)** | 2x API pods (1 vCPU) + 2x baseline workers + Results-Day burst | ~$140 / mo |
| **Object Storage + CDN** | 50 GB PDFs + 500 GB egress/CDN | ~$25 / mo |
| **Monitoring & Logs** | CloudWatch / Grafana Cloud starter | ~$35 / mo |
| **WhatsApp Business Conversations** | ~30k–80k utility template messages/mo (BSP + Meta utility rate) | ~$120–$320 / mo |
| **Total Estimated Monthly Cost** | | **~$540 – $740 / mo** |

**Key Trade-offs**:
- *Managed Postgres + Redis vs Self-Hosted*: Costs ~$120/mo more than raw VMs, but eliminates manual failover, backup, and patching risk for state government audit records.
- *Transactional Outbox + Redis vs Kafka*: Keeps operational complexity low for a small engineering team while preserving strict zero-loss delivery guarantees up to hundreds of thousands of certificates per month.
