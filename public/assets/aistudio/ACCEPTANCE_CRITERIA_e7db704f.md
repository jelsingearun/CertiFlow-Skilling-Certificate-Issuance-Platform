# CertiFlow — Acceptance Criteria and Test Scenarios

**Project:** CertiFlow – Skilling Certificate Issuance Platform  
**Client:** Pragati Skills Mission  
**Document:** Acceptance Criteria and Validation Scenarios  
**Version:** 1.0  
**Phase:** Phase 1 – Requirements Analysis

---

## 1. Purpose

This document defines the conditions that must be satisfied for CertiFlow to be considered functionally correct.

It covers:

1. The six mandatory scenarios specified in the hackathon problem statement.
2. Role-based access restrictions.
3. Business workflow correctness.
4. Data integrity.
5. Certificate uniqueness.
6. Background processing and failure handling.
7. Public certificate verification.
8. Auditability.

Every acceptance criterion must be testable.

## 2. Mandatory Acceptance Scenarios

### AC-01: Spreadsheet Upload with Invalid Rows

**Scenario:** A training centre uploads a spreadsheet containing valid and invalid candidate records.

**Given:**
- An authorized training centre user is logged in.
- A spreadsheet contains multiple candidate records.
- Some rows contain invalid or incomplete information.

**When:**
- The training centre uploads the spreadsheet.

**Then:**
- The system validates the uploaded records.
- Every invalid row is identified.
- Each invalid row displays its specific error.
- The system does not partially import the batch.
- No incomplete candidate records are committed.
- The training centre can correct the spreadsheet and upload it again.

**Pass condition:** All invalid rows are identified and the failed import leaves no partially imported candidate records.

### AC-02: Simultaneous District Officer Approvals

**Scenario:** Two district officers approve the same batch at the same time.

**Given:**
- A batch is waiting for district approval.
- Two distinct authorized district officers are available.
- Both officers have permission to approve the batch.

**When:**
- Both officers submit approval requests simultaneously.

**Then:**
- Both valid approval decisions are recorded.
- Each decision is associated with the correct officer.
- The batch advances only once after the required approvals are satisfied.
- No duplicate workflow transition occurs.
- No approval decision is silently overwritten.

**Pass condition:** Both approvals are recorded, and exactly one valid transition to the next workflow stage occurs.

### AC-03: Certificate Generation and WhatsApp Delivery

**Scenario:** A batch containing 60 candidates receives final approval.

**Given:**
- The batch contains 60 eligible candidates.
- All required approval stages are completed.
- The stand-in WhatsApp provider is available but may fail or time out.

**When:**
- The state office grants final approval.

**Then:**
- The system generates 60 unique certificates.
- Every candidate has exactly one certificate.
- Certificate generation is processed asynchronously.
- WhatsApp delivery is attempted for all eligible candidates.
- Failed or timed-out messages are eligible for retry.
- Retrying delivery does not generate duplicate certificates.
- Delivery status is recorded for each candidate.

**Pass condition:** Exactly 60 unique certificates exist, and each candidate receives exactly one certificate despite provider failures and retries.

### AC-04: Certificate Cancellation and Public Verification

**Scenario:** The state office cancels a certificate that should not have been issued.

**Given:**
- A previously issued certificate exists.
- An authorized state-office user is logged in.
- A valid cancellation reason is provided.

**When:**
- The state-office user cancels the certificate.
- An employer verifies the same certificate afterward.

**Then:**
- The certificate status changes to cancelled.
- The cancellation actor is recorded.
- The cancellation timestamp is recorded.
- The cancellation reason is recorded.
- Public verification identifies the certificate as invalid.
- The certificate is not reported as genuine.

**Pass condition:** Public verification immediately reflects the latest cancelled status.

### AC-05: Overdue Batch Escalation

**Scenario:** A batch remains untouched with an officer for too long.

