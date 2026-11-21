import crypto from 'node:crypto';
import * as XLSX from 'xlsx';
import {
  type BatchStatus,
  CERT_NUMBER_REGEX,
  type DemoUser,
  DISTRICT_APPROVAL_QUORUM,
  LARGE_BATCH_THRESHOLD,
  MAX_SPREADSHEET_ROWS,
  type PublicVerificationResult,
  type ValidationRowError,
} from '../shared/types';

export interface ParsedCandidateRow {
  rowNumber: number;
  fullName: string;
  phone: string;
  dob: string;
  courseName: string;
  courseCode: string;
}

export interface SpreadsheetParseResult {
  valid: boolean;
  rows: ParsedCandidateRow[];
  errors: ValidationRowError[];
}

export function normalizeHeaderName(raw: string): string {
  return raw
    .replace(/^\uFEFF/, '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

const HEADER_ALIASES: Record<string, keyof Omit<ParsedCandidateRow, 'rowNumber'>> = {
  name: 'fullName',
  fullname: 'fullName',
  candidatename: 'fullName',
  phone: 'phone',
  phonenumber: 'phone',
  mobile: 'phone',
  mobilenumber: 'phone',
  whatsapp: 'phone',
  dob: 'dob',
  dateofbirth: 'dob',
  birthdate: 'dob',
  coursename: 'courseName',
  course: 'courseName',
  coursecode: 'courseCode',
  code: 'courseCode',
};

export function normalizeIndianPhone(raw: string): string | null {
  const cleaned = raw.replace(/[\s\-().]/g, '');
  if (/^\+91[6-9]\d{9}$/.test(cleaned)) return cleaned;
  if (/^91[6-9]\d{9}$/.test(cleaned)) return `+${cleaned}`;
  if (/^0[6-9]\d{9}$/.test(cleaned)) return `+91${cleaned.slice(1)}`;
  if (/^[6-9]\d{9}$/.test(cleaned)) return `+91${cleaned}`;
  return null;
}

export function normalizePastDate(raw: string, referenceNow = new Date()): string | null {
  const trimmed = raw.trim();
  let year = 0;
  let month = 0;
  let day = 0;

  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    const parts = trimmed.split('-').map(Number);
    [year, month, day] = parts;
  } else if (/^\d{2}\/\d{2}\/\d{4}$/.test(trimmed)) {
    const parts = trimmed.split('/').map(Number);
    [day, month, year] = parts;
  } else {
    return null;
  }

  if (month < 1 || month > 12 || day < 1 || day > 31 || year < 1920) return null;
  const dt = new Date(Date.UTC(year, month - 1, day));
  if (
    dt.getUTCFullYear() !== year ||
    dt.getUTCMonth() !== month - 1 ||
    dt.getUTCDate() !== day
  ) {
    return null;
  }

  // Strictly in the past (before today UTC)
  const todayUtc = Date.UTC(
    referenceNow.getUTCFullYear(),
    referenceNow.getUTCMonth(),
    referenceNow.getUTCDate()
  );
  if (dt.getTime() >= todayUtc) {
    return null;
  }

  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

export function parseCsvLine(line: string): string[] {
  const result: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      result.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  result.push(current.trim());
  return result;
}

export function extractRawRowsFromCsv(csvText: string): string[][] {
  const cleanText = csvText.replace(/^\uFEFF/, '').trim();
  if (!cleanText) return [];
  const lines = cleanText.split(/\r?\n/).filter((l) => l.trim().length > 0);
  return lines.map(parseCsvLine);
}

export function extractRawRowsFromBuffer(buffer: Buffer, filename?: string): string[][] {
  const lower = (filename || '').toLowerCase();
  if (lower.endsWith('.xlsx') || (buffer.length >= 4 && buffer[0] === 0x50 && buffer[1] === 0x4b)) {
    const wb = XLSX.read(buffer, { type: 'buffer' });
    const firstSheet = wb.SheetNames[0];
    if (!firstSheet) return [];
    const rows = XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets[firstSheet], {
      header: 1,
      defval: '',
    });
    return rows
      .map((r) => r.map((cell) => String(cell ?? '').trim()))
      .filter((r) => r.some((cell) => cell.length > 0));
  }
  return extractRawRowsFromCsv(buffer.toString('utf-8'));
}

export function validateSpreadsheetMatrix(rawRows: string[][]): SpreadsheetParseResult {
  const errors: ValidationRowError[] = [];

  if (rawRows.length < 2) {
    return {
      valid: false,
      rows: [],
      errors: [
        {
          rowNumber: 1,
          field: 'file',
          value: '',
          message: 'Spreadsheet must contain a header row and at least one candidate row.',
        },
      ],
    };
  }

  if (rawRows.length - 1 > MAX_SPREADSHEET_ROWS) {
    return {
      valid: false,
      rows: [],
      errors: [
        {
          rowNumber: 1,
          field: 'file',
          value: String(rawRows.length - 1),
          message: `Maximum ${MAX_SPREADSHEET_ROWS} candidate rows permitted per upload.`,
        },
      ],
    };
  }

  const headerRow = rawRows[0];
  const columnMap = new Map<keyof Omit<ParsedCandidateRow, 'rowNumber'>, number>();

  headerRow.forEach((col, index) => {
    const normalized = normalizeHeaderName(col);
    const mapped = HEADER_ALIASES[normalized];
    if (mapped && !columnMap.has(mapped)) {
      columnMap.set(mapped, index);
    }
  });

  const requiredFields: (keyof Omit<ParsedCandidateRow, 'rowNumber'>)[] = [
    'fullName',
    'phone',
    'dob',
    'courseName',
    'courseCode',
  ];

  const missingHeaders = requiredFields.filter((f) => !columnMap.has(f));
  if (missingHeaders.length > 0) {
    return {
      valid: false,
      rows: [],
      errors: missingHeaders.map((field) => ({
        rowNumber: 1,
        field,
        value: headerRow.join(', '),
        message: `Missing required column header for "${field}". Expected columns: Name, Phone Number, Date of Birth, Course Name, Course Code.`,
      })),
    };
  }

  const parsedRows: ParsedCandidateRow[] = [];
  const seenPhones = new Map<string, number>();

  for (let i = 1; i < rawRows.length; i++) {
    const rowNumber = i + 1;
    const row = rawRows[i];

    const fullNameRaw = (row[columnMap.get('fullName')!] ?? '').trim();
    const phoneRaw = (row[columnMap.get('phone')!] ?? '').trim();
    const dobRaw = (row[columnMap.get('dob')!] ?? '').trim();
    const courseNameRaw = (row[columnMap.get('courseName')!] ?? '').trim();
    const courseCodeRaw = (row[columnMap.get('courseCode')!] ?? '').trim().toUpperCase();

    let rowHasError = false;

    if (fullNameRaw.length < 2 || fullNameRaw.length > 100 || /^\d+$/.test(fullNameRaw)) {
      errors.push({
        rowNumber,
        field: 'name',
        value: fullNameRaw,
        message: 'Name must be 2–100 characters and cannot be numbers only.',
      });
      rowHasError = true;
    }

    const normalizedPhone = normalizeIndianPhone(phoneRaw);
    if (!normalizedPhone) {
      errors.push({
        rowNumber,
        field: 'phone',
        value: phoneRaw,
        message: 'Phone must be a valid E.164 (+91XXXXXXXXXX) or 10-digit Indian mobile number.',
      });
      rowHasError = true;
    } else if (seenPhones.has(normalizedPhone)) {
      errors.push({
        rowNumber,
        field: 'phone',
        value: phoneRaw,
        message: `Duplicate phone number (${normalizedPhone}); already appeared on row ${seenPhones.get(normalizedPhone)}.`,
      });
      rowHasError = true;
    } else {
      seenPhones.set(normalizedPhone, rowNumber);
    }

    const normalizedDob = normalizePastDate(dobRaw);
    if (!normalizedDob) {
      errors.push({
        rowNumber,
        field: 'dob',
        value: dobRaw,
        message: 'Date of Birth must be DD/MM/YYYY or YYYY-MM-DD and strictly in the past.',
      });
      rowHasError = true;
    }

    if (courseNameRaw.length < 2 || courseNameRaw.length > 100) {
      errors.push({
        rowNumber,
        field: 'courseName',
        value: courseNameRaw,
        message: 'Course Name must be 2–100 characters.',
      });
      rowHasError = true;
    }

    if (!/^[A-Z0-9]{2,20}$/.test(courseCodeRaw)) {
      errors.push({
        rowNumber,
        field: 'courseCode',
        value: courseCodeRaw,
        message: 'Course Code must be 2–20 alphanumeric characters.',
      });
      rowHasError = true;
    }

    if (!rowHasError && normalizedPhone && normalizedDob) {
      parsedRows.push({
        rowNumber,
        fullName: fullNameRaw,
        phone: normalizedPhone,
        dob: normalizedDob,
        courseName: courseNameRaw,
        courseCode: courseCodeRaw,
      });
    }
  }

  return {
    valid: errors.length === 0,
    rows: errors.length === 0 ? parsedRows : [],
    errors,
  };
}

export function requiresQualityScrutiny(candidateCount: number): boolean {
  return candidateCount >= LARGE_BATCH_THRESHOLD;
}

export interface TransitionCheckInput {
  actor: DemoUser;
  batch: {
    status: BatchStatus;
    district: string;
    centreId: string | null;
    candidateCount: number;
    requiresQualityReview: boolean;
  };
  action: 'SUBMIT' | 'APPROVE' | 'CLEAR' | 'RETURN' | 'REJECT';
  currentRoundApprovalsCount: number;
  actorAlreadyApprovedCurrentRound: boolean;
  reason?: string;
}

export interface TransitionDecision {
  allowed: boolean;
  httpStatus?: number;
  error?: string;
  nextStatus?: BatchStatus;
  newRevisionRoundIncrement?: number;
  supersedePriorApprovals?: boolean;
}

export function evaluateBatchTransition(input: TransitionCheckInput): TransitionDecision {
  const { actor, batch, action, currentRoundApprovalsCount, actorAlreadyApprovedCurrentRound, reason } = input;

  if (action === 'SUBMIT') {
    if (actor.role !== 'TRAINING_CENTRE') {
      return { allowed: false, httpStatus: 403, error: 'Only a training centre can submit or resubmit a batch.' };
    }
    if (actor.centreId !== batch.centreId) {
      return { allowed: false, httpStatus: 403, error: 'You cannot submit a batch belonging to another training centre.' };
    }
    if (batch.status !== 'DRAFT' && batch.status !== 'RETURNED') {
      return {
        allowed: false,
        httpStatus: 409,
        error: `Batch in status "${batch.status}" cannot be submitted.`,
      };
    }
    if (batch.candidateCount <= 0) {
      return { allowed: false, httpStatus: 422, error: 'Cannot submit a batch with 0 candidates.' };
    }
    const isResubmission = batch.status === 'RETURNED';
    return {
      allowed: true,
      nextStatus: 'DISTRICT_REVIEW',
      newRevisionRoundIncrement: isResubmission ? 1 : 0,
      supersedePriorApprovals: isResubmission,
    };
  }

  if ((action === 'RETURN' || action === 'REJECT') && (!reason || reason.trim().length < 5)) {
    return {
      allowed: false,
      httpStatus: 422,
      error: 'A clear reason (at least 5 characters) is required when returning or rejecting a batch.',
    };
  }

  if (batch.status === 'DISTRICT_REVIEW') {
    if (actor.role !== 'DISTRICT_OFFICER') {
      return {
        allowed: false,
        httpStatus: 403,
        error: 'Only District Officers can review batches in District Review.',
      };
    }
    if (action === 'CLEAR') {
      return { allowed: false, httpStatus: 403, error: 'District Officers use Approve, Return, or Reject.' };
    }
    if (actorAlreadyApprovedCurrentRound) {
      return {
        allowed: false,
        httpStatus: 409,
        error: 'You have already recorded a decision on this batch for the current revision round.',
      };
    }
    if (action === 'RETURN') return { allowed: true, nextStatus: 'RETURNED' };
    if (action === 'REJECT') return { allowed: true, nextStatus: 'REJECTED' };

    const newCount = currentRoundApprovalsCount + 1;
    if (newCount >= DISTRICT_APPROVAL_QUORUM) {
      const nextStatus: BatchStatus = batch.requiresQualityReview ? 'QUALITY_REVIEW' : 'STATE_REVIEW';
      return { allowed: true, nextStatus };
    }
    return { allowed: true, nextStatus: 'DISTRICT_REVIEW' };
  }

  if (batch.status === 'QUALITY_REVIEW') {
    if (actor.role !== 'QUALITY_TEAM') {
      return {
        allowed: false,
        httpStatus: 403,
        error: 'Only the Quality Team can review batches in Quality Review.',
      };
    }
    // Per BUILD_DECISIONS.md & PAGES.md Q-2: Quality Team provides clearance ONLY; cannot reject or return
    if (action === 'RETURN' || action === 'REJECT') {
      return {
        allowed: false,
        httpStatus: 403,
        error: 'Quality Team provides clearance only and cannot reject or return batches.',
      };
    }
    return { allowed: true, nextStatus: 'STATE_REVIEW' };
  }

  if (batch.status === 'STATE_REVIEW') {
    if (actor.role !== 'STATE_OFFICE') {
      return {
        allowed: false,
        httpStatus: 403,
        error: 'Only the State Office can grant final approval in State Review.',
      };
    }
    if (action !== 'APPROVE') {
      return {
        allowed: false,
        httpStatus: 403,
        error: 'State Office grants final approval at this stage.',
      };
    }
    return { allowed: true, nextStatus: 'PROCESSING' };
  }

  return {
    allowed: false,
    httpStatus: 409,
    error: `No review actions are permitted while batch status is "${batch.status}".`,
  };
}

export function getSigningSecret(): string {
  return process.env.CERT_SIGNING_SECRET || 'pragati-dev-hmac-secret-change-in-production';
}

export function generateCertificateNumber(date = new Date()): string {
  const ym = `${date.getUTCFullYear()}${String(date.getUTCMonth() + 1).padStart(2, '0')}`;
  const randomHex = crypto.randomBytes(4).toString('hex').toUpperCase();
  return `CERT-${ym}-${randomHex}`;
}

export function isValidCertificateNumberFormat(certNumber: string): boolean {
  return CERT_NUMBER_REGEX.test(certNumber.trim().toUpperCase());
}

export function createSignedDownloadToken(
  certificateNumber: string,
  candidateId: string,
  ttlSeconds = 7 * 24 * 3600
): string {
  const exp = Math.floor(Date.now() / 1000) + ttlSeconds;
  const sig = crypto
    .createHmac('sha256', getSigningSecret())
    .update(`${certificateNumber}:${candidateId}:${exp}`)
    .digest('hex')
    .slice(0, 32);
  return `${exp}.${sig}`;
}

export function verifySignedDownloadToken(
  providedToken: string | undefined,
  certificateNumber: string,
  candidateId: string,
  nowUnixSeconds = Math.floor(Date.now() / 1000)
): 'VALID' | 'EXPIRED' | 'INVALID' {
  if (!providedToken) return 'INVALID';
  const parts = providedToken.split('.');
  if (parts.length !== 2) return 'INVALID';
  const exp = Number(parts[0]);
  const providedSig = parts[1];
  if (!Number.isInteger(exp) || !providedSig || providedSig.length !== 32) {
    return 'INVALID';
  }
  const expectedSig = crypto
    .createHmac('sha256', getSigningSecret())
    .update(`${certificateNumber}:${candidateId}:${exp}`)
    .digest('hex')
    .slice(0, 32);

  if (!crypto.timingSafeEqual(Buffer.from(providedSig), Buffer.from(expectedSig))) {
    return 'INVALID';
  }
  if (nowUnixSeconds > exp) {
    return 'EXPIRED';
  }
  return 'VALID';
}

// Per SECURITY.md §15 & PAGES.md P-1: Return ONLY status, courseName, issuedAt — zero PII!
export function sanitizePublicVerification(
  cert: {
    certificateNumber: string;
    courseName: string;
    status: string;
    issuedAt: Date | string;
  } | null,
  requestedCertNumber: string,
  cacheHit: boolean
): PublicVerificationResult {
  const verifiedAt = new Date().toISOString();
  if (!cert) {
    return {
      found: false,
      certificateNumber: requestedCertNumber,
      status: 'NOT_FOUND',
      cacheHit,
      verifiedAt,
    };
  }

  return {
    found: true,
    certificateNumber: cert.certificateNumber,
    status: cert.status === 'CANCELLED' ? 'CANCELLED' : 'VALID',
    courseName: cert.courseName,
    issuedAt: new Date(cert.issuedAt).toISOString(),
    cacheHit,
    verifiedAt,
  };
}
