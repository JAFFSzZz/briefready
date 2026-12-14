import { lazy, Suspense, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  Check,
  ClipboardPaste,
  CornerDownLeft,
  Loader2,
  ShieldCheck,
  Sparkles,
  Trash2,
  Wand2,
} from 'lucide-react';
import PageHeader from '../components/PageHeader';
import InfoTooltip from '../components/ui/InfoTooltip';
import ToggleSwitch from '../components/ui/ToggleSwitch';
import TiltCard from '../components/motion/TiltCard';
import { SpotlightCard } from '../components/motion/PageTransition';
import { useAuth } from '../hooks/AuthContext';
import { useProjects } from '../hooks/ProjectsContext';
import { useToast } from '../hooks/ToastContext';
import * as api from '../services/api';
import { countPiiMatches, createProject, detectVagueTerms, redactPersonalData } from '../utils/project';
import { CATEGORIES, EXAMPLE_PRESETS } from '../data/samples';
import { cx } from '../utils/helpers';

const CommandOrbScene = lazy(() => import('../components/three/CommandOrbScene'));

const PROCESSING_STEPS = [
  'Preserving verbatim client message and exact character offsets',
  'Extracting explicitly confirmed deliverables, features, and constraints',
  'Flagging subjective wording and missing scope decisions',
  'Verifying source quote anchors and ranking open client questions',
];