**Given:**
- A submitted batch is waiting for an officer.
- The batch has exceeded the configured waiting-time threshold.
- The batch has not received the required action.

**When:**
- The overdue monitoring process identifies the batch.

**Then:**
- The batch is identified as overdue.
- A senior official is informed.
- The escalation is recorded.
- The batch remains available for the appropriate officer action.

**Pass condition:** A senior official is informed without requiring someone to manually chase the officer.

### AC-06: Returned Batch Correction and Resubmission

**Scenario:** An officer returns a batch, and the training centre corrects and resubmits it.

**Given:**
- A batch has entered district review.
- At least one approval decision has been recorded.
- An authorized officer returns the batch with a reason.

**When:**
- The training centre corrects the batch.
- The training centre resubmits it.

**Then:**
- The return reason is available to the training centre.
- Corrected candidate information is submitted.
- The previous decision history remains available.
- Previous approvals are reset according to the documented resubmission rule.
- The batch re-enters the required approval workflow.
- Previous approvals are not incorrectly reused.

**Pass condition:** The resubmitted batch follows the documented approval-reset policy, and the historical decisions remain traceable.

## 3. Role-Based Access Control Tests

### AC-07: Training Centre Permissions

**Given:**
- Anika is logged in as a training centre user.

**When:**
- Anika attempts to create, upload, submit or resubmit a batch.

**Then:**
- Authorized training-centre actions are permitted.
- District approval actions are denied.
- Quality review actions are denied.
- State approval actions are denied.
- Certificate cancellation actions are denied.

**Pass condition:** Anika can perform only authorized training-centre actions.

### AC-08: District Officer Permissions

**Given:**
- Dev, Meera or Kabir is logged in as a district officer.

**When:**
- The officer accesses district approval functionality.

**Then:**
- Authorized district review actions are permitted.
- Training-centre-only management actions are denied.
- State approval actions are denied.
- Certificate cancellation actions are denied.

**Pass condition:** District officers cannot perform state-office actions.

### AC-09: Quality Team Permissions

**Given:**
- Neha is logged in as a quality-team member.

**When:**
- Neha accesses large batches requiring quality scrutiny.

**Then:**
- Authorized quality-review actions are permitted.
- District approval actions are denied.
- Final state approval actions are denied.
- Certificate cancellation actions are denied.

**Pass condition:** Quality-team permissions remain restricted to quality-review responsibilities.

### AC-10: State Office Permissions

**Given:**
- Farah is logged in as a state-office user.

**When:**
- Farah accesses state-level functionality.

**Then:**
- Final approval actions are permitted.
- Pending batch monitoring is permitted.
- Authorized certificate cancellation is permitted.
- District-level approval actions cannot be performed as a district officer.

**Pass condition:** State-office authority is enforced without allowing identity impersonation.

## 4. Data Integrity Tests

### AC-11: Unique Certificate Numbers

**Given:**
- Multiple candidates are eligible for certificate generation.

**When:**
- Certificates are generated.

**Then:**
- Every certificate has a unique number.
- No two certificates share the same number.
- The database prevents duplicate certificate numbers.

**Pass condition:** No duplicate certificate numbers exist.

### AC-12: Duplicate Certificate Prevention

**Given:**
- A candidate already has an issued certificate for a certification record.

**When:**
- The same batch-processing operation is repeated.

**Then:**
- The existing certificate is retained.
- No additional certificate is generated.
- The operation does not create duplicate candidate certification records.

**Pass condition:** Exactly one certificate exists for the same certification record.

### AC-13: Unauthorized Identity Changes

**Given:**
- A user is authenticated.

**When:**
- The user modifies request information to impersonate another user.

**Then:**
- The system does not trust the modified identity information.
- The action is denied.
- The authenticated user's identity remains authoritative.

**Pass condition:** A user cannot perform actions as another user by modifying request data.

### AC-14: Atomic Spreadsheet Import

**Given:**
- A spreadsheet contains invalid candidate records.

