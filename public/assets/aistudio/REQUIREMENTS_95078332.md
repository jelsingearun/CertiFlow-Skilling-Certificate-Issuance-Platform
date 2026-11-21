# CertiFlow — Product Requirements Document

**Project:** CertiFlow – Skilling Certificate Issuance Platform  
**Client:** Pragati Skills Mission  
**Document:** Functional and Non-Functional Requirements  
**Version:** 1.0  
**Phase:** Phase 1 – Requirements Analysis

---

## 1. Product Overview

### 1.1 Problem Statement

Pragati Skills Mission currently manages certificate issuance through manual processes.

- Training centres email spreadsheets containing passed candidates.
- District officers approve batches through WhatsApp.
- Administrative staff manually prepare certificates using Word.
- Certificates are emailed individually.
- Employers have no reliable mechanism to verify certificate authenticity.

This creates delays, approval bottlenecks, limited accountability, duplicate or incorrect certificates and fraudulent certificate circulation.

### 1.2 Product Objective

CertiFlow is a centralized certificate issuance and verification platform designed to digitize the complete certificate lifecycle.

The platform must enable:

1. Training centres to upload and submit candidate batches.
2. District officers to review and approve batches.
3. Quality teams to scrutinize large batches.
4. State officials to provide final approval.
5. Candidates to receive and download certificates through WhatsApp.
6. Employers and the public to verify certificate authenticity without logging in.

The system must ensure that approvals are traceable, certificates are unique and cancelled certificates cannot be verified as genuine.

## 2. Project Scope

### 2.1 In-Scope Modules

| ID | Module | Description |
|---|---|---|
| M01 | User Access | Access for authorized internal users. |
| M02 | Batch Management | Create, upload, submit and track batches. |
| M03 | Spreadsheet Validation | Validate candidate records and identify invalid rows. |
| M04 | District Approval | Multi-officer district approval workflow. |
| M05 | Quality Review | Additional scrutiny for large batches. |
| M06 | State Approval | Final approval and certificate cancellation. |
| M07 | Certificate Generation | Generate unique candidate certificates. |
| M08 | WhatsApp Delivery | Deliver certificates using the stand-in provider. |
| M09 | Public Verification | Verify certificates without authentication. |
| M10 | Audit Trail | Maintain records of important activities and decisions. |
| M11 | Real-Time Updates | Reflect status changes without manual refresh. |
| M12 | Escalation | Identify batches pending for too long. |

### 2.2 Out-of-Scope Functionality

The following features are not specified in the original problem statement and are excluded from the current project scope:

- Payment processing.
- Course enrollment.
- Training centre fee management.
- Learning management systems.
- Attendance tracking.
- Examination management.
- Student performance analytics.
- Separate native mobile applications.
- Real WhatsApp Business account integration.
- Mandatory public cloud deployment.

## 3. User Roles and Responsibilities

| ID | User Role | Responsibilities |
|---|---|---|
| U01 | Training Centre | Create batches, upload candidate records, submit batches, track status and correct returned batches. |
| U02 | District Officer | Review batches and approve, reject or return them with reasons. |
| U03 | Quality Team | Perform additional scrutiny of large batches. |
| U04 | State Office | Provide final approval, monitor pending batches and cancel certificates. |
| U05 | Candidate | Receive and download certificates through WhatsApp. |
| U06 | Employer / Public | Verify certificate authenticity without logging in. |

### 3.1 Demo Accounts

The application must provide the following demo identities:

| Person | Role |
|---|---|
| Anika | Training Centre |
| Dev | District Officer |
| Meera | District Officer |
| Kabir | District Officer |
| Neha | Quality Team |
| Farah | State Office |

Reviewers must be able to switch between these identities and test their respective workflows.

## 4. Functional Requirements

### FR-01: Training Centre Management

The system must allow training centres to:

1. Create batches.
2. Add candidates to batches.
3. Upload candidate information through spreadsheets.
4. Submit batches for approval.
5. Track batch approval status.
6. View reasons when batches are returned.
7. Correct candidate or batch information.
8. Resubmit corrected batches.

### FR-02: Spreadsheet Upload and Validation

The system must:

1. Accept candidate spreadsheet uploads.
2. Validate uploaded candidate records.
3. Identify individual rows containing errors.
4. Display specific validation errors for each invalid row.
5. Prevent partial imports.
6. Ensure failed uploads do not leave incomplete candidate records.

### FR-03: District-Level Approval

The system must allow district officers to:

1. View batches awaiting review.
2. Review submitted batches.
3. Approve batches.
4. Reject batches.
5. Return batches with reasons.
6. View relevant approval history.

Additional requirements:

- District approval requires agreement from more than one officer.
- Simultaneous approval requests must not cause duplicate workflow transitions.
- Only authorized district officers can perform approval actions.

### FR-04: Quality Team Scrutiny

The system must:

1. Identify large batches.
2. Route eligible batches for additional scrutiny.
3. Allow quality-team members to review those batches.

### FR-05: State-Level Approval

The system must allow the state office to:

1. Review batches that have completed the required preceding stages.
2. Provide final approval.
3. View pending batches.
4. Identify batches that are stuck.
5. Cancel certificates that should not have been issued.

The state office has final approval authority.

### FR-06: Certificate Generation

The system must:

1. Generate certificates after final approval.
2. Generate one certificate for each eligible candidate.
3. Assign unique certificate numbers.
4. Prevent duplicate certificate generation.
5. Make certificates available for downloading.

### FR-07: WhatsApp Delivery

The system must:

1. Use the supplied stand-in WhatsApp provider.
2. Send certificates after issuance.
3. Handle provider failures.
4. Handle provider timeouts.
5. Support asynchronous background delivery.
6. Prevent duplicate certificate issuance during retries.

