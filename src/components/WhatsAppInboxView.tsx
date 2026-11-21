import { ExternalLink, MessageSquare, RefreshCw, Search } from 'lucide-react';
import { useState } from 'react';
import type {
  UserRole,
  WhatsAppDeliveryDTO,
  WhatsAppProviderMode,
  WhatsAppStatus,
} from '../shared/types';
import { WhatsAppStatusLabel } from './StatusLabel';

interface WhatsAppInboxViewProps {
  userRole: UserRole;
  deliveries: WhatsAppDeliveryDTO[];
  providerMode: WhatsAppProviderMode;
  onChangeMode: (mode: WhatsAppProviderMode) => void;
  onRetryDlq: () => void;
  onNavigate: (path: string) => void;
}

export function WhatsAppInboxView({
  userRole,
  deliveries,
  providerMode,
  onChangeMode,
  onRetryDlq,
  onNavigate,
}: WhatsAppInboxViewProps) {
  const [filter, setFilter] = useState<'ALL' | WhatsAppStatus>('ALL');
  const [search, setSearch] = useState('');

  const canManageGateway = userRole === 'STATE_OFFICE';
  const dlqCount = deliveries.filter((d) => d.status === 'FAILED').length;
  const deliveredCount = deliveries.filter((d) => d.status === 'DELIVERED').length;
  const retryingCount = deliveries.filter(
    (d) => d.status === 'RETRY_PENDING' || d.status === 'PENDING' || d.status === 'PROCESSING'
  ).length;

  const filtered = deliveries.filter((d) => {
    if (filter !== 'ALL' && d.status !== filter) return false;
    if (search.trim()) {
      const q = search.toLowerCase();
      return (
        d.recipientName.toLowerCase().includes(q) ||
        d.recipientPhone.toLowerCase().includes(q) ||
        d.certificateNumber.toLowerCase().includes(q) ||
        d.batchCode.toLowerCase().includes(q)
      );
    }
    return true;
  });

  const subtitle =
    userRole === 'STATE_OFFICE'
      ? 'Simulates candidate phone deliveries against an unreliable WhatsApp gateway. Retries use exponential backoff with idempotency keys, and links open the signed Candidate Download page (C-1).'
      : userRole === 'TRAINING_CENTRE'
        ? "Track WhatsApp certificate deliveries for your centre's issued batches and open signed Candidate Download links (C-1)."
        : 'Monitor WhatsApp certificate delivery receipts for issued batches and open signed Candidate Download links (C-1).';

  return (
    <div className="max-w-5xl mx-auto space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Candidate WhatsApp Stand-In Inbox</h1>
          <p className="mt-1 text-sm text-slate-600">{subtitle}</p>
        </div>

        {canManageGateway && (
          <div className="flex items-center gap-2 shrink-0">
            <select
              aria-label="WhatsApp stand-in provider reliability"
              value={providerMode}
              onChange={(e) => onChangeMode(e.target.value as WhatsAppProviderMode)}
              className="h-9 rounded-md border border-slate-300 bg-white px-2.5 text-xs font-medium text-slate-800 cursor-pointer"
            >
              <option value="flaky">Gateway: Realistic Flaky (~34% fail)</option>
              <option value="healthy">Gateway: Healthy (0% fail)</option>
              <option value="outage">Gateway: Outage (100% fail)</option>
            </select>

            {dlqCount > 0 && (
              <button
                type="button"
                onClick={onRetryDlq}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-amber-900 bg-amber-100 hover:bg-amber-200 rounded-md cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                Replay Failed ({dlqCount})
              </button>
            )}
          </div>
        )}
      </div>

      {/* Summary Bar */}
      <div className="grid grid-cols-3 border border-slate-200 rounded-lg bg-white divide-x divide-slate-200">
        <div className="p-4">
          <p className="text-xs font-medium text-slate-500">Delivered to Phone</p>
          <p className="mt-1 text-2xl font-bold font-mono tabular-nums text-emerald-700">
            {deliveredCount}
          </p>
        </div>
        <div className="p-4">
          <p className="text-xs font-medium text-slate-500">Pending / Retrying</p>
          <p className="mt-1 text-2xl font-bold font-mono tabular-nums text-amber-700">
            {retryingCount}
          </p>
        </div>
        <div className="p-4">
          <p className="text-xs font-medium text-slate-500">Failed (DLQ)</p>
          <p className="mt-1 text-2xl font-bold font-mono tabular-nums text-red-700">
            {dlqCount}
          </p>
        </div>
      </div>

      {/* Filter Row */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-sm">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search candidate, phone, or cert #..."
            aria-label="Search WhatsApp deliveries"
            className="w-full h-9 pl-9 pr-3 rounded-md border border-slate-300 bg-white text-sm text-slate-900 focus:border-teal-700 focus:outline-none"
          />
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-md overflow-x-auto">
          {(
            [
              { id: 'ALL', label: 'All' },
              { id: 'DELIVERED', label: 'Delivered' },
              { id: 'RETRY_PENDING', label: 'Retrying' },
              { id: 'FAILED', label: 'Failed' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilter(tab.id)}
              className={`px-3 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap cursor-pointer ${
                filter === tab.id ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Messages */}
      <div className="border border-slate-200 rounded-lg bg-white divide-y divide-slate-200">
        {filtered.length === 0 ? (
          <div className="py-10 px-4 text-center text-sm text-slate-500">
            No WhatsApp delivery records match this filter.
          </div>
        ) : (
          filtered.map((item) => {
            const c1Path = `/certificates/${item.certificateNumber}/download?token=${encodeURIComponent(item.downloadToken)}`;
            return (
              <div key={item.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="space-y-1 min-w-0">
                  <div className="flex items-center gap-2.5 flex-wrap">
                    <MessageSquare className="w-4 h-4 text-teal-700 shrink-0" />
                    <span className="text-sm font-semibold text-slate-900">{item.recipientName}</span>
                    <span className="font-mono text-xs text-slate-500">{item.recipientPhone}</span>
                    <span className="text-slate-300">·</span>
                    <span className="font-mono text-xs font-medium text-slate-700">
                      {item.certificateNumber}
                    </span>
                  </div>
                  <p className="text-xs text-slate-700 bg-slate-50 border border-slate-200 rounded px-3 py-2">
                    {item.messageBody}
                  </p>
                  <div className="flex items-center gap-3 text-xs text-slate-500 flex-wrap">
                    <WhatsAppStatusLabel status={item.status} />
                    <span className="font-mono tabular-nums">
                      Attempts: {item.attempts}/{item.maxAttempts}
                    </span>
                    {item.providerMessageId && (
                      <span className="font-mono text-[11px] text-slate-500">
                        ID: {item.providerMessageId}
                      </span>
                    )}
                    {item.lastError && <span className="text-red-700">{item.lastError}</span>}
                  </div>
                </div>

                <div className="shrink-0">
                  <button
                    type="button"
                    onClick={() => onNavigate(c1Path)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-teal-800 bg-teal-50 hover:bg-teal-100 border border-teal-200 rounded-md whitespace-nowrap cursor-pointer"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    Open Candidate Link
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