**When:**
- The system attempts to process the upload.

**Then:**
- Invalid imports do not partially modify persistent candidate data.
- Failed uploads do not leave incomplete batches.
- The upload result reports the relevant validation errors.

**Pass condition:** Import succeeds completely or fails without partial import.

## 5. Workflow Correctness Tests

### AC-15: District Approval Threshold

**Given:**
- A batch requires two distinct district approvals.

**When:**
- Only one district officer approves.

**Then:**
- The batch remains in district review.
- The next approval stage is not entered.

**Pass condition:** One approval is insufficient.

### AC-16: Duplicate Officer Approval

**Given:**
- A district officer has already approved a batch.

**When:**
- The same officer attempts another approval.

**Then:**
- The duplicate approval is rejected or treated idempotently.
- The approval count does not increase.

**Pass condition:** One officer contributes at most one valid approval per approval cycle.

### AC-17: Quality Review Requirement

**Given:**
- A batch meets the configured large-batch threshold.

**When:**
- District approval is completed.

**Then:**
- The batch enters quality review.
- State approval remains unavailable until quality clearance is recorded.

**Pass condition:** A large batch cannot bypass required quality scrutiny.

### AC-18: State Approval Requirement

**Given:**
- A batch has not completed the required approval stages.

**When:**
- Certificate generation is requested.

**Then:**
- Certificate generation is not permitted.
- The batch remains in its current workflow state.

**Pass condition:** Certificates cannot be generated before final state approval.

### AC-19: Rejection Handling

**Given:**
- An authorized district officer rejects a batch.

**When:**
- The rejection is submitted.

**Then:**
- A rejection reason is recorded.
- The batch enters the rejected state.
- The batch cannot proceed through the normal approval workflow.

**Pass condition:** Rejected batches do not progress through normal approval.

## 6. Background Processing and Failure Tests

### AC-20: Worker Restart

**Given:**
- A background worker is processing certificate-generation or WhatsApp jobs.

**When:**
- The worker stops unexpectedly and is restarted.

**Then:**
- Pending jobs remain recoverable.
- Already completed operations are not duplicated.
- Processing can continue after restart.

**Pass condition:** Worker restart does not compromise certificate uniqueness or processing correctness.

### AC-21: Redis Restart

**Given:**
- Background jobs are waiting for processing.

**When:**
- Redis restarts.

**Then:**
- The system recovers according to the documented queue persistence and recovery strategy.
- Pending work is not silently lost.
- Duplicate processing does not create duplicate certificates.

**Pass condition:** The system handles Redis restart without violating business invariants.

### AC-22: WhatsApp Provider Failure

**Given:**
- A certificate exists.
- The WhatsApp stand-in provider returns a failure.

**When:**
- The system attempts delivery.

**Then:**
- The delivery attempt is recorded.
- The failure does not block certificate generation.
- A retry can be scheduled.

**Pass condition:** Provider failure does not block the user-facing workflow or create another certificate.

### AC-23: WhatsApp Provider Timeout

**Given:**
- A WhatsApp delivery request has been submitted.

**When:**
- The provider times out.

**Then:**
- The system handles the timeout.
- The delivery status is updated appropriately.
- Retrying does not generate another certificate.
- The system handles the possibility that the provider accepted the original message despite the timeout.

**Pass condition:** Timeout handling does not cause duplicate certificate issuance or uncontrolled duplicate delivery.

## 7. Public Verification Tests

### AC-24: Valid Certificate

**Given:**
- A genuine certificate exists and has not been cancelled.

**When:**
- An employer verifies its certificate number.

**Then:**
- The certificate is identified as genuine.
- Only necessary verification information is displayed.

**Pass condition:** Genuine certificates are correctly identified.

### AC-25: Cancelled Certificate

**Given:**
- A certificate has been cancelled.

**When:**
- An employer verifies its certificate number.

