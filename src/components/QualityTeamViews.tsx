import { ArrowLeft, ShieldCheck } from 'lucide-react';
import { useEffect, useState } from 'react';
import { ApiError, api, type BatchDetailResponse } from '../api/client';
import { LARGE_BATCH_THRESHOLD, type BatchSummary } from '../shared/types';
import { BatchStatusLabel } from './StatusLabel';

/* ─── Page Q-1: Quality Review Queue (/quality/queue) ──────────────────────── */
export function QualityQueuePage({
  batches,
  onNavigate,
}: {
  batches: BatchSummary[];
  onNavigate: (path: string) => void;
}) {
  const pending = batches.filter((b) => b.status === 'QUALITY_REVIEW');

  return (
    <div className="max-w-6xl mx-auto space-y-6">
      <div>
        <h1 className="text-xl font-bold text-slate-900">Quality Review Queue</h1>
        <p className="text-sm text-slate-600 mt-0.5 max-w-3xl">
          CertiFlow is the Pragati Skills Mission&rsquo;s skilling certificate issuance platform. As the Quality Team, you scrutinize large cohorts (&ge;{LARGE_BATCH_THRESHOLD} candidates) after District quorum and provide clearance so verified batches can advance to the State Office for final certificate issuance.
        </p>
      </div>

      {pending.length === 0 ? (
        <div className="border border-slate-200 bg-white rounded-lg p-10 text-center text-sm text-slate-500">
          No batches pending quality review.
        </div>
      ) : (
        <div className="border border-slate-200 bg-white rounded-lg overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                <th className="py-2.5 px-4 min-w-[210px] sm:min-w-0">Batch Name</th>
                <th className="py-2.5 px-4">Training Centre</th>
                <th className="py-2.5 px-4 text-right">Candidate Count</th>
                <th className="py-2.5 px-4">Entered Quality Review At</th>
                <th className="py-2.5 px-4 text-right">Review</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 text-sm">
              {pending.map((batch) => (
                <tr key={batch.id} className="hover:bg-slate-50">
                  <td className="py-3 px-4">
                    <div className="font-semibold text-slate-900">{batch.batchName}</div>
                    <div className="text-xs font-mono text-slate-500">
                      {batch.batchCode} · {batch.courseName}
                    </div>
                  </td>
                  <td className="py-3 px-4 text-xs text-slate-700">
                    <div className="font-medium text-slate-900">{batch.centreName}</div>
                    <div className="text-slate-500">{batch.district}</div>
                  </td>
                  <td className="py-3 px-4 text-right font-mono text-sm font-bold tabular-nums text-sky-800">
                    {batch.candidateCount}
                  </td>
                  <td className="py-3 px-4 font-mono text-xs text-slate-600 whitespace-nowrap">
                    {new Date(batch.stageEnteredAt).toLocaleString()}
                  </td>
                  <td className="py-3 px-4 text-right whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => onNavigate(`/quality/batches/${batch.id}`)}
                      className="px-3.5 py-1.5 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-md cursor-pointer"
                    >
                      Inspect Large Batch
                    </button>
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

/* ─── Page Q-2: Quality Batch Review (/quality/batches/:id) ────────────────── */
export function QualityBatchReviewPage({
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
  const [notes, setNotes] = useState('');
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
        <p className="text-sm font-semibold text-red-900">
          {errorMsg || 'Batch not found or no longer in quality review.'}
        </p>
        <button
          type="button"
          onClick={() => onNavigate('/quality/queue')}
          className="px-3 py-1.5 text-xs font-medium bg-white border border-red-300 text-red-900 rounded cursor-pointer"
        >
          Back to Quality Queue
        </button>
      </div>
    );
  }

  const { batch, candidates } = detail;
  if (batch.status !== 'QUALITY_REVIEW') {
    return (
      <div className="max-w-3xl mx-auto border border-amber-200 bg-amber-50 rounded-lg p-6 space-y-3">
        <p className="text-sm font-semibold text-amber-900">
          This batch is no longer in quality review (current status: {batch.status}).
        </p>
        <button
          type="button"
          onClick={() => onNavigate('/quality/queue')}
          className="px-3.5 py-1.5 text-xs font-semibold bg-teal-700 text-white rounded cursor-pointer"
        >
          Back to Quality Queue
        </button>
      </div>
    );
  }

  const handleClear = async () => {
    setSubmitting(true);
    setErrorMsg(null);
    try {
      await api.clearQualityBatch(batch.id, notes.trim() || undefined);
      setConfirmOpen(false);
      await onRefresh();
      onToast('Batch cleared for state review.');
      onNavigate('/quality/queue');
    } catch (err) {
      setConfirmOpen(false);
      if (err instanceof ApiError && err.status === 409) {
        onToast('This batch has already been cleared.');
        onNavigate('/quality/queue');
        return;
      }
      setErrorMsg(err instanceof ApiError ? err.message : 'Could not record clearance. Try again.');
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
            onClick={() => onNavigate('/quality/queue')}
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
              {batch.centreName} ({batch.district}) · {batch.courseName} ·{' '}
              <span className="font-mono font-semibold">{batch.candidateCount} candidates</span>
            </p>
          </div>
        </div>
      </div>

      {errorMsg && (
        <div className="p-3 rounded border border-red-200 bg-red-50 text-xs text-red-800">{errorMsg}</div>
      )}

      {/* Quality Clearance Action Only (per AS-11 & PAGES.md Q-2: no reject/return buttons) */}
      <div className="border border-slate-200 bg-white rounded-lg p-4 space-y-3">
        <div>
          <label htmlFor="quality-notes" className="block text-xs font-semibold text-slate-700 mb-1">
            Quality Review Notes (optional)
          </label>
          <input
            id="quality-notes"
            type="text"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Record sampling or verification notes..."
            className="w-full h-9 px-3 text-sm border border-slate-300 rounded-md focus:border-teal-700 focus:outline-none"
          />
        </div>
        <div className="flex items-center justify-between gap-3">
          <p className="text-xs text-slate-500">
            Quality Team provides scrutiny clearance only; cleared batches advance directly to State Office.
          </p>
          <button
            type="button"
            disabled={submitting}
            onClick={() => setConfirmOpen(true)}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-md whitespace-nowrap cursor-pointer"
          >
            <ShieldCheck className="w-4 h-4" />
            Clear for State Review
          </button>
        </div>
      </div>

      {/* Full Candidate List with all submitted data */}
      <div className="border border-slate-200 bg-white rounded-lg overflow-x-auto">
        <table className="w-full text-left border-collapse text-xs">
          <thead>
            <tr className="border-b border-slate-200 bg-slate-50 text-slate-600 font-semibold">
              <th className="py-2.5 px-4">Row</th>
              <th className="py-2.5 px-4">Name</th>
              <th className="py-2.5 px-4">Course</th>
              <th className="py-2.5 px-4">Code</th>
              <th className="py-2.5 px-4">Date of Birth</th>
              <th className="py-2.5 px-4">Phone</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200">
            {candidates.map((c) => (
              <tr key={c.id}>
                <td className="py-2.5 px-4 font-mono tabular-nums text-slate-500">{c.rowNumber}</td>
                <td className="py-2.5 px-4 text-sm font-medium text-slate-900">{c.fullName}</td>
                <td className="py-2.5 px-4 text-slate-700">{c.courseName}</td>
                <td className="py-2.5 px-4 font-mono text-slate-700">{c.courseCode}</td>
                <td className="py-2.5 px-4 font-mono text-slate-600">{c.dob}</td>
                <td className="py-2.5 px-4 font-mono text-slate-700">{c.phone}</td>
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
            <h2 className="text-base font-bold text-slate-900">Clear for State Review</h2>
            <p className="text-sm text-slate-600">Mark this batch as quality-cleared?</p>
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
                onClick={() => void handleClear()}
                className="px-4 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-50 rounded-md cursor-pointer"
              >
                {submitting ? 'Clearing...' : 'Confirm'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
