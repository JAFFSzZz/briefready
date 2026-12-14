import { useEffect, useState } from 'react';
import { Link, Navigate, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  ChevronRight,
  Command,
  Eye,
  FileSearch,
  FileText,
  History,
  LayoutDashboard,
  LayoutGrid,
  Loader2,
  Lock,
  LogIn,
  LogOut,
  Menu,
  MessageSquare,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  RotateCcw,
  Search,
  Settings,
  ShieldCheck,
  Sun,
  X,
} from 'lucide-react';
import Logo from '../components/Logo';
import CommandPalette from '../components/CommandPalette';
import PageTransition from '../components/motion/PageTransition';
import { useAuth } from '../hooks/AuthContext';
import { useProjects } from '../hooks/ProjectsContext';
import { useToast } from '../hooks/ToastContext';
import { computeReadiness, projectStats } from '../utils/project';
import { cx } from '../utils/helpers';

function routeTitle(pathname) {
  if (pathname === '/app' || pathname === '/app/') return 'Dashboard';
  if (pathname.startsWith('/app/new')) return 'New Analysis';
  if (pathname.startsWith('/app/analysis')) return 'Analysis Workspace';
  if (pathname.startsWith('/app/scopeguard')) return 'ScopeGuard';
  if (pathname.startsWith('/app/briefs')) return 'Project Brief';
  if (pathname.startsWith('/app/replies')) return 'Client Replies';
  if (pathname.startsWith('/app/templates')) return 'Templates';
  if (pathname.startsWith('/app/history')) return 'History';
  if (pathname.startsWith('/app/settings')) return 'Settings';
  return 'Workspace';
}

