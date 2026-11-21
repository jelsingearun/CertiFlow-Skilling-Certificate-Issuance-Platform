# CertiFlow — Complete Page Workflow & Traversal Map

**Project:** CertiFlow – Skilling Certificate Issuance Platform
**Document:** Full page-by-page workflow with all success, failure, and redirect paths
**Version:** 1.0

> [!IMPORTANT]
> Every page has three layers: **Entry Condition** (who can reach it and when), **Actions** (what can happen), and **Outcomes** (where every result leads — success, failure, error, edge case). No scenario is left without a destination.

---

## Global Rules (apply to every page)

| Condition | What Happens |
|---|---|
| User is not logged in and tries any internal route | Redirect → `/login?redirect=<original-url>` |
| User is logged in but tries a route outside their role | Show **403 Forbidden** inline error — stay on current page |
| Session token expires mid-session | Redirect → `/login?reason=session_expired&redirect=<current-url>` |
| Server is down / API unreachable | Show **"Service unavailable, try again shortly"** banner — stay on page |
| Unknown route / 404 | Redirect → `/404` page with "Go to dashboard" link |
| Network drops during an action | Show **"Connection lost. Your action was not saved."** toast — stay on page |

---

## Page S-1 — Login (`/login`)

### Entry Conditions
- Anyone can reach `/login`
- Already logged-in user visiting `/login` → redirect immediately to their role dashboard

### Role → Dashboard Redirect Map

| Role | Redirected To |
|---|---|
| TRAINING_CENTRE | `/batches` |
| DISTRICT_OFFICER | `/district/queue` |
| QUALITY_TEAM | `/quality/queue` |
| STATE_OFFICE | `/state/dashboard` |

### Actions & Outcomes

```
User submits email + password
│
├── ✅ Credentials valid
│   ├── redirect param present? → Redirect to /login?redirect=<url>
│   └── No redirect param → Redirect to role dashboard (table above)
│
├── ❌ Wrong password (attempt 1–4)
│   └── Stay on /login — show inline error: "Incorrect email or password"
│
├── ❌ Wrong password (attempt 5)
│   └── Stay on /login — show: "Too many attempts. Try again in 10 minutes."
│        Account temporarily locked for 10 min
│
├── ❌ Email not found
│   └── Stay on /login — show same generic error (do not confirm email exists)
│
├── ❌ Account locked (within lockout window)
│   └── Stay on /login — show: "Account temporarily locked. Try again in X minutes."
│
└── ❌ Server error (500)
    └── Stay on /login — show: "Login service unavailable. Try again shortly."
```

### Demo Switcher (reviewer mode)
```
Reviewer clicks a demo persona button (Anika, Dev, Meera, Kabir, Neha, Farah)
│
├── ✅ Always succeeds (pre-seeded accounts)
│   └── Redirect to that persona's role dashboard
│
└── ❌ Seed data missing (dev environment issue)
    └── Stay on /login — show: "Demo account unavailable. Run the seed script."
```

---

## Page A-1 — My Batches Dashboard (`/batches`)

### Entry Conditions
- Must be logged in as **TRAINING_CENTRE** (Anika)
- Any other role → 403 inline error

### Actions & Outcomes

```
Page loads
│
├── ✅ Batches found → Display batch list with status badges
│
├── ✅ No batches yet → Show empty state: "No batches yet. Create your first batch."
│   └── CTA button → /batches/new
│
└── ❌ API error loading batches
    └── Show: "Could not load batches. Refresh to try again." — Stay on /batches

─────────────────────────────────────────
User clicks "Create New Batch"
│
└── → Navigate to /batches/new

─────────────────────────────────────────
User clicks "View Detail" on any batch
│
└── → Navigate to /batches/:id

─────────────────────────────────────────
User clicks "Fix & Resubmit" on a RETURNED batch
│
└── → Navigate to /batches/:id/resubmit

─────────────────────────────────────────
Real-time update arrives (Socket.io — batch status changed)
│
├── ✅ Update received → Status badge refreshes in-place (no page reload)
│
└── ❌ Socket disconnected → Show subtle banner: "Live updates paused. Refresh for latest status."
    └── Polling fallback every 30s while socket is down
```

