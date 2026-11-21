import type {
  AuditEventDTO,
  BatchApprovalDTO,
  BatchCandidateDTO,
  BatchSummary,
  CandidateDownloadMetadata,
  CertificateDTO,
  DemoUser,
  PublicVerificationResult,
  ValidationRowError,
  WhatsAppDeliveryDTO,
  WhatsAppProviderMode,
} from '../shared/types';

export class ApiError extends Error {
  status: number;
  validationErrors?: ValidationRowError[];
  retryAfter?: string | null;

  constructor(
    message: string,
    status: number,
    validationErrors?: ValidationRowError[],
    retryAfter?: string | null
  ) {
    super(message);
    this.status = status;
    this.validationErrors = validationErrors;
    this.retryAfter = retryAfter;
  }
}

// Per SECURITY.md §17: Never store JWT tokens in localStorage — in-memory state + HttpOnly cookie only.
let inMemoryToken: string | null = null;

export function setInMemoryAuthToken(token: string | null): void {
  inMemoryToken = token;
}

export function getInMemoryAuthToken(): string | null {
  return inMemoryToken;
}

async function requestJson<T>(
  url: string,
  options?: { method?: string; body?: unknown; skipAuthHeader?: boolean }
): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (inMemoryToken && !options?.skipAuthHeader) {
    headers['Authorization'] = `Bearer ${inMemoryToken}`;
  }

  const res = await fetch(url, {
    method: options?.method ?? 'GET',
    headers,
    credentials: 'include',
    body: options?.body !== undefined ? JSON.stringify(options.body) : undefined,
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new ApiError(
      data.error || data.message || `Request failed with status ${res.status}`,
      res.status,
      data.validationErrors,
      res.headers.get('Retry-After')
    );
  }
  return data as T;
}

export interface BatchDetailResponse {
  batch: BatchSummary;
  candidates: BatchCandidateDTO[];
  approvals: BatchApprovalDTO[];
  certificates: CertificateDTO[];
  auditEvents: AuditEventDTO[];
}

export interface ValidatedSpreadsheetRow {
  rowNumber: number;
  fullName: string;
  phone: string;
  dob: string;
  courseName: string;
  courseCode: string;
}

