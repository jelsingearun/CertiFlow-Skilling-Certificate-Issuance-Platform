import { AlertCircle, CheckCircle2, WifiOff } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiError, api } from './api/client';
import { CandidateDownloadView } from './components/CandidateDownloadView';
import { DistrictBatchReviewPage, DistrictQueuePage } from './components/DistrictOfficerViews';
import { LoginView } from './components/LoginView';
import { PublicVerifyView } from './components/PublicVerifyView';
import { QualityBatchReviewPage, QualityQueuePage } from './components/QualityTeamViews';
import {
  CancelCertificatePage,
  StateCertificatesPage,
  StateDashboardPage,
  StateFinalApprovalPage,
} from './components/StateOfficeViews';
import { TopBar, getDashboardPathForRole } from './components/TopBar';
import {
  CentreBatchDetailPage,
  CreateBatchPage,
  MyBatchesDashboard,
  ResubmitBatchPage,
  UploadCandidatesPage,
} from './components/TrainingCentreViews';
import { WhatsAppInboxView } from './components/WhatsAppInboxView';
import type {
  BatchSummary,
  CertificateDTO,
  DemoUser,
  UserRole,
  WhatsAppDeliveryDTO,
  WhatsAppProviderMode,
} from './shared/types';

function getCurrentUrlParts() {
  if (typeof window === 'undefined') {
    return { pathname: '/login', search: '' };
  }
  return {
    pathname: window.location.pathname || '/',
    search: window.location.search || '',
  };
}