---

## Page A-2 — Create Batch (`/batches/new`)

### Entry Conditions
- Must be logged in as **TRAINING_CENTRE**

### Actions & Outcomes

```
User fills in Batch Name + Course + Cohort Date → clicks "Create Batch"
│
├── ✅ Batch created (status: DRAFT)
│   └── → Redirect to /batches/:id/upload (proceed to upload candidates)
│
├── ❌ Validation error (empty name, invalid date)
│   └── Stay on /batches/new — highlight invalid fields with inline messages
│
├── ❌ Duplicate batch name for same centre
│   └── Stay on /batches/new — show: "A batch with this name already exists."
│
└── ❌ Server error (500)
    └── Stay on /batches/new — show: "Could not create batch. Try again."

─────────────────────────────────────────
User clicks "Cancel"
│
└── → Navigate back to /batches (dashboard)
```

---

## Page A-3 — Upload Candidates (`/batches/:id/upload`)

### Entry Conditions
- Must be logged in as **TRAINING_CENTRE**
- Batch must exist and belong to this user
- Batch must be in **DRAFT** status (not yet submitted)
- Batch in any other status → show: "This batch has already been submitted." — redirect to `/batches/:id`

### Actions & Outcomes

```
User selects a file and clicks "Upload & Validate"
│
├── ❌ File type not .xlsx or .csv
│   └── Stay on page — show: "Only .xlsx and .csv files are accepted."
│
├── ❌ File size > 5 MB
│   └── Stay on page — show: "File too large. Maximum size is 5 MB."
│
├── ❌ File is corrupt / cannot be parsed
│   └── Stay on page — show: "File could not be read. Check it is a valid spreadsheet."
│
├── ❌ File parsed but contains 0 data rows
│   └── Stay on page — show: "The spreadsheet has no candidate rows."
│
├── ❌ File parsed — VALIDATION ERRORS FOUND (AC-01)
│   ├── Show error table: Row # | Column | Error Description
│   ├── Example rows: "Row 3 | Phone | Invalid phone number format"
│   ├── Nothing is imported — zero DB changes
│   └── Stay on page — user corrects file and re-uploads
│
├── ✅ File parsed — ALL ROWS VALID
│   ├── Show preview: "X candidates ready to import"
│   ├── Show preview table: Name | Course | Date of Birth | Phone
│   └── "Confirm Import" button appears
│
└── ❌ Server error during upload
    └── Stay on page — show: "Upload failed. Try again."

─────────────────────────────────────────
User clicks "Confirm Import" (after validation passed)
│
├── ✅ All candidates saved (atomic transaction)
│   └── → Redirect to /batches/:id (Batch Detail) with success toast:
│         "X candidates imported. Ready to submit."
│
└── ❌ Server error during save (transaction rolled back — nothing partially saved)
    └── Stay on page — show: "Import failed. No data was saved. Try again."

─────────────────────────────────────────
User clicks "Back" / "Cancel"
│
└── → Navigate to /batches/:id
```

---

## Page A-4 — Batch Detail & Tracking (`/batches/:id`)

### Entry Conditions
- Must be logged in as **TRAINING_CENTRE**
- Batch must belong to this user; else → 403 inline error

### Actions & Outcomes

