# CertiFlow — Business Rules and Workflow Definitions

**Project:** CertiFlow – Skilling Certificate Issuance Platform  
**Client:** Pragati Skills Mission  
**Document:** Business Rules, Workflow and Assumptions  
**Version:** 1.0  
**Phase:** Phase 1 – Requirements Analysis

---

## 1. Purpose

This document defines the business rules governing batch submission, district approvals, quality scrutiny, state approval, certificate issuance, WhatsApp delivery, certificate cancellation and public verification.

It distinguishes explicitly stated client requirements from proposed implementation assumptions.

## 2. User Roles

| User | Role | Permitted Responsibilities |
|---|---|---|
| Anika | Training Centre | Create, upload, submit, track, correct and resubmit batches. |
| Dev | District Officer | Review and make district-level decisions. |
| Meera | District Officer | Review and make district-level decisions. |
| Kabir | District Officer | Review and make district-level decisions. |
| Neha | Quality Team | Review large batches. |
| Farah | State Office | Final approval, monitoring and certificate cancellation. |

Candidates and employers/public users do not require internal application accounts for their stated functions.

## 3. Batch Management Rules

### BR-01: Batch Creation

1. Only authorized training centre users can create batches.
2. A batch must contain candidate information.
3. A batch must be submitted before entering the approval process.
4. Submitted batches must have a trackable status.
5. Training centres must be able to view their submitted batches.

### BR-02: Spreadsheet Upload and Validation

1. The system must accept candidate information through spreadsheets.
2. Every candidate row must be validated before import.
3. Invalid rows must be individually identified.
4. Validation errors must explain what is wrong.
5. A failed upload must not partially import candidate records.
6. Only successfully validated submissions can proceed.

**Implementation assumption:** Treat each spreadsheet import as an atomic operation. If validation fails, no candidate records from that import are committed.

## 4. District Approval Rules

### BR-03: Multiple Officer Approval

**Client requirement:**

A district-level decision requires agreement from more than one officer.

**Proposed implementation rules:**

1. At least two distinct district officers must approve a batch.
2. One officer cannot satisfy both approval requirements.
3. An officer cannot approve the same batch multiple times.
4. Each decision must be associated with the authenticated officer.
5. District approval is complete only when the required approvals are recorded.
6. Simultaneous approval requests must not create duplicate workflow transitions.
7. Only authorized district officers can perform district approval actions.

**Initial implementation assumption:** Two distinct approvals are required.

## 5. Large-Batch Quality Review Rules

### BR-04: Large-Batch Identification

**Proposed implementation rules:**

1. The system must identify large batches.
2. The initial threshold will be 50 candidates.
3. A batch containing 50 or more candidates will be classified as large.
4. The threshold must be configurable.
5. Large batches must be routed to the quality team.
6. State approval must wait until required quality scrutiny is complete.

The threshold of 50 candidates is not specified by the client. It is an initial implementation assumption.

### BR-05: Quality Review Decisions

**Proposed implementation rules:**

1. Only authorized quality-team users can review assigned batches.
2. Quality review must be recorded.
3. Quality clearance is required for large batches.
4. A batch requiring correction must be returned through the documented correction workflow.
5. A batch cannot proceed to state approval before required quality clearance.

**Unresolved:** The original problem statement does not specify whether quality officers can reject batches, return batches or only provide clearance.

## 6. Rejection and Return Rules

### BR-06: Returning a Batch

1. An authorized officer can return a batch for correction.
2. A return decision must include a reason.
3. The training centre must be able to view the reason.
4. The training centre must be able to correct the batch.
5. The corrected batch must be resubmitted for review.
6. The return decision must remain in the audit history.

### BR-07: Rejecting a Batch

1. An authorized district officer can reject a batch.
2. Rejection must include a reason.
3. Rejection must be recorded in the audit history.
4. A rejected batch cannot proceed through the normal approval workflow.

**Implementation assumption:** Rejected batches are terminal in the normal workflow. Any exceptional reopening procedure requires a separately documented state-office decision.

## 7. Resubmission Rules

### BR-08: Handling Previous Approvals

When a returned batch is corrected and resubmitted:

1. The centre must submit the corrected candidate information.
2. The system must create a distinguishable resubmission history.
3. Previous decisions must remain available for auditing.
4. Previous district approvals must not automatically authorize the corrected batch.
5. The batch must undergo the required approval stages again.

**Proposed decision:** Reset all previous district and quality approvals after resubmission.

**Reason:** Changes to candidate data can affect the validity of previous decisions.

## 8. State Approval Rules

### BR-09: Final Approval

1. State approval is the final authorization.
2. A batch must complete the required district approval stage.
3. Large batches must complete required quality scrutiny.
4. Only authorized state-office users can provide final approval.
5. Certificates cannot be generated before final approval.
6. State officials must be able to monitor pending batches.
7. State officials must be able to identify overdue batches.
8. Every state decision must be recorded.

## 9. Certificate Generation Rules

### BR-10: Certificate Issuance

1. Certificates can be generated only after final approval.
2. Every eligible candidate receives one certificate per certification record.
3. Every certificate must have a unique certificate number.
4. Reprocessing must not create duplicate certificates.
5. Certificates must remain associated with their original batch.
6. Certificate generation must be traceable.
7. Generated certificates must be available for candidate download.

## 10. WhatsApp Delivery Rules

### BR-11: Certificate Notification