export default function NewAnalysis() {
  const navigate = useNavigate();
  const { isDemo } = useAuth();
  const { addProject, settings } = useProjects();
  const { toast } = useToast();

  const [name, setName] = useState('');
  const [category, setCategory] = useState('E-commerce');
  const [text, setText] = useState('');
  const [redactPII, setRedactPII] = useState(settings.defaultRedactPII ?? true);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [stepIdx, setStepIdx] = useState(0);

  const charCount = text.length;
  const wordCount = text.trim() ? text.trim().split(/\s+/).length : 0;

  // Live pre-analysis signal preview powered by shared project.js helpers
  const liveSignals = useMemo(
    () => ({
      vagueHits: detectVagueTerms(text, 6),
      piiHits: countPiiMatches(text),
    }),
    [text]
  );

  async function onAnalyze(override = null) {
    if (isDemo) {
      setError('Shared UrbanCart demo cannot create separate projects. Create a free account to analyze custom requests.');
      return;
    }
    const rawText = override?.text ?? text;
    const rawName = override?.name ?? name;
    const rawCat = override?.category ?? category;

    if (!rawText.trim()) {
      setError('Paste the client’s message first. There is nothing to analyze yet.');
      return;
    }
    if (rawText.trim().length < 15) {
      setError('Please enter at least a full sentence (15+ characters) so scope details can be extracted.');
      return;
    }

    setError('');
    setLoading(true);
    setStepIdx(0);

    const t1 = setTimeout(() => setStepIdx(1), 220);
    const t2 = setTimeout(() => setStepIdx(2), 480);
    const t3 = setTimeout(() => setStepIdx(3), 740);

    try {
      const finalText = redactPII ? redactPersonalData(rawText) : rawText;
      const projectName = rawName.trim() || (rawCat ? `${rawCat} Project` : 'Untitled Project');
      const start = performance.now();
      const { data, source, fallbackReason } = await api.analyzeRequest({
        text: finalText,
        name: projectName,
        category: rawCat,
        messageId: 'msg_1',
        persist: true,
        analysisDuration: `${Math.max(1.1, (performance.now() - start) / 1000).toFixed(1)}s`,
      });
      const elapsed = ((performance.now() - start) / 1000).toFixed(1);
      const project = data.project
        ? await addProject(data.project, { alreadyPersisted: true })
        : await addProject({
            ...createProject({
              name: projectName,
              category: rawCat,
              text: finalText,
              data,
              source,
              fallbackReason,
            }),
            analysisDuration: `${Math.max(1.1, Number(elapsed)).toFixed(1)}s`,
          });
      toast(`Analyzed "${projectName}"`, {
        description: source === 'mock' ? 'Completed with local demonstration fallback.' : 'Completed via live AI backend.',
        tone: 'success',
      });
      navigate(`/app/analysis/${project.id}`);
    } catch (e) {
      setError(e.message || 'Analysis failed. Please try again.');
      toast('Analysis failed', { description: e.message, tone: 'error' });
      setLoading(false);
    } finally {
      clearTimeout(t1);
      clearTimeout(t2);
      clearTimeout(t3);
    }
  }

  async function pasteClipboard() {
    try {
      const clip = await navigator.clipboard.readText();
      if (clip) {
        setText(clip);
        setError('');
        toast('Pasted text from clipboard', { tone: 'success', duration: 2000 });
      } else {
        toast('Clipboard is empty', { tone: 'warning' });
      }
    } catch {
      toast('Clipboard permission denied — press Ctrl+V directly in the input', { tone: 'warning' });
    }
  }

  function applyPreset(preset) {
    setName(preset.name);
    setCategory(preset.category);
    setText(preset.text);
    setError('');
    toast(`Loaded "${preset.label}" prompt`, { tone: 'info', duration: 1800 });
  }

  function clearAll() {
    setText('');
    setName('');
    setError('');
  }

  return (
    <div className="space-y-6">
      <PageHeader
        badge={
          <span className="inline-flex items-center gap-1.5 rounded-full border border-[#F21D36]/30 bg-[#F21D36]/10 px-2.5 py-0.5 text-[11px] font-medium text-[#FF6678]">
            <Sparkles className="h-3 w-3" />
            Intake Studio
            <InfoTooltip
              label="About Analyze Brief"
              side="bottom"
              text="Extract requirements and supporting evidence from the client's brief."
            />
          </span>
        }
        title="Analyze a client request"
        subtitle="Paste the client’s raw email or chat message. BREIFLEY preserves every sentence verbatim, isolates confirmed scope, flags subjective wording, and audits missing decisions."
      />

      {isDemo && (
        <div
          role="status"
          className="rounded-xl border border-[#F4B544]/35 bg-[#F4B544]/10 px-4 py-3 text-xs text-[#F4B544]"
        >
          Shared UrbanCart demo — creating new projects is disabled here. Edit UrbanCart directly, or exit demo mode / register a free account to analyze separate requests.
        </div>
      )}

      <div className="grid items-start gap-6 lg:grid-cols-12">
        {/* Main Composer */}
        <SpotlightCard as="section" className="card p-5 sm:p-6 lg:col-span-8">
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="label" htmlFor="pname">
                Project name
              </label>
              <input
                id="pname"
                className="input"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Modern E-commerce Storefront"
                disabled={loading || isDemo}
              />
            </div>
            <div>
              <label className="label" htmlFor="pcat">
                Project category
              </label>
              <select
                id="pcat"
                className="input"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                disabled={loading || isDemo}
              >
                <option value="">Not specified</option>
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="mt-5">
            <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
              <label className="label !mb-0" htmlFor="req">
                Client’s original message
              </label>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={pasteClipboard}
                  disabled={loading || isDemo}
                  className="btn-ghost btn-sm !py-1"
                >
                  <ClipboardPaste className="h-3.5 w-3.5 text-[#FF6678]" />
                  Paste
                </button>
                <button
                  type="button"
                  onClick={clearAll}
                  disabled={loading || isDemo || (!text && !name)}
                  className="btn-ghost btn-sm !py-1"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Clear
                </button>
              </div>
            </div>

            <textarea
              id="req"
              className="input min-h-[230px] resize-y text-[15px] leading-relaxed"
              value={text}
              onChange={(e) => {
                setText(e.target.value);
                if (error) setError('');
              }}
              onKeyDown={(e) => {
                if ((e.metaKey || e.ctrlKey) && e.key === 'Enter' && !loading && !isDemo) {
                  e.preventDefault();
                  onAnalyze();
                }
              }}
              placeholder="Paste the client's raw request here, e.g. “Build a modern e-commerce website quickly. We need product pages, secure payments, and an admin dashboard...”"
              disabled={loading || isDemo}
            />

            {/* Live Intake Telemetry & Signal Strip */}
            <div className="mt-2.5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-edge bg-surface/80 px-3.5 py-2 text-xs">
              <div className="flex flex-wrap items-center gap-3 tabular-nums text-muted">
                <span>
                  <strong className="font-medium text-ink">{charCount.toLocaleString()}</strong> chars
                </span>
                <span className="h-3 w-px bg-edge" />
                <span>
                  <strong className="font-medium text-ink">{wordCount}</strong> words
                </span>
                {liveSignals.piiHits > 0 && (
                  <>
                    <span className="h-3 w-px bg-edge" />
                    <span className="text-[#25D98A]">
                      {liveSignals.piiHits} contact detail{liveSignals.piiHits === 1 ? '' : 's'}{' '}
                      {redactPII ? 'will be redacted' : 'detected'}
                    </span>
                  </>
                )}
              </div>

              <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-muted">
                <ShieldCheck className="h-3.5 w-3.5 text-[#FF6678]" />
                <span>Redact emails & phones</span>
                <InfoTooltip
                  label="About PII redaction"
                  text="Masks email addresses, phone numbers, and personal names locally before analysis."
                />
                <ToggleSwitch size="sm" checked={redactPII} onChange={setRedactPII} disabled={loading} />
              </label>
            </div>

            {/* Live Pre-Scan Ambiguity Signals */}
            <AnimatePresence>
              {liveSignals.vagueHits.length > 0 && !loading && (
                <motion.div
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: 'auto' }}
                  exit={{ opacity: 0, height: 0 }}
                  className="overflow-hidden"
                >
                  <div className="mt-2.5 flex flex-wrap items-center gap-1.5 rounded-xl border border-[#F4B544]/25 bg-[#F4B544]/[0.06] px-3 py-2 text-xs">
                    <span className="inline-flex items-center gap-1.5 font-medium text-[#F4B544]">
                      <AlertTriangle className="h-3.5 w-3.5" />
                      Subjective wording spotted:
                    </span>
                    {liveSignals.vagueHits.map((w) => (
                      <span
                        key={w}
                        className="rounded-md bg-[#F4B544]/15 px-1.5 py-0.5 text-[11px] font-medium text-[#F4B544]"
                      >
                        “{w}”
                      </span>
                    ))}
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          {error && (
            <p
              role="alert"
              className="mt-4 flex items-start gap-2 rounded-xl border border-[#F21D36]/40 bg-[#F21D36]/10 px-3.5 py-2.5 text-xs font-medium text-[#FF6678]"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              {error}
            </p>
          )}

          {/* Cinematic Optical Sentinel Processing Panel */}
          <AnimatePresence>
            {loading && (
              <motion.div
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0 }}
                className="mt-5 grid items-center gap-4 rounded-2xl border border-[#F21D36]/35 bg-surface p-4 sm:grid-cols-12"
              >
                <div className="h-28 overflow-hidden rounded-xl border border-edge bg-[#09090B] sm:col-span-4">
                  <Suspense fallback={null}>
                    <CommandOrbScene active />
                  </Suspense>
                </div>
                <div className="space-y-2.5 sm:col-span-8">
                  <p className="text-xs font-semibold text-ink">Scope Sentinel extracting evidence…</p>
                  {PROCESSING_STEPS.map((label, i) => {
                    const done = stepIdx > i;
                    const active = stepIdx === i;
                    return (
                      <div key={label} className="flex items-center gap-2.5 text-xs">
                        <span
                          className={cx(
                            'grid h-4 w-4 shrink-0 place-items-center rounded-full',
                            done
                              ? 'bg-[#25D98A] text-[#080809]'
                              : active
                                ? 'bg-[#F21D36] text-white'
                                : 'bg-edge text-muted'
                          )}
                        >
                          {done ? (
                            <Check className="h-2.5 w-2.5" strokeWidth={3} />
                          ) : active ? (
                            <Loader2 className="h-2.5 w-2.5 animate-spin" />
                          ) : null}
                        </span>
                        <span className={cx(active || done ? 'text-ink' : 'text-muted')}>{label}</span>
                      </div>
                    );
                  })}
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-edge pt-4">
            <span className="inline-flex items-center gap-1.5 text-xs text-muted">
              <CornerDownLeft className="h-3.5 w-3.5 text-muted/80" />
              Press <kbd className="rounded border border-edge bg-surface px-1 py-0.5 font-mono text-[10px]">Ctrl+Enter</kbd> to analyze · Text stored verbatim
            </span>
            <button type="button" onClick={() => onAnalyze()} disabled={loading || isDemo} className="btn-primary !px-6 !py-2.5">
              {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
              {isDemo ? 'Disabled in Demo Mode' : loading ? 'Analyzing request…' : 'Analyze Request'}
              {!loading && !isDemo && <ArrowRight className="h-4 w-4" />}
            </button>
          </div>
        </SpotlightCard>

        {/* Right Column: Tactile Starter Scenarios */}
        <aside className="space-y-3 lg:col-span-4">
          <div className="flex items-center justify-between px-1">
            <div className="flex items-center gap-2">
              <Wand2 className="h-4 w-4 text-[#FF6678]" />
              <h2 className="text-sm font-semibold text-ink">Starter scenarios</h2>
            </div>
            <span className="text-[11px] text-muted">{EXAMPLE_PRESETS.length} samples</span>
          </div>
          <p className="px-1 text-xs leading-relaxed text-muted">
            Load a realistic informal client message to inspect confirmed scope extraction, ambiguity radar, and ScopeGuard rules.
          </p>
          <div className="space-y-3">
            {EXAMPLE_PRESETS.map((preset) => (
              <TiltCard key={preset.id} maxTilt={2.5} className="card transition hover:border-[#F21D36]/45">
                <div className="p-4">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-ink">{preset.label}</span>
                    <span className="rounded-md bg-[#F21D36]/12 px-2 py-0.5 text-[10.5px] font-medium text-[#FF6678]">
                      {preset.category}
                    </span>
                  </div>
                  <p className="mt-1.5 line-clamp-2 text-xs leading-relaxed text-muted">“{preset.text}”</p>
                  <div className="mt-3 flex items-center gap-2 border-t border-edge/70 pt-2.5">
                    <button
                      type="button"
                      disabled={loading || isDemo}
                      onClick={() => applyPreset(preset)}
                      className="btn-secondary btn-sm flex-1 !py-1.5 text-[11px]"
                    >
                      Load into editor
                    </button>
                    <button
                      type="button"
                      disabled={loading || isDemo}
                      onClick={() => {
                        applyPreset(preset);
                        onAnalyze(preset);
                      }}
                      className="btn-ghost btn-sm !py-1.5 text-[11px] text-[#FF6678] hover:text-ink"
                    >
                      Run →
                    </button>
                  </div>
                </div>
              </TiltCard>
            ))}
          </div>
        </aside>
      </div>
    </div>
  );
}
