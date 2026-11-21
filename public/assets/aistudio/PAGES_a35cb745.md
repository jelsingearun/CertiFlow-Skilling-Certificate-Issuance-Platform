# CertiFlow — Users, Pages & Functionality Map

**Project:** CertiFlow – Skilling Certificate Issuance Platform
**Source of truth:** `CertiFlow_Hackathon_Problem_Statement.md` — strictly no additions beyond it
**Version:** 1.0

---

## Section 1 — Exact Users from Problem Statement

> Only the people named or described in the problem statement. No extras.

| # | Person / Group | Type | Named? | Login Required |
|---|---|---|---|---|
| 1 | **Anika** | Training Centre | ✅ Named | ✅ Yes |
| 2 | **Dev** | District Officer | ✅ Named | ✅ Yes |
| 3 | **Meera** | District Officer | ✅ Named | ✅ Yes |
| 4 | **Kabir** | District Officer | ✅ Named | ✅ Yes |
| 5 | **Neha** | Quality Team | ✅ Named | ✅ Yes |
| 6 | **Farah** | State Office | ✅ Named | ✅ Yes |
| 7 | **Candidates** | Certificate Recipient | ❌ Unnamed | ❌ No (receive via WhatsApp) |
| 8 | **Employers / Public** | Certificate Verifier | ❌ Unnamed | ❌ No (never log in) |

**Total: 6 internal named users + 2 external unnamed user groups = 8 user types**

---

## Section 2 — Page List by User (Strict Sequence)

---

### 🔐 Shared — Authentication

| # | Page | URL | Who Uses It |
|---|---|---|---|
| S-1 | **Login** | `/login` | Anika, Dev, Meera, Kabir, Neha, Farah |

**Functionality:**
- Email + password login form
- On success: redirect to the user's role-specific dashboard
- Demo switcher: click-to-switch between all 6 named accounts (for reviewers)
- Shows error on invalid credentials
- Rate-limited: 5 attempts / 10 min

---

### 👤 User 1 — Anika (Training Centre)

| # | Page | URL | Purpose |
|---|---|---|---|
| A-1 | **My Batches Dashboard** | `/batches` | See all submitted batches and their current status |
| A-2 | **Create Batch** | `/batches/new` | Start a new batch for a training cohort |
| A-3 | **Upload Candidates** | `/batches/:id/upload` | Upload spreadsheet of passed candidates |
| A-4 | **Batch Detail & Tracking** | `/batches/:id` | Track exactly where a batch is in the approval workflow |
| A-5 | **Fix & Resubmit** | `/batches/:id/resubmit` | Correct candidate data and resubmit a returned batch |

#### A-1: My Batches Dashboard
- List of all batches created by Anika
- Columns: Batch Name, Candidate Count, Submitted Date, Current Status, Last Updated
- Status badge colour-coded (Draft, Submitted, District Review, Quality Review, State Review, Returned, Rejected, Approved, Issued)
- Real-time status updates without page refresh (Socket.io)
- Quick action button: "Fix & Resubmit" on RETURNED batches
- Quick action button: "View Detail" on all batches

#### A-2: Create Batch
- Form: Batch name, training course, cohort date
- On submit: creates batch in DRAFT status and redirects to Upload Candidates

#### A-3: Upload Candidates (Spreadsheet Upload)
- File picker: accepts `.xlsx` and `.csv` only
- Upload button with progress indicator
- **Validation result display (critical — AC-01):**
  - If errors found: show a table of invalid rows with row number and specific error per row; nothing is imported
  - If all valid: show preview of candidate count; confirm import button
  - Import is atomic — partial saves never happen
- After successful import: shows candidate count, enables "Submit for Approval" button

#### A-4: Batch Detail & Tracking
- Current status prominently displayed
- Approval timeline: shows each stage the batch has passed through, with timestamps
- If status = RETURNED: shows the officer's return reason prominently
- If status = REJECTED: shows the rejection reason
- Candidate list (count + names, no sensitive data visible to public)
- Real-time status update (Socket.io — status changes without refresh)