```
Page loads
│
├── ✅ Batch found → Show status, timeline, candidates, any return/rejection reason
│
└── ❌ Batch not found (deleted or wrong ID)
    └── → Redirect to /batches — show toast: "Batch not found."

─────────────────────────────────────────
Batch status = DRAFT
│
└── → Show "Upload Candidates" button → /batches/:id/upload

─────────────────────────────────────────
Batch status = RETURNED
│
├── Return reason displayed prominently
└── → Show "Fix & Resubmit" button → /batches/:id/resubmit

─────────────────────────────────────────
Batch status = REJECTED
│
├── Rejection reason displayed
└── → No action buttons (terminal state)
    Show: "This batch has been rejected and cannot be resubmitted."

─────────────────────────────────────────
Batch status = SUBMITTED / DISTRICT REVIEW / QUALITY REVIEW / STATE REVIEW
│
└── → Show read-only approval timeline, no action buttons

─────────────────────────────────────────
Batch status = APPROVED / PROCESSING
│
└── → Show: "Certificates are being generated." with a progress indicator

─────────────────────────────────────────
Batch status = ISSUED
│
└── → Show: "All certificates have been issued and sent."

─────────────────────────────────────────
Real-time update arrives (batch advances to next stage)
│
├── ✅ Update received → Status and timeline refresh in-place
│
└── ❌ Socket disconnected → Subtle banner, polling fallback every 30s

─────────────────────────────────────────
User clicks "Submit for Approval" (only visible in DRAFT with candidates uploaded)
│
├── ✅ Submission accepted
│   └── Status updates to SUBMITTED → then DISTRICT REVIEW in-place
│       Show toast: "Batch submitted for approval."
│
├── ❌ Batch has no candidates
│   └── Stay on page — show: "Add candidates before submitting."
│
└── ❌ Server error
    └── Stay on page — show: "Submission failed. Try again."
```

---

## Page A-5 — Fix & Resubmit (`/batches/:id/resubmit`)

### Entry Conditions
- Must be logged in as **TRAINING_CENTRE**
- Batch must belong to this user
- Batch status must be **RETURNED** — any other status → redirect to `/batches/:id`

### Actions & Outcomes

```
Page loads
│
├── ✅ Batch is RETURNED → Show return reason, upload area
│
└── ❌ Batch is NOT RETURNED (wrong status)
    └── → Redirect to /batches/:id

─────────────────────────────────────────
User uploads corrected spreadsheet (same validation flow as A-3)
│
├── ❌ File type, size, parse errors → same as A-3 (stay on page, show errors)
│
├── ❌ Validation errors in rows → same as A-3 (error table, nothing saved)
│
└── ✅ All rows valid → Show "Confirm Resubmit" button

─────────────────────────────────────────
User clicks "Confirm Resubmit"
│
├── Confirmation modal appears:
│   "Resubmitting resets all previous approvals. Are you sure?"
│   ├── User clicks "Cancel" → Modal closes, stay on /batches/:id/resubmit
│   └── User clicks "Confirm"
│       │
│       ├── ✅ Resubmission accepted
│       │   ├── All previous district + quality approvals reset (BR-08, AS-04)
│       │   ├── Batch status → DISTRICT REVIEW
│       │   └── → Redirect to /batches/:id
│       │         Show toast: "Batch resubmitted. District review restarted."
│       │
│       └── ❌ Server error
│           └── Stay on /batches/:id/resubmit — show: "Resubmission failed. Try again."

─────────────────────────────────────────
User clicks "Back"
│
└── → Navigate to /batches/:id
```

---

## Page D-1 — District Review Queue (`/district/queue`)

### Entry Conditions
- Must be logged in as **DISTRICT_OFFICER** (Dev, Meera, or Kabir)
- Any other role → 403 inline error

### Actions & Outcomes

```
Page loads
│
├── ✅ Batches in DISTRICT REVIEW found → Display queue
│
├── ✅ Queue is empty → Show: "No batches pending review."
│
└── ❌ API error
    └── Stay on page — show: "Could not load review queue. Refresh to try again."

─────────────────────────────────────────
User clicks on a batch row
│
└── → Navigate to /district/batches/:id

─────────────────────────────────────────
Real-time update arrives (new batch assigned or batch status changes)
│
├── ✅ New batch appears in list automatically
├── ✅ Completed batch disappears from list automatically
│
└── ❌ Socket disconnected → Polling fallback, subtle banner
```

---

## Page D-2 — Batch Review (`/district/batches/:id`)

### Entry Conditions
- Must be logged in as **DISTRICT_OFFICER**
- Batch must be in **DISTRICT REVIEW** status
- If batch not in DISTRICT REVIEW → show: "This batch is no longer in district review." — redirect to `/district/queue`

### Actions & Outcomes

