import { AlertCircle, KeyRound, ShieldCheck, UserCheck } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { ApiError } from '../api/client';
import type { DemoUser } from '../shared/types';

interface LoginViewProps {
  personas: DemoUser[];
  reason?: string | null;
  onLoginSuccess: (email: string, password: string) => Promise<void>;
  onNavigateVerify: () => void;
}

export function LoginView({
  personas,
  reason,
  onLoginSuccess,
  onNavigateVerify,
}: LoginViewProps) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(
    reason === 'session_expired' ? 'Your session expired. Please sign in again.' : null
  );

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSubmitting(true);
    try {
      await onLoginSuccess(email.trim(), password);
    } catch (err) {
      if (err instanceof ApiError) {
        setErrorMsg(err.message);
      } else {
        setErrorMsg('Login service unavailable. Try again shortly.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleDemoLogin = async (persona: DemoUser) => {
    setErrorMsg(null);
    setEmail(persona.email);
    setPassword('demo1234');
    setSubmitting(true);
    try {
      await onLoginSuccess(persona.email, 'demo1234');
    } catch (err) {
      if (err instanceof ApiError) {
        setErrorMsg(err.message);
      } else {
        setErrorMsg('Demo account unavailable. Run the seed script.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="max-w-4xl mx-auto py-6 space-y-8">
      <div className="space-y-3">
        <div className="flex items-center gap-2 text-xs font-semibold text-teal-800">
          <ShieldCheck className="w-4 h-4" />
          Pragati Skills Mission · Skilling Certificate Issuance &amp; Verification Platform
        </div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">
          CertiFlow — From Passed Training Batch to Verified Certificate
        </h1>
        <p className="text-sm text-slate-600 max-w-3xl">
          CertiFlow replaces manual email spreadsheets and ad-hoc approvals with a single audited pipeline: training centres upload candidate rosters, district and quality officers review them, the state office grants final approval, candidates receive signed PDFs on WhatsApp, and anyone can verify authenticity publicly without logging in.
        </p>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-1">
          <div className="border border-slate-200 bg-white rounded-md p-3">
            <p className="text-[11px] font-mono font-semibold text-teal-800">01 · UPLOAD</p>
            <p className="text-xs font-semibold text-slate-900 mt-0.5">Training Centres</p>
            <p className="text-xs text-slate-600 mt-0.5">
              Validate &amp; submit CSV/XLSX passed candidate rosters atomically.
            </p>
          </div>
          <div className="border border-slate-200 bg-white rounded-md p-3">
            <p className="text-[11px] font-mono font-semibold text-teal-800">02 · SCRUTINY</p>
            <p className="text-xs font-semibold text-slate-900 mt-0.5">District &amp; Quality</p>
            <p className="text-xs text-slate-600 mt-0.5">
              2-officer district quorum; 50+ cohorts route to Quality clearance.
            </p>
          </div>
          <div className="border border-slate-200 bg-white rounded-md p-3">
            <p className="text-[11px] font-mono font-semibold text-teal-800">03 · ISSUE</p>
            <p className="text-xs font-semibold text-slate-900 mt-0.5">State &amp; WhatsApp</p>
            <p className="text-xs text-slate-600 mt-0.5">
              State sign-off triggers A4 PDF generation and WhatsApp delivery.
            </p>
          </div>
          <div className="border border-slate-200 bg-white rounded-md p-3">
            <p className="text-[11px] font-mono font-semibold text-teal-800">04 · VERIFY</p>
            <p className="text-xs font-semibold text-slate-900 mt-0.5">Public &amp; Employers</p>
            <p className="text-xs text-slate-600 mt-0.5">
              Instant authenticity check with zero login and no personal data leaked.
            </p>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Email + Password Form */}
        <form
          onSubmit={(e) => void handleSubmit(e)}
          className="lg:col-span-5 border border-slate-200 bg-white rounded-lg p-6 space-y-4"
        >
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
            <KeyRound className="w-4 h-4 text-teal-700" />
            Programme Credentials
          </div>

          {errorMsg && (
            <div
              role="alert"
              className="flex items-start gap-2 p-3 rounded-md border border-red-200 bg-red-50 text-xs text-red-800"
            >
              <AlertCircle className="w-4 h-4 text-red-700 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          <div>
            <label htmlFor="login-email" className="block text-xs font-semibold text-slate-700 mb-1.5">
              Email Address
            </label>
            <input
              id="login-email"
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="anika@certiflow.in"
              className="w-full h-10 px-3 rounded-md border border-slate-300 text-sm text-slate-900 focus:border-teal-700 focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="login-password" className="block text-xs font-semibold text-slate-700 mb-1.5">
              Password
            </label>
            <input
              id="login-password"
              type="password"
              required
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Enter password"
              className="w-full h-10 px-3 rounded-md border border-slate-300 text-sm text-slate-900 focus:border-teal-700 focus:outline-none"
            />
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full h-10 text-sm font-semibold text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-50 rounded-md cursor-pointer"
          >
            {submitting ? 'Signing in...' : 'Sign In'}
          </button>

          <div className="pt-3 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
            <span>Employer or public?</span>
            <button
              type="button"
              onClick={onNavigateVerify}
              className="font-semibold text-teal-700 hover:text-teal-900 underline underline-offset-2 cursor-pointer"
            >
              Verify a Certificate
            </button>
          </div>
        </form>

        {/* Demo Switcher Cards */}
        <div className="lg:col-span-7 border border-slate-200 bg-white rounded-lg p-6 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                Quick Demo Account Switcher
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                All 6 programme accounts authenticate via bcrypt + HS256 JWT (demo password:{' '}
                <code className="font-mono text-slate-700">demo1234</code>).
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {personas.map((p) => {
              const roleHint =
                p.role === 'TRAINING_CENTRE'
                  ? 'Create batches & upload rosters'
                  : p.role === 'DISTRICT_OFFICER'
                    ? 'Review & cast 2-officer quorum vote'
                    : p.role === 'QUALITY_TEAM'
                      ? 'Clear large (50+) batches'
                      : 'Final approval, SLA & cancellation';
              return (
                <button
                  key={p.id}
                  type="button"
                  disabled={submitting}
                  onClick={() => void handleDemoLogin(p)}
                  className="text-left p-3.5 rounded-md border border-slate-200 hover:border-teal-600 hover:bg-teal-50/40 transition-colors cursor-pointer disabled:opacity-50"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-slate-900">{p.name}</span>
                    <UserCheck className="w-4 h-4 text-teal-700 shrink-0" />
                  </div>
                  <p className="text-xs font-medium text-teal-800 mt-0.5">{p.roleLabel}</p>
                  <p className="text-[11px] text-slate-600 mt-0.5">{roleHint}</p>
                  <p className="text-xs text-slate-400 mt-1 font-mono truncate">{p.email}</p>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
