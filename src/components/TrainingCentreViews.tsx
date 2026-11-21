import { AlertTriangle, ArrowLeft, CheckCircle2, Clock, Plus, RotateCcw, Send, Upload, XCircle } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { ApiError, api, type BatchDetailResponse, type ValidatedSpreadsheetRow } from '../api/client';
import { LARGE_BATCH_THRESHOLD, type BatchSummary, type DemoUser } from '../shared/types';
import { SpreadsheetUploader } from './SpreadsheetUploader';
import { BatchStatusLabel, CertificateStatusLabel, WhatsAppStatusLabel } from './StatusLabel';

/* ─── Page A-1: My Batches Dashboard (/batches) ─────────────────────────────── */
export function MyBatchesDashboard({
  batches,
  onNavigate,
}: {
  batches: BatchSummary[];
  onNavigate: (path: string) => void;
}) {
  return (
    <div className="max-w-6xl mx-auto space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">My Batches Dashboard</h1>
          <p className="text-sm text-slate-600 mt-0.5 max-w-3xl">
            CertiFlow is the Pragati Skills Mission&rsquo;s skilling certificate issuance platform. Here as a Training Centre, you create candidate batches, upload validated spreadsheets, track live District, Quality (50+ candidates), and State approvals, and fix returned cohorts before certificates are delivered via WhatsApp.
          </p>
        </div>
        <button
          type="button"
          onClick={() => onNavigate('/batches/new')}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-md whitespace-nowrap self-start sm:self-auto cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          Create New Batch
        </button>
      </div>

      {batches.length === 0 ? (
        <div className="border border-slate-200 bg-white rounded-lg p-10 text-center space-y-3">
          <p className="text-sm text-slate-600">No batches yet. Create your first batch.</p>
          <button
            type="button"
            onClick={() => onNavigate('/batches/new')}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-md cursor-pointer"
          >
            Create New Batch
          </button>
        </div>
      ) : (
        <div className="border border-slate-200 bg-white rounded-lg overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                <th className="py-2.5 px-4 min-w-[210px] sm:min-w-0">Batch Name</th>
                <th className="py-2.5 px-4 text-right">Candidate Count</th>
                <th className="py-2.5 px-4">Submitted Date</th>
                <th className="py-2.5 px-4">Current Status</th>
                <th className="py-2.5 px-4">Last Updated</th>
                <th className="py-2.5 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 text-sm">
              {batches.map((batch) => (
                <tr key={batch.id} className="hover:bg-slate-50">
                  <td className="py-3 px-4">
                    <div className="font-semibold text-slate-900">{batch.batchName}</div>
                    <div className="text-xs font-mono text-slate-500">
                      {batch.batchCode} · {batch.courseName} ({batch.courseCode})
                    </div>
                  </td>
                  <td className="py-3 px-4 text-right font-mono text-xs font-semibold tabular-nums text-slate-900">
                    {batch.candidateCount}
                  </td>
                  <td className="py-3 px-4 font-mono text-xs text-slate-600 whitespace-nowrap">
                    {new Date(batch.createdAt).toLocaleDateString()}
                  </td>
                  <td className="py-3 px-4">
                    <BatchStatusLabel status={batch.status} />
                    {batch.status === 'DISTRICT_REVIEW' && (
                      <div className="mt-0.5 text-xs font-mono tabular-nums text-slate-500">
                        {batch.districtApprovalsCount}/{batch.districtApprovalsRequired} approvals
                      </div>
                    )}
                  </td>
                  <td className="py-3 px-4 font-mono text-xs text-slate-500 whitespace-nowrap">
                    {new Date(batch.updatedAt).toLocaleString()}
                  </td>
                  <td className="py-3 px-4 text-right whitespace-nowrap">
                    <div className="inline-flex items-center gap-2">
                      {batch.status === 'RETURNED' && (
                        <button
                          type="button"
                          onClick={() => onNavigate(`/batches/${batch.id}/resubmit`)}
                          className="px-3 py-1.5 text-xs font-semibold text-amber-900 bg-amber-100 hover:bg-amber-200 rounded-md cursor-pointer"
                        >
                          Fix &amp; Resubmit
                        </button>
                      )}
                      {batch.status === 'DRAFT' && batch.candidateCount === 0 && (
                        <button
                          type="button"
                          onClick={() => onNavigate(`/batches/${batch.id}/upload`)}
                          className="px-3 py-1.5 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-md cursor-pointer"
                        >
                          Upload Candidates
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onNavigate(`/batches/${batch.id}`)}
                        className="px-3 py-1.5 text-xs font-medium text-slate-700 border border-slate-300 hover:bg-slate-100 rounded-md cursor-pointer"
                      >
                        View Detail
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

/* ─── Page A-2: Create Batch (/batches/new) ─────────────────────────────────── */
export function CreateBatchPage({
  actor,
  onNavigate,
  onRefresh,
}: {
  actor: DemoUser;
  onNavigate: (path: string) => void;
  onRefresh: () => Promise<void>;
}) {
  const [batchName, setBatchName] = useState('');
  const [courseName, setCourseName] = useState('Solar PV System Installer');
  const [courseCode, setCourseCode] = useState('SOL101');
  const [cohortEndDate, setCohortEndDate] = useState('2026-11-20');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (batchName.trim().length < 3) {
      setErrorMsg('Batch Name must be at least 3 characters.');
      return;
    }
    if (!/^[A-Za-z0-9]{2,20}$/.test(courseCode.trim())) {
      setErrorMsg('Course Code must be 2–20 alphanumeric characters.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await api.createDraftBatch({
        batchName: batchName.trim(),
        courseName: courseName.trim(),
        courseCode: courseCode.trim().toUpperCase(),
        cohortEndDate,
      });
      await onRefresh();
      onNavigate(`/batches/${res.batch.id}/upload`);
    } catch (err) {
      setErrorMsg(err instanceof ApiError ? err.message : 'Could not create batch. Try again.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="max-w-2xl mx-auto space-y-6">
      <div>
        <h1 className="text-xl font-bold text-slate-900">Create New Batch</h1>
        <p className="text-sm text-slate-600 mt-1">
          Start a draft cohort for {actor.centreName || actor.district} ({actor.district} District), then upload the candidate spreadsheet.
        </p>
      </div>

      <form
        onSubmit={(e) => void handleSubmit(e)}
        className="border border-slate-200 bg-white rounded-lg p-6 space-y-4"
      >
        {errorMsg && (
          <div className="p-3 rounded-md border border-red-200 bg-red-50 text-xs text-red-800">
            {errorMsg}
          </div>
        )}

        <div>
          <label htmlFor="new-batch-name" className="block text-xs font-semibold text-slate-700 mb-1.5">
            Batch Name
          </label>
          <input
            id="new-batch-name"
            type="text"
            required
            value={batchName}
            onChange={(e) => setBatchName(e.target.value)}
            placeholder="e.g. Pune Solar Cohort Nov-22"
            className="w-full h-10 px-3 rounded-md border border-slate-300 text-sm text-slate-900 focus:border-teal-700 focus:outline-none"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="new-course-name" className="block text-xs font-semibold text-slate-700 mb-1.5">
              Training Course
            </label>
            <input
              id="new-course-name"
              type="text"
              required
              value={courseName}
              onChange={(e) => setCourseName(e.target.value)}
              className="w-full h-10 px-3 rounded-md border border-slate-300 text-sm text-slate-900 focus:border-teal-700 focus:outline-none"
            />
          </div>
          <div>
            <label htmlFor="new-course-code" className="block text-xs font-semibold text-slate-700 mb-1.5">
              Course Code
            </label>
            <input
              id="new-course-code"
              type="text"
              required
              value={courseCode}
              onChange={(e) => setCourseCode(e.target.value.toUpperCase())}
              className="w-full h-10 px-3 rounded-md border border-slate-300 font-mono text-sm text-slate-900 focus:border-teal-700 focus:outline-none"
            />
          </div>
        </div>

        <div>
          <label htmlFor="new-cohort-date" className="block text-xs font-semibold text-slate-700 mb-1.5">
            Cohort Date
          </label>
          <input
            id="new-cohort-date"
            type="date"
            required
            value={cohortEndDate}
            onChange={(e) => setCohortEndDate(e.target.value)}
            className="w-full h-10 px-3 rounded-md border border-slate-300 font-mono text-sm text-slate-900 focus:border-teal-700 focus:outline-none"
          />
        </div>

        <div className="pt-2 flex items-center justify-end gap-3">
          <button
            type="button"
            onClick={() => onNavigate('/batches')}
            className="px-4 py-2 text-sm font-medium text-slate-700 border border-slate-300 hover:bg-slate-50 rounded-md cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="px-4 py-2 text-sm font-semibold text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-50 rounded-md cursor-pointer"
          >
            {submitting ? 'Creating...' : 'Create Batch'}
          </button>
        </div>
      </form>
    </div>
  );
}

/* ─── Page A-3: Upload Candidates (/batches/:id/upload) ─────────────────────── */
export function UploadCandidatesPage({
  batchId,
  onNavigate,
  onRefresh,
  onToast,
}: {
  batchId: string;
  onNavigate: (path: string) => void;
  onRefresh: () => Promise<void>;
  onToast: (msg: string) => void;
}) {
  const [detail, setDetail] = useState<BatchDetailResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    setLoading(true);
    api
      .getBatchDetail(batchId)
      .then((res) => {
        setDetail(res);
      })
      .catch((err) => {
        setErrorMsg(err instanceof Error ? err.message : 'Batch not found.');
      })
      .finally(() => setLoading(false));
  }, [batchId]);

  if (loading) {
    return <div className="max-w-4xl mx-auto h-48 bg-white border border-slate-200 rounded-lg animate-pulse" />;
  }

  if (!detail) {
    return (
      <div className="max-w-3xl mx-auto border border-red-200 bg-red-50 rounded-lg p-6 space-y-3">
        <p className="text-sm font-semibold text-red-900">{errorMsg || 'Batch not found.'}</p>
        <button
          type="button"
          onClick={() => onNavigate('/batches')}
          className="px-3 py-1.5 text-xs font-medium bg-white border border-red-300 text-red-900 rounded cursor-pointer"
        >
          Back to My Batches
        </button>
      </div>
    );
  }

  const { batch } = detail;
  if (batch.status !== 'DRAFT') {
    return (
      <div className="max-w-3xl mx-auto border border-amber-200 bg-amber-50 rounded-lg p-6 space-y-3">
        <p className="text-sm font-semibold text-amber-900">This batch has already been submitted.</p>
        <button
          type="button"
          onClick={() => onNavigate(`/batches/${batch.id}`)}
          className="px-3 py-1.5 text-xs font-semibold bg-teal-700 text-white rounded cursor-pointer"
        >
          View Batch Detail
        </button>
      </div>
    );
  }

  const handleConfirmImport = async (payload: {
    csvText?: string;
    fileBase64?: string;
    filename?: string;
    rows: ValidatedSpreadsheetRow[];
  }) => {
    setErrorMsg(null);
    setSubmitting(true);
    try {
      await api.updateBatchCandidates(batch.id, {
        csvText: payload.csvText,
        fileBase64: payload.fileBase64,
        filename: payload.filename,
      });
      await onRefresh();
      onToast(`${payload.rows.length} candidates imported. Ready to submit.`);
      onNavigate(`/batches/${batch.id}`);
    } catch (err) {
      setErrorMsg(err instanceof ApiError ? err.message : 'Import failed. No data was saved. Try again.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      <div className="flex items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-xl font-bold text-slate-900">Upload Candidates</h1>
            <BatchStatusLabel status={batch.status} />
          </div>
          <p className="text-sm text-slate-600 mt-0.5">
            {batch.batchName} (<span className="font-mono">{batch.batchCode}</span>) · {batch.courseName}
          </p>
        </div>
        <button
          type="button"
          onClick={() => onNavigate(`/batches/${batch.id}`)}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md cursor-pointer"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          Back
        </button>
      </div>

      {errorMsg && (
        <div className="p-3 rounded border border-red-200 bg-red-50 text-xs text-red-800">{errorMsg}</div>
      )}

      <SpreadsheetUploader
        confirmLabel="Confirm Import"
        submitting={submitting}
        onConfirmImport={handleConfirmImport}
      />
    </div>
  );
}

/* ─── Page A-4: Batch Detail & Tracking (/batches/:id) ──────────────────────── */
export function CentreBatchDetailPage({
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
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [tab, setTab] = useState<'candidates' | 'certificates' | 'timeline'>('candidates');

  useEffect(() => {
    api
      .getBatchDetail(batchId)
      .then((res) => {
        setDetail(res);
        setErrorMsg(null);
      })
      .catch((err) => {
        setErrorMsg(err instanceof ApiError ? err.message : 'Batch not found.');
      })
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
          onClick={() => onNavigate('/batches')}
          className="px-3 py-1.5 text-xs font-medium bg-white border border-red-300 text-red-900 rounded cursor-pointer"
        >
          Back to My Batches
        </button>
      </div>
    );
  }

  const { batch, candidates, approvals, certificates, auditEvents } = detail;
  const returnRecord = approvals.find((a) => a.decision === 'RETURNED' && !a.superseded);
  const rejectRecord = approvals.find((a) => a.decision === 'REJECTED');

  const handleSubmitForApproval = async () => {
    setErrorMsg(null);
    if (batch.candidateCount === 0) {
      setErrorMsg('Add candidates before submitting.');
      return;
    }
    setSubmitting(true);
    try {
      await api.submitBatch(batch.id);
      await onRefresh();
      onToast('Batch submitted for approval.');
    } catch (err) {
      setErrorMsg(err instanceof ApiError ? err.message : 'Submission failed. Try again.');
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
            onClick={() => onNavigate('/batches')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            My Batches
          </button>
          <div>
            <div className="flex items-center gap-3 flex-wrap">
              <h1 className="text-lg font-bold text-slate-900">{batch.batchName}</h1>
              <BatchStatusLabel status={batch.status} />
            </div>
            <p className="text-xs text-slate-600 mt-0.5 font-mono">
              {batch.batchCode} · {batch.courseName} ({batch.courseCode}) · {batch.candidateCount} candidates · Round {batch.revisionRound}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {batch.status === 'DRAFT' && (
            <>
              <button
                type="button"
                onClick={() => onNavigate(`/batches/${batch.id}/upload`)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5" />
                Upload Candidates
              </button>
              {batch.candidateCount > 0 && (
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => void handleSubmitForApproval()}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-50 rounded-md cursor-pointer"
                >
                  <Send className="w-3.5 h-3.5" />
                  Submit for Approval
                </button>
              )}
            </>
          )}
          {batch.status === 'RETURNED' && (
            <button
              type="button"
              onClick={() => onNavigate(`/batches/${batch.id}/resubmit`)}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-amber-950 bg-amber-100 hover:bg-amber-200 rounded-md cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Fix &amp; Resubmit
            </button>
          )}
        </div>
      </div>

      {errorMsg && (
        <div className="p-3 rounded border border-red-200 bg-red-50 text-xs text-red-800">{errorMsg}</div>
      )}

      {/* Status-specific banners */}
      {batch.status === 'RETURNED' && (
        <div className="border border-amber-300 bg-amber-50 rounded-lg p-4 space-y-1.5">
          <div className="flex items-center gap-2 text-sm font-semibold text-amber-950">
            <RotateCcw className="w-4 h-4 shrink-0" />
            Batch Returned by District Officer
          </div>
          {returnRecord && (
            <p className="text-xs text-amber-900">
              Reason ({returnRecord.officerName}): &ldquo;{returnRecord.reason}&rdquo;
            </p>
          )}
        </div>
      )}

      {batch.status === 'REJECTED' && (
        <div className="border border-red-300 bg-red-50 rounded-lg p-4 space-y-1.5">
          <div className="flex items-center gap-2 text-sm font-semibold text-red-900">
            <XCircle className="w-4 h-4 shrink-0" />
            This batch has been rejected and cannot be resubmitted.
          </div>
          {rejectRecord && (
            <p className="text-xs text-red-800">
              Reason ({rejectRecord.officerName}): &ldquo;{rejectRecord.reason}&rdquo;
            </p>
          )}
        </div>
      )}

      {(batch.status === 'APPROVED' || batch.status === 'PROCESSING') && (
        <div className="border border-teal-200 bg-teal-50 rounded-lg p-4 flex items-center justify-between gap-4">
          <div className="text-xs text-teal-950">
            <p className="font-semibold text-sm">Certificates are being generated.</p>
            <p className="mt-0.5 font-mono tabular-nums">
              {batch.issuedCount ?? certificates.length}/{batch.candidateCount} PDFs generated ·{' '}
              {batch.deliveredCount ?? 0}/{batch.candidateCount} WhatsApp delivered
            </p>
          </div>
        </div>
      )}

      {batch.status === 'ISSUED' && (
        <div className="border border-emerald-200 bg-emerald-50 rounded-lg p-4 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2 text-sm font-semibold text-emerald-900">
            <CheckCircle2 className="w-5 h-5 text-emerald-700 shrink-0" />
            <span>
              All certificates have been issued and sent ({batch.deliveredCount ?? 0}/{batch.candidateCount} delivered via WhatsApp).
            </span>
          </div>
        </div>
      )}

      {/* 4-Stage Approval Stepper */}
      <div className="border border-slate-200 bg-white rounded-lg p-4 grid grid-cols-2 sm:grid-cols-4 gap-4 text-xs">
        <div>
          <p className="text-slate-500 font-medium">01. Training Centre</p>
          <p className="mt-1 font-semibold text-slate-900">
            {batch.status === 'DRAFT' ? 'Draft' : `Submitted (Round ${batch.revisionRound})`}
          </p>
        </div>
        <div>
          <p className="text-slate-500 font-medium">02. District Quorum</p>
          <p className="mt-1 font-semibold font-mono tabular-nums text-slate-900">
            {batch.districtApprovalsCount}/{batch.districtApprovalsRequired} Approved
          </p>
          {batch.currentRoundApprovers.length > 0 && (
            <p className="text-slate-500 truncate">{batch.currentRoundApprovers.join(', ')}</p>
          )}
        </div>
        <div>
          <p className="text-slate-500 font-medium">03. Quality Team (&ge;{LARGE_BATCH_THRESHOLD})</p>
          <p className="mt-1 font-semibold text-slate-900">
            {batch.requiresQualityReview
              ? batch.status === 'QUALITY_REVIEW'
                ? 'In Review'
                : ['STATE_REVIEW', 'APPROVED', 'PROCESSING', 'ISSUED'].includes(batch.status)
                  ? 'Cleared'
                  : `Required (${batch.candidateCount})`
              : `Not Required (<${LARGE_BATCH_THRESHOLD})`}
          </p>
        </div>
        <div>
          <p className="text-slate-500 font-medium">04. State Office Final</p>
          <p className="mt-1 font-semibold text-slate-900">
            {['APPROVED', 'PROCESSING', 'ISSUED'].includes(batch.status)
              ? 'Final Approval Granted'
              : batch.status === 'STATE_REVIEW'
                ? 'Awaiting State Office'
                : 'Pending'}
          </p>
        </div>
      </div>

      {/* Sub-tabs */}
      <div className="flex items-center gap-1 border-b border-slate-200">
        {(
          [
            { id: 'candidates', label: `Candidates (${candidates.length})` },
            { id: 'certificates', label: `Issued Certificates (${certificates.length})` },
            { id: 'timeline', label: `Approval Timeline (${auditEvents.length})` },
          ] as const
        ).map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={`px-4 py-2 text-xs font-semibold border-b-2 cursor-pointer ${tab === t.id ? 'border-teal-700 text-teal-800' : 'border-transparent text-slate-600'
              }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === 'candidates' && (
        <div className="border border-slate-200 bg-white rounded-lg overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-slate-600 font-semibold">
                <th className="py-2.5 px-4">Row</th>
                <th className="py-2.5 px-4">Candidate Name</th>
                <th className="py-2.5 px-4">Course</th>
                <th className="py-2.5 px-4">Date of Birth</th>
                <th className="py-2.5 px-4">Phone</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {candidates.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-8 px-4 text-center text-slate-500">
                    No candidates uploaded yet. Click &ldquo;Upload Candidates&rdquo; to import a spreadsheet.
                  </td>
                </tr>
              ) : (
                candidates.map((c) => (
                  <tr key={c.id}>
                    <td className="py-2.5 px-4 font-mono tabular-nums text-slate-500">{c.rowNumber}</td>
                    <td className="py-2.5 px-4 text-sm font-medium text-slate-900">{c.fullName}</td>
                    <td className="py-2.5 px-4 text-slate-700">
                      {c.courseName} <span className="font-mono text-slate-500">({c.courseCode})</span>
                    </td>
                    <td className="py-2.5 px-4 font-mono text-slate-600">{c.dob}</td>
                    <td className="py-2.5 px-4 font-mono text-slate-700">{c.phone}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'certificates' && (
        <div className="border border-slate-200 bg-white rounded-lg overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-slate-600 font-semibold">
                <th className="py-2.5 px-4">Certificate #</th>
                <th className="py-2.5 px-4">Candidate</th>
                <th className="py-2.5 px-4">Status</th>
                <th className="py-2.5 px-4">WhatsApp</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {certificates.length === 0 ? (
                <tr>
                  <td colSpan={4} className="py-8 px-4 text-center text-slate-500">
                    No certificates generated yet.
                  </td>
                </tr>
              ) : (
                certificates.map((c) => (
                  <tr key={c.id}>
                    <td className="py-2.5 px-4 font-mono font-semibold text-slate-900">{c.certificateNumber}</td>
                    <td className="py-2.5 px-4 font-medium text-slate-900">{c.candidateName}</td>
                    <td className="py-2.5 px-4">
                      <CertificateStatusLabel status={c.status} />
                    </td>
                    <td className="py-2.5 px-4">
                      <WhatsAppStatusLabel status={c.whatsappStatus} />
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'timeline' && (
        <div className="border border-slate-200 bg-white rounded-lg divide-y divide-slate-200">
          {auditEvents.map((evt) => (
            <div key={evt.id} className="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
              <div>
                <div className="flex items-center gap-2">
                  <Clock className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  <span className="font-mono font-semibold text-slate-900">{evt.action}</span>
                  <span className="text-slate-400">·</span>
                  <span className="font-medium text-slate-700">{evt.actorName}</span>
                </div>
                {evt.reason && <p className="mt-1 ml-5.5 text-slate-700">Reason: {evt.reason}</p>}
              </div>
              <time className="font-mono text-slate-500 whitespace-nowrap ml-5.5 sm:ml-0">
                {new Date(evt.createdAt).toLocaleString()}
              </time>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/* ─── Page A-5: Fix & Resubmit (/batches/:id/resubmit) ──────────────────────── */
export function ResubmitBatchPage({
  batchId,
  onNavigate,
  onRefresh,
  onToast,
}: {
  batchId: string;
  onNavigate: (path: string) => void;
  onRefresh: () => Promise<void>;
  onToast: (msg: string) => void;
}) {
  const [detail, setDetail] = useState<BatchDetailResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [pendingPayload, setPendingPayload] = useState<{
    csvText?: string;
    fileBase64?: string;
    filename?: string;
  } | null>(null);

  useEffect(() => {
    api
      .getBatchDetail(batchId)
      .then((res) => {
        if (res.batch.status !== 'RETURNED') {
          onNavigate(`/batches/${res.batch.id}`);
          return;
        }
        setDetail(res);
      })
      .catch((err) => setErrorMsg(err instanceof ApiError ? err.message : 'Batch not found.'))
      .finally(() => setLoading(false));
  }, [batchId, onNavigate]);

  if (loading) {
    return <div className="max-w-4xl mx-auto h-56 bg-white border border-slate-200 rounded-lg animate-pulse" />;
  }

  if (!detail) {
    return (
      <div className="max-w-3xl mx-auto border border-red-200 bg-red-50 rounded-lg p-6 space-y-3">
        <p className="text-sm font-semibold text-red-900">{errorMsg || 'Batch not found.'}</p>
        <button
          type="button"
          onClick={() => onNavigate('/batches')}
          className="px-3 py-1.5 text-xs font-medium bg-white border border-red-300 text-red-900 rounded cursor-pointer"
        >
          Back to My Batches
        </button>
      </div>
    );
  }

  const { batch, approvals } = detail;
  const returnRecord = approvals.find((a) => a.decision === 'RETURNED' && !a.superseded);

  const handleConfirmModalSubmit = async () => {
    if (!pendingPayload) return;
    setErrorMsg(null);
    setSubmitting(true);
    try {
      await api.updateBatchCandidates(batch.id, {
        csvText: pendingPayload.csvText,
        fileBase64: pendingPayload.fileBase64,
        filename: pendingPayload.filename,
      });
      await api.submitBatch(batch.id);
      setPendingPayload(null);
      await onRefresh();
      onToast('Batch resubmitted. District review restarted.');
      onNavigate(`/batches/${batch.id}`);
    } catch (err) {
      setErrorMsg(err instanceof ApiError ? err.message : 'Resubmission failed. Try again.');
      setPendingPayload(null);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Fix &amp; Resubmit Batch</h1>
          <p className="text-sm text-slate-600 mt-0.5">
            {batch.batchName} (<span className="font-mono">{batch.batchCode}</span>)
          </p>
        </div>
        <button
          type="button"
          onClick={() => onNavigate(`/batches/${batch.id}`)}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md cursor-pointer"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          Back
        </button>
      </div>

      <div className="border border-amber-300 bg-amber-50 rounded-lg p-4 space-y-1">
        <div className="flex items-center gap-2 text-sm font-semibold text-amber-950">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          Officer Return Reason
        </div>
        <p className="text-xs text-amber-900">
          {returnRecord
            ? `${returnRecord.officerName}: "${returnRecord.reason}"`
            : 'Please upload the corrected candidate roster and resubmit.'}
        </p>
      </div>

      {errorMsg && (
        <div className="p-3 rounded border border-red-200 bg-red-50 text-xs text-red-800">{errorMsg}</div>
      )}

      <SpreadsheetUploader
        confirmLabel="Confirm Resubmit"
        submitting={submitting}
        onConfirmImport={async (payload) => {
          setPendingPayload({
            csvText: payload.csvText,
            fileBase64: payload.fileBase64,
            filename: payload.filename,
          });
        }}
      />

      {pendingPayload && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div
            role="dialog"
            aria-modal="true"
            className="bg-white border border-slate-200 rounded-lg max-w-md w-full p-6 space-y-4 shadow-lg"
          >
            <h2 className="text-base font-bold text-slate-900">Confirm Batch Resubmission</h2>
            <p className="text-sm text-slate-600">
              Resubmitting resets all previous approvals. Are you sure?
            </p>
            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={submitting}
                onClick={() => setPendingPayload(null)}
                className="px-4 py-2 text-xs font-medium text-slate-700 border border-slate-300 hover:bg-slate-50 rounded-md cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={() => void handleConfirmModalSubmit()}
                className="px-4 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-50 rounded-md cursor-pointer"
              >
                {submitting ? 'Resubmitting...' : 'Confirm'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
