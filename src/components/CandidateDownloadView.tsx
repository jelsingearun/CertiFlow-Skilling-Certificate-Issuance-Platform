import { AlertTriangle, Award, Download, ShieldCheck, XCircle } from 'lucide-react';
import { useEffect, useState } from 'react';
import { api } from '../api/client';
import type { CandidateDownloadMetadata } from '../shared/types';

interface CandidateDownloadViewProps {
  certNumber: string;
  token?: string;
}

export function CandidateDownloadView({ certNumber, token }: CandidateDownloadViewProps) {
  const [metadata, setMetadata] = useState<CandidateDownloadMetadata | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    setLoading(true);
    setErrorMsg(null);
    api
      .getCertificateMetadata(certNumber, token)
      .then((res) => setMetadata(res))
      .catch(() => setErrorMsg('Could not load certificate link. Try again shortly.'))
      .finally(() => setLoading(false));
  }, [certNumber, token]);

  if (loading) {
    return (
      <div className="max-w-xl mx-auto py-8">
        <div className="h-56 bg-white border border-slate-200 rounded-lg animate-pulse" />
      </div>
    );
  }

  if (errorMsg || !metadata) {
    return (
      <div className="max-w-xl mx-auto py-8">
        <div className="border border-red-200 bg-red-50 rounded-lg p-6 text-sm text-red-900">
          {errorMsg || 'Unable to verify certificate link.'}
        </div>
      </div>
    );
  }

  if (metadata.status === 'READY') {
    const downloadUrl = `/api/certificates/${encodeURIComponent(metadata.certificateNumber)}/download?token=${encodeURIComponent(token || '')}`;
    return (
      <div className="max-w-xl mx-auto py-6 space-y-6">
        <div className="space-y-1.5">
          <div className="flex items-center gap-2 text-xs font-semibold text-teal-800">
            <ShieldCheck className="w-4 h-4" />
            Pragati Skills Mission · Candidate Certificate Portal
          </div>
          <h1 className="text-2xl font-bold text-slate-900">Your Skilling Certificate</h1>
          <p className="text-xs text-slate-600">
            Issued through CertiFlow, the Pragati Skills Mission&rsquo;s official skilling certificate platform, via your signed WhatsApp delivery link.
          </p>
        </div>

        <div className="border-2 border-teal-700 bg-white rounded-lg p-6 space-y-5">
          <div className="flex items-center justify-between gap-2 border-b border-slate-200 pb-4">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-teal-800">
              <Award className="w-4 h-4" />
              Pragati Skills Mission
            </div>
            <span className="font-mono text-xs font-semibold text-slate-700">
              {metadata.certificateNumber}
            </span>
          </div>

          <div className="space-y-1">
            <p className="text-xs text-slate-500">Awarded to</p>
            <p className="text-2xl font-bold text-slate-900">{metadata.candidateName}</p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs pt-2">
            <div>
              <p className="text-slate-500">Skill Course</p>
              <p className="mt-0.5 text-sm font-semibold text-slate-900">{metadata.courseName}</p>
            </div>
            <div>
              <p className="text-slate-500">Completion / Issue Date</p>
              <p className="mt-0.5 font-mono text-sm text-slate-900">
                {metadata.issuedAt ? new Date(metadata.issuedAt).toISOString().slice(0, 10) : ''}
              </p>
            </div>
          </div>

          <div className="pt-4 border-t border-slate-200 flex items-center justify-between gap-3">
            <span className="text-xs text-slate-500">Official signed A4 PDF</span>
            <a
              href={downloadUrl}
              download={`${metadata.certificateNumber}.pdf`}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-md"
            >
              <Download className="w-4 h-4" />
              Download PDF
            </a>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-xl mx-auto py-8">
      <div
        className={`border rounded-lg p-6 space-y-2 ${
          metadata.status === 'CANCELLED'
            ? 'border-red-300 bg-red-50 text-red-900'
            : metadata.status === 'EXPIRED'
              ? 'border-amber-300 bg-amber-50 text-amber-950'
              : 'border-slate-300 bg-white text-slate-900'
        }`}
      >
        <div className="flex items-center gap-2 text-base font-bold">
          {metadata.status === 'CANCELLED' ? (
            <XCircle className="w-5 h-5 text-red-700 shrink-0" />
          ) : (
            <AlertTriangle className="w-5 h-5 text-amber-700 shrink-0" />
          )}
          <span>
            {metadata.status === 'EXPIRED'
              ? 'This link has expired. Contact your training centre for a new link.'
              : metadata.status === 'CANCELLED'
                ? 'This certificate has been cancelled and is no longer valid.'
                : metadata.status === 'NOT_FOUND'
                  ? 'Certificate not found.'
                  : 'This link is invalid. Contact your training centre.'}
          </span>
        </div>
        <p className="text-xs opacity-80">Certificate reference: {metadata.certificateNumber}</p>
      </div>
    </div>
  );
}