export default function AppLayout() {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [importingLegacy, setImportingLegacy] = useState(false);
  const [resettingDemo, setResettingDemo] = useState(false);
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const { user, isDemo, authLoading, logout } = useAuth();
  const {
    activeProject,
    projects,
    projectsError,
    setActiveId,
    resetDemoProject,
    legacyProjects,
    importLegacyProjects,
    dismissLegacyProjects,
    storageError,
    settings,
    updateSettings,
  } = useProjects();
  const { toast } = useToast();

  useEffect(() => {
    setMobileOpen(false);
    window.scrollTo(0, 0);
  }, [pathname]);

  useEffect(() => {
    const onKey = (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPaletteOpen((v) => !v);
      } else if (e.key === 'Escape') {
        setMobileOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const analysisPath = activeProject ? `/app/analysis/${activeProject.id}` : '/app/new';
  const activeStats = activeProject ? projectStats(activeProject) : null;
  const activeReadiness = activeProject ? computeReadiness(activeProject) : null;
  const pendingReplies = activeStats?.pendingProposals || 0;

  const WORKSPACE_NAV = [
    { to: '/app', label: 'Dashboard', icon: LayoutDashboard, end: true, tip: 'Overview of active project readiness, scope risks, and next actions.' },
    { to: analysisPath, label: 'Analysis Workspace', icon: FileSearch, matchPrefix: '/app/analysis', tip: 'Extract requirements and supporting evidence from the client brief.' },
    { to: '/app/scopeguard', label: 'ScopeGuard', icon: ShieldCheck, tip: 'Review confirmed, pending, and excluded requirements.' },
    { to: '/app/briefs', label: 'Project Brief', icon: FileText, tip: 'Review and refine the structured project agreement.' },
    { to: '/app/replies', label: 'Client Replies', icon: MessageSquare, badge: pendingReplies > 0 ? pendingReplies : null, tip: 'Convert client feedback into proposed scope changes.' },
  ];

  const LIBRARY_NAV = [
    { to: '/app/templates', label: 'Templates', icon: LayoutGrid, tip: 'Explore starter client requests for scope analysis.' },
    { to: '/app/history', label: 'History', icon: History, count: projects.length || null, tip: 'Track approved changes to project scope and saved analyses.' },
    { to: '/app/settings', label: 'Settings', icon: Settings, tip: 'Configure theme, editor preferences, and backend connection.' },
  ];

  const isLight = settings.theme === 'light';
  const toggleTheme = () => updateSettings({ theme: isLight ? 'dark' : 'light' });
  const currentSection = routeTitle(pathname);

  const renderNavItem = ({ to, label, icon: Icon, end, matchPrefix, badge, count, tip }) => (
    <NavLink
      key={label}
      to={to}
      end={end}
      title={tip || label}
      className={({ isActive }) => {
        const active = isActive || (matchPrefix && pathname.startsWith(matchPrefix));
        return cx(
          'group relative flex items-center gap-2.5 rounded-xl px-3 py-2 text-[13px] font-medium transition-colors duration-150',
          collapsed && 'lg:justify-center lg:px-2',
          active ? 'text-ink' : 'text-muted hover:bg-white/[0.035] hover:text-ink'
        );
      }}
    >
      {({ isActive }) => {
        const active = isActive || (matchPrefix && pathname.startsWith(matchPrefix));
        return (
          <>
            {active && (
              <motion.span
                layoutId="sidebar-active-pill"
                transition={{ type: 'spring', stiffness: 380, damping: 34 }}
                className="absolute inset-0 rounded-xl bg-[#F21D36]/14 ring-1 ring-inset ring-[#F21D36]/35"
              />
            )}
            {active && (
              <motion.span
                layoutId="sidebar-active-bar"
                transition={{ type: 'spring', stiffness: 380, damping: 34 }}
                className="absolute bottom-2 left-0 top-2 w-0.5 rounded-r-full bg-[#F21D36] shadow-[0_0_10px_#F21D36]"
              />
            )}
            <Icon className={cx('relative z-10 h-4 w-4 shrink-0 transition', active ? 'text-[#FF5266]' : 'text-muted group-hover:text-ink')} />
            <span className={cx('relative z-10 flex-1 truncate', collapsed && 'lg:hidden')}>{label}</span>
            {!collapsed && badge && (
              <span className="relative z-10 rounded-full bg-[#F4B544]/20 px-1.5 py-0.5 text-[10px] font-semibold tabular-nums text-[#F4B544]">
                {badge}
              </span>
            )}
            {!collapsed && !badge && count && (
              <span className="relative z-10 text-[11px] tabular-nums text-muted/75">{count}</span>
            )}
          </>
        );
      }}
    </NavLink>
  );

  if (authLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-canvas p-6 text-sm text-muted">
        Verifying BREIFLEY session…
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/login" replace state={{ from: pathname }} />;
  }

  return (
    <div className="min-h-screen bg-canvas text-ink lg:flex">
      <CommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} />

      {mobileOpen && (
        <div
          className="no-print fixed inset-0 z-30 bg-black/70 backdrop-blur-sm lg:hidden"
          onClick={() => setMobileOpen(false)}
        />
      )}

      {/* Obsidian & Crimson Workspace Sidebar */}
      <aside
        className={cx(
          'no-print sidebar-glow fixed inset-y-0 left-0 z-40 flex flex-col border-r border-edge bg-surface px-3.5 py-4 transition-all duration-200 lg:sticky lg:top-0 lg:h-screen lg:translate-x-0',
          collapsed ? 'w-64 lg:w-[74px]' : 'w-64',
          mobileOpen ? 'translate-x-0' : '-translate-x-full'
        )}
      >
        <div className={cx('mb-4 flex items-center justify-between px-1', collapsed && 'lg:justify-center')}>
          <Logo to="/app" compact={collapsed} />
          <button
            type="button"
            onClick={() => setMobileOpen(false)}
            aria-label="Close sidebar"
            className="rounded-lg p-1.5 text-muted hover:bg-white/5 hover:text-ink lg:hidden"
          >
            <X className="h-4 w-4" />
          </button>
          {!collapsed && (
            <button
              type="button"
              onClick={() => setCollapsed(true)}
              aria-label="Collapse sidebar"
              title="Collapse sidebar"
              className="hidden rounded-lg p-1.5 text-muted transition hover:bg-white/5 hover:text-ink lg:inline-flex"
            >
              <PanelLeftClose className="h-4 w-4" />
            </button>
          )}
        </div>

        {isDemo ? (
          <div
            title="Creating separate projects is disabled in the shared demo workspace"
            className={cx(
              'mb-4 flex w-full cursor-not-allowed items-center justify-center gap-2 rounded-xl border border-edge bg-panel/70 px-3 py-2 text-[13px] font-medium text-muted opacity-75',
              collapsed && 'lg:px-0'
            )}
          >
            <Lock className="h-3.5 w-3.5 shrink-0 text-[#F4B544]" />
            <span className={cx(collapsed && 'lg:hidden')}>New Analysis (Locked)</span>
          </div>
        ) : (
          <Link
            to="/app/new"
            title="New Analysis"
            className={cx(
              'btn-primary mb-4 w-full !py-2 text-[13px] font-semibold',
              collapsed && 'lg:!px-0'
            )}
          >
            <Plus className="h-4 w-4 shrink-0" strokeWidth={2.6} />
            <span className={cx(collapsed && 'lg:hidden')}>New Analysis</span>
          </Link>
        )}

        <div className="flex-1 space-y-4 overflow-y-auto pr-0.5">
          <div>
            {!collapsed && <p className="mb-1 px-3 text-[11.5px] font-semibold text-muted">Workspace</p>}
            <nav className="space-y-0.5">{WORKSPACE_NAV.map(renderNavItem)}</nav>
          </div>

          <div>
            {!collapsed && <p className="mb-1 px-3 text-[11.5px] font-semibold text-muted">Library</p>}
            <nav className="space-y-0.5">{LIBRARY_NAV.map(renderNavItem)}</nav>
          </div>
        </div>

        <div className="mt-3 space-y-2 border-t border-edge/70 pt-3">
          {collapsed && (
            <button
              type="button"
              onClick={() => setCollapsed(false)}
              aria-label="Expand sidebar"
              title="Expand sidebar"
              className="hidden w-full items-center justify-center rounded-xl py-2 text-muted transition hover:bg-white/5 hover:text-ink lg:flex"
            >
              <PanelLeftOpen className="h-4 w-4" />
            </button>
          )}

          {storageError && !collapsed && (
            <p className="rounded-xl border border-[#F21D36]/40 bg-[#F21D36]/10 p-2 text-[11px] text-[#FF5266]">
              Browser storage is full or blocked. Changes will not persist.
            </p>
          )}

          {!collapsed && (
            <div className="space-y-1.5">
              {user ? (
                <div className="flex items-center justify-between gap-2 rounded-xl border border-edge bg-panel px-2.5 py-2">
                  <div className="flex min-w-0 items-center gap-2">
                    <span className="grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-[#F21D36]/18 text-[11px] font-semibold text-[#FF6678]">
                      {user.initials}
                    </span>
                    <div className="min-w-0">
                      <p className="truncate text-xs font-medium text-ink">{user.name}</p>
                      <p className="truncate text-[11.5px] text-muted">{user.email}</p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={async () => {
                      await logout();
                      toast('Signed out securely', { tone: 'info', duration: 2000 });
                    }}
                    title="Sign out"
                    aria-label="Sign out"
                    className="rounded-lg p-1.5 text-muted transition hover:bg-white/5 hover:text-[#FF6678]"
                  >
                    <LogOut className="h-3.5 w-3.5" />
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-1.5">
                  <Link
                    to="/login"
                    className="flex items-center justify-center gap-1.5 rounded-xl border border-edge bg-panel px-2.5 py-1.5 text-xs font-medium text-ink transition hover:border-[#F21D36]/45"
                  >
                    <LogIn className="h-3 w-3 text-[#FF6678]" />
                    Sign in
                  </Link>
                  <Link
                    to="/register"
                    className="flex items-center justify-center rounded-xl border border-[#F21D36]/35 bg-[#F21D36]/10 px-2.5 py-1.5 text-xs font-medium text-[#FF6678] transition hover:bg-[#F21D36]/20"
                  >
                    Register
                  </Link>
                </div>
              )}

              <Link
                to="/"
                className="flex items-center justify-between rounded-xl border border-edge/70 bg-surface px-3 py-1.5 text-[11.5px] font-medium text-muted transition hover:border-[#F21D36]/40 hover:text-ink"
              >
                <span>Product Website</span>
                <span className="text-[#FF6678]">←</span>
              </Link>
            </div>
          )}
        </div>
      </aside>

      {/* Main Content Area with Subtle Studio Top Glow */}
      <div className="relative flex min-h-screen min-w-0 flex-1 flex-col">
        <div
          aria-hidden="true"
          className="no-print pointer-events-none fixed inset-x-0 top-0 z-0 h-72 opacity-80"
          style={{
            background:
              'radial-gradient(ellipse 55% 60% at 65% -15%, rgba(242, 29, 54, 0.09), transparent 72%)',
          }}
        />

        {/* Linear / Vercel Sticky Top Workspace Bar */}
        <header className="no-print sticky top-0 z-20 flex flex-wrap items-center justify-between gap-3 border-b border-edge bg-canvas/85 px-4 py-2.5 backdrop-blur-xl sm:px-6 lg:px-8">
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Open navigation menu"
              className="btn-secondary btn-sm !px-2 lg:hidden"
            >
              <Menu className="h-4 w-4" />
            </button>

            <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-xs">
              <Link to="/app" className="hidden font-medium text-muted transition hover:text-ink sm:inline">
                BREIFLEY
              </Link>
              <ChevronRight className="hidden h-3.5 w-3.5 text-muted/60 sm:inline" />
              <span className="font-semibold text-ink">{currentSection}</span>
              {isDemo ? (
                <span className="ml-2 hidden items-center gap-1 rounded-full border border-[#F4B544]/40 bg-[#F4B544]/10 px-2.5 py-0.5 text-[11px] font-semibold text-[#F4B544] xl:inline-flex">
                  <Eye className="h-3 w-3" />
                  DEMO MODE — Shared workspace
                </span>
              ) : (
                <span className="ml-2 hidden items-center gap-1 rounded-full border border-edge bg-surface px-2.5 py-0.5 text-[11px] text-muted xl:inline-flex">
                  <Lock className="h-3 w-3 text-[#FF6678]" />
                  Authenticated session
                </span>
              )}
            </nav>
          </div>

          <div className="flex items-center gap-2">
            {/* Cmd+K Command Palette Trigger */}
            <button
              type="button"
              onClick={() => setPaletteOpen(true)}
              className="inline-flex items-center gap-2 rounded-lg border border-edge bg-surface px-2.5 py-1.5 text-xs text-muted transition hover:border-[#F21D36]/50 hover:text-ink"
              title="Open Command Palette (Ctrl+K / ⌘K)"
            >
              <Search className="h-3.5 w-3.5 text-[#FF6678]" />
              <span className="hidden sm:inline">Quick jump…</span>
              <kbd className="inline-flex items-center gap-0.5 rounded border border-edge bg-panel px-1.5 py-0.5 font-mono text-[10px] text-muted">
                <Command className="h-2.5 w-2.5" />K
              </kbd>
            </button>

            {projects.length > 0 && (
              <div className="hidden items-center gap-1.5 md:flex">
                {activeReadiness && (
                  <span
                    className={cx(
                      'h-2 w-2 rounded-full',
                      activeReadiness.riskTone === 'green'
                        ? 'bg-[#25D98A]'
                        : activeReadiness.riskTone === 'amber'
                          ? 'bg-[#F4B544]'
                          : 'bg-[#F21D36]'
                    )}
                    title={`Active project readiness: ${activeReadiness.score}/100`}
                  />
                )}
                <select
                  aria-label="Switch active project"
                  value={activeProject?.id || ''}
                  onChange={(e) => setActiveId(e.target.value)}
                  className="max-w-[200px] truncate rounded-lg border border-edge bg-surface px-2.5 py-1.5 text-xs font-medium text-ink outline-none transition hover:border-[#F21D36]/50 focus:border-[#F21D36]"
                >
                  {projects.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <button
              type="button"
              onClick={toggleTheme}
              aria-label="Toggle color theme"
              title={isLight ? 'Switch to Obsidian Dark' : 'Switch to Light Mode'}
              className="flex items-center gap-1 rounded-full border border-edge bg-surface p-0.5 transition hover:border-[#F21D36]/50"
            >
              <span
                className={cx(
                  'grid h-6 w-6 place-items-center rounded-full transition',
                  isLight ? 'bg-[#F21D36] text-white' : 'text-muted'
                )}
              >
                <Sun className="h-3.5 w-3.5" />
              </span>
              <span
                className={cx(
                  'grid h-6 w-6 place-items-center rounded-full transition',
                  !isLight ? 'bg-[#F21D36] text-white' : 'text-muted'
                )}
              >
                <Moon className="h-3.5 w-3.5" />
              </span>
            </button>
          </div>
        </header>

        {isDemo && (
          <div
            role="status"
            className="no-print relative z-10 border-b border-[#F4B544]/35 bg-[#F4B544]/10 px-4 py-2 text-xs sm:px-6 lg:px-8"
          >
            <div className="mx-auto flex max-w-[1400px] flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-full border border-[#F4B544]/45 bg-[#F4B544]/15 px-2.5 py-0.5 text-[11px] font-bold tracking-wide text-[#F4B544]">
                  <Eye className="h-3 w-3" />
                  DEMO MODE — Changes are shared with other demo visitors.
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={resettingDemo}
                  onClick={async () => {
                    if (
                      !window.confirm(
                        'Reset the shared UrbanCart demo workspace back to its original client request, requirements, brief, proposals, and history? Any temporary edits made in demo mode will be replaced.'
                      )
                    ) {
                      return;
                    }
                    setResettingDemo(true);
                    try {
                      await resetDemoProject(activeProject?.id || 'proj_breifley_demo');
                      toast('Demo workspace reset to pristine UrbanCart state', { tone: 'success' });
                    } catch (e) {
                      toast('Could not reset demo data', { description: e.message, tone: 'error' });
                    } finally {
                      setResettingDemo(false);
                    }
                  }}
                  className="btn-secondary btn-sm !border-[#F4B544]/40 !py-1 text-[11px]"
                >
                  {resettingDemo ? (
                    <Loader2 className="h-3 w-3 animate-spin text-[#F4B544]" />
                  ) : (
                    <RotateCcw className="h-3 w-3 text-[#F4B544]" />
                  )}
                  {resettingDemo ? 'Resetting…' : 'Reset Demo Data'}
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    await logout();
                    navigate('/register');
                  }}
                  className="btn-primary btn-sm !py-1 text-[11px]"
                >
                  Create Free Account
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    await logout();
                    navigate('/login');
                  }}
                  className="btn-ghost btn-sm !py-1 text-[11px]"
                >
                  Exit Demo
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Active Route Content */}
        <main className="relative z-10 mx-auto w-full max-w-[1400px] flex-1 px-4 py-6 sm:px-6 lg:px-8 print:p-0">
          {projectsError && (
            <div role="alert" className="no-print mb-4 rounded-xl border border-[#F21D36]/40 bg-[#F21D36]/10 px-4 py-3 text-xs text-[#FF6678]">
              {projectsError}
            </div>
          )}
          {!isDemo && legacyProjects.length > 0 && (
            <div className="no-print mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#F4B544]/35 bg-[#F4B544]/[0.08] px-4 py-3 text-xs">
              <span className="text-ink">
                Found <strong>{legacyProjects.length}</strong> legacy project(s) saved in this browser’s localStorage. Import them to your PostgreSQL account or dismiss.
              </span>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={importingLegacy}
                  onClick={async () => {
                    setImportingLegacy(true);
                    try {
                      const count = await importLegacyProjects();
                      toast(`Imported ${count} project(s) to your account`, { tone: 'success' });
                    } catch (e) {
                      toast('Import failed', { description: e.message, tone: 'error' });
                    } finally {
                      setImportingLegacy(false);
                    }
                  }}
                  className="btn-primary btn-sm"
                >
                  {importingLegacy ? 'Importing…' : 'Import to Account'}
                </button>
                <button
                  type="button"
                  disabled={importingLegacy}
                  onClick={dismissLegacyProjects}
                  className="btn-ghost btn-sm"
                >
                  Dismiss
                </button>
              </div>
            </div>
          )}
          <PageTransition routeKey={pathname}>
            <Outlet />
          </PageTransition>
        </main>

        <footer className="no-print relative z-10 border-t border-edge bg-surface/60 px-4 py-3 text-xs text-muted sm:px-6 lg:px-8">
          <div className="mx-auto flex max-w-[1400px] flex-col items-center justify-between gap-2 sm:flex-row">
            <p>
              <strong className="font-semibold text-ink">BREIFLEY</strong> — Make vague ideas. Buildable.
            </p>
            <div className="flex flex-wrap items-center gap-3 text-[11px]">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-edge bg-panel px-2.5 py-0.5 text-[11px] text-muted">
                <span className="h-1.5 w-1.5 rounded-full bg-[#25D98A]" />
                Quote-verified workspace
              </span>
              <span>© 2026 Team Git Together</span>
            </div>
          </div>
        </footer>
      </div>
    </div>
  );
}