1. Certificate delivery must happen after certificate issuance.
2. The system must use the provided stand-in WhatsApp provider.
3. Delivery must run asynchronously.
4. Provider failures must be handled.
5. Provider timeouts must be handled.
6. Failed or timed-out attempts must be eligible for retry.
7. Delivery status must be recorded.
8. Retrying delivery must not generate another certificate.

**Implementation assumption:** Delivery attempts should be idempotent, and retry limits should be configurable.

## 11. Certificate Cancellation Rules

### BR-12: Cancellation Authority

1. Only authorized state-office users can cancel certificates.
2. Cancellation must include a reason.
3. The cancellation actor must be recorded.
4. The cancellation timestamp must be recorded.
5. The certificate's historical record must be retained.
6. A cancelled certificate must not be reported as genuine.
7. Public verification must reflect the latest cancellation status.

**Implementation assumption:** Individual certificate cancellation is supported initially. The original problem statement does not explicitly specify whether entire batches can be cancelled.

## 12. Public Verification Rules

### BR-13: Certificate Authenticity

1. Public verification must not require login.
2. Verification must check the authoritative certificate record.
3. Valid certificates must be identified as genuine.
4. Cancelled certificates must be identified as invalid.
5. Unrecognized certificate identifiers must not be treated as genuine.
6. Verification must return the latest certificate status.
7. Candidate personal information must not be unnecessarily exposed.

## 13. Audit Trail Rules

### BR-14: Decision Traceability

The system must record important business activities.

Each relevant record must contain:

- Acting user.
- Action performed.
- Affected batch or certificate.
- Timestamp.
- Decision or status change.
- Reason, where applicable.

Important actions include:

1. Batch submission.
2. Batch return.
3. Batch rejection.
4. District approval.
5. Quality review.
6. State approval.
7. Certificate generation.
8. WhatsApp delivery attempts.
9. Certificate cancellation.
10. Batch resubmission.

Historical decisions must remain traceable.

## 14. Pending Batch and Escalation Rules

### BR-15: Overdue Batch Monitoring

1. The system must track how long a batch remains pending.
2. A configurable waiting-time threshold determines overdue status.
3. Senior officials must be informed when a batch becomes overdue.
4. Escalation must not require manual chasing.
5. The escalation activity must be traceable.

**Unresolved:** The client has not specified the exact waiting-time threshold or escalation recipient.

## 15. Batch Lifecycle Definitions

The following are proposed internal workflow statuses.

| Status | Definition |
|---|---|
| Draft | Training centre is preparing a batch. |
| Submitted | Training centre has submitted the batch. |
| District Review | District officers are reviewing the batch. |
| Quality Review | Batch is undergoing additional scrutiny. |
| State Review | Batch is awaiting final state decision. |
| Returned | Batch requires correction. |
| Rejected | Batch has been rejected. |
| Approved | Final state approval has been granted. |
| Processing | Certificate generation is in progress. |
| Issued | Certificate generation and issuance are completed. |

Certificate statuses are maintained separately:

| Certificate Status | Definition |
|---|---|
| Valid | Certificate is currently genuine. |
| Cancelled | Certificate has been invalidated. |

WhatsApp delivery statuses are maintained separately:

| Delivery Status | Definition |
|---|---|
| Pending | Message is waiting for processing. |
| Processing | Delivery is being attempted. |
| Delivered | Provider confirms delivery. |
| Failed | Delivery attempt failed. |
| Retry Pending | Another delivery attempt is scheduled. |

These status definitions are proposed implementation details, not explicitly prescribed client terminology.

## 16. Assumptions Register

| ID | Assumption | Decision |
|---|---|---|
| AS-01 | District approval count | Minimum two distinct officers. |
| AS-02 | Large-batch threshold | 50 candidates or more. |
| AS-03 | Quality scrutiny | Mandatory for large batches. |
| AS-04 | Resubmission | Reset previous approvals. |
| AS-05 | Officer return | Return requires a reason. |
| AS-06 | State approval | Required before certificate issuance. |
| AS-07 | Certificate cancellation | Individual certificate cancellation. |
| AS-08 | Escalation | Configurable overdue threshold. |
| AS-09 | Certificate uniqueness | One certificate per candidate certification record. |
| AS-10 | WhatsApp retry | Retry failed and timed-out delivery attempts. |
| AS-11 | Quality decision | Quality clearance required before state review. |
| AS-12 | Rejection | Rejected batches cannot proceed through normal resubmission. |

## 17. Unresolved Business Questions

| ID | Area | Question |
|---|---|---|
| Q01 | District Approval | Exactly how many officers must approve? |
| Q02 | Large Batches | What is the official large-batch threshold? |
| Q03 | Quality Review | Can the quality team reject, return or only clear batches? |
| Q04 | Rejection | Can a rejected batch be resubmitted? |
| Q05 | Resubmission | Should all previous approvals reset or should some be retained? |
| Q06 | Certificate | What exact information must appear on a certificate? |
| Q07 | Cancellation | Can an entire batch or only individual certificates be cancelled? |
| Q08 | Escalation | What is the maximum permitted waiting time? |
| Q09 | WhatsApp | What retry limits and intervals should be used? |
| Q10 | Spreadsheet | What are the mandatory candidate spreadsheet columns? |
| Q11 | Authentication | What authentication mechanism should internal users use? |
| Q12 | Verification | What information should public verification display? |

## 18. Change Management

Any change to a business rule must be documented.

When a rule changes:

1. Update the relevant rule.
2. Update the assumptions register.
3. Update the affected acceptance criteria.
4. Check for conflicts with other business rules.
5. Record the reason for the change.

The original hackathon problem statement remains the primary source of truth.