**Then:**
- The certificate is reported as cancelled and invalid.
- It is not displayed as genuine.

**Pass condition:** Cancelled certificates cannot pass public verification.

### AC-26: Unknown Certificate

**Given:**
- A certificate number does not exist in the system.

**When:**
- An employer verifies it.

**Then:**
- The certificate is reported as unrecognized or invalid.
- It is not treated as genuine.

**Pass condition:** Unknown certificate identifiers cannot be verified as genuine.

### AC-27: Public Privacy

**Given:**
- A person accesses public verification without authentication.

**When:**
- The person verifies a certificate.

**Then:**
- Only necessary verification information is returned.
- Unnecessary candidate personal details are not exposed.
- Internal approval information is not exposed.

**Pass condition:** Public verification does not disclose unnecessary private information.

## 8. Audit Trail Tests

### AC-28: Approval Audit Record

**Given:**
- An authorized officer approves a batch.

**When:**
- The approval is successfully recorded.

**Then:**
- The acting user is recorded.
- The batch identifier is recorded.
- The action is recorded.
- The timestamp is recorded.

**Pass condition:** The approval decision can be traced to its actor and time.

### AC-29: Return and Rejection Audit Record

**Given:**
- An authorized officer returns or rejects a batch.

**When:**
- The decision is submitted.

**Then:**
- The responsible officer is recorded.
- The decision is recorded.
- The reason is recorded.
- The timestamp is recorded.

**Pass condition:** The complete decision history is available.

### AC-30: Certificate Cancellation Audit Record

**Given:**
- A state-office user cancels a certificate.

**When:**
- Cancellation succeeds.

**Then:**
- The responsible state official is recorded.
- The certificate identifier is recorded.
- The cancellation reason is recorded.
- The timestamp is recorded.

**Pass condition:** Every cancellation can be traced.

## 9. Real-Time Update Tests

### AC-31: Batch Status Update

**Given:**
- Two authorized users are viewing relevant batch information.

**When:**
- One user performs an action that changes the batch status.

**Then:**
- The relevant users receive the updated status.
- Manual page refresh is not required.

**Pass condition:** Status changes are reflected without manual refresh.

## 10. Escalation Tests

### AC-32: Pending Batch Escalation

**Given:**
- A batch is pending with an officer.
- Its configured waiting-time threshold has been exceeded.

**When:**
- The monitoring process evaluates overdue batches.

**Then:**
- The batch is identified as overdue.
- A senior official is informed.
- The escalation is recorded.

**Pass condition:** An overdue batch triggers the required escalation.

## 11. Acceptance Summary

| Category | Acceptance Criteria |
|---|---|
| Mandatory Hackathon Scenarios | AC-01 to AC-06 |
| Role-Based Access | AC-07 to AC-10 |
| Data Integrity | AC-11 to AC-14 |
| Workflow Correctness | AC-15 to AC-19 |
| Background Processing | AC-20 to AC-23 |
| Public Verification | AC-24 to AC-27 |
| Audit Trail | AC-28 to AC-30 |
| Real-Time Updates | AC-31 |
| Escalation | AC-32 |

**Total acceptance criteria: 32**

## 12. Definition of Done

The project will satisfy Phase 1 acceptance planning when:

1. All six mandatory scenarios have measurable expected outcomes.
2. All defined user roles have permission tests.
3. Approval workflow behaviour is documented.
4. Spreadsheet import integrity is testable.
5. Certificate uniqueness is testable.
6. Cancellation and verification behaviour is testable.
7. Background failure scenarios are documented.
8. Auditability is testable.
9. Real-time updates are testable.
10. Escalation behaviour is testable.

These acceptance criteria will serve as the baseline for automated unit, integration and end-to-end tests in later development phases.

---

**Document Status:** Phase 1 acceptance criteria prepared.

**Important:** Some scenarios test implementation assumptions, not additional client requirements. Those assumptions must remain consistent with `BUSINESS_RULES.md`.
