import { useState } from 'react';
import {
  CheckCircle2,
  Download,
  Loader2,
  Lock,
  Moon,
  Plug,
  RotateCcw,
  Settings,
  Sliders,
  Sun,
  Trash2,
  User,
} from 'lucide-react';
import PageHeader from '../components/PageHeader';
import ToggleSwitch from '../components/ui/ToggleSwitch';
import { SpotlightCard } from '../components/motion/PageTransition';
import { useAuth } from '../hooks/AuthContext';
import { useProjects } from '../hooks/ProjectsContext';
import { useToast } from '../hooks/ToastContext';
import { checkBackend } from '../services/api';
import { cx } from '../utils/helpers';

const SETTINGS_NAV = [
  { id: 'sec-profile', label: 'Profile', icon: User },
  { id: 'sec-appearance', label: 'Appearance', icon: Moon },
  { id: 'sec-editor', label: 'Editor', icon: Sliders },
  { id: 'sec-api', label: 'Backend API', icon: Plug },
  { id: 'sec-privacy', label: 'Privacy & Data', icon: Lock },
];

export default function SettingsPage() {
  const { isDemo } = useAuth();
  const { settings, updateSettings, clearProjects, resetEverything, projects } = useProjects();
  const { toast } = useToast();

  const [result, setResult] = useState(null);
  const [testing, setTesting] = useState(false);
  const [confirmMode, setConfirmMode] = useState(null); // 'clear' | 'reset' | null
  const [activeNav, setActiveNav] = useState('sec-profile');

  async function testConnection() {
    setTesting(true);
    const res = await checkBackend();
    setResult(res);
    setTesting(false);
    toast(res.ok ? 'Backend API reachable' : 'Backend API unreachable', {
      description: res.message,
      tone: res.ok ? 'success' : 'warning',
    });
  }

  function exportWorkspaceJson() {
    const payload = JSON.stringify({ exportedAt: new Date().toISOString(), projects, settings }, null, 2);
    const blob = new Blob([payload], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'breifley-workspace-backup.json';
    a.click();
    URL.revokeObjectURL(url);
    toast('Exported workspace backup (.json)', { tone: 'success' });
  }

  const ToggleRow = ({ title, description, checked, onChange }) => (
    <label className="flex cursor-pointer items-start justify-between gap-4 py-3.5 first:pt-0 last:pb-0">
      <div>
        <p className="text-sm font-medium text-ink">{title}</p>
        <p className="mt-0.5 text-xs text-muted">{description}</p>
      </div>
      <ToggleSwitch checked={checked} onChange={onChange} className="mt-0.5" />
    </label>
  );

  return (
    <div className="space-y-6">
      <PageHeader
        badge={
          <span className="inline-flex items-center gap-1.5 rounded-full border border-[#F21D36]/30 bg-[#F21D36]/10 px-2.5 py-0.5 text-[11px] font-medium text-[#FF6678]">
            <Settings className="h-3 w-3" />
            Workspace Configuration
          </span>
        }
        title="Settings"
        subtitle="Manage your profile, appearance, editor preferences, Express backend connection, and local browser backups."
      />

      {/* Vercel-style Sticky Left Section Rail + Settings Canvas */}
      <div className="grid items-start gap-6 lg:grid-cols-12">
        <aside className="hidden lg:sticky lg:top-20 lg:col-span-3 lg:block">
          <nav aria-label="Settings sections" className="space-y-1">
            {SETTINGS_NAV.map(({ id, label, icon: Icon }) => {
              const active = activeNav === id;
              return (
                <a
                  key={id}
                  href={`#${id}`}
                  onClick={() => setActiveNav(id)}
                  className={cx(
                    'flex items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-medium transition',
                    active
                      ? 'bg-[#F21D36]/12 text-ink ring-1 ring-inset ring-[#F21D36]/35'
                      : 'text-muted hover:bg-white/[0.04] hover:text-ink'
                  )}
                >
                  <Icon className={cx('h-3.5 w-3.5', active ? 'text-[#FF6678]' : 'text-muted')} />
                  <span>{label}</span>
                </a>
              );
            })}
          </nav>
        </aside>

        <div className="space-y-5 lg:col-span-9">
          {/* Profile */}
          <SpotlightCard as="section" id="sec-profile" className="card scroll-mt-24 p-5 sm:p-6">
            <h2 className="flex items-center gap-2 text-base font-semibold text-ink">
              <User className="h-4 w-4 text-[#FF6678]" />
              Profile
            </h2>
            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              <div>
                <label className="label" htmlFor="dn">
                  Display name
                </label>
                <input
                  id="dn"
                  className="input"
                  value={settings.displayName}
                  onChange={(e) => updateSettings({ displayName: e.target.value })}
                  placeholder="e.g. Alex Rivera"
                />
              </div>
              <div>
                <label className="label" htmlFor="role">
                  Role / studio
                </label>
                <input
                  id="role"
                  className="input"
                  value={settings.role || ''}
                  onChange={(e) => updateSettings({ role: e.target.value })}
                  placeholder="e.g. Freelance Product Designer"
                />
              </div>
            </div>
          </SpotlightCard>

          {/* Appearance */}
          <SpotlightCard as="section" id="sec-appearance" className="card scroll-mt-24 p-5 sm:p-6">
            <h2 className="flex items-center gap-2 text-base font-semibold text-ink">
              <Moon className="h-4 w-4 text-[#FF6678]" />
              Appearance
            </h2>
            <p className="mt-1 text-xs text-muted">
              Obsidian Dark with crimson accents is the signature BREIFLEY workspace theme.
            </p>
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              <button
                type="button"
                onClick={() => updateSettings({ theme: 'dark' })}
                className={cx(
                  'flex items-center gap-3 rounded-xl border p-3.5 text-left transition',
                  settings.theme !== 'light'
                    ? 'border-[#F21D36] bg-[#F21D36]/10'
                    : 'border-edge bg-surface hover:border-[#F21D36]/40'
                )}
              >
                <span className="grid h-9 w-9 place-items-center rounded-lg bg-[#080809] text-[#FF6678] ring-1 ring-[#29292F]">
                  <Moon className="h-4 w-4" />
                </span>
                <div>
                  <p className="text-sm font-semibold text-ink">Obsidian Dark</p>
                  <p className="text-[11px] text-muted">High-contrast dark surfaces with crimson accents</p>
                </div>
              </button>

              <button
                type="button"
                onClick={() => updateSettings({ theme: 'light' })}
                className={cx(
                  'flex items-center gap-3 rounded-xl border p-3.5 text-left transition',
                  settings.theme === 'light'
                    ? 'border-[#F21D36] bg-[#F21D36]/10'
                    : 'border-edge bg-surface hover:border-[#F21D36]/40'
                )}
              >
                <span className="grid h-9 w-9 place-items-center rounded-lg bg-white text-[#F21D36] ring-1 ring-zinc-200">
                  <Sun className="h-4 w-4" />
                </span>
                <div>
                  <p className="text-sm font-semibold text-ink">Clean Light</p>
                  <p className="text-[11px] text-muted">Crisp daylight workspace with red highlights</p>
                </div>
              </button>
            </div>
          </SpotlightCard>

          {/* Editor Preferences */}
          <SpotlightCard as="section" id="sec-editor" className="card scroll-mt-24 p-5 sm:p-6">
            <h2 className="flex items-center gap-2 text-base font-semibold text-ink">
              <Sliders className="h-4 w-4 text-[#FF6678]" />
              Editor preferences
            </h2>
            <div className="mt-4 divide-y divide-edge">
              <ToggleRow
                title="Autosave project briefs"
                description="Automatically persist manual edits in Project Brief after a short pause."
                checked={settings.autoSaveBrief !== false}
                onChange={(v) => updateSettings({ autoSaveBrief: v })}
              />
              <ToggleRow
                title="Default personal data redaction"
                description="Pre-enable automatic redaction of email addresses and phone numbers on new analyses."
                checked={settings.defaultRedactPII !== false}
                onChange={(v) => updateSettings({ defaultRedactPII: v })}
              />
              <ToggleRow
                title="Compact requirement cards"
                description="Collapse evidence drawers by default in the Analysis Workspace for dense reviews."
                checked={Boolean(settings.compactCards)}
                onChange={(v) => updateSettings({ compactCards: v })}
              />
            </div>
          </SpotlightCard>

          {/* Backend API Connection */}
          <SpotlightCard as="section" id="sec-api" className="card scroll-mt-24 p-5 sm:p-6">
            <h2 className="flex items-center gap-2 text-base font-semibold text-ink">
              <Plug className="h-4 w-4 text-[#FF6678]" />
              Backend API integration
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-muted">
              Connects to the existing Express endpoints (<code className="rounded bg-surface px-1.5 py-0.5 font-mono text-[11px] text-ink">/api/analyze</code>, <code className="rounded bg-surface px-1.5 py-0.5 font-mono text-[11px] text-ink">/api/validate-scope</code>, <code className="rounded bg-surface px-1.5 py-0.5 font-mono text-[11px] text-ink">/api/generate-brief</code>, <code className="rounded bg-surface px-1.5 py-0.5 font-mono text-[11px] text-ink">/api/process-reply</code>, <code className="rounded bg-surface px-1.5 py-0.5 font-mono text-[11px] text-ink">/api/apply-updates</code>). Leave blank to use the default <code className="rounded bg-surface px-1.5 py-0.5 font-mono text-[11px] text-ink">/api</code> proxy.
            </p>

            <div className="mt-4">
              <label className="label" htmlFor="api">
                API base URL
              </label>
              <input
                id="api"
                className="input font-mono text-xs"
                value={settings.apiBaseUrl}
                onChange={(e) => updateSettings({ apiBaseUrl: e.target.value })}
                placeholder="/api or https://your-backend.example.com/api"
              />
            </div>

            <div className="mt-4 border-t border-edge pt-4">
              <ToggleRow
                title="Allow local demonstration fallback (dev only)"
                description="In local development, fall back to clearly-labelled local rules if the Express backend is unreachable. Disabled in production builds."
                checked={import.meta.env.PROD ? false : settings.allowMock !== false}
                onChange={(v) => updateSettings({ allowMock: v })}
              />
            </div>

            <div className="mt-4 flex flex-wrap items-center gap-3">
              <button type="button" onClick={testConnection} disabled={testing} className="btn-secondary btn-sm">
                {testing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Plug className="h-3.5 w-3.5 text-[#FF6678]" />}
                Test Connection
              </button>
              {result && (
                <span
                  className={cx(
                    'inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium ring-1 ring-inset',
                    result.ok
                      ? 'bg-[#25D98A]/12 text-[#25D98A] ring-[#25D98A]/30'
                      : 'bg-[#F4B544]/12 text-[#F4B544] ring-[#F4B544]/30'
                  )}
                >
                  {result.ok && <CheckCircle2 className="h-3.5 w-3.5" />}
                  {result.message}
                </span>
              )}
            </div>
          </SpotlightCard>

          {/* Privacy & Local Data */}
          <SpotlightCard as="section" id="sec-privacy" tone="emerald" className="card scroll-mt-24 p-5 sm:p-6">
            <h2 className="flex items-center gap-2 text-base font-semibold text-ink">
              <Lock className="h-4 w-4 text-[#25D98A]" />
              Privacy & local data
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-muted">
              <strong className="tabular-nums text-ink">{projects.length}</strong> project(s) are currently persisted in your authenticated PostgreSQL account. Only non-sensitive UI preferences (theme, editor toggles) remain in browser <code className="font-mono text-ink">localStorage</code>.
            </p>

            <div className="mt-4 flex flex-wrap items-center gap-2.5">
              <button type="button" onClick={exportWorkspaceJson} className="btn-secondary btn-sm">
                <Download className="h-3.5 w-3.5 text-[#FF6678]" />
                Export Backup (.json)
              </button>
              {!isDemo && (
                <>
                  <button type="button" onClick={() => setConfirmMode('clear')} className="btn-secondary btn-sm">
                    <Trash2 className="h-3.5 w-3.5" />
                    Clear All Projects
                  </button>
                  <button type="button" onClick={() => setConfirmMode('reset')} className="btn-ghost btn-sm">
                    <RotateCcw className="h-3.5 w-3.5" />
                    Reset to Demo Sample
                  </button>
                </>
              )}
            </div>

            {confirmMode && (
              <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#F21D36]/40 bg-[#F21D36]/10 px-4 py-3 animate-fade-up">
                <span className="text-xs font-medium text-ink">
                  {confirmMode === 'clear'
                    ? 'Remove every saved project from this browser?'
                    : 'Reset workspace settings and restore the default E-commerce demonstration project?'}
                </span>
                <div className="flex gap-2">
                  <button
                    type="button"
                    className="btn-primary btn-sm"
                    onClick={async () => {
                      try {
                        if (confirmMode === 'clear') {
                          await clearProjects();
                          toast('All projects cleared', { tone: 'info' });
                        } else {
                          await resetEverything();
                          toast('Workspace projects & preferences reset', { tone: 'success' });
                        }
                      } catch (e) {
                        toast('Operation failed', { description: e.message, tone: 'error' });
                      }
                      setConfirmMode(null);
                    }}
                  >
                    Confirm
                  </button>
                  <button type="button" className="btn-secondary btn-sm" onClick={() => setConfirmMode(null)}>
                    Cancel
                  </button>
                </div>
              </div>
            )}
          </SpotlightCard>
        </div>
      </div>
    </div>
  );
}