#### A-5: Fix & Resubmit
- Only accessible when batch status = RETURNED
- Shows the return reason from the officer
- Upload corrected spreadsheet (same validation flow as A-3)
- On resubmit: all prior district and quality approvals are reset; batch re-enters District Review
- Confirmation modal: "Resubmitting will reset all previous approvals. Confirm?"

---

### 👤 Users 2, 3, 4 — Dev, Meera, Kabir (District Officers — same pages, same role)

| # | Page | URL | Purpose |
|---|---|---|---|
| D-1 | **Review Queue** | `/district/queue` | See all batches waiting for district review |
| D-2 | **Batch Review** | `/district/batches/:id` | Open a batch, review candidates, make a decision |

#### D-1: Review Queue
- List of batches in DISTRICT REVIEW status (filtered to this officer's district)
- Columns: Batch Name, Training Centre, Candidate Count, Submitted Date, Waiting Since, Approval Progress
- Approval progress shown as "1 of 2 approvals received"
- Overdue batches highlighted (waiting too long — configurable threshold)
- Real-time updates: new batches appear without refresh

#### D-2: Batch Review
- Full batch detail: training centre name, course, candidate list (name + course only)
- Approval history: which other officers have already approved, returned, or rejected
- Three action buttons:
  1. **Approve** — records this officer's approval; if 2nd distinct approval, batch advances
  2. **Return** — requires a reason (mandatory text field); returns batch to Anika
  3. **Reject** — requires a reason (mandatory text field); batch enters REJECTED terminal state
- Concurrent approval safety (AC-02): if two officers approve simultaneously, batch advances exactly once
- An officer who has already approved cannot approve again (button disabled, greyed out)

---

### 👤 User 5 — Neha (Quality Team)

| # | Page | URL | Purpose |
|---|---|---|---|
| Q-1 | **Quality Review Queue** | `/quality/queue` | See large batches (≥50 candidates) awaiting scrutiny |
| Q-2 | **Quality Batch Review** | `/quality/batches/:id` | Review a large batch and provide clearance |

#### Q-1: Quality Review Queue
- Lists all batches in QUALITY REVIEW status
- Candidate count shown prominently (all will be ≥ 50)
- Columns: Batch Name, Training Centre, Candidate Count, Entered Quality Review At
- Real-time updates

#### Q-2: Quality Batch Review
- Full candidate list with all submitted data
- Review notes field (optional)
- One action: **Clear for State Review** — moves batch to STATE REVIEW
- Cannot approve or reject (quality team provides clearance only, per AS-11)

---

### 👤 User 6 — Farah (State Office)

| # | Page | URL | Purpose |
|---|---|---|---|
| F-1 | **State Dashboard** | `/state/dashboard` | Overview of all pending batches, overdue flags, and system health |
| F-2 | **Final Approval** | `/state/batches/:id` | Review a batch and grant final approval |
| F-3 | **Certificate Management** | `/state/certificates` | Search for and cancel individual certificates |
| F-4 | **Cancel Certificate** | `/state/certificates/:id/cancel` | Cancel a specific certificate with a mandatory reason |

#### F-1: State Dashboard
- All batches in STATE REVIEW status, sorted by waiting time
- Overdue batch list: batches flagged for sitting too long at any stage (escalation — AC-05)
- Batch counts by status (summary cards): Pending State Review, In District Review, In Quality Review, Issued Today
- Real-time updates (Socket.io)
- Clicking any batch opens F-2

#### F-2: Final Approval
- Complete batch history: every approval, return, rejection with actor name and timestamp
- Candidate list with certificate eligibility
- One action: **Grant Final Approval** — triggers certificate generation jobs asynchronously
- On approval: batch moves to PROCESSING; Farah sees confirmation; she is not blocked waiting for PDFs

#### F-3: Certificate Management
- Search bar: find certificates by candidate name, certificate number, or batch
- Table: Certificate Number, Candidate Name, Course, Issued Date, Status (VALID / CANCELLED)
- Click a certificate → opens F-4

#### F-4: Cancel Certificate
- Shows certificate details: number, candidate, course, issued date
- Current status prominently shown
- Mandatory reason field
- **Cancel** button — sets status to CANCELLED immediately; reflected in public verification within seconds
- Cancellation is recorded with Farah's identity and timestamp

---

### 👤 User 7 — Candidates (Certificate Recipients)

| # | Page | URL | Purpose |
|---|---|---|---|
| C-1 | **Certificate Download** | `/certificates/:certNumber/download` | Download the candidate's own certificate PDF |

#### C-1: Certificate Download
- Accessed via the WhatsApp link delivered after certificate issuance
- No login required (link is signed and time-limited)
- Displays: Certificate preview (name, course, date, certificate number)
- **Download PDF** button
- If link expired: shows "This link has expired. Contact your training centre."
- If certificate is CANCELLED: shows "This certificate has been invalidated."
- No other candidate's data is accessible from this page

---

### 👤 User 8 — Employers / Public (No Login)

| # | Page | URL | Purpose |
|---|---|---|---|
| P-1 | **Public Certificate Verification** | `/verify` | Anyone checks if a certificate is genuine |

#### P-1: Public Certificate Verification
- Single input field: Certificate Number
- **Verify** button
- Three possible results:
  1. ✅ **VALID** — "This certificate is genuine." Shows: Course Name, Issuing Date only. No candidate PII.
  2. ❌ **CANCELLED** — "This certificate has been invalidated and is no longer genuine."
  3. ❓ **NOT FOUND** — "No certificate with this number was found in our records."
- No login, no account, no personal data exposed
- Result is real-time (always fetches fresh status — CANCELLED is never cached)
- Rate limited: 60 requests / minute per IP

---

## Section 3 — Complete Page Inventory (Sorted by Route)

| Route | Page Name | Role |
|---|---|---|
| `/login` | Login | All internal users |
| `/batches` | My Batches Dashboard | Training Centre (Anika) |
| `/batches/new` | Create Batch | Training Centre (Anika) |
| `/batches/:id` | Batch Detail & Tracking | Training Centre (Anika) |
| `/batches/:id/upload` | Upload Candidates | Training Centre (Anika) |
| `/batches/:id/resubmit` | Fix & Resubmit | Training Centre (Anika) |
| `/district/queue` | Review Queue | District Officers (Dev, Meera, Kabir) |
| `/district/batches/:id` | Batch Review | District Officers (Dev, Meera, Kabir) |
| `/quality/queue` | Quality Review Queue | Quality Team (Neha) |
| `/quality/batches/:id` | Quality Batch Review | Quality Team (Neha) |
| `/state/dashboard` | State Dashboard | State Office (Farah) |
| `/state/batches/:id` | Final Approval | State Office (Farah) |
| `/state/certificates` | Certificate Management | State Office (Farah) |
| `/state/certificates/:id/cancel` | Cancel Certificate | State Office (Farah) |
| `/certificates/:certNumber/download` | Certificate Download | Candidates (via WhatsApp link) |
| `/verify` | Public Certificate Verification | Employers / Public (no login) |

**Total pages: 16**

---

## Section 4 — Page Count by User

| User | Pages |
|---|---|
| Anika (Training Centre) | 5 |
| Dev / Meera / Kabir (District Officers — shared) | 2 |
| Neha (Quality Team) | 2 |
| Farah (State Office) | 4 |
| Candidates | 1 |
| Employers / Public | 1 |
| Shared (Login) | 1 |
| **Total** | **16** |

---

*All pages derived strictly from `CertiFlow_Hackathon_Problem_Statement.md`. No feature added beyond the brief.*