```
Page loads
│
├── ✅ Batch found in DISTRICT REVIEW → Show full detail + action buttons
│
├── ✅ This officer already approved this batch
│   └── "Approve" button is disabled + tooltip: "You have already approved this batch."
│       Return and Reject buttons still available
│
└── ❌ Batch not found / access denied
    └── → Redirect to /district/queue — show: "Batch not found or access denied."

─────────────────────────────────────────
ACTION: Officer clicks "Approve"
│
├── Confirmation modal: "Approve this batch?" → Confirm
│   │
│   ├── ✅ First approval (only 1 of 2 required)
│   │   └── Stay on page — approval recorded, progress shows "1 of 2 approvals"
│   │       "Approve" button disabled for this officer
│   │
│   ├── ✅ Second approval (2 of 2 — threshold met)
│   │   ├── Batch candidates < 50 → Status → STATE REVIEW
│   │   ├── Batch candidates ≥ 50 → Status → QUALITY REVIEW
│   │   └── → Redirect to /district/queue
│   │         Show toast: "Approval recorded. Batch advanced."
│   │
│   ├── ❌ This officer already approved (duplicate attempt, e.g. double-click)
│   │   └── Stay on page — show: "You have already approved this batch." (idempotent)
│   │
│   ├── ❌ Race condition: batch already advanced (another officer just completed it)
│   │   └── → Redirect to /district/queue — show: "This batch has already advanced."
│   │
│   └── ❌ Server error
│       └── Stay on page — show: "Approval could not be recorded. Try again."
│
└── User clicks "Cancel" in modal → Modal closes, stay on page

─────────────────────────────────────────
ACTION: Officer clicks "Return"
│
├── Return reason modal opens (mandatory text field)
│   │
│   ├── User submits with empty reason
│   │   └── Stay in modal — highlight field: "A reason is required."
│   │
│   ├── ✅ Reason provided → Confirm
│   │   ├── Batch status → RETURNED
│   │   ├── Return reason saved and visible to Anika
│   │   ├── Audit log entry created
│   │   └── → Redirect to /district/queue
│   │         Show toast: "Batch returned to training centre."
│   │
│   └── ❌ Server error
│       └── Stay on page — show: "Return action failed. Try again."
│
└── User clicks "Cancel" in modal → Modal closes, stay on page

─────────────────────────────────────────
ACTION: Officer clicks "Reject"
│
├── Rejection reason modal opens (mandatory text field)
│   │
│   ├── User submits with empty reason
│   │   └── Stay in modal — highlight field: "A reason is required."
│   │
│   ├── ✅ Reason provided → Confirm
│   │   ├── Batch status → REJECTED (terminal)
│   │   ├── Rejection reason saved and visible to Anika
│   │   ├── Audit log entry created
│   │   └── → Redirect to /district/queue
│   │         Show toast: "Batch rejected."
│   │
│   └── ❌ Server error
│       └── Stay on page — show: "Rejection could not be recorded. Try again."
│
└── User clicks "Cancel" in modal → Modal closes, stay on page
```

---

## Page Q-1 — Quality Review Queue (`/quality/queue`)

### Entry Conditions
- Must be logged in as **QUALITY_TEAM** (Neha)
- Any other role → 403 inline error

### Actions & Outcomes

```
Page loads
│
├── ✅ Large batches in QUALITY REVIEW found → Display queue
│
├── ✅ Queue is empty → Show: "No batches pending quality review."
│
└── ❌ API error
    └── Stay on page — show: "Could not load review queue. Refresh to try again."

─────────────────────────────────────────
User clicks on a batch row
│
└── → Navigate to /quality/batches/:id

─────────────────────────────────────────
Real-time update arrives
│
└── ✅ Queue updates in-place / ❌ Socket down → polling fallback
```

---

## Page Q-2 — Quality Batch Review (`/quality/batches/:id`)

### Entry Conditions
- Must be logged in as **QUALITY_TEAM**
- Batch must be in **QUALITY REVIEW** status
- Any other status → show: "This batch is no longer in quality review." — redirect to `/quality/queue`

### Actions & Outcomes