export const api = {
  getDemoPersonas: () =>
    requestJson<{ personas: DemoUser[] }>('/api/auth/demo-personas', { skipAuthHeader: true }),

  login: async (email: string, password: string) => {
    const res = await requestJson<{ user: DemoUser; token: string }>('/api/auth/login', {
      method: 'POST',
      body: { email, password },
      skipAuthHeader: true,
    });
    setInMemoryAuthToken(res.token);
    return res;
  },

  logout: async () => {
    try {
      await requestJson<{ ok: boolean }>('/api/auth/logout', { method: 'POST' });
    } finally {
      setInMemoryAuthToken(null);
    }
  },

  getMe: () => requestJson<{ user: DemoUser }>('/api/auth/me'),

  getSampleCsv: async (kind: 'valid-8' | 'valid-60' | 'bad-rows'): Promise<string> => {
    const res = await fetch(`/api/samples/csv?kind=${kind}`, { credentials: 'include' });
    if (!res.ok) {
      throw new ApiError('Failed to load sample CSV.', res.status);
    }
    return res.text();
  },

  listBatches: () => requestJson<{ batches: BatchSummary[] }>('/api/batches'),

  getBatchDetail: (batchId: string) =>
    requestJson<BatchDetailResponse>(`/api/batches/${encodeURIComponent(batchId)}`),

  createDraftBatch: (payload: {
    batchName: string;
    courseName: string;
    courseCode: string;
    cohortEndDate: string;
  }) =>
    requestJson<{ batch: BatchSummary }>('/api/batches/draft', {
      method: 'POST',
      body: payload,
    }),

  validateSpreadsheet: (payload: {
    csvText?: string;
    fileBase64?: string;
    filename?: string;
  }) =>
    requestJson<{ valid: boolean; rows: ValidatedSpreadsheetRow[]; count: number }>(
      '/api/spreadsheets/validate',
      {
        method: 'POST',
        body: payload,
      }
    ),

  createBatch: (payload: {
    batchName: string;
    courseName: string;
    courseCode: string;
    cohortEndDate: string;
    csvText?: string;
    fileBase64?: string;
    filename?: string;
    submitImmediately: boolean;
  }) =>
    requestJson<{ batch: BatchSummary }>('/api/batches', {
      method: 'POST',
      body: payload,
    }),

  updateBatchCandidates: (
    batchId: string,
    payload: { csvText?: string; fileBase64?: string; filename?: string }
  ) =>
    requestJson<{ batch: BatchSummary }>(`/api/batches/${encodeURIComponent(batchId)}/candidates`, {
      method: 'PUT',
      body: payload,
    }),

  submitBatch: (batchId: string) =>
    requestJson<{ batch: BatchSummary }>(`/api/batches/${encodeURIComponent(batchId)}/submit`, {
      method: 'POST',
    }),

  approveBatch: (batchId: string, reason?: string) =>
    requestJson<{ batch: BatchSummary }>(`/api/batches/${encodeURIComponent(batchId)}/approve`, {
      method: 'POST',
      body: reason ? { reason } : {},
    }),

  clearQualityBatch: (batchId: string, reason?: string) =>
    requestJson<{ batch: BatchSummary }>(`/api/batches/${encodeURIComponent(batchId)}/clear`, {
      method: 'POST',
      body: reason ? { reason } : {},
    }),

  returnBatch: (batchId: string, reason: string) =>
    requestJson<{ batch: BatchSummary }>(`/api/batches/${encodeURIComponent(batchId)}/return`, {
      method: 'POST',
      body: { reason },
    }),

  rejectBatch: (batchId: string, reason: string) =>
    requestJson<{ batch: BatchSummary }>(`/api/batches/${encodeURIComponent(batchId)}/reject`, {
      method: 'POST',
      body: { reason },
    }),

  listCertificates: () => requestJson<{ certificates: CertificateDTO[] }>('/api/certificates'),

  cancelCertificate: (certNumber: string, reason: string) =>
    requestJson<{ certificate: CertificateDTO }>(
      `/api/certificates/${encodeURIComponent(certNumber)}/cancel`,
      {
        method: 'POST',
        body: { reason },
      }
    ),

  getCertificateMetadata: async (
    certNumber: string,
    token?: string
  ): Promise<CandidateDownloadMetadata> => {
    const query = token ? `?token=${encodeURIComponent(token)}` : '';
    const res = await fetch(
      `/api/certificates/${encodeURIComponent(certNumber.trim().toUpperCase())}/metadata${query}`
    );
    const data = (await res.json().catch(() => ({}))) as Partial<CandidateDownloadMetadata>;
    if (!data.status) {
      throw new ApiError('Unable to load certificate metadata.', res.status);
    }
    return {
      status: data.status,
      certificateNumber: data.certificateNumber || certNumber,
      candidateName: data.candidateName,
      courseName: data.courseName,
      issuedAt: data.issuedAt,
      message: data.message,
    };
  },

  verifyCertificatePublic: (certNumber: string) =>
    requestJson<PublicVerificationResult>(
      `/api/public/verify/${encodeURIComponent(certNumber.trim().toUpperCase())}`,
      { skipAuthHeader: true }
    ),

  listWhatsAppDeliveries: () =>
    requestJson<{ providerMode: WhatsAppProviderMode; deliveries: WhatsAppDeliveryDTO[] }>(
      '/api/whatsapp/deliveries'
    ),

  setWhatsAppMode: (mode: WhatsAppProviderMode) =>
    requestJson<{ providerMode: WhatsAppProviderMode }>('/api/whatsapp/mode', {
      method: 'POST',
      body: { mode },
    }),

  retryWhatsAppDlq: () =>
    requestJson<{ requeued: number }>('/api/whatsapp/retry-dlq', {
      method: 'POST',
    }),

  runSlaSweep: (simulateBreachBatchId?: string) =>
    requestJson<{ escalated: number }>('/api/sla/sweep', {
      method: 'POST',
      body: simulateBreachBatchId ? { simulateBreachBatchId } : {},
    }),
};
