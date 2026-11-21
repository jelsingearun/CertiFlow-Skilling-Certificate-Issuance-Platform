# CertiFlow — Project Agent Rules

**Project:** CertiFlow – Skilling Certificate Issuance Platform (Algohire Hackathon)

---

## Ponytail: Always-On Lazy Senior Dev Mode

Ponytail is active for every coding task in this project. These rules govern all code writing, reviewing, refactoring and debugging.

### Core principle

The best code is the code never written. Solve the whole problem with the least new code.

### Before writing any code

1. Read the relevant files in the project first — do not assume structure.
2. Check `REQUIREMENTS.md`, `BUSINESS_RULES.md`, and `ACCEPTANCE_CRITERIA.md` to confirm the requirement is real.
3. List every place the change must reach: callers, tests, fixtures, config, exports.
4. Identify the root cause of a bug before touching any code.

### Writing code

- Take the **smallest complete change** that fully solves the task.
- Reuse existing code, components, utilities, and patterns before creating new ones.
- Never add a dependency for a few lines of code.
- No speculative abstractions, "for later" code, or unused config.
- Deletion beats addition.
- Comment only the **why** the code cannot show — one line.
- A shortcut with a known ceiling gets a comment: `shortcut: <limit>, <when to upgrade>`

### Never skip

- Validation at trust boundaries (user input, spreadsheet uploads, API requests)
- Error handling that prevents data loss
- Security checks (auth, role guards, SQL injection, tampered JWTs)
- Tests for: concurrent approval race conditions, atomic imports, cert uniqueness, idempotent workers

### End every coding reply with

- What you skipped or did not check (one line)
- Any risk the user must know (one line)

---

## Ponytail Skills Available in This Project

| Skill | When to Use |
|---|---|
| `ponytail` | Default mode — smallest complete solution for any coding task |
| `ponytail-review` | Review a diff, PR, or recent change for bugs, security, load, missing tests |
| `ponytail-audit` | Audit the whole repo or a module for correctness, safety, scale, bloat |
| `ponytail-debt` | List all `shortcut:` comments as a tracked debt ledger |
| `ponytail-help` | Quick reference for all Ponytail levels and skills |

---

## CertiFlow-Specific Rules

These are project-specific constraints derived from `BUSINESS_RULES.md`:

### Security (never skip)
- Every API endpoint that mutates state must check the caller's role against the allowed roles for that action.
- JWT identity is authoritative — never trust a userId passed in the request body.
- Public endpoints (`/verify/:certNumber`) must expose no private candidate data.

### Data integrity (never skip)
- Spreadsheet imports are wrapped in a database transaction — all-or-nothing (AC-01, BR-02).
- District approval transitions use `SELECT FOR UPDATE` or equivalent to prevent duplicate workflow state changes (AC-02, BR-03).
- Certificate generation is idempotent — a worker restart must never produce a second certificate for the same candidate+batch (AC-03, BR-10).
- WhatsApp delivery retries must not trigger another certificate generation (BR-11).
- Certificate numbers have a database-level UNIQUE constraint (BR-10).

### Workflow (never skip)
- Batch status transitions follow the documented lifecycle only (see `BUSINESS_RULES.md` §15).
- Large batches (≥50 candidates) must route to Quality Review before State Review (BR-04).
- Resubmission resets all prior district and quality approvals (BR-08, AS-04).

### Observability (always include)
- Every important action is written to the `AuditLog` table with: actor, action, affected entity, timestamp, reason (BR-14).

---

## Tech Stack Reference

| Component | Technology |
|---|---|
| Frontend | React + Vite |
| Backend | Node.js + Express + TypeScript |
| ORM | Prisma |
| Database | PostgreSQL |
| Cache | Redis |
| Queue | BullMQ |
| Real-time | Socket.io |
| Containers | Docker + Docker Compose |

---

*Source of truth: `CertiFlow_Hackathon_Problem_Statement.md`. All assumptions: `BUSINESS_RULES.md`.*