```
Page loads
│
├── ✅ Batch found in QUALITY REVIEW → Show full candidate list + Clear button
│
└── ❌ Batch not found / wrong status
    └── → Redirect to /quality/queue — show: "Batch not found or no longer in quality review."

─────────────────────────────────────────
ACTION: Neha clicks "Clear for State Review"
│
├── Confirmation modal: "Mark this batch as quality-cleared?" → Confirm
│   │
│   ├── ✅ Clearance recorded
│   │   ├── Batch status → STATE REVIEW
│   │   ├── Audit log entry created
│   │   └── → Redirect to /quality/queue
│   │         Show toast: "Batch cleared for state review."
│   │
│   ├── ❌ Batch already advanced (race condition — cleared by another session)
│   │   └── → Redirect to /quality/queue — show: "This batch has already been cleared."
│   │
│   └── ❌ Server error
│       └── Stay on page — show: "Could not record clearance. Try again."
│
└── User clicks "Cancel" → Modal closes, stay on page

─────────────────────────────────────────
User clicks "Back"
│
└── → Navigate to /quality/queue
```

---

## Page F-1 — State Dashboard (`/state/dashboard`)

### Entry Conditions
- Must be logged in as **STATE_OFFICE** (Farah)
- Any other role → 403 inline error

### Actions & Outcomes

```
Page loads
│
├── ✅ Dashboard loads with pending batches + overdue flags + summary counts
│
└── ❌ API error
    └── Show: "Dashboard data could not be loaded. Refresh to try again."

─────────────────────────────────────────
User clicks on a batch in "Pending State Review"
│
└── → Navigate to /state/batches/:id

─────────────────────────────────────────
User clicks on a batch in "Overdue Batches" panel
│
└── → Navigate to the batch's current review page
    (e.g., /district/batches/:id if still in district review — view only for Farah)

─────────────────────────────────────────
User clicks "Certificate Management"
│
└── → Navigate to /state/certificates

─────────────────────────────────────────
Real-time update arrives
│
├── ✅ Summary counts and batch list refresh in-place
└── ❌ Socket down → polling fallback every 30s
```

---

## Page F-2 — Final Approval (`/state/batches/:id`)

### Entry Conditions
- Must be logged in as **STATE_OFFICE**
- Batch must be in **STATE REVIEW** status
- If batch not in STATE REVIEW → show inline notice of current status — no action buttons

### Actions & Outcomes

```
Page loads
│
├── ✅ Batch in STATE REVIEW → Show full history + "Grant Final Approval" button
│
├── ✅ Batch not in STATE REVIEW (e.g., already approved)
│   └── Show batch detail read-only, no action buttons
│       Show current status banner: "This batch has already been approved."
│
└── ❌ Batch not found
    └── → Redirect to /state/dashboard — show: "Batch not found."

─────────────────────────────────────────
ACTION: Farah clicks "Grant Final Approval"
│
├── Confirmation modal: "Approve this batch? This will generate certificates for all candidates."
│   │
│   ├── ✅ Approval recorded
│   │   ├── Batch status → APPROVED, then immediately → PROCESSING
│   │   ├── Certificate generation jobs enqueued (asynchronous — Farah not blocked)
│   │   ├── Audit log entry created
│   │   └── → Redirect to /state/dashboard
│   │         Show toast: "Final approval granted. Certificates are being generated."
│   │
│   ├── ❌ Batch no longer in STATE REVIEW (race condition)
│   │   └── Stay on page — show: "This batch status has changed. Refresh and try again."
│   │
│   └── ❌ Server error
│       └── Stay on page — show: "Approval could not be recorded. Try again."
│
└── User clicks "Cancel" → Modal closes, stay on page

─────────────────────────────────────────
User clicks "Back"
│
└── → Navigate to /state/dashboard
```

---

## Page F-3 — Certificate Management (`/state/certificates`)

### Entry Conditions
- Must be logged in as **STATE_OFFICE**

### Actions & Outcomes

```
Page loads
│
├── ✅ Certificates list loads (most recently issued first)
│
└── ❌ API error
    └── Show: "Could not load certificates. Refresh to try again."

─────────────────────────────────────────
User types in search box (by candidate name, cert number, or batch)
│
├── ✅ Results found → Update list in-place
│
├── ✅ No results → Show: "No certificates match your search."
│
└── ❌ Search API error
    └── Show: "Search unavailable. Try again."

─────────────────────────────────────────
User clicks on a certificate row
│
└── → Navigate to /state/certificates/:id/cancel

─────────────────────────────────────────
User clicks "Back" / breadcrumb
│
└── → Navigate to /state/dashboard
```

