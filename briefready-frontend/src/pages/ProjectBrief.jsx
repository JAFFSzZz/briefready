import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import {
  Box,
  CheckCircle2,
  Download,
  FileText,
  ListChecks,
  Loader2,
  Printer,
  RefreshCw,
  RotateCcw,
  Save,
} from 'lucide-react';
import PageHeader from '../components/PageHeader';
import ProjectPicker from '../components/ProjectPicker';
import NoProject from '../components/NoProject';
import CopyButton from '../components/CopyButton';
import DeliverablesChecklist from '../components/DeliverablesChecklist';
import MockNotice from '../components/MockNotice';
import { useProjects } from '../hooks/ProjectsContext';
import { useToast } from '../hooks/ToastContext';
import * as api from '../services/api';
import { BRIEF_FIELDS, TBC, briefToText, buildBrief, buildChecklist, effectiveBrief } from '../utils/brief';
import { cx, formatDate } from '../utils/helpers';

const Workspace3DStage = lazy(() => import('../components/three/Workspace3DStage'));

export default function ProjectBrief() {
  const { activeProject: project } = useProjects();
  if (!project) return <NoProject text="Analyze a client request to generate an editable project brief." />;
  return <BriefEditor key={project.id} project={project} />;
}

function BriefEditor({ project }) {
  const { updateProject, replaceProject, settings } = useProjects();
  const { toast } = useToast();

  const [draft, setDraft] = useState(() => effectiveBrief(project));
  const [saveState, setSaveState] = useState('saved'); // 'saved' | 'saving' | 'dirty'
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [activeSection, setActiveSection] = useState(BRIEF_FIELDS[0]?.[0] || 'overview');
  const [show3DBrief, setShow3DBrief] = useState(true);
  const autoTimer = useRef(null);

  const generated = project.briefBase?.fields || buildBrief(project);

  // Sync if user regenerated brief externally
  useEffect(() => {
    setDraft(effectiveBrief(project));
    setSaveState('saved');
  }, [project.briefBase]); // eslint-disable-line react-hooks/exhaustive-deps

  // Notion / Linear active section scroll-spy
  useEffect(() => {
    const ids = [...BRIEF_FIELDS.map(([k]) => `brief-${k}`), 'brief-checklist'];
    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries.find((e) => e.isIntersecting);
        if (visible?.target?.id) {
          setActiveSection(visible.target.id.replace('brief-', ''));
        }
      },
      { rootMargin: '-18% 0px -65% 0px', threshold: 0.05 }
    );
    ids.forEach((id) => {
      const el = document.getElementById(id);
      if (el) observer.observe(el);
    });
    return () => observer.disconnect();
  }, []);

  async function persistDraft(nextDraft, silent = false) {
    const overrides = {};
    Object.keys(nextDraft).forEach((k) => {
      if (k !== 'name' && nextDraft[k] !== generated[k]) overrides[k] = nextDraft[k];
    });
    const nextName = nextDraft.name.trim() || project.name;
    try {
      const res = await api.updateProjectRemote(project.id, {
        name: nextName,
        briefOverrides: overrides,
      });
      if (res?.project) replaceProject(res.project);
      setSaveState('saved');
      if (!silent) {
        toast('Project brief saved', { tone: 'success', duration: 2000 });
      }
    } catch (e) {
      updateProject(project.id, (p) => ({
        ...p,
        name: nextName,
        briefOverrides: overrides,
      }));
      setSaveState('dirty');
      if (!silent) {
        toast('Failed to save brief to server', { description: e.message, tone: 'error' });
      }
    }
  }

  function handleFieldChange(k, v) {
    const next = { ...draft, [k]: v };
    setDraft(next);
    if (settings.autoSaveBrief !== false) {
      setSaveState('saving');
      clearTimeout(autoTimer.current);
      autoTimer.current = setTimeout(() => {
        persistDraft(next, true);
      }, 650);
    } else {
      setSaveState('dirty');
    }
  }

  useEffect(() => () => clearTimeout(autoTimer.current), []);

  async function regenerate() {
    if (!window.confirm('Regenerate from confirmed requirements? Your manual edits to this brief will be replaced.')) {
      return;
    }
    setBusy(true);
    setError('');
    try {
      const { data, source } = await api.generateBrief({ project });
      if (data.project) {
        replaceProject(data.project);
      } else {
        updateProject(project.id, (p) => ({
          ...p,
          briefOverrides: {},
          briefBase: { fields: { ...data.fields, name: p.name }, source },
        }));
      }
      toast('Brief regenerated from confirmed requirements', { tone: 'success' });
    } catch (e) {
      setError(e.message);
      toast('Could not regenerate brief', { description: e.message, tone: 'error' });
    }
    setBusy(false);
  }

  function downloadMarkdown() {
    const md = `# ${draft.name}\n\nPrepared: ${formatDate(project.updatedAt)}${project.category ? ` · ${project.category}` : ''}\n\n` +
      BRIEF_FIELDS.map(([k, label]) => `## ${label}\n${draft[k] || TBC}`).join('\n\n') +
      `\n\n## Deliverables Checklist\n${buildChecklist(project)}\n`;
    const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${(draft.name || 'briefready-project').toLowerCase().replace(/[^a-z0-9]+/g, '-')}-brief.md`;
    a.click();
    URL.revokeObjectURL(url);
    toast('Downloaded Markdown brief (.md)', { tone: 'success' });
  }

  const checklistLines = buildChecklist(project)
    .split('\n')
    .filter((l) => l.startsWith('[ ] '))
    .map((l) => l.slice(4));

  const sectionStates = BRIEF_FIELDS.map(([k]) => (draft[k] ?? TBC) !== TBC);
  const confirmedSections = sectionStates.filter(Boolean).length;
  const completionPct = Math.round((confirmedSections / Math.max(1, BRIEF_FIELDS.length)) * 100);
  const bigAreas = new Set(['overview']);

  return (
    <div className="space-y-6">
      <div className="no-print space-y-5">
        <PageHeader
          badge={
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[#F21D36]/30 bg-[#F21D36]/10 px-2.5 py-0.5 text-[11px] font-semibold text-[#FF5266]">
              <FileText className="h-3 w-3" />
              Document Studio
            </span>
          }
          title="Project Brief"
          subtitle="Built strictly from confirmed details. Unresolved items stay marked “To be confirmed”. Edit any section directly like a document."
          actions={
            <>
              <button
                type="button"
                onClick={() => persistDraft(draft, false)}
                disabled={saveState === 'saved'}
                className="btn-primary btn-sm !py-2"
              >
                <Save className="h-3.5 w-3.5" />
                Save
              </button>
              <CopyButton
                text={() => briefToText(draft)}
                label="Copy Brief"
                toastTitle="Project brief copied"
                className="btn-secondary btn-sm !py-2"
              />
              <button type="button" onClick={downloadMarkdown} className="btn-secondary btn-sm !py-2">
                <Download className="h-3.5 w-3.5 text-[#FF5266]" />
                Download .md
              </button>
              <button type="button" onClick={() => window.print()} className="btn-secondary btn-sm !py-2">
                <Printer className="h-3.5 w-3.5" />
                Print
              </button>
            </>
          }
        />

        <div className="flex flex-wrap items-center justify-between gap-3">
          <ProjectPicker />
          <div className="mb-5 flex flex-wrap items-center gap-3 text-xs">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-edge bg-surface px-3 py-1 font-medium">
              {saveState === 'saving' ? (
                <>
                  <Loader2 className="h-3 w-3 animate-spin text-[#F4B544]" />
                  <span className="text-[#F4B544]">Autosaving...</span>
                </>
              ) : saveState === 'dirty' ? (
                <span className="text-[#F4B544]">Unsaved edits</span>
              ) : (
                <>
                  <CheckCircle2 className="h-3 w-3 text-[#25D98A]" />
                  <span className="text-[#25D98A]">All changes saved</span>
                </>
              )}
            </span>
            <button type="button" onClick={regenerate} disabled={busy} className="btn-ghost btn-sm">
              {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
              Regenerate from scope
            </button>
          </div>
        </div>

        {project.source === 'mock' && <MockNotice reason={project.fallbackReason} what="brief source" />}
        {error && (
          <p role="alert" className="rounded-xl border border-[#F21D36]/40 bg-[#F21D36]/10 px-4 py-3 text-xs text-[#FF5266]">
            {error}
          </p>
        )}
      </div>

      {/* Notion-Style Document Layout with Sticky Section Outline */}
      <div className="grid items-start gap-6 lg:grid-cols-12">
        {/* Sticky Document Outline + Live 3D Brief Preview + Completion Meter (Desktop) */}
        <aside className="no-print hidden space-y-4 lg:sticky lg:top-20 lg:col-span-3 lg:block">
          {/* Live 3D Executive Brief Slab reflecting real section confirmation states */}
          <div className="space-y-2">
            <div className="flex items-center justify-between px-1 text-xs">
              <span className="inline-flex items-center gap-1.5 font-medium text-ink">
                <Box className="h-3.5 w-3.5 text-[#FF6678]" />
                3D Brief Model
              </span>
              <button
                type="button"
                onClick={() => setShow3DBrief((v) => !v)}
                className="text-[11px] font-medium text-muted transition hover:text-ink"
              >
                {show3DBrief ? 'Hide' : 'Show'}
              </button>
            </div>
            {show3DBrief && (
              <Suspense fallback={<div className="skeleton h-48 w-full !rounded-2xl" />}>
                <Workspace3DStage
                  mode="brief"
                  heightClass="h-48"
                  sectionStates={sectionStates}
                  caption="Drag to inspect"
                />
              </Suspense>
            )}
          </div>

          <div className="card space-y-4 p-4">
            <div>
              <div className="flex items-baseline justify-between text-xs">
                <span className="font-medium text-ink">Brief completion</span>
                <span className="font-semibold tabular-nums text-[#25D98A]">{completionPct}%</span>
              </div>
              <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-surface">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-[#F21D36] to-[#25D98A] transition-all duration-500"
                  style={{ width: `${completionPct}%` }}
                />
              </div>
              <p className="mt-1.5 text-[11px] tabular-nums text-muted">
                {confirmedSections} of {BRIEF_FIELDS.length} sections confirmed
              </p>
            </div>

            <div className="border-t border-edge pt-3">
              <p className="mb-2 text-xs font-medium text-muted">Document sections</p>
              <nav className="space-y-0.5">
                {BRIEF_FIELDS.map(([k, label]) => {
                  const isTbc = (draft[k] ?? TBC) === TBC;
                  const isActive = activeSection === k;
                  return (
                    <a
                      key={k}
                      href={`#brief-${k}`}
                      onClick={() => setActiveSection(k)}
                      className={cx(
                        'flex items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-xs transition',
                        isActive
                          ? 'bg-[#F21D36]/12 font-medium text-ink ring-1 ring-inset ring-[#F21D36]/30'
                          : 'text-muted hover:bg-white/[0.04] hover:text-ink'
                      )}
                    >
                      <span className="truncate">{label}</span>
                      <span
                        className={cx(
                          'h-1.5 w-1.5 shrink-0 rounded-full',
                          isTbc ? 'bg-[#F4B544]' : 'bg-[#25D98A]'
                        )}
                        title={isTbc ? 'To be confirmed' : 'Confirmed'}
                      />
                    </a>
                  );
                })}
                <a
                  href="#brief-checklist"
                  onClick={() => setActiveSection('checklist')}
                  className={cx(
                    'flex items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-xs transition',
                    activeSection === 'checklist'
                      ? 'bg-[#F21D36]/12 font-medium text-ink ring-1 ring-inset ring-[#F21D36]/30'
                      : 'text-muted hover:bg-white/[0.04] hover:text-ink'
                  )}
                >
                  <span>Deliverables checklist</span>
                  <span className="text-[11px] tabular-nums text-[#FF6678]">
                    {checklistLines.length}
                  </span>
                </a>
              </nav>
            </div>
          </div>
        </aside>

        {/* Main Editable Document Surface */}
        <div className="space-y-6 lg:col-span-9">
          <article className="card relative overflow-hidden p-6 sm:p-10 print:border-0 print:shadow-none">
            <div
              aria-hidden="true"
              className="no-print pointer-events-none absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r from-[#F21D36] via-[#FF6678]/60 to-transparent"
            />
            <div className="border-b border-edge pb-6">
              <p className="text-xs font-semibold text-[#FF6678]">Verified project brief</p>
              <input
                aria-label="Project name"
                className="mt-2 w-full border-0 bg-transparent p-0 text-3xl font-bold tracking-[-0.03em] text-ink outline-none focus:text-ink sm:text-4xl"
                value={draft.name}
                onChange={(e) => handleFieldChange('name', e.target.value)}
              />
              <p className="mt-2 text-xs text-muted">
                Prepared {formatDate(project.updatedAt)}
                {project.category ? ` · ${project.category}` : ''} · Only confirmed details included
              </p>
            </div>

            <div className="mt-8 space-y-6">
              {BRIEF_FIELDS.map(([k, label]) => {
                const val = draft[k] ?? TBC;
                const isModified = val !== generated[k];
                const isTbc = val === TBC;
                return (
                  <section id={`brief-${k}`} key={k} className="scroll-mt-24">
                    <div className="mb-1.5 flex items-center justify-between gap-2">
                      <h2 className="text-xs font-semibold text-ink/90">{label}</h2>
                      <div className="no-print flex items-center gap-2">
                        {isTbc && (
                          <span className="rounded-md bg-[#F4B544]/12 px-2 py-0.5 text-[10.5px] font-medium text-[#F4B544]">
                            Unresolved
                          </span>
                        )}
                        {isModified && (
                          <button
                            type="button"
                            className="inline-flex items-center gap-1 text-[11px] font-medium text-[#FF6678] hover:underline"
                            onClick={() => handleFieldChange(k, generated[k])}
                          >
                            <RotateCcw className="h-3 w-3" />
                            Reset
                          </button>
                        )}
                      </div>
                    </div>
                    <textarea
                      aria-label={label}
                      value={val}
                      onFocus={() => setActiveSection(k)}
                      onChange={(e) => handleFieldChange(k, e.target.value)}
                      rows={bigAreas.has(k) ? 3 : Math.max(1, val.split('\n').length)}
                      className={cx(
                        'w-full resize-y rounded-xl border border-transparent bg-surface/60 px-3.5 py-2.5 text-[14px] leading-relaxed text-ink outline-none transition hover:border-edge focus:border-[#F21D36] focus:bg-surface print:resize-none print:border-0 print:bg-transparent print:p-0',
                        isTbc && 'italic text-muted'
                      )}
                    />
                  </section>
                );
              })}
            </div>
          </article>

          {/* Interactive Deliverables Checklist (shared component) */}
          <section id="brief-checklist" className="card p-6 scroll-mt-24">
            <h2 className="mb-3 flex items-center gap-2 text-base font-semibold text-ink">
              <ListChecks className="h-4 w-4 text-[#F21D36]" />
              Deliverables & sign-off checklist
            </h2>
            <DeliverablesChecklist project={project} />
          </section>
        </div>
      </div>
    </div>
  );
}
