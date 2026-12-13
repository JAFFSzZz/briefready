import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ArrowRight,
  CornerDownLeft,
  FileSearch,
  FileText,
  FolderKanban,
  Globe,
  History,
  LayoutDashboard,
  LayoutGrid,
  LogIn,
  LogOut,
  MessageSquare,
  Moon,
  Plus,
  Search,
  Settings,
  ShieldCheck,
  Sun,
  UserPlus,
} from 'lucide-react';
import { useAuth } from '../hooks/AuthContext';
import { useProjects } from '../hooks/ProjectsContext';
import { computeReadiness } from '../utils/project';
import { cx } from '../utils/helpers';

/**
 * Linear / Vercel-inspired Global Command Palette (Cmd+K / Ctrl+K).
 * Allows instant keyboard navigation across all routes, saved projects, and theme toggle.
 */
export default function CommandPalette({ open, onClose }) {
  const navigate = useNavigate();
  const { user, isDemo, logout } = useAuth();
  const { projects, activeProject, setActiveId, settings, updateSettings } = useProjects();
  const [query, setQuery] = useState('');
  const [cursor, setCursor] = useState(0);
  const inputRef = useRef(null);

  const isLight = settings.theme === 'light';

  useEffect(() => {
    if (open) {
      setQuery('');
      setCursor(0);
      requestAnimationFrame(() => inputRef.current?.focus());
    }
  }, [open]);

  const items = useMemo(() => {
    const analysisPath = activeProject ? `/app/analysis/${activeProject.id}` : '/app/new';
    const navActions = [
      ...(!isDemo
        ? [
            {
              id: 'nav-new',
              group: 'Quick actions',
              label: 'Start new scope analysis',
              hint: 'Intake studio',
              icon: Plus,
              accent: true,
              run: () => navigate('/app/new'),
            },
          ]
        : []),
      {
        id: 'nav-dashboard',
        group: 'Workspace',
        label: 'Dashboard',
        hint: 'Project intelligence overview',
        icon: LayoutDashboard,
        run: () => navigate('/app'),
      },
      {
        id: 'nav-analysis',
        group: 'Workspace',
        label: 'Analysis Workspace',
        hint: 'Source highlights & evidence',
        icon: FileSearch,
        run: () => navigate(analysisPath),
      },
      {
        id: 'nav-scopeguard',
        group: 'Workspace',
        label: 'ScopeGuard',
        hint: 'Inclusions & exclusion clauses',
        icon: ShieldCheck,
        run: () => navigate('/app/scopeguard'),
      },
      {
        id: 'nav-brief',
        group: 'Workspace',
        label: 'Project Brief',
        hint: 'Editable document studio',
        icon: FileText,
        run: () => navigate('/app/briefs'),
      },
      {
        id: 'nav-replies',
        group: 'Workspace',
        label: 'Client Replies',
        hint: 'Before & after diff review',
        icon: MessageSquare,
        run: () => navigate('/app/replies'),
      },
      {
        id: 'nav-templates',
        group: 'Library',
        label: 'Starter Templates',
        hint: 'Realistic sample client requests',
        icon: LayoutGrid,
        run: () => navigate('/app/templates'),
      },
      {
        id: 'nav-history',
        group: 'Library',
        label: 'Analysis History',
        hint: `${projects.length} saved project${projects.length === 1 ? '' : 's'}`,
        icon: History,
        run: () => navigate('/app/history'),
      },
      {
        id: 'nav-settings',
        group: 'Library',
        label: 'Workspace Settings',
        hint: 'Theme, backend API & backups',
        icon: Settings,
        run: () => navigate('/app/settings'),
      },
      {
        id: 'action-theme',
        group: 'Preferences',
        label: isLight ? 'Switch to Obsidian Dark theme' : 'Switch to Clean Light theme',
        hint: 'Appearance',
        icon: isLight ? Moon : Sun,
        run: () => updateSettings({ theme: isLight ? 'dark' : 'light' }),
      },
      {
        id: 'nav-landing',
        group: 'Preferences',
        label: 'View Product Website',
        hint: '3D scrollytelling showcase',
        icon: Globe,
        run: () => navigate('/'),
      },
      ...(user
        ? [
            {
              id: 'auth-logout',
              group: 'Account',
              label: `Sign out (${user.name})`,
              hint: user.email,
              icon: LogOut,
              run: () => logout(),
            },
          ]
        : [
            {
              id: 'auth-login',
              group: 'Account',
              label: 'Sign in to BREIFLEY',
              hint: 'Open cinematic login studio',
              icon: LogIn,
              run: () => navigate('/login'),
            },
            {
              id: 'auth-register',
              group: 'Account',
              label: 'Create workspace account',
              hint: 'Personalize local profile',
              icon: UserPlus,
              run: () => navigate('/register'),
            },
          ]),
    ];

    const projectActions = projects.map((p) => {
      const r = computeReadiness(p);
      return {
        id: `proj-${p.id}`,
        group: 'Switch project',
        label: p.name,
        hint: `${p.category || 'General'} · Readiness ${r.score}/100${p.id === activeProject?.id ? ' · Active' : ''}`,
        icon: FolderKanban,
        run: () => {
          setActiveId(p.id);
          navigate(`/app/analysis/${p.id}`);
        },
      };
    });

    const all = [...navActions, ...projectActions];
    const q = query.trim().toLowerCase();
    if (!q) return all;
    return all.filter(
      (item) =>
        item.label.toLowerCase().includes(q) ||
        item.hint.toLowerCase().includes(q) ||
        item.group.toLowerCase().includes(q)
    );
  }, [projects, activeProject, query, isLight, user, logout, navigate, setActiveId, updateSettings]);

  useEffect(() => {
    setCursor(0);
  }, [query]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        setCursor((c) => (items.length ? (c + 1) % items.length : 0));
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setCursor((c) => (items.length ? (c - 1 + items.length) % items.length : 0));
      } else if (e.key === 'Enter' && items[cursor]) {
        e.preventDefault();
        items[cursor].run();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, items, cursor, onClose]);

  return (
    <AnimatePresence>
      {open && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Command palette"
          className="fixed inset-0 z-50 flex items-start justify-center px-4 pt-[12vh]"
        >
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
            onClick={onClose}
            className="fixed inset-0 bg-black/70 backdrop-blur-sm"
          />

          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: -10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.97, y: -6 }}
            transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
            className="relative z-10 w-full max-w-xl overflow-hidden rounded-2xl border border-edge bg-panel/95 shadow-[0_32px_90px_-20px_rgba(0,0,0,0.85)] backdrop-blur-2xl"
          >
            {/* Search Bar */}
            <div className="flex items-center gap-3 border-b border-edge px-4 py-3.5">
              <Search className="h-4 w-4 shrink-0 text-[#FF6678]" />
              <input
                ref={inputRef}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Jump to a page, project, or action…"
                className="w-full bg-transparent text-sm text-ink placeholder:text-muted/70 outline-none"
              />
              <kbd className="hidden rounded-md border border-edge bg-surface px-1.5 py-0.5 font-mono text-[10px] text-muted sm:inline-block">
                ESC
              </kbd>
            </div>

            {/* Results */}
            <div className="max-h-[55vh] overflow-y-auto p-2">
              {items.length ? (
                items.map((item, idx) => {
                  const Icon = item.icon;
                  const active = idx === cursor;
                  const showGroupHeader = idx === 0 || items[idx - 1].group !== item.group;
                  return (
                    <div key={item.id}>
                      {showGroupHeader && (
                        <p className="px-3 pb-1 pt-2.5 text-[11px] font-medium text-muted/80 first:pt-1">
                          {item.group}
                        </p>
                      )}
                      <button
                        type="button"
                        onMouseEnter={() => setCursor(idx)}
                        onClick={() => {
                          item.run();
                          onClose();
                        }}
                        className={cx(
                          'flex w-full items-center justify-between gap-3 rounded-xl px-3 py-2.5 text-left text-xs transition-colors',
                          active
                            ? 'bg-[#F21D36]/14 text-ink ring-1 ring-inset ring-[#F21D36]/35'
                            : 'text-muted hover:text-ink'
                        )}
                      >
                        <div className="flex min-w-0 items-center gap-2.5">
                          <span
                            className={cx(
                              'grid h-7 w-7 shrink-0 place-items-center rounded-lg border',
                              active || item.accent
                                ? 'border-[#F21D36]/40 bg-[#F21D36]/15 text-[#FF6678]'
                                : 'border-edge bg-surface text-muted'
                            )}
                          >
                            <Icon className="h-3.5 w-3.5" />
                          </span>
                          <div className="min-w-0">
                            <p className="truncate font-medium text-ink">{item.label}</p>
                            <p className="truncate text-[11px] text-muted">{item.hint}</p>
                          </div>
                        </div>
                        {active && <ArrowRight className="h-3.5 w-3.5 shrink-0 text-[#FF6678]" />}
                      </button>
                    </div>
                  );
                })
              ) : (
                <p className="py-10 text-center text-xs text-muted">
                  No matching pages, projects, or actions for “{query}”.
                </p>
              )}
            </div>

            {/* Footer Hints */}
            <div className="flex items-center justify-between border-t border-edge bg-surface/75 px-4 py-2 text-[11px] text-muted">
              <span className="inline-flex items-center gap-1.5">
                <CornerDownLeft className="h-3 w-3 text-[#FF6678]" />
                Enter to open · ↑↓ to navigate
              </span>
              <span className="font-mono text-[10px]">BREIFLEY Command</span>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
