import { AlertTriangle, ArrowLeft, CheckCircle2, RotateCcw, XCircle } from 'lucide-react';
import { useEffect, useState } from 'react';
import { ApiError, api, type BatchDetailResponse } from '../api/client';
import type { BatchSummary, DemoUser } from '../shared/types';
import { BatchStatusLabel } from './StatusLabel';

/* ─── Page D-1: District Review Queue (/district/queue) ─────────────────────── */
export function DistrictQueuePage({
  actor,
  batches,
  onNavigate,
}: {
  actor: DemoUser;
  batches: BatchSummary[];
  onNavigate: (path: string) => void;
}) {
  const pending = batches.filter((b) => b.status === 'DISTRICT_REVIEW');

  return (
    <div className="max-w-6xl mx-auto space-y-6">
      <div>
        <h1 className="text-xl font-bold text-slate-900">District Review Queue</h1>
        <p className="text-sm text-slate-600 mt-0.5 max-w-3xl">
          CertiFlow is the Pragati Skills Mission&rsquo;s certificate approval and verification platform. As a District Officer ({actor.name}), you verify submitted training batches from your district—every batch needs 2 distinct district officers to approve before advancing to Quality (50+ candidates) or State final sign-off.
        </p>
      </div>

      {pending.length === 0 ? (
        <div className="border border-slate-200 bg-white rounded-lg p-10 text-center text-sm text-slate-500">
          No batches pending review.
        </div>
      ) : (
        <div className="border border-slate-200 bg-white rounded-lg overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                <th className="py-2.5 px-4 min-w-[210px] sm:min-w-0">Batch Name</th>
                <th className="py-2.5 px-4">Training Centre</th>
                <th className="py-2.5 px-4 text-right">Candidate Count</th>
                <th className="py-2.5 px-4">Submitted Date</th>
                <th className="py-2.5 px-4">Waiting Since</th>
                <th className="py-2.5 px-4">Approval Progress</th>
                <th className="py-2.5 px-4 text-right">Review</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 text-sm">
              {pending.map((batch) => {
                const alreadyApproved = batch.currentRoundApprovers.includes(actor.name);
                return (
                  <tr
                    key={batch.id}
                    className={`hover:bg-slate-50 ${batch.slaBreached ? 'bg-red-50/40' : ''}`}
                  >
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
                    <td className="py-3 px-4 text-right font-mono text-xs font-semibold tabular-nums text-slate-900">
                      {batch.candidateCount}
                    </td>
                    <td className="py-3 px-4 font-mono text-xs text-slate-600 whitespace-nowrap">
                      {new Date(batch.createdAt).toLocaleDateString()}
                    </td>
                    <td className="py-3 px-4 text-xs whitespace-nowrap">
                      <div className="font-mono text-slate-700">
                        {new Date(batch.stageEnteredAt).toLocaleString()}
                      </div>
                      {batch.slaBreached && (
                        <span className="inline-flex items-center gap-1 text-xs font-semibold text-red-700 mt-0.5">
                          <AlertTriangle className="w-3.5 h-3.5" />
                          Overdue (SLA Breached)
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-4 text-xs">
                      <div className="font-mono font-semibold tabular-nums text-slate-900">
                        {batch.districtApprovalsCount} of {batch.districtApprovalsRequired} approvals received
                      </div>
                      {alreadyApproved && (
                        <div className="text-teal-700 font-medium mt-0.5">You approved</div>
                      )}
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => onNavigate(`/district/batches/${batch.id}`)}
                        className="px-3.5 py-1.5 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-md cursor-pointer"
                      >
                        Review Batch
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

/* ─── Page D-2: District Batch Review (/district/batches/:id) ───────────────── */
export function DistrictBatchReviewPage({
  actor,
  batchId,
  refreshKey,
  onNavigate,
  onRefresh,
  onToast,
}: {
  actor: DemoUser;
  batchId: string;
  refreshKey: number;
  onNavigate: (path: string) => void;
  onRefresh: () => Promise<void>;
  onToast: (msg: string) => void;
}) {
  const [detail, setDetail] = useState<BatchDetailResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const [modalKind, setModalKind] = useState<'APPROVE' | 'RETURN' | 'REJECT' | null>(null);
  const [reason, setReason] = useState('');
  const [modalError, setModalError] = useState<string | null>(null);

  useEffect(() => {
    api
      .getBatchDetail(batchId)
      .then((res) => {
        setDetail(res);
        setErrorMsg(null);
      })
      .catch((err) => {
        setErrorMsg(err instanceof ApiError ? err.message : 'Batch not found or access denied.');
      })
      .finally(() => setLoading(false));
  }, [batchId, refreshKey]);

  if (loading) {
    return <div className="max-w-5xl mx-auto h-64 bg-white border border-slate-200 rounded-lg animate-pulse" />;
  }

  if (!detail) {
    return (
      <div className="max-w-3xl mx-auto border border-red-200 bg-red-50 rounded-lg p-6 space-y-3">
        <p className="text-sm font-semibold text-red-900">{errorMsg || 'Batch not found or access denied.'}</p>
        <button
          type="button"
          onClick={() => onNavigate('/district/queue')}
          className="px-3 py-1.5 text-xs font-medium bg-white border border-red-300 text-red-900 rounded cursor-pointer"
        >
          Back to District Queue
        </button>
      </div>
    );
  }

  const { batch, candidates, approvals } = detail;
  if (batch.status !== 'DISTRICT_REVIEW') {
    return (
      <div className="max-w-3xl mx-auto border border-amber-200 bg-amber-50 rounded-lg p-6 space-y-3">
        <p className="text-sm font-semibold text-amber-900">
          This batch is no longer in district review (current status: {batch.status}).
        </p>
        <button
          type="button"
          onClick={() => onNavigate('/district/queue')}
          className="px-3.5 py-1.5 text-xs font-semibold bg-teal-700 text-white rounded cursor-pointer"
        >
          Back to District Queue
        </button>
      </div>
    );
  }

  const alreadyApproved = batch.currentRoundApprovers.includes(actor.name);

  const handleConfirmAction = async () => {
    setModalError(null);
    if ((modalKind === 'RETURN' || modalKind === 'REJECT') && reason.trim().length < 5) {
      setModalError('A reason (at least 5 characters) is required.');
      return;
    }

    setSubmitting(true);
    try {
      if (modalKind === 'APPROVE') {
        const res = await api.approveBatch(batch.id);
        setModalKind(null);
        await onRefresh();
        if (res.batch.status !== 'DISTRICT_REVIEW') {
          onToast('Approval recorded. Batch advanced.');
          onNavigate('/district/queue');
        } else {
          onToast('Approval recorded (1 of 2 approvals).');
          const updated = await api.getBatchDetail(batch.id);
          setDetail(updated);
        }
      } else if (modalKind === 'RETURN') {
        await api.returnBatch(batch.id, reason.trim());
        setModalKind(null);
        await onRefresh();
        onToast('Batch returned to training centre.');
        onNavigate('/district/queue');
      } else if (modalKind === 'REJECT') {
        await api.rejectBatch(batch.id, reason.trim());
        setModalKind(null);
        await onRefresh();
        onToast('Batch rejected.');
        onNavigate('/district/queue');
      }
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : 'Action could not be recorded.';
      setModalKind(null);
      if (err instanceof ApiError && err.status === 403) {
        onToast('This batch has already advanced.');
        onNavigate('/district/queue');
        return;
      }
      setErrorMsg(msg);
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
            onClick={() => onNavigate('/district/queue')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Queue
          </button>
          <div>
            <div className="flex items-center gap-3 flex-wrap">
              <h1 className="text-lg font-bold text-slate-900">{batch.batchName}</h1>
              <BatchStatusLabel status={batch.status} />
            </div>
            <p className="text-xs text-slate-600 mt-0.5">
              {batch.centreName} ({batch.district}) · {batch.courseName} · {batch.candidateCount} candidates ·{' '}
              <span className="font-mono font-semibold">
                {batch.districtApprovalsCount} of {batch.districtApprovalsRequired} approvals
              </span>
            </p>
          </div>
        </div>
      </div>

      {errorMsg && (
        <div className="p-3 rounded border border-red-200 bg-red-50 text-xs text-red-800">{errorMsg}</div>
      )}

      {/* Action Panel */}
      <div className="border border-slate-200 bg-white rounded-lg p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="text-xs text-slate-600">
          {alreadyApproved
            ? 'You have already approved this batch for the current revision round.'
            : 'Review the candidate list and approval history below before recording a decision.'}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={alreadyApproved || submitting}
            title={alreadyApproved ? 'You have already approved this batch.' : undefined}
            onClick={() => {
              setModalError(null);
              setModalKind('APPROVE');
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 disabled:bg-slate-300 disabled:text-slate-600 disabled:cursor-not-allowed rounded-md cursor-pointer"
          >
            <CheckCircle2 className="w-3.5 h-3.5" />
            Approve
          </button>
          <button
            type="button"
            disabled={submitting}
            onClick={() => {
              setReason('');
              setModalError(null);
              setModalKind('RETURN');
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-amber-900 bg-amber-100 hover:bg-amber-200 rounded-md cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Return
          </button>
          <button
            type="button"
            disabled={submitting}
            onClick={() => {
              setReason('');
              setModalError(null);
              setModalKind('REJECT');
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-red-700 border border-red-300 hover:bg-red-50 rounded-md cursor-pointer"
          >
            <XCircle className="w-3.5 h-3.5" />
            Reject
          </button>
        </div>
      </div>

      {/* Approval History */}
      <div className="border border-slate-200 bg-white rounded-lg p-4 space-y-2">
        <h2 className="text-xs font-semibold uppercase tracking-wide text-slate-500">Approval History</h2>
        {approvals.length === 0 ? (
          <p className="text-xs text-slate-500">No officer decisions recorded yet in this round.</p>
        ) : (
          <ul className="divide-y divide-slate-100 text-xs">
            {approvals.map((a) => (
              <li key={a.id} className="py-2 flex items-center justify-between gap-2">
                <div>
                  <span className="font-semibold text-slate-900">{a.officerName}</span>{' '}
                  <span className="font-mono text-slate-600">({a.decision})</span>
                  {a.superseded && <span className="ml-2 text-slate-400">[Prior round]</span>}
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

      {/* Candidate List (Name + Course only per PAGES.md D-2) */}
      <div className="border border-slate-200 bg-white rounded-lg overflow-x-auto">
        <table className="w-full text-left border-collapse text-xs">
          <thead>
            <tr className="border-b border-slate-200 bg-slate-50 text-slate-600 font-semibold">
              <th className="py-2.5 px-4">Row</th>
              <th className="py-2.5 px-4">Candidate Name</th>
              <th className="py-2.5 px-4">Course</th>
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
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Confirmation / Reason Modal */}
      {modalKind && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div
            role="dialog"
            aria-modal="true"
            className="bg-white border border-slate-200 rounded-lg max-w-md w-full p-6 space-y-4 shadow-lg"
          >
            <h2 className="text-base font-bold text-slate-900">
              {modalKind === 'APPROVE'
                ? 'Approve this batch?'
                : modalKind === 'RETURN'
                  ? 'Return Batch to Training Centre'
                  : 'Reject Batch (Terminal)'}
            </h2>

            {modalKind === 'APPROVE' ? (
              <p className="text-sm text-slate-600">
                Your approval will be recorded on the immutable audit trail. Two distinct district officer approvals are required to advance this batch.
              </p>
            ) : (
              <div className="space-y-2">
                <label htmlFor="district-modal-reason" className="block text-xs font-semibold text-slate-700">
                  Reason (required)
                </label>
                <textarea
                  id="district-modal-reason"
                  rows={3}
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder="Explain what needs correction or why this batch is rejected..."
                  className="w-full p-2.5 text-sm border border-slate-300 rounded-md focus:border-teal-700 focus:outline-none"
                />
                {modalError && <p className="text-xs text-red-700">{modalError}</p>}
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={submitting}
                onClick={() => setModalKind(null)}
                className="px-4 py-2 text-xs font-medium text-slate-700 border border-slate-300 hover:bg-slate-50 rounded-md cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={() => void handleConfirmAction()}
                className={`px-4 py-2 text-xs font-semibold text-white rounded-md cursor-pointer disabled:opacity-50 ${
                  modalKind === 'REJECT'
                    ? 'bg-red-700 hover:bg-red-800'
                    : modalKind === 'RETURN'
                      ? 'bg-amber-700 hover:bg-amber-800'
                      : 'bg-teal-700 hover:bg-teal-800'
                }`}
              >
                {submitting ? 'Submitting...' : 'Confirm'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
