import { AlertTriangle, ArrowLeft, Award, CheckCircle2, RefreshCw, Search, XCircle } from 'lucide-react';
import { useEffect, useState } from 'react';
import { ApiError, api, type BatchDetailResponse } from '../api/client';
import type { BatchSummary, CertificateDTO } from '../shared/types';
import { BatchStatusLabel, CertificateStatusLabel, WhatsAppStatusLabel } from './StatusLabel';

/* ─── Page F-1: State Dashboard (/state/dashboard) ─────────────────────────── */
export function StateDashboardPage({
  batches,
  certificates,
  onNavigate,
  onRunSlaSweep,
}: {
  batches: BatchSummary[];
  certificates: CertificateDTO[];
  onNavigate: (path: string) => void;
  onRunSlaSweep: (simulateBatchId?: string) => Promise<void>;
}) {
  const [sweeping, setSweeping] = useState(false);

  const stateReviewBatches = [...batches]
    .filter((b) => b.status === 'STATE_REVIEW')
    .sort((a, b) => new Date(a.stageEnteredAt).getTime() - new Date(b.stageEnteredAt).getTime());

  const districtCount = batches.filter((b) => b.status === 'DISTRICT_REVIEW').length;
  const qualityCount = batches.filter((b) => b.status === 'QUALITY_REVIEW').length;
  const todayIso = new Date().toISOString().slice(0, 10);
  const issuedTodayCount = certificates.filter((c) => c.issuedAt.slice(0, 10) === todayIso).length;
  const overdueBatches = batches.filter((b) => b.slaBreached);

  return (
    <div className="max-w-6xl mx-auto space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">State Office Dashboard</h1>
          <p className="text-sm text-slate-600 mt-0.5 max-w-3xl">
            CertiFlow is the Pragati Skills Mission&rsquo;s certificate issuance and verification platform. As the State Office, you grant final batch approval to trigger automated PDF generation and WhatsApp delivery, monitor SLA-breached batches stuck in review, and cancel invalid certificates.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={sweeping}
            onClick={async () => {
              setSweeping(true);
              try {
                await onRunSlaSweep();
              } finally {
                setSweeping(false);
              }
            }}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Run SLA Sweep
          </button>
          <button
            type="button"
            onClick={() => onNavigate('/state/certificates')}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-md cursor-pointer"
          >
            <Award className="w-3.5 h-3.5" />
            Certificate Management
          </button>
        </div>
      </div>

      {/* Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 border border-slate-200 rounded-lg bg-white divide-y lg:divide-y-0 lg:divide-x divide-slate-200">
        <div className="p-4">
          <p className="text-xs font-medium text-slate-500">Pending State Review</p>
          <p className="mt-1 text-2xl font-bold font-mono tabular-nums text-indigo-700">
            {stateReviewBatches.length}
          </p>
        </div>
        <div className="p-4">
          <p className="text-xs font-medium text-slate-500">In District Review</p>
          <p className="mt-1 text-2xl font-bold font-mono tabular-nums text-slate-900">
            {districtCount}
          </p>
        </div>
        <div className="p-4">
          <p className="text-xs font-medium text-slate-500">In Quality Review</p>
          <p className="mt-1 text-2xl font-bold font-mono tabular-nums text-slate-900">
            {qualityCount}
          </p>
        </div>
        <div className="p-4">
          <p className="text-xs font-medium text-slate-500">Issued Today</p>
          <p className="mt-1 text-2xl font-bold font-mono tabular-nums text-emerald-700">
            {issuedTodayCount}
          </p>
        </div>
      </div>

      {/* Pending State Review */}
      <div className="space-y-3">
        <h2 className="text-sm font-semibold text-slate-900">Pending State Review</h2>
        <div className="border border-slate-200 bg-white rounded-lg overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                <th className="py-2.5 px-4 min-w-[210px] sm:min-w-0">Batch Name</th>
                <th className="py-2.5 px-4">Training Centre</th>
                <th className="py-2.5 px-4 text-right">Candidates</th>
                <th className="py-2.5 px-4">Waiting Since</th>
                <th className="py-2.5 px-4 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 text-sm">
              {stateReviewBatches.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-8 px-4 text-center text-slate-500">
                    No batches currently waiting for State Office final approval.
                  </td>
                </tr>
              ) : (
                stateReviewBatches.map((batch) => (
                  <tr key={batch.id} className="hover:bg-slate-50">
                    <td className="py-3 px-4">
                      <div className="font-semibold text-slate-900">{batch.batchName}</div>
                      <div className="text-xs font-mono text-slate-500">
                        {batch.batchCode} · {batch.courseName}
                      </div>
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-700">
                      {batch.centreName} · {batch.district}
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-xs font-semibold tabular-nums text-slate-900">
                      {batch.candidateCount}
                    </td>
                    <td className="py-3 px-4 font-mono text-xs text-slate-600 whitespace-nowrap">
                      {new Date(batch.stageEnteredAt).toLocaleString()}
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => onNavigate(`/state/batches/${batch.id}`)}
                        className="px-3.5 py-1.5 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-md cursor-pointer"
                      >
                        Review &amp; Approve
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Overdue / Escalated Batches */}
      <div className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-red-700" />
            Overdue Batches ({overdueBatches.length})
          </h2>
        </div>

        <div className="border border-slate-200 bg-white rounded-lg overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                <th className="py-2.5 px-4 min-w-[210px] sm:min-w-0">Batch Name</th>
                <th className="py-2.5 px-4">Training Centre</th>
                <th className="py-2.5 px-4">Current Stage</th>
                <th className="py-2.5 px-4">SLA Deadline</th>
                <th className="py-2.5 px-4 text-right">Inspect</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 text-xs">
              {overdueBatches.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-8 px-4 text-center text-slate-500">
                    No overdue batches detected across active review stages.
                  </td>
                </tr>
              ) : (
                overdueBatches.map((batch) => (
                  <tr key={batch.id} className="bg-red-50/30 hover:bg-red-50/60">
                    <td className="py-3 px-4">
                      <div className="font-semibold text-sm text-slate-900">{batch.batchName}</div>
                      <div className="font-mono text-slate-500">{batch.batchCode}</div>
                    </td>
                    <td className="py-3 px-4 text-slate-700">
                      {batch.centreName} · {batch.district}
                    </td>
                    <td className="py-3 px-4">
                      <BatchStatusLabel status={batch.status} />
                    </td>
                    <td className="py-3 px-4 font-mono text-red-700 font-semibold whitespace-nowrap">
                      {new Date(batch.slaDeadlineAt).toLocaleString()}
                    </td>
                    <td className="py-3 px-4 text-right">
                      <button
                        type="button"
                        onClick={() => onNavigate(`/state/batches/${batch.id}`)}
                        className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md cursor-pointer"
                      >
                        Inspect (Read-Only)
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

/* ─── Page F-2: Final Approval (/state/batches/:id) ────────────────────────── */
export function StateFinalApprovalPage({
  batchId,
  refreshKey,
  onNavigate,
  onRefresh,
  onToast,
}: {
  batchId: string;
  refreshKey: number;
  onNavigate: (path: string) => void;
  onRefresh: () => Promise<void>;
  onToast: (msg: string) => void;
}) {
  const [detail, setDetail] = useState<BatchDetailResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    api
      .getBatchDetail(batchId)
      .then((res) => {
        setDetail(res);
        setErrorMsg(null);
      })
      .catch((err) => setErrorMsg(err instanceof ApiError ? err.message : 'Batch not found.'))
      .finally(() => setLoading(false));
  }, [batchId, refreshKey]);

  if (loading) {
    return <div className="max-w-5xl mx-auto h-64 bg-white border border-slate-200 rounded-lg animate-pulse" />;
  }

  if (!detail) {
    return (
      <div className="max-w-3xl mx-auto border border-red-200 bg-red-50 rounded-lg p-6 space-y-3">
        <p className="text-sm font-semibold text-red-900">{errorMsg || 'Batch not found.'}</p>
        <button
          type="button"
          onClick={() => onNavigate('/state/dashboard')}
          className="px-3 py-1.5 text-xs font-medium bg-white border border-red-300 text-red-900 rounded cursor-pointer"
        >
          Back to State Dashboard
        </button>
      </div>
    );
  }

  const { batch, candidates, approvals } = detail;
  const canGrantFinalApproval = batch.status === 'STATE_REVIEW';

  const handleGrantFinalApproval = async () => {
    setSubmitting(true);
    setErrorMsg(null);
    try {
      await api.approveBatch(batch.id);
      setConfirmOpen(false);
      await onRefresh();
      onToast('Final approval granted. Certificates are being generated.');
      onNavigate('/state/dashboard');
    } catch (err) {
      setConfirmOpen(false);
      setErrorMsg(
        err instanceof ApiError
          ? err.message
          : 'This batch status has changed. Refresh and try again.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="max-w-5xl mx-auto space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => onNavigate('/state/dashboard')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Back
          </button>
          <div>
            <div className="flex items-center gap-3 flex-wrap">
              <h1 className="text-lg font-bold text-slate-900">{batch.batchName}</h1>
              <BatchStatusLabel status={batch.status} />
            </div>
            <p className="text-xs text-slate-600 mt-0.5">
              {batch.batchCode} · {batch.centreName} ({batch.district}) · {batch.courseName} ·{' '}
              <span className="font-mono font-semibold">{batch.candidateCount} candidates</span>
            </p>
          </div>
        </div>

        {canGrantFinalApproval && (
          <button
            type="button"
            disabled={submitting}
            onClick={() => setConfirmOpen(true)}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-md whitespace-nowrap cursor-pointer"
          >
            <CheckCircle2 className="w-4 h-4" />
            Grant Final Approval
          </button>
        )}
      </div>

      {!canGrantFinalApproval && (
        <div className="border border-slate-200 bg-slate-100 rounded-lg p-3.5 text-xs text-slate-700">
          Current status is <span className="font-semibold">{batch.status}</span> (read-only view). Final approval is only available while in State Review.
        </div>
      )}

      {errorMsg && (
        <div className="p-3 rounded border border-red-200 bg-red-50 text-xs text-red-800">{errorMsg}</div>
      )}

      {/* Complete Approval History */}
      <div className="border border-slate-200 bg-white rounded-lg p-4 space-y-2">
        <h2 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
          Complete Approval History
        </h2>
        {approvals.length === 0 ? (
          <p className="text-xs text-slate-500">No officer decisions recorded yet.</p>
        ) : (
          <ul className="divide-y divide-slate-100 text-xs">
            {approvals.map((a) => (
              <li key={a.id} className="py-2 flex items-center justify-between gap-2">
                <div>
                  <span className="font-semibold text-slate-900">{a.officerName}</span>{' '}
                  <span className="text-slate-500">({a.officerRole})</span> ·{' '}
                  <span className="font-mono font-semibold text-slate-800">{a.decision}</span>
                  {a.superseded && <span className="ml-2 text-slate-400">[Superseded Round {a.revisionRound}]</span>}
                  {a.reason && <span className="ml-2 text-slate-600">— {a.reason}</span>}
                </div>
                <time className="font-mono text-slate-500 whitespace-nowrap">
                  {new Date(a.createdAt).toLocaleString()}
                </time>
              </li>
            ))}
          </ul>
        )}
      </div>

      {/* Candidate List */}
      <div className="border border-slate-200 bg-white rounded-lg overflow-x-auto">
        <table className="w-full text-left border-collapse text-xs">
          <thead>
            <tr className="border-b border-slate-200 bg-slate-50 text-slate-600 font-semibold">
              <th className="py-2.5 px-4">Row</th>
              <th className="py-2.5 px-4">Candidate Name</th>
              <th className="py-2.5 px-4">Course</th>
              <th className="py-2.5 px-4">Eligibility</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200">
            {candidates.map((c) => (
              <tr key={c.id}>
                <td className="py-2.5 px-4 font-mono tabular-nums text-slate-500">{c.rowNumber}</td>
                <td className="py-2.5 px-4 text-sm font-medium text-slate-900">{c.fullName}</td>
                <td className="py-2.5 px-4 text-slate-700">
                  {c.courseName} <span className="font-mono text-slate-500">({c.courseCode})</span>
                </td>
                <td className="py-2.5 px-4 text-emerald-700 font-medium">Passed · Eligible</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {confirmOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div
            role="dialog"
            aria-modal="true"
            className="bg-white border border-slate-200 rounded-lg max-w-md w-full p-6 space-y-4 shadow-lg"
          >
            <h2 className="text-base font-bold text-slate-900">Grant Final Approval</h2>
            <p className="text-sm text-slate-600">
              Approve this batch? This will generate certificates for all {batch.candidateCount} candidates.
            </p>
            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={submitting}
                onClick={() => setConfirmOpen(false)}
                className="px-4 py-2 text-xs font-medium text-slate-700 border border-slate-300 hover:bg-slate-50 rounded-md cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={() => void handleGrantFinalApproval()}
                className="px-4 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-50 rounded-md cursor-pointer"
              >
                {submitting ? 'Approving...' : 'Confirm'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/* ─── Page F-3: Certificate Management (/state/certificates) ────────────────── */
export function StateCertificatesPage({
  certificates,
  onNavigate,
}: {
  certificates: CertificateDTO[];
  onNavigate: (path: string) => void;
}) {
  const [query, setQuery] = useState('');

  const filtered = certificates.filter((c) => {
    if (!query.trim()) return true;
    const q = query.toLowerCase();
    return (
      c.certificateNumber.toLowerCase().includes(q) ||
      c.candidateName.toLowerCase().includes(q) ||
      c.courseName.toLowerCase().includes(q) ||
      c.centreName.toLowerCase().includes(q)
    );
  });

  return (
    <div className="max-w-6xl mx-auto space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Certificate Management</h1>
          <p className="text-sm text-slate-600 mt-0.5">
            Search issued certificates and inspect or cancel compromised credentials immediately.
          </p>
        </div>
        <button
          type="button"
          onClick={() => onNavigate('/state/dashboard')}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md self-start sm:self-auto cursor-pointer"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          State Dashboard
        </button>
      </div>

      <div className="relative max-w-md">
        <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search by candidate name, certificate number, or course..."
          aria-label="Search certificates"
          className="w-full h-9 pl-9 pr-3 rounded-md border border-slate-300 bg-white text-sm text-slate-900 focus:border-teal-700 focus:outline-none"
        />
      </div>

      <div className="border border-slate-200 bg-white rounded-lg overflow-x-auto">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
              <th className="py-2.5 px-4">Certificate Number</th>
              <th className="py-2.5 px-4">Candidate Name</th>
              <th className="py-2.5 px-4">Course</th>
              <th className="py-2.5 px-4">Issued Date</th>
              <th className="py-2.5 px-4">Status</th>
              <th className="py-2.5 px-4">WhatsApp</th>
              <th className="py-2.5 px-4 text-right">Manage</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200 text-sm">
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={7} className="py-8 px-4 text-center text-slate-500">
                  No certificates match your search.
                </td>
              </tr>
            ) : (
              filtered.map((cert) => (
                <tr key={cert.id} className="hover:bg-slate-50">
                  <td className="py-3 px-4 font-mono text-xs font-semibold text-slate-900 whitespace-nowrap">
                    {cert.certificateNumber}
                  </td>
                  <td className="py-3 px-4">
                    <div className="font-medium text-slate-900">{cert.candidateName}</div>
                    <div className="text-xs font-mono text-slate-500">{cert.candidatePhone}</div>
                  </td>
                  <td className="py-3 px-4 text-xs text-slate-700">
                    <div>{cert.courseName}</div>
                    <div className="text-slate-500">{cert.centreName}</div>
                  </td>
                  <td className="py-3 px-4 font-mono text-xs text-slate-600 whitespace-nowrap">
                    {new Date(cert.issuedAt).toISOString().slice(0, 10)}
                  </td>
                  <td className="py-3 px-4">
                    <CertificateStatusLabel status={cert.status} />
                  </td>
                  <td className="py-3 px-4">
                    <WhatsAppStatusLabel status={cert.whatsappStatus} />
                  </td>
                  <td className="py-3 px-4 text-right whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => onNavigate(`/state/certificates/${cert.certificateNumber}/cancel`)}
                      className="px-3 py-1.5 text-xs font-medium text-slate-700 border border-slate-300 hover:bg-slate-100 rounded-md cursor-pointer"
                    >
                      {cert.status === 'VALID' ? 'Manage / Cancel' : 'View Record'}
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/* ─── Page F-4: Cancel Certificate (/state/certificates/:id/cancel) ─────────── */
export function CancelCertificatePage({
  certParam,
  certificates,
  onNavigate,
  onRefresh,
  onToast,
}: {
  certParam: string;
  certificates: CertificateDTO[];
  onNavigate: (path: string) => void;
  onRefresh: () => Promise<void>;
  onToast: (msg: string) => void;
}) {
  const cert = certificates.find(
    (c) => c.certificateNumber.toUpperCase() === certParam.toUpperCase() || c.id === certParam
  );

  const [modalOpen, setModalOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [modalError, setModalError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [cancelledSuccess, setCancelledSuccess] = useState(false);

  if (!cert) {
    return (
      <div className="max-w-3xl mx-auto border border-red-200 bg-red-50 rounded-lg p-6 space-y-3">
        <p className="text-sm font-semibold text-red-900">Certificate not found.</p>
        <button
          type="button"
          onClick={() => onNavigate('/state/certificates')}
          className="px-3 py-1.5 text-xs font-medium bg-white border border-red-300 text-red-900 rounded cursor-pointer"
        >
          Back to Certificate Management
        </button>
      </div>
    );
  }

  const handleConfirmCancel = async () => {
    setModalError(null);
    if (reason.trim().length < 5) {
      setModalError('A cancellation reason (at least 5 characters) is required.');
      return;
    }
    setSubmitting(true);
    try {
      await api.cancelCertificate(cert.certificateNumber, reason.trim());
      setModalOpen(false);
      setCancelledSuccess(true);
      await onRefresh();
      onToast('Certificate successfully cancelled.');
    } catch (err) {
      setModalError(err instanceof ApiError ? err.message : 'Cancellation failed. Try again.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Certificate Record</h1>
          <p className="text-xs font-mono text-slate-600 mt-0.5">{cert.certificateNumber}</p>
        </div>
        <button
          type="button"
          onClick={() => onNavigate('/state/certificates')}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md cursor-pointer"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          Back
        </button>
      </div>

      {cancelledSuccess && (
        <div className="border border-emerald-200 bg-emerald-50 rounded-lg p-4 text-sm font-semibold text-emerald-900">
          Certificate successfully cancelled. Public verification now reports CANCELLED immediately.
        </div>
      )}

      <div className="border border-slate-200 bg-white rounded-lg p-6 space-y-5">
        <div className="flex items-center justify-between gap-3 border-b border-slate-200 pb-4">
          <div className="text-sm font-semibold text-slate-900">{cert.candidateName}</div>
          <CertificateStatusLabel status={cert.status} />
        </div>

        <dl className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
          <div>
            <dt className="text-slate-500">Certificate Number</dt>
            <dd className="mt-1 font-mono font-semibold text-slate-900">{cert.certificateNumber}</dd>
          </div>
          <div>
            <dt className="text-slate-500">Course</dt>
            <dd className="mt-1 text-slate-900">{cert.courseName}</dd>
          </div>
          <div>
            <dt className="text-slate-500">Training Centre</dt>
            <dd className="mt-1 text-slate-900">
              {cert.centreName} · {cert.district}
            </dd>
          </div>
          <div>
            <dt className="text-slate-500">Issued Date</dt>
            <dd className="mt-1 font-mono text-slate-900">
              {new Date(cert.issuedAt).toISOString().slice(0, 10)}
            </dd>
          </div>
        </dl>

        {cert.status === 'CANCELLED' ? (
          <div className="border border-red-200 bg-red-50 rounded-md p-4 text-xs text-red-900 space-y-1">
            <div className="font-semibold flex items-center gap-1.5">
              <XCircle className="w-4 h-4 text-red-700 shrink-0" />
              This certificate was cancelled on{' '}
              {cert.cancelledAt ? new Date(cert.cancelledAt).toLocaleString() : 'N/A'} by{' '}
              {cert.cancelledByName || 'State Office'}.
            </div>
            <p>Reason: {cert.cancellationReason}</p>
          </div>
        ) : (
          <div className="pt-2 flex justify-end">
            <button
              type="button"
              onClick={() => {
                setReason('');
                setModalError(null);
                setModalOpen(true);
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-red-700 hover:bg-red-800 rounded-md cursor-pointer"
            >
              <XCircle className="w-4 h-4" />
              Cancel Certificate
            </button>
          </div>
        )}
      </div>

      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div
            role="dialog"
            aria-modal="true"
            className="bg-white border border-slate-200 rounded-lg max-w-md w-full p-6 space-y-4 shadow-lg"
          >
            <h2 className="text-base font-bold text-slate-900">Cancel Certificate {cert.certificateNumber}</h2>
            <p className="text-xs text-slate-600">
              Cancelling invalidates this certificate immediately across public employer verification and candidate downloads.
            </p>
            <div className="space-y-1.5">
              <label htmlFor="cancel-cert-reason" className="block text-xs font-semibold text-slate-700">
                Cancellation Reason (required)
              </label>
              <textarea
                id="cancel-cert-reason"
                rows={3}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="e.g. Candidate attendance record was falsified"
                className="w-full p-2.5 text-sm border border-slate-300 rounded-md focus:border-red-700 focus:outline-none"
              />
              {modalError && <p className="text-xs text-red-700">{modalError}</p>}
            </div>
            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={submitting}
                onClick={() => setModalOpen(false)}
                className="px-4 py-2 text-xs font-medium text-slate-700 border border-slate-300 hover:bg-slate-50 rounded-md cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={() => void handleConfirmCancel()}
                className="px-4 py-2 text-xs font-semibold text-white bg-red-700 hover:bg-red-800 disabled:opacity-50 rounded-md cursor-pointer"
              >
                {submitting ? 'Cancelling...' : 'Confirm Cancel'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