export default function App() {
  const [urlState, setUrlState] = useState(getCurrentUrlParts);
  const [personas, setPersonas] = useState<DemoUser[]>([]);
  const [user, setUser] = useState<DemoUser | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [signingOut, setSigningOut] = useState(false);

  const [batches, setBatches] = useState<BatchSummary[]>([]);
  const [certificates, setCertificates] = useState<CertificateDTO[]>([]);
  const [deliveries, setDeliveries] = useState<WhatsAppDeliveryDTO[]>([]);
  const [whatsappMode, setWhatsappMode] = useState<WhatsAppProviderMode>('flaky');
  const [loadingData, setLoadingData] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);

  const [toast, setToast] = useState<string | null>(null);
  const [sseDisconnected, setSseDisconnected] = useState(false);
  const [serviceUnavailable, setServiceUnavailable] = useState(false);

  const userRef = useRef<DemoUser | null>(null);
  userRef.current = user;
  const authTransitionRef = useRef<'idle' | 'logging-in' | 'logging-out'>('idle');

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => {
      setToast((curr) => (curr === msg ? null : curr));
    }, 4000);
  }, []);

  const navigate = useCallback((to: string, replace = false) => {
    const targetUrl = new URL(to, window.location.origin);
    if (replace) {
      window.history.replaceState({}, '', targetUrl.pathname + targetUrl.search);
    } else {
      window.history.pushState({}, '', targetUrl.pathname + targetUrl.search);
    }
    setUrlState({ pathname: targetUrl.pathname, search: targetUrl.search });
  }, []);

  useEffect(() => {
    const onPopState = () => setUrlState(getCurrentUrlParts());
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const loadWorkspaceData = useCallback(async () => {
    const isLoggingOut = () => authTransitionRef.current === 'logging-out';
    if (!userRef.current || isLoggingOut()) return;
    setLoadingData(true);
    try {
      const [batchesRes, certsRes, waRes] = await Promise.all([
        api.listBatches(),
        api.listCertificates(),
        api.listWhatsAppDeliveries(),
      ]);
      if (!userRef.current || isLoggingOut()) return;
      setBatches(batchesRes.batches);
      setCertificates(certsRes.certificates);
      setDeliveries(waRes.deliveries);
      setWhatsappMode(waRes.providerMode);
      setServiceUnavailable(false);
      setRefreshKey((k) => k + 1);
    } catch (err) {
      if (isLoggingOut()) return;
      if (err instanceof ApiError && err.status === 401) {
        setUser(null);
        const current = window.location.pathname + window.location.search;
        navigate(
          `/login?reason=session_expired&redirect=${encodeURIComponent(current)}`,
          true
        );
      } else {
        setServiceUnavailable(true);
      }
    } finally {
      setLoadingData(false);
    }
  }, [navigate]);

  // Initial auth bootstrap + demo personas fetch
  useEffect(() => {
    let active = true;
    Promise.all([
      api.getDemoPersonas().catch(() => ({ personas: [] as DemoUser[] })),
      api.getMe().catch(() => null),
    ]).then(([personaRes, meRes]) => {
      if (!active) return;
      setPersonas(personaRes.personas);
      if (meRes?.user) {
        setUser(meRes.user);
      }
      setAuthReady(true);
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (user) {
      void loadWorkspaceData();
    } else {
      setBatches([]);
      setCertificates([]);
      setDeliveries([]);
    }
  }, [user, loadWorkspaceData]);

  // Real-time SSE updates without page refresh (+ 30s polling fallback if disconnected)
  useEffect(() => {
    if (!user) return;
    const es = new EventSource('/api/events');
    let debounceTimer: number | null = null;
    let pollTimer: number | null = null;

    const scheduleRefresh = () => {
      if (debounceTimer) window.clearTimeout(debounceTimer);
      debounceTimer = window.setTimeout(() => {
        void loadWorkspaceData();
      }, 180);
    };

    es.onopen = () => {
      setSseDisconnected(false);
      if (pollTimer) {
        window.clearInterval(pollTimer);
        pollTimer = null;
      }
    };

    es.onerror = () => {
      setSseDisconnected(true);
      if (!pollTimer) {
        pollTimer = window.setInterval(() => {
          void loadWorkspaceData();
        }, 30_000);
      }
    };

    es.addEventListener('batch.updated', scheduleRefresh);
    es.addEventListener('certificate.issued', scheduleRefresh);
    es.addEventListener('certificate.cancelled', scheduleRefresh);
    es.addEventListener('whatsapp.updated', scheduleRefresh);
    es.addEventListener('sla.breached', scheduleRefresh);

    return () => {
      if (debounceTimer) window.clearTimeout(debounceTimer);
      if (pollTimer) window.clearInterval(pollTimer);
      es.close();
    };
  }, [user, loadWorkspaceData]);

  const handleLogin = async (email: string, password: string) => {
    if (authTransitionRef.current !== 'idle') return;
    authTransitionRef.current = 'logging-in';
    try {
      const res = await api.login(email, password);
      setUser(res.user);
      const params = new URLSearchParams(urlState.search);
      const redirectParam = params.get('redirect');
      if (redirectParam && redirectParam.startsWith('/') && redirectParam !== '/login') {
        navigate(redirectParam, true);
      } else {
        navigate(getDashboardPathForRole(res.user.role), true);
      }
    } finally {
      authTransitionRef.current = 'idle';
    }
  };

  const handleSwitchPersona = async (persona: DemoUser) => {
    if (userRef.current || signingOut || authTransitionRef.current !== 'idle') {
      showToast('Please sign out completely before switching accounts.');
      return;
    }
    authTransitionRef.current = 'logging-in';
    try {
      const res = await api.login(persona.email, 'demo1234');
      setUser(res.user);
      navigate(getDashboardPathForRole(res.user.role));
      showToast(`Signed in as ${res.user.name} (${res.user.roleLabel}).`);
    } catch {
      showToast('Failed to switch demo account.');
    } finally {
      authTransitionRef.current = 'idle';
    }
  };

  const handleLogout = async () => {
    if (signingOut || authTransitionRef.current === 'logging-out') return;
    authTransitionRef.current = 'logging-out';
    setSigningOut(true);
    try {
      await api.logout();
    } finally {
      setUser(null);
      setSigningOut(false);
      authTransitionRef.current = 'idle';
      navigate('/login', true);
    }
  };

  const pathname = urlState.pathname;
  const searchParams = new URLSearchParams(urlState.search);

  // Route matching across all 16 specified routes + /whatsapp + /404
  const isVerifyRoute = pathname === '/verify';
  const legacyVerify = searchParams.get('verify');
  const certDownloadMatch = pathname.match(/^\/certificates\/([^/]+)\/download$/);

  const isLoginRoute = pathname === '/login';
  const isRootRoute = pathname === '/';

  useEffect(() => {
    if (!authReady) return;

    // Support legacy ?verify=CERT-... link
    if (isRootRoute && legacyVerify) {
      navigate(`/verify?cert=${encodeURIComponent(legacyVerify)}`, true);
      return;
    }

    if (isVerifyRoute || certDownloadMatch) return;

    if (isRootRoute) {
      if (user) {
        navigate(getDashboardPathForRole(user.role), true);
      } else {
        navigate('/login', true);
      }
      return;
    }

    if (isLoginRoute && user) {
      navigate(getDashboardPathForRole(user.role), true);
      return;
    }

    if (!isLoginRoute && pathname !== '/404' && !user) {
      const full = pathname + urlState.search;
      navigate(`/login?redirect=${encodeURIComponent(full)}`, true);
    }
  }, [
    authReady,
    user,
    isRootRoute,
    isLoginRoute,
    isVerifyRoute,
    certDownloadMatch,
    legacyVerify,
    pathname,
    urlState.search,
    navigate,
  ]);

  const requireRoleView = (expectedRole: UserRole, content: React.ReactNode) => {
    if (!user) return null;
    if (user.role !== expectedRole) {
      return (
        <div className="max-w-2xl mx-auto mt-8 border border-red-200 bg-red-50 rounded-lg p-6 space-y-3">
          <div className="flex items-center gap-2 text-base font-bold text-red-900">
            <AlertCircle className="w-5 h-5 text-red-700" />
            403 Forbidden
          </div>
          <p className="text-sm text-red-800">
            Your current role (<span className="font-semibold">{user.roleLabel}</span>) does not have permission to access this page.
          </p>
          <button
            type="button"
            onClick={() => navigate(getDashboardPathForRole(user.role))}
            className="px-4 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-md cursor-pointer"
          >
            Go to Your Dashboard
          </button>
        </div>
      );
    }
    return content;
  };

  const renderMainContent = () => {
    if (!authReady) {
      return (
        <div className="max-w-4xl mx-auto py-8">
          <div className="h-40 bg-white border border-slate-200 rounded-lg animate-pulse" />
        </div>
      );
    }

    // P-1: /verify (No login)
    if (isVerifyRoute) {
      const certParam = searchParams.get('cert') || undefined;
      return <PublicVerifyView initialCertNumber={certParam} />;
    }

    // C-1: /certificates/:certNumber/download (No login)
    if (certDownloadMatch) {
      const certNumber = decodeURIComponent(certDownloadMatch[1]);
      const token = searchParams.get('token') || undefined;
      return <CandidateDownloadView certNumber={certNumber} token={token} />;
    }

    // S-1: /login
    if (isLoginRoute) {
      return (
        <LoginView
          personas={personas}
          reason={searchParams.get('reason')}
          onLoginSuccess={handleLogin}
          onNavigateVerify={() => navigate('/verify')}
        />
      );
    }

    if (!user) return null;

    // WhatsApp Stand-in Inbox (/whatsapp)
    if (pathname === '/whatsapp') {
      return (
        <WhatsAppInboxView
          userRole={user.role}
          deliveries={deliveries}
          providerMode={whatsappMode}
          onChangeMode={async (m) => {
            try {
              const res = await api.setWhatsAppMode(m);
              setWhatsappMode(res.providerMode);
            } catch (err) {
              showToast(err instanceof Error ? err.message : 'Unable to update gateway mode.');
            }
          }}
          onRetryDlq={async () => {
            try {
              await api.retryWhatsAppDlq();
              await loadWorkspaceData();
            } catch (err) {
              showToast(err instanceof Error ? err.message : 'Unable to replay failed deliveries.');
            }
          }}
          onNavigate={navigate}
        />
      );
    }

    // A-1: /batches
    if (pathname === '/batches') {
      return requireRoleView(
        'TRAINING_CENTRE',
        <MyBatchesDashboard batches={batches} onNavigate={navigate} />
      );
    }

    // A-2: /batches/new
    if (pathname === '/batches/new') {
      return requireRoleView(
        'TRAINING_CENTRE',
        <CreateBatchPage actor={user} onNavigate={navigate} onRefresh={loadWorkspaceData} />
      );
    }

    // A-3: /batches/:id/upload
    const uploadMatch = pathname.match(/^\/batches\/([^/]+)\/upload$/);
    if (uploadMatch) {
      return requireRoleView(
        'TRAINING_CENTRE',
        <UploadCandidatesPage
          batchId={uploadMatch[1]}
          onNavigate={navigate}
          onRefresh={loadWorkspaceData}
          onToast={showToast}
        />
      );
    }

    // A-5: /batches/:id/resubmit
    const resubmitMatch = pathname.match(/^\/batches\/([^/]+)\/resubmit$/);
    if (resubmitMatch) {
      return requireRoleView(
        'TRAINING_CENTRE',
        <ResubmitBatchPage
          batchId={resubmitMatch[1]}
          onNavigate={navigate}
          onRefresh={loadWorkspaceData}
          onToast={showToast}
        />
      );
    }

    // A-4: /batches/:id
    const centreDetailMatch = pathname.match(/^\/batches\/([^/]+)$/);
    if (centreDetailMatch) {
      return requireRoleView(
        'TRAINING_CENTRE',
        <CentreBatchDetailPage
          batchId={centreDetailMatch[1]}
          refreshKey={refreshKey}
          onNavigate={navigate}
          onRefresh={loadWorkspaceData}
          onToast={showToast}
        />
      );
    }

    // D-1: /district/queue
    if (pathname === '/district/queue') {
      return requireRoleView(
        'DISTRICT_OFFICER',
        <DistrictQueuePage actor={user} batches={batches} onNavigate={navigate} />
      );
    }

    // D-2: /district/batches/:id
    const districtDetailMatch = pathname.match(/^\/district\/batches\/([^/]+)$/);
    if (districtDetailMatch) {
      return requireRoleView(
        'DISTRICT_OFFICER',
        <DistrictBatchReviewPage
          actor={user}
          batchId={districtDetailMatch[1]}
          refreshKey={refreshKey}
          onNavigate={navigate}
          onRefresh={loadWorkspaceData}
          onToast={showToast}
        />
      );
    }

    // Q-1: /quality/queue
    if (pathname === '/quality/queue') {
      return requireRoleView(
        'QUALITY_TEAM',
        <QualityQueuePage batches={batches} onNavigate={navigate} />
      );
    }

    // Q-2: /quality/batches/:id
    const qualityDetailMatch = pathname.match(/^\/quality\/batches\/([^/]+)$/);
    if (qualityDetailMatch) {
      return requireRoleView(
        'QUALITY_TEAM',
        <QualityBatchReviewPage
          batchId={qualityDetailMatch[1]}
          refreshKey={refreshKey}
          onNavigate={navigate}
          onRefresh={loadWorkspaceData}
          onToast={showToast}
        />
      );
    }

    // F-1: /state/dashboard
    if (pathname === '/state/dashboard') {
      return requireRoleView(
        'STATE_OFFICE',
        <StateDashboardPage
          batches={batches}
          certificates={certificates}
          onNavigate={navigate}
          onRunSlaSweep={async (id) => {
            await api.runSlaSweep(id);
            await loadWorkspaceData();
            showToast('SLA escalation sweep completed.');
          }}
        />
      );
    }

    // F-2: /state/batches/:id
    const stateBatchMatch = pathname.match(/^\/state\/batches\/([^/]+)$/);
    if (stateBatchMatch) {
      return requireRoleView(
        'STATE_OFFICE',
        <StateFinalApprovalPage
          batchId={stateBatchMatch[1]}
          refreshKey={refreshKey}
          onNavigate={navigate}
          onRefresh={loadWorkspaceData}
          onToast={showToast}
        />
      );
    }

    // F-3: /state/certificates
    if (pathname === '/state/certificates') {
      return requireRoleView(
        'STATE_OFFICE',
        <StateCertificatesPage certificates={certificates} onNavigate={navigate} />
      );
    }

    // F-4: /state/certificates/:id/cancel
    const cancelCertMatch = pathname.match(/^\/state\/certificates\/([^/]+)\/cancel$/);
    if (cancelCertMatch) {
      return requireRoleView(
        'STATE_OFFICE',
        <CancelCertificatePage
          certParam={decodeURIComponent(cancelCertMatch[1])}
          certificates={certificates}
          onNavigate={navigate}
          onRefresh={loadWorkspaceData}
          onToast={showToast}
        />
      );
    }

    // /404 Fallback
    return (
      <div className="max-w-lg mx-auto py-12 text-center space-y-4">
        <h1 className="text-2xl font-bold text-slate-900">Page Not Found (404)</h1>
        <p className="text-sm text-slate-600">
          The page you requested does not exist in CertiFlow.
        </p>
        <button
          type="button"
          onClick={() => navigate(user ? getDashboardPathForRole(user.role) : '/login')}
          className="px-4 py-2 text-sm font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-md cursor-pointer"
        >
          Go to dashboard
        </button>
      </div>
    );
  };

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900">
      <TopBar
        currentPath={pathname}
        user={user}
        authReady={authReady}
        signingOut={signingOut}
        personas={personas}
        onNavigate={navigate}
        onSwitchPersona={(p) => void handleSwitchPersona(p)}
        onLogout={() => void handleLogout()}
      />

      {serviceUnavailable && (
        <div className="bg-red-50 border-b border-red-200 px-6 py-2 text-xs text-red-900 flex items-center justify-center gap-2">
          <AlertCircle className="w-3.5 h-3.5 shrink-0" />
          Service unavailable, try again shortly.
        </div>
      )}

      {user && sseDisconnected && (
        <div className="bg-amber-50 border-b border-amber-200 px-6 py-1.5 text-xs text-amber-900 flex items-center justify-center gap-2">
          <WifiOff className="w-3.5 h-3.5 shrink-0" />
          Live updates paused. Refreshing automatically every 30s.
        </div>
      )}

      {toast && (
        <div
          role="status"
          className="fixed bottom-4 right-4 z-50 flex items-center gap-2 bg-slate-900 text-white text-xs font-medium px-4 py-2.5 rounded-md shadow-lg"
        >
          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>{toast}</span>
        </div>
      )}

      <main className="flex-1 p-4 sm:p-6 lg:p-8 min-w-0">
        {loadingData && batches.length === 0 && user && pathname === getDashboardPathForRole(user.role) ? (
          <div className="max-w-6xl mx-auto space-y-4">
            <div className="h-16 bg-white border border-slate-200 rounded-lg animate-pulse" />
            <div className="h-64 bg-white border border-slate-200 rounded-lg animate-pulse" />
          </div>
        ) : (
          renderMainContent()
        )}
      </main>
    </div>
  );
}