---

## Page F-4 — Cancel Certificate (`/state/certificates/:id/cancel`)

### Entry Conditions
- Must be logged in as **STATE_OFFICE**
- Certificate must exist
- Certificate must be in **VALID** status — if already CANCELLED, show read-only cancelled state

### Actions & Outcomes

```
Page loads
│
├── ✅ Certificate is VALID → Show certificate detail + "Cancel Certificate" button
│
├── ✅ Certificate is already CANCELLED
│   └── Show read-only: "This certificate was cancelled on [date] by [actor]. Reason: [reason]."
│       No action buttons
│
└── ❌ Certificate not found
    └── → Redirect to /state/certificates — show: "Certificate not found."

─────────────────────────────────────────
ACTION: Farah clicks "Cancel Certificate"
│
├── Cancellation modal opens — mandatory reason field
│   │
│   ├── Farah submits with empty reason
│   │   └── Stay in modal — highlight field: "A cancellation reason is required."
│   │
│   ├── ✅ Reason provided → Confirm
│   │   ├── Certificate status → CANCELLED immediately
│   │   ├── Public /verify endpoint reflects CANCELLED in real-time (no cache)
│   │   ├── Audit log entry created (actor: Farah, reason, timestamp)
│   │   └── Stay on F-4 — show success state:
│   │         "Certificate successfully cancelled."
│   │         Show cancelled status badge, cancellation details
│   │
│   ├── ❌ Certificate already cancelled (concurrent action)
│   │   └── Stay on page — show: "This certificate has already been cancelled."
│   │       Refresh page to show current state
│   │
│   └── ❌ Server error
│       └── Stay on modal — show: "Cancellation failed. Try again."
│           Certificate status is unchanged (transaction rolled back)
│
└── User clicks "Cancel" in modal → Modal closes, stay on page

─────────────────────────────────────────
User clicks "Back"
│
└── → Navigate to /state/certificates
```

---

## Page C-1 — Certificate Download (`/certificates/:certNumber/download`)

### Entry Conditions
- Accessed via signed, time-limited URL from WhatsApp message
- No login required
- URL contains a signed token (not the JWT auth token)

### Actions & Outcomes

```
Page loads — system validates signed URL token
│
├── ❌ Token is missing or malformed
│   └── Show: "This link is invalid. Contact your training centre."
│       No download button shown
│
├── ❌ Token is expired (> 7 days old)
│   └── Show: "This link has expired. Contact your training centre for a new link."
│       No download button shown
│
├── ❌ Certificate has been CANCELLED
│   └── Show: "This certificate has been cancelled and is no longer valid."
│       No download button shown
│
├── ❌ Certificate not found (deleted / ID mismatch)
│   └── Show: "Certificate not found."
│       No download button shown
│
└── ✅ Token valid, certificate is VALID
    └── Show certificate preview (name, course, date, cert number)
        "Download PDF" button visible

─────────────────────────────────────────
User clicks "Download PDF"
│
├── ✅ PDF generated / retrieved successfully
│   └── Browser downloads the PDF file
│       Page stays open (download is a file, not a navigation)
│
├── ❌ PDF file not found on storage (generation failed earlier)
│   └── Show: "Certificate file not available. Contact your training centre."
│
└── ❌ Server error during download
    └── Show: "Download failed. Try again."
        "Retry" button appears
```

---

## Page P-1 — Public Certificate Verification (`/verify`)

### Entry Conditions
- No login required — open to anyone
- Accessible from any device, any browser

### Actions & Outcomes

