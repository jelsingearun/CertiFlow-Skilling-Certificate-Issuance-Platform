import { CheckCircle2, HelpCircle, Search, ShieldCheck, XCircle } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { ApiError, api } from '../api/client';
import { CERT_NUMBER_REGEX, type PublicVerificationResult } from '../shared/types';

interface PublicVerifyViewProps {
  initialCertNumber?: string;
}

export function PublicVerifyView({ initialCertNumber }: PublicVerifyViewProps) {
  const [certInput, setCertInput] = useState(initialCertNumber || '');
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<PublicVerificationResult | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const runLookup = async (certNumber: string) => {
    const trimmed = certNumber.trim().toUpperCase();
    setResult(null);
    setErrorMsg(null);

    if (!trimmed) {
      setErrorMsg('Please enter a certificate number.');
      return;
    }
    if (!CERT_NUMBER_REGEX.test(trimmed)) {
      setErrorMsg('Please enter a valid certificate number (e.g. CERT-202611-A1B2C301).');
      return;
    }

    setLoading(true);
    try {
      const res = await api.verifyCertificatePublic(trimmed);
      setResult(res);
    } catch (err) {
      if (err instanceof ApiError && err.status === 429) {
        setErrorMsg('Too many requests. Please wait a moment and try again.');
      } else if (err instanceof ApiError && err.status === 400) {
        setErrorMsg(err.message);
      } else {
        setErrorMsg('Verification service is temporarily unavailable. Try again shortly.');
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (initialCertNumber) {
      setCertInput(initialCertNumber);
      void runLookup(initialCertNumber);
    }
  }, [initialCertNumber]);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    void runLookup(certInput);
  };

  const handleReset = () => {
    setCertInput('');
    setResult(null);
    setErrorMsg(null);
  };

  return (
    <div className="max-w-2xl mx-auto py-4 space-y-6">
      <div className="space-y-2">
        <div className="flex items-center gap-2 text-xs font-semibold text-teal-800">
          <ShieldCheck className="w-4 h-4" />
          Pragati Skills Mission · Public Certificate Verification
        </div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">
          Verify a Skilling Certificate
        </h1>
        <p className="text-sm text-slate-600">
          CertiFlow is the Pragati Skills Mission&rsquo;s official skilling certificate issuance and verification platform. Employers and the public can verify in seconds whether a certificate is genuine or cancelled—without logging in or exposing personal candidate data.
        </p>
      </div>

      <form onSubmit={handleSubmit} className="border border-slate-200 bg-white rounded-lg p-5 space-y-4">
        <div>
          <label htmlFor="verify-cert-input" className="block text-xs font-semibold text-slate-700 mb-1.5">
            Certificate Number
          </label>
          <div className="flex flex-col sm:flex-row gap-2">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                id="verify-cert-input"
                type="text"
                value={certInput}
                onChange={(e) => setCertInput(e.target.value)}
                placeholder="e.g. CERT-202611-A1B2C301"
                className="w-full h-10 pl-9 pr-3 font-mono text-sm rounded-md border border-slate-300 text-slate-900 focus:border-teal-700 focus:outline-none"
              />
            </div>
            <button
              type="submit"
              disabled={loading}
              className="h-10 px-5 text-sm font-semibold text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-50 rounded-md whitespace-nowrap cursor-pointer"
            >
              {loading ? 'Checking...' : 'Verify'}
            </button>
          </div>
        </div>

        <div className="flex items-center gap-2 text-xs text-slate-500 flex-wrap">
          <span>Try sample IDs:</span>
          {['CERT-202611-A1B2C301', 'CERT-202611-A1B2C302', 'CERT-202611-99999999'].map((sample) => (
            <button
              key={sample}
              type="button"
              onClick={() => {
                setCertInput(sample);
                void runLookup(sample);
              }}
              className="font-mono text-teal-700 hover:text-teal-900 underline underline-offset-2 cursor-pointer"
            >
              {sample}
            </button>
          ))}
        </div>
      </form>

      {errorMsg && (
        <div role="alert" className="border border-red-200 bg-red-50 rounded-lg p-4 text-sm text-red-800">
          {errorMsg}
        </div>
      )}

      {result && (
        <div
          className={`border rounded-lg p-6 space-y-4 ${
            result.status === 'VALID'
              ? 'border-emerald-300 bg-emerald-50/40'
              : result.status === 'CANCELLED'
                ? 'border-red-300 bg-red-50/40'
                : 'border-slate-300 bg-slate-50'
          }`}
        >
          {result.status === 'VALID' && (
            <div className="flex items-start gap-3">
              <CheckCircle2 className="w-6 h-6 text-emerald-700 shrink-0 mt-0.5" />
              <div>
                <h2 className="text-lg font-bold text-emerald-900">
                  This certificate is genuine.
                </h2>
                <p className="text-xs text-slate-600 mt-0.5">
                  Verified against the Pragati Skills Mission State Registry · Checked at{' '}
                  <span className="font-mono">{new Date(result.verifiedAt).toLocaleTimeString()}</span>
                </p>
              </div>
            </div>
          )}

          {result.status === 'CANCELLED' && (
            <div className="flex items-start gap-3">
              <XCircle className="w-6 h-6 text-red-700 shrink-0 mt-0.5" />
              <div>
                <h2 className="text-lg font-bold text-red-900">
                  This certificate has been cancelled and is no longer valid.
                </h2>
                <p className="text-xs text-red-800 mt-1">
                  This credential has been invalidated by the State Office and must not be accepted.
                </p>
              </div>
            </div>
          )}

          {result.status === 'NOT_FOUND' && (
            <div className="flex items-start gap-3">
              <HelpCircle className="w-6 h-6 text-slate-500 shrink-0 mt-0.5" />
              <div>
                <h2 className="text-lg font-bold text-slate-900">
                  No certificate with this number was found. It may be invalid or fake.
                </h2>
                <p className="text-xs text-slate-600 mt-1">
                  Checked number: <span className="font-mono font-semibold">{result.certificateNumber}</span>
                </p>
              </div>
            </div>
          )}

          {/* Per SECURITY.md §15 & PAGES.md P-1: VALID shows ONLY Course Name & Issuing Date (no PII!) */}
          {result.status === 'VALID' && (
            <dl className="pt-4 border-t border-emerald-200 grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
              <div>
                <dt className="text-slate-600">Course Name</dt>
                <dd className="mt-0.5 text-sm font-semibold text-slate-900">{result.courseName}</dd>
              </div>
              <div>
                <dt className="text-slate-600">Issuing Date</dt>
                <dd className="mt-0.5 font-mono text-sm text-slate-900">
                  {result.issuedAt ? new Date(result.issuedAt).toISOString().slice(0, 10) : ''}
                </dd>
              </div>
            </dl>
          )}

          <div className="pt-3 border-t border-slate-200 flex items-center justify-between gap-2 text-xs">
            <span className="text-slate-500">
              Privacy protection: personal candidate information is never disclosed on public verification checks.
            </span>
            <button
              type="button"
              onClick={handleReset}
              className="font-semibold text-teal-700 hover:text-teal-900 whitespace-nowrap cursor-pointer"
            >
              Verify another
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
