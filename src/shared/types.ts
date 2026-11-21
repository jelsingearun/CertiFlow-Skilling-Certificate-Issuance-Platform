export type UserRole =
  | 'TRAINING_CENTRE'
  | 'DISTRICT_OFFICER'
  | 'QUALITY_TEAM'
  | 'STATE_OFFICE';

export type BatchStatus =
  | 'DRAFT'
  | 'SUBMITTED'
  | 'DISTRICT_REVIEW'
  | 'QUALITY_REVIEW'
  | 'STATE_REVIEW'
  | 'RETURNED'
  | 'REJECTED'
  | 'APPROVED'
  | 'PROCESSING'
  | 'ISSUED';

export type CertificateStatus = 'VALID' | 'CANCELLED';

export type WhatsAppStatus =
  | 'PENDING'
  | 'PROCESSING'
  | 'DELIVERED'
  | 'FAILED'
  | 'RETRY_PENDING';

export type WhatsAppProviderMode = 'flaky' | 'healthy' | 'outage';

const safeEnv = typeof process !== 'undefined' && process.env ? process.env : {};

export const LARGE_BATCH_THRESHOLD = Number(safeEnv.LARGE_BATCH_THRESHOLD || 50);
export const DISTRICT_APPROVAL_QUORUM = 2;
export const OVERDUE_THRESHOLD_HOURS = Number(safeEnv.OVERDUE_THRESHOLD_HOURS || 48);
export const WHATSAPP_MAX_RETRIES = Number(safeEnv.WHATSAPP_MAX_RETRIES || 3);
export const MAX_SPREADSHEET_BYTES = 5 * 1024 * 1024;
export const MAX_SPREADSHEET_ROWS = 500;
export const CERT_NUMBER_REGEX = /^CERT-\d{6}-[A-F0-9]{8}$/;

export interface DemoUser {
  id: string;
  name: string;
  role: UserRole;
  roleLabel: string;
  district: string;
  centreId: string | null;
  centreName: string | null;
  email: string;
}

export interface BatchSummary {
  id: string;
  batchCode: string;
  batchName: string;
  centreId: string;
  centreName: string;
  district: string;
  courseName: string;
  courseCode: string;
  cohortEndDate: string;
  status: BatchStatus;
  revisionRound: number;
  version: number;
  candidateCount: number;
  requiresQualityReview: boolean;
  districtApprovalsCount: number;
  districtApprovalsRequired: number;
  currentRoundApprovers: string[];
  stageEnteredAt: string;
  slaDeadlineAt: string;
  slaBreached: boolean;
  slaEscalatedAt: string | null;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
  issuedCount?: number;
  deliveredCount?: number;
  retryingCount?: number;
  failedCount?: number;
}

export interface BatchCandidateDTO {
  id: string;
  batchId: string;
  rowNumber: number;
  fullName: string;
  phone: string;
  dob: string;
  courseName: string;
  courseCode: string;
}

export interface BatchApprovalDTO {
  id: string;
  batchId: string;
  revisionRound: number;
  officerId: string;
  officerName: string;
  officerRole: UserRole;
  decision: 'APPROVED' | 'CLEARED' | 'RETURNED' | 'REJECTED';
  reason: string | null;
  superseded: boolean;
  createdAt: string;
}

export interface AuditEventDTO {
  id: string;
  requestId: string;
  batchId: string | null;
  certificateId: string | null;
  actorId: string;
  actorName: string;
  actorRole: string;
  action: string;
  reason: string | null;
  details: Record<string, unknown>;
  createdAt: string;
}

export interface CertificateDTO {
  id: string;
  certificateNumber: string;
  batchId: string;
  candidateId: string;
  candidateName: string;
  candidatePhone: string;
  courseName: string;
  courseCode: string;
  centreName: string;
  district: string;
  status: CertificateStatus;
  pdfSha256: string;
  downloadToken: string;
  issuedAt: string;
  cancelledAt: string | null;
  cancelledBy: string | null;
  cancelledByName: string | null;
  cancellationReason: string | null;
  whatsappStatus?: WhatsAppStatus | null;
  whatsappAttempts?: number;
}

export interface PublicVerificationResult {
  found: boolean;
  certificateNumber: string;
  status: 'VALID' | 'CANCELLED' | 'NOT_FOUND';
  courseName?: string;
  issuedAt?: string;
  cacheHit?: boolean;
  verifiedAt: string;
}

export interface CandidateDownloadMetadata {
  status: 'READY' | 'EXPIRED' | 'INVALID' | 'CANCELLED' | 'NOT_FOUND';
  certificateNumber: string;
  candidateName?: string;
  courseName?: string;
  issuedAt?: string;
  message?: string;
}

export interface WhatsAppDeliveryDTO {
  id: string;
  certificateId: string;
  certificateNumber: string;
  batchId: string;
  batchCode: string;
  courseName: string;
  recipientPhone: string;
  recipientName: string;
  status: WhatsAppStatus;
  attempts: number;
  maxAttempts: number;
  lastError: string | null;
  providerMessageId: string | null;
  messageBody: string;
  downloadToken: string;
  deliveredAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ValidationRowError {
  rowNumber: number;
  field: string;
  value: string;
  message: string;
}