```
Page loads
│
└── ✅ Empty search field, instructions shown — ready for input

─────────────────────────────────────────
User enters certificate number and clicks "Verify"
│
├── ❌ Input is empty
│   └── Stay on page — show: "Please enter a certificate number."
│
├── ❌ Input fails format validation (too short, too long, invalid characters)
│   └── Stay on page — show: "Please enter a valid certificate number."
│       (No DB query made — rejected at input validation)
│
├── ✅ Certificate found — status is VALID
│   └── Show green result panel:
│       ✅ "This certificate is genuine."
│       Fields shown: Course Name | Issuing Date
│       (No candidate name, phone, or personal data shown)
│
├── ✅ Certificate found — status is CANCELLED
│   └── Show red result panel:
│       ❌ "This certificate has been cancelled and is no longer valid."
│       (Always fetched fresh — never served from cache)
│
├── ✅ Certificate number not found in system
│   └── Show grey result panel:
│       ❓ "No certificate with this number was found. It may be invalid or fake."
│
├── ❌ Rate limit exceeded (> 60 req/min from this IP)
│   └── Show: "Too many requests. Please wait a moment and try again."
│       HTTP 429 with Retry-After header
│
└── ❌ Server error (500)
    └── Show: "Verification service is temporarily unavailable. Try again shortly."
        (Do not show VALID or INVALID — an error is not a verification result)

─────────────────────────────────────────
User wants to verify another certificate
│
└── Clear results panel, reset input field — user types a new number
    (No page navigation — single-page interaction)
```

---

## Complete Traversal Diagram

```
/login ──────────────────────────────────────────────────────────
  │ TRAINING_CENTRE                                             │
  ▼                                                            │ DISTRICT_OFFICER
/batches ──► /batches/new ──► /batches/:id/upload              │
  │                                  │ success                 ▼
  │◄─────────────────────────────────┘               /district/queue
  │                                                        │
  ▼                                                        ▼
/batches/:id ──────────────────────────────────► /district/batches/:id
  │ status=RETURNED                                    │ Approve / Return / Reject
  ▼                                                    │ → back to /district/queue
/batches/:id/resubmit                                  │
  │ success                                 QUALITY_TEAM
  └──────────────────────────────────────────────────────
                                                   │
                                                   ▼
                                          /quality/queue
                                               │
                                               ▼
                                      /quality/batches/:id
                                           │ Clear
                                           │ → back to /quality/queue

                                       STATE_OFFICE
                                           │
                                           ▼
                                  /state/dashboard
                                     │         │
                              ┌──────┘         └───────────────┐
                              ▼                                 ▼
                     /state/batches/:id              /state/certificates
                          │ Approve                       │
                          └── → /state/dashboard          ▼
                                               /state/certificates/:id/cancel

PUBLIC (no login)                   CANDIDATES (WhatsApp link)
     │                                        │
     ▼                                        ▼
  /verify                       /certificates/:certNumber/download
```

---

## Error State Summary Table

| Scenario | Current Page | Redirect / Action |
|---|---|---|
| Not logged in, any internal route | — | → `/login?redirect=<url>` |
| Wrong role for route | Current page | Show 403 error inline, stay |
| Session token expired | Current page | → `/login?reason=session_expired` |
| Resource not found (404) | Current page | → `/404` |
| API server down (500) | Current page | Show "Service unavailable" banner, stay |
| Network dropped | Current page | Show "Connection lost" toast, stay |
| Duplicate approval by same officer | D-2 | Show idempotent message, stay |
| Race condition on approval threshold | D-2 | Stay or redirect to queue with notice |
| Upload validation fails | A-3, A-5 | Show error table, stay — no data saved |
| Batch wrong status for action | Any action page | Redirect to correct page with notice |
| Certificate already cancelled | F-4 | Show read-only cancelled state |
| Signed download URL expired | C-1 | Show "Link expired" — no download |
| Cancelled cert download attempt | C-1 | Show "Certificate invalidated" — no download |
| Verification of CANCELLED cert | P-1 | Show CANCELLED result (never cached) |
| Rate limit exceeded on /verify | P-1 | Show 429, Retry-After, stay |
| Worker crash during cert generation | Background | Job stays in queue, retried on restart — no duplicate cert |
| Redis restart during job processing | Background | Jobs recovered from persistent queue, deduplicated by cert UNIQUE constraint |

---

*Source: `CertiFlow_Hackathon_Problem_Statement.md`, `BUSINESS_RULES.md`, `ACCEPTANCE_CRITERIA.md`*
*All failure paths are covered. No action is left without a destination.*