### FR-08: Certificate Cancellation

The system must allow the state office to:

1. Identify certificates requiring cancellation.
2. Cancel certificates.
3. Record cancellation decisions.
4. Ensure cancelled certificates are reported as invalid during public verification.

### FR-09: Public Certificate Verification

The system must:

1. Allow anyone to verify certificates without logging in.
2. Determine whether certificates are genuine.
3. Identify cancelled certificates.
4. Return the latest certificate status.
5. Avoid exposing unnecessary candidate information.

### FR-10: Audit Trail

The system must maintain records of important activities, including:

- Who performed the action.
- What action was performed.
- When the action occurred.
- Which batch or certificate was affected.
- Approval decisions.
- Rejection decisions.
- Return decisions.
- Resubmission activities.
- Certificate cancellation.

Every important decision must be traceable to an identifiable user and timestamp.

### FR-11: Real-Time Updates

The system must:

1. Reflect status changes as they happen.
2. Update relevant users when batch statuses change.
3. Avoid requiring manual page refreshes.

### FR-12: Pending Batch Monitoring and Escalation

The system must:

1. Track batches awaiting action.
2. Identify batches untouched for too long.
3. Inform senior officials about overdue batches.
4. Help identify approval bottlenecks.

## 5. Non-Functional Requirements

### NFR-01: Event-Driven Architecture

- System components must communicate through events.
- Slow or unreliable operations must not block users.
- Background processing must handle asynchronous tasks.
- Events must be processed reliably.

### NFR-02: Scalability

- Processing capacity must be expandable by adding instances.
- The system must remain correct when individual instances restart.
- Concurrent operations must not compromise data integrity.

### NFR-03: Containerization

- The entire application must run in containers.
- Dockerfiles must be included.
- Docker Compose must be included.
- The application must start locally using a single command.

### NFR-04: Reliability

- Background jobs must handle failures.
- Worker restarts must not cause duplicate certificate issuance.
- WhatsApp failures and timeouts must be handled.
- Retried operations must not create duplicate records.
- Application restarts must not corrupt workflow state.

### NFR-05: Security

The system must ensure:

1. Users can only access functions permitted by their roles.
2. Users cannot impersonate other users.
3. Unauthorized users cannot perform approval actions.
4. Candidate personal information is protected.
5. Public verification does not expose private information.
6. Tampered requests cannot bypass authorization.
7. Invalid inputs cannot compromise the system.

### NFR-06: Data Integrity

- Certificate numbers must be unique.
- Candidates must not receive duplicate certificates for the same certification record.
- Approval decisions must be recorded.
- Cancelled certificates must not appear genuine.
- Spreadsheet imports must be atomic.
- Concurrent approval requests must not create inconsistent workflow states.

### NFR-07: Observability

The system must support end-to-end traceability of:

- Batch submission.
- Batch approval.
- Quality review.
- State approval.
- Certificate generation.
- WhatsApp delivery.
- Certificate cancellation.

Failures and important system events must be identifiable.

### NFR-08: Testing

Automated tests must demonstrate:

- All six mandatory scenarios.
- Role-based access restrictions.
- Approval workflow correctness.
- Certificate uniqueness.
- Duplicate prevention.
- Failure handling.
- Data integrity.

## 6. Mandatory Technical Stack

| Component | Required Technology |
|---|---|
| Frontend | React with Vite |
| Backend | Node.js with Express and TypeScript |
| Database | PostgreSQL |
| ORM | Prisma or Drizzle |
| Database Migrations | Required |
| Caching | Redis |
| Background Jobs / Events | Queue or message broker |
| Containerization | Docker |
| Local Orchestration | Docker Compose |

The selected queue or message broker must be explained in the README.

## 7. Expected Production Load

The deployment plan must support the following expected load:

| Metric | Expected Capacity |
|---|---:|
| Registered Users | 100,000 |
| Daily Active Users | 10,000 |
| Batches Approved During Peak Hour | 500 |
| PDFs Generated During Peak Hour | 30,000 |
| WhatsApp Messages During Peak Hour | 30,000 |
| Public Verification | Thousands daily, arriving in bursts |

## 8. Deployment Plan Requirements

The project must include a `DEPLOYMENT.md` document covering:

1. Architecture diagram showing services, data stores and event flows.
2. Hosting decisions for each component and justification.
3. Horizontal scaling strategy.
4. Peak throughput limitations.
5. Backlog processing and recovery.
6. Worker crash handling.
7. Redis restart handling.
8. WhatsApp outage handling.
9. Slow database handling.
10. Certificate file storage and access control.
11. Monitoring and alerting.
12. Estimated monthly infrastructure cost.
13. Infrastructure trade-offs.

## 9. Project Submission Requirements

| ID | Deliverable | Requirement |
|---|---|---|
| D01 | Public GitHub Repository | Complete project source code. |
| D02 | Dockerfiles | Container configuration. |
| D03 | Docker Compose | Single-command local startup. |
| D04 | README.md | Requirements note, architecture and technical decisions. |
| D05 | SETUP.md | Fresh clone to running application with demo data and passing tests. |
| D06 | DEPLOYMENT.md | Production deployment plan. |
| D07 | Automated Tests | Tests covering critical scenarios and system restrictions. |
| D08 | Demo Video | Maximum two minutes. |
| D09 | Submission Form | Submit through the specified Google Form. |

**Deadline:** 2:30 PM, as specified in the original hackathon problem statement.

## 10. Source of Truth

The original hackathon problem statement is the primary source of truth.

Where exact business behaviour is not specified, implementation assumptions must be documented separately in `BUSINESS_RULES.md`.

No feature outside the stated project scope should be introduced without a clear justification.
