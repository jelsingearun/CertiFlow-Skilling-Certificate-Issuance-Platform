# CertiFlow — Build Decisions Log

**Document:** Pre-build decisions — confirmed by user before coding started
**Version:** 1.0
**Locked:** 2026-11-21

---

## Decision 1 — Spreadsheet Columns (Mandatory)

**Chosen:** `Name, Phone Number, Date of Birth, Course Name, Course Code`

| Column | Type | Validation Rule |
|---|---|---|
| `name` | String | Required, 2–100 chars |
| `phone` | String | Required, E.164 format (`+91XXXXXXXXXX` or 10-digit Indian mobile) |
| `dob` | Date | Required, format `DD/MM/YYYY` or `YYYY-MM-DD`, must be in the past |
| `courseName` | String | Required, 2–100 chars |
| `courseCode` | String | Required, alphanumeric, 2–20 chars |

**Validation behaviour:** All-or-nothing import. Any invalid row blocks the entire upload.

---

## Decision 2 — Certificate PDF Content

**Chosen:** Candidate Name · Course Name · Completion Date · Certificate Number · Issuing Authority · QR Code

**Certificate layout fields:**

| Field | Source |
|---|---|
| Candidate Name | From candidate record |
| Course Name | From candidate record |
| Completion Date | Batch approval date (state approval timestamp) |
| Certificate Number | System-generated unique ID (`CERT-YYYYMM-XXXXXXXX`) |
| Issuing Authority | Static: "Pragati Skills Mission" |
| QR Code | Links to `https://<domain>/verify?cert=<certNumber>` |

**What is NOT on the certificate:** Phone number, date of birth, batch ID, officer names, internal IDs.

---

## Decision 3 — Demo Login

**Chosen:** Full login form with known credentials shown on the login page

| Person | Email | Password | Role |
|---|---|---|---|
| Anika | `anika@certiflow.in` | `demo1234` | TRAINING_CENTRE |
| Dev | `dev@certiflow.in` | `demo1234` | DISTRICT_OFFICER |
| Meera | `meera@certiflow.in` | `demo1234` | DISTRICT_OFFICER |
| Kabir | `kabir@certiflow.in` | `demo1234` | DISTRICT_OFFICER |
| Neha | `neha@certiflow.in` | `demo1234` | QUALITY_TEAM |
| Farah | `farah@certiflow.in` | `demo1234` | STATE_OFFICE |

**UX:** Credential cards shown on the login page — click a card to auto-fill email + password, then submit.
**Security:** Passwords hashed with bcrypt (cost factor 12) in seed data. `demo1234` is the plaintext; never stored raw.

---

## Decision 4 — Local Development Ports

| Service | Port | URL |
|---|---|---|
| Frontend (React + Vite) | `5173` | http://localhost:5173 |
| Backend (Express API) | `3000` | http://localhost:3000 |
| PostgreSQL | `5432` | localhost:5432 |
| Redis | `6379` | localhost:6379 |
| WhatsApp Stub | `4000` | http://localhost:4000 |

---

## Decisions Already Locked in BUSINESS_RULES.md

| Decision | Value |
|---|---|
| District approval count | 2 distinct officers |
| Large-batch threshold | ≥ 50 candidates |
| Resubmission approval reset | Yes — all prior approvals reset |
| Certificate cancellation scope | Individual certificates only |
| Overdue threshold | 48 hours (configurable: `OVERDUE_THRESHOLD_HOURS`) |
| WhatsApp retries | 3 attempts, exponential backoff (configurable) |
| District filtering | Any officer reviews any batch (hackathon scope) |
| Quality team action | Clearance only — cannot reject or return |

---

## Ready to Build

All decisions are locked. Building starts with:

1. `docker-compose.yml` + Dockerfiles
2. Prisma schema + migrations
3. Seed data (6 demo accounts + sample batches)
4. Backend API (auth → batch → approval → certs → delivery → verification)
5. Frontend (16 pages per PAGES.md + WORKFLOW.md)
6. Tests (AC-01 to AC-06 first)

*No further decisions required to begin coding.*
