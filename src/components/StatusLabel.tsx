import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  FileEdit,
  Loader2,
  RotateCcw,
  ShieldCheck,
  Send,
  XCircle,
} from 'lucide-react';
import type { BatchStatus, CertificateStatus, WhatsAppStatus } from '../shared/types';

export function BatchStatusLabel({ status }: { status: BatchStatus }) {
  switch (status) {
    case 'DRAFT':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 whitespace-nowrap">
          <FileEdit className="w-3.5 h-3.5 text-slate-500 shrink-0" />
          Draft
        </span>
      );
    case 'SUBMITTED':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 whitespace-nowrap">
          <Send className="w-3.5 h-3.5 text-slate-600 shrink-0" />
          Submitted
        </span>
      );
    case 'DISTRICT_REVIEW':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-700 whitespace-nowrap">
          <Clock className="w-3.5 h-3.5 text-amber-600 shrink-0" />
          District Review
        </span>
      );
    case 'QUALITY_REVIEW':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-sky-700 whitespace-nowrap">
          <ShieldCheck className="w-3.5 h-3.5 text-sky-600 shrink-0" />
          Quality Review
        </span>
      );
    case 'STATE_REVIEW':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-indigo-700 whitespace-nowrap">
          <Clock className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
          State Review
        </span>
      );
    case 'RETURNED':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-800 whitespace-nowrap">
          <RotateCcw className="w-3.5 h-3.5 text-amber-700 shrink-0" />
          Returned
        </span>
      );
    case 'REJECTED':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-red-700 whitespace-nowrap">
          <XCircle className="w-3.5 h-3.5 text-red-600 shrink-0" />
          Rejected
        </span>
      );
    case 'APPROVED':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-teal-700 whitespace-nowrap">
          <CheckCircle2 className="w-3.5 h-3.5 text-teal-600 shrink-0" />
          Approved
        </span>
      );
    case 'PROCESSING':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-teal-700 whitespace-nowrap">
          <Loader2 className="w-3.5 h-3.5 text-teal-600 shrink-0 animate-spin" />
          Processing
        </span>
      );
    case 'ISSUED':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 whitespace-nowrap">
          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
          Issued
        </span>
      );
  }
}

export function CertificateStatusLabel({ status }: { status: CertificateStatus }) {
  if (status === 'CANCELLED') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-red-700 whitespace-nowrap">
        <XCircle className="w-3.5 h-3.5 text-red-600 shrink-0" />
        Cancelled
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 whitespace-nowrap">
      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
      Valid
    </span>
  );
}

export function WhatsAppStatusLabel({ status }: { status: WhatsAppStatus | null | undefined }) {
  switch (status) {
    case 'DELIVERED':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 whitespace-nowrap">
          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
          Delivered
        </span>
      );
    case 'RETRY_PENDING':
    case 'PROCESSING':
    case 'PENDING':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-700 whitespace-nowrap">
          <Clock className="w-3.5 h-3.5 text-amber-600 shrink-0" />
          {status === 'RETRY_PENDING'
            ? 'Retrying'
            : status === 'PROCESSING'
              ? 'Sending'
              : 'Pending'}
        </span>
      );
    case 'FAILED':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-red-700 whitespace-nowrap">
          <AlertTriangle className="w-3.5 h-3.5 text-red-600 shrink-0" />
          Failed (DLQ)
        </span>
      );
    default:
      return <span className="text-xs text-slate-400">Pending</span>;
  }
}
