import type { DemoUser, UserRole } from '../shared/types';

export function getDashboardPathForRole(role: UserRole): string {
  switch (role) {
    case 'TRAINING_CENTRE':
      return '/batches';
    case 'DISTRICT_OFFICER':
      return '/district/queue';
    case 'QUALITY_TEAM':
      return '/quality/queue';
    case 'STATE_OFFICE':
      return '/state/dashboard';
  }
}

interface NavLinkItem {
  path: string;
  label: string;
  matchPrefix?: string[];
}

interface TopBarProps {
  currentPath: string;
  user: DemoUser | null;
  authReady?: boolean;
  signingOut?: boolean;
  personas: DemoUser[];
  onNavigate: (path: string) => void;
  onSwitchPersona: (persona: DemoUser) => void;
  onLogout: () => void;
}

export function TopBar({
  currentPath,
  user,
  authReady = true,
  signingOut = false,
  personas,
  onNavigate,
  onSwitchPersona,
  onLogout,
}: TopBarProps) {
  const isSwitcherLocked = !authReady || Boolean(user) || signingOut;
  const navItems: NavLinkItem[] = [];

  if (user) {
    if (user.role === 'TRAINING_CENTRE') {
      navItems.push({ path: '/batches', label: 'My Batches', matchPrefix: ['/batches'] });
      navItems.push({ path: '/batches/new', label: 'New Batch' });
    } else if (user.role === 'DISTRICT_OFFICER') {
      navItems.push({ path: '/district/queue', label: 'Review Queue', matchPrefix: ['/district'] });
    } else if (user.role === 'QUALITY_TEAM') {
      navItems.push({ path: '/quality/queue', label: 'Quality Queue', matchPrefix: ['/quality'] });
    } else if (user.role === 'STATE_OFFICE') {
      navItems.push({
        path: '/state/dashboard',
        label: 'State Dashboard',
        matchPrefix: ['/state/dashboard', '/state/batches'],
      });
      navItems.push({
        path: '/state/certificates',
        label: 'Certificates',
        matchPrefix: ['/state/certificates'],
      });
    }
    navItems.push({ path: '/whatsapp', label: 'WhatsApp Inbox' });
  }
  navItems.push({ path: '/verify', label: 'Verify Certificate' });

  const isNavActive = (item: NavLinkItem) => {
    if (item.path === '/batches/new') return currentPath === '/batches/new';
    if (item.path === '/batches') {
      return currentPath === '/batches' || (currentPath.startsWith('/batches/') && currentPath !== '/batches/new');
    }
    if (item.matchPrefix) {
      return item.matchPrefix.some((prefix) => currentPath.startsWith(prefix));
    }
    return currentPath === item.path;
  };

  return (
    <header className="sticky top-0 z-30 bg-white border-b border-slate-200">
      <div className="px-4 sm:px-6 h-14 flex items-center justify-between gap-4 sm:gap-8">
        {/* Zone 1: Single-element wordmark */}
        <button
          type="button"
          onClick={() => onNavigate(user ? getDashboardPathForRole(user.role) : '/verify')}
          className="text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-teal-700 rounded"
        >
          CertiFlow
        </button>

        {/* Zone 2: Concise single-line navigation links (desktop) */}
        <nav aria-label="Primary navigation" className="hidden md:flex items-center gap-6">
          {navItems.map((item) => {
            const active = isNavActive(item);
            return (
              <button
                key={item.path}
                type="button"
                onClick={() => onNavigate(item.path)}
                className={`py-1.5 text-sm font-medium whitespace-nowrap shrink-0 border-b-2 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-teal-700 ${
                  active
                    ? 'border-teal-700 text-slate-900'
                    : 'border-transparent text-slate-600 hover:text-slate-900'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Demo Switcher & Session Control */}
        <div className="flex items-center gap-2 shrink-0">
          {personas.length > 0 && (
            <div className="max-w-[175px] sm:max-w-[230px]">
              <label htmlFor="persona-switcher" className="sr-only">
                Demo account switcher
              </label>
              <select
                id="persona-switcher"
                disabled={isSwitcherLocked}
                aria-disabled={isSwitcherLocked}
                title={
                  signingOut
                    ? 'Signing out...'
                    : user
                      ? 'Sign out completely to switch accounts'
                      : !authReady
                        ? 'Checking session...'
                        : undefined
                }
                value={user ? user.id : currentPath === '/verify' ? 'public' : ''}
                onChange={(e) => {
                  if (isSwitcherLocked) return;
                  const val = e.target.value;
                  if (val === 'public') {
                    onNavigate('/verify');
                    return;
                  }
                  const found = personas.find((p) => p.id === val);
                  if (found) onSwitchPersona(found);
                }}
                className="w-full h-9 rounded-md border border-slate-300 bg-white px-2.5 text-xs sm:text-sm font-medium text-slate-800 focus:border-teal-700 focus:outline-none cursor-pointer truncate disabled:bg-slate-100 disabled:text-slate-500 disabled:cursor-not-allowed disabled:opacity-75"
              >
                {!user && <option value="">Select Account...</option>}
                {personas.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name.split(' ')[0]} · {p.roleLabel}
                  </option>
                ))}
                <option value="public">Public Employer (No Login)</option>
              </select>
            </div>
          )}

          {user ? (
            <button
              type="button"
              disabled={signingOut}
              onClick={onLogout}
              className="h-9 px-3 text-xs font-medium text-slate-700 border border-slate-300 hover:bg-slate-50 disabled:opacity-50 disabled:cursor-not-allowed rounded-md whitespace-nowrap cursor-pointer"
            >
              {signingOut ? 'Signing Out...' : 'Sign Out'}
            </button>
          ) : (
            currentPath !== '/login' && (
              <button
                type="button"
                onClick={() => onNavigate('/login')}
                className="h-9 px-3 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-md whitespace-nowrap cursor-pointer"
              >
                Sign In
              </button>
            )
          )}
        </div>
      </div>

      {/* Mobile navigation strip */}
      <nav
        aria-label="Mobile navigation"
        className="md:hidden border-t border-slate-100 px-4 flex items-center gap-4 overflow-x-auto"
      >
        {navItems.map((item) => {
          const active = isNavActive(item);
          return (
            <button
              key={item.path}
              type="button"
              onClick={() => onNavigate(item.path)}
              className={`py-2 text-xs font-medium whitespace-nowrap shrink-0 border-b-2 transition-colors cursor-pointer ${
                active
                  ? 'border-teal-700 text-slate-900'
                  : 'border-transparent text-slate-600'
              }`}
            >
              {item.label}
            </button>
          );
        })}
      </nav>
    </header>
  );
}
