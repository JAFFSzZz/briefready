import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import {
  Box,
  CheckCircle2,
  Download,
  FileDown,
  FileText,
  ListChecks,
  Loader2,
  Lock,
  Printer,
  RefreshCw,
  RotateCcw,
  Save,
} from 'lucide-react';
import PageHeader from '../components/PageHeader';
import InfoTooltip from '../components/ui/InfoTooltip';
import ProjectPicker from '../components/ProjectPicker';
import NoProject from '../components/NoProject';
import CopyButton from '../components/CopyButton';
import DeliverablesChecklist from '../components/DeliverablesChecklist';
import MockNotice from '../components/MockNotice';
import { useProjects } from '../hooks/ProjectsContext';
import { useToast } from '../hooks/ToastContext';
import * as api from '../services/api';
import { BRIEF_FIELDS, TBC, briefToText, buildBrief, buildChecklist, effectiveBrief } from '../utils/brief';
import { createSerializedBriefSaver } from '../utils/briefAutosave';
import { isProjectReadOnly } from '../utils/project';
import { cx, formatDate } from '../utils/helpers';

const Workspace3DStage = lazy(() => import('../components/three/Workspace3DStage'));

export default function ProjectBrief() {
  const { activeProject: project, projectsLoading, demoResetNonce } = useProjects();
  if (!project && projectsLoading) {
    return (
      <div className="card p-8 text-center text-xs text-muted">
        Loading saved project brief…
      </div>
    );
  }
  if (!project) return <NoProject text="Analyze a client request to generate an editable project brief." />;
  return <BriefEditor key={`${project.id}-${demoResetNonce}`} project={project} />;
}

function BriefEditor({ project }) {
  const { replaceProject, refreshProject, settings } = useProjects();
  const { toast } = useToast();
  const readOnly = isProjectReadOnly({ project });

  const [draft, setDraft] = useState(() => effectiveBrief(project));
  const [saveUi, setSaveUi] = useState({ saveState: 'saved', error: '', conflictError: false });
  const [busy, setBusy] = useState(false);
  const [exportingPdf, setExportingPdf] = useState(false);
  const [activeSection, setActiveSection] = useState(BRIEF_FIELDS[0]?.[0] || 'overview');
  const [show3DBrief, setShow3DBrief] = useState(true);

  const replaceProjectRef = useRef(replaceProject);
  replaceProjectRef.current = replaceProject;
  const toastRef = useRef(toast);
  toastRef.current = toast;

  const saverRef = useRef(null);
  if (!saverRef.current) {
    saverRef.current = createSerializedBriefSaver({
      initialProject: project,
      saveRemote: (id, payload) => api.updateProjectRemote(id, payload),
      debounceMs: 650,
      onStateChange: ({ saveState, error, conflictError }) => {
        setSaveUi({ saveState, error, conflictError });
      },
      onProjectSynced: (nextProject) => {
        replaceProjectRef.current(nextProject);
      },
      onDraftReset: (nextDraft) => {
        setDraft(nextDraft);
      },
      onSaveSuccess: () => {
        toastRef.current('Project brief saved', { tone: 'success', duration: 2000 });
      },
      onSaveError: (e, { isConflict }) => {
        toastRef.current(isConflict ? 'Version conflict detected' : 'Failed to save brief to server', {
          description: e?.message || 'Could not save brief changes.',
          tone: 'error',
        });
      },
    });
  }

  useEffect(() => {
    saverRef.current?.syncExternalProject(project);
  }, [project]);

  useEffect(() => {
    const saver = saverRef.current;
    saver?.activate?.();
    return () => saver?.dispose({ flushPending: true });
  }, []);

  useEffect(() => {
    if (saveUi.saveState !== 'saving' && saveUi.saveState !== 'dirty') return undefined;
    const onBeforeUnload = (e) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [saveUi.saveState]);

  const generated = project.briefBase?.fields || buildBrief(project);
  const { saveState, error, conflictError } = saveUi;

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

  function handleFieldChange(k, v) {
    if (readOnly) return;
    const next = { ...draft, [k]: v };
    setDraft(next);
    saverRef.current.updateDraft(next, { autoSave: settings.autoSaveBrief !== false });
  }

  async function persistManual() {
    if (readOnly) return;
    await saverRef.current.flush({ silent: false });
  }

  async function reloadLatest() {
    setBusy(true);
    try {
      const fresh = await refreshProject(project.id);
      if (fresh) {
        saverRef.current.syncExternalProject(fresh, { forceReset: true });
        toast('Reloaded latest project brief', { tone: 'info' });
      }
    } catch (e) {
      setSaveUi((prev) => ({ ...prev, error: e?.message || 'Failed to reload latest project.' }));
      toast('Could not reload project', { description: e.message, tone: 'error' });
    } finally {
      setBusy(false);
    }
  }

  async function regenerate() {
    if (readOnly) return;
    if (!window.confirm('Regenerate from confirmed requirements? Your manual edits to this brief will be replaced.')) {
      return;
    }
    const currentProj = saverRef.current.getSnapshot().project || project;
    setBusy(true);
    setSaveUi((prev) => ({ ...prev, error: '', conflictError: false }));
    try {
      const { data } = await api.generateBrief({
        projectId: currentProj.id,
        project: currentProj,
        expectedVersion: currentProj.version,
      });
      if (data.project) {
        replaceProject(data.project);
        saverRef.current.syncExternalProject(data.project, { forceReset: true });
      }
      toast('Brief regenerated from confirmed requirements', { tone: 'success' });
    } catch (e) {
      const isConflict = e?.status === 409 || e?.code === 'VERSION_CONFLICT';
      setSaveUi((prev) => ({
        ...prev,
        saveState: 'error',
        error: e?.message || 'Could not regenerate brief.',
        conflictError: isConflict,
      }));
      toast(isConflict ? 'Version conflict detected' : 'Could not regenerate brief', {
        description: e.message,
        tone: 'error',
      });
    } finally {
      setBusy(false);
    }
  }

  function downloadMarkdown() {
    const md = `# ${draft.name}\n\nPrepared: ${formatDate(project.updatedAt)}${project.category ? ` · ${project.category}` : ''}\n\n` +
      BRIEF_FIELDS.map(([k, label]) => `## ${label}\n${draft[k] || TBC}`).join('\n\n') +
      `\n\n## Deliverables Checklist\n${buildChecklist(project)}\n`;
    const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${(draft.name || 'breifley-project').toLowerCase().replace(/[^a-z0-9]+/g, '-')}-brief.md`;
    a.click();
    URL.revokeObjectURL(url);
    toast('Downloaded Markdown brief (.md)', { tone: 'success' });
  }

  async function handleExportPdf() {
    if (exportingPdf) return;
    setExportingPdf(true);
    try {
      const briefOverrides = {};
      Object.keys(draft).forEach((k) => {
        if (k !== 'name' && draft[k] !== generated[k]) briefOverrides[k] = draft[k];
      });
      const snapshot = {
        ...project,
        name: draft.name.trim() || project.name,
        briefOverrides,
      };
      const { exportProjectPdf } = await import('../utils/pdfExport');
      const { filename, pageCount } = exportProjectPdf(snapshot);
      toast(`Exported ${filename}`, {
        description: `${pageCount} page(s) ready for client sharing.`,
        tone: 'success',
      });
    } catch (e) {
      toast('Failed to export PDF', {
        description: e?.message || 'Could not generate project PDF.',
        tone: 'error',
      });
    } finally {
      setExportingPdf(false);
    }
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
              <InfoTooltip
                label="About Project Brief"
                side="bottom"
                text="Review and refine the structured project agreement. Confirmed items stay separated from To be confirmed gaps."
              />
            </span>
          }
          title="Project Brief"
          subtitle={
            readOnly
              ? 'Built strictly from confirmed details. Unresolved items stay marked “To be confirmed”. Read-only view (Viewer role) — editors and owners can edit, regenerate, or save changes.'
              : 'Built strictly from confirmed details. Unresolved items stay marked “To be confirmed”. Click any section to edit directly — changes autosave automatically.'
          }
          actions={
            <>
              {!readOnly && (
                <button
                  type="button"
                  onClick={persistManual}
                  disabled={saveState === 'saved' || saveState === 'saving' || busy}
                  className="btn-primary btn-sm !py-2"
                >
                  <Save className="h-3.5 w-3.5" />
                  {saveState === 'saving' ? 'Saving…' : 'Save'}
                </button>
              )}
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
              <button
                type="button"
                onClick={handleExportPdf}
                disabled={exportingPdf}
                className="btn-secondary btn-sm !py-2"
              >
                {exportingPdf ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-[#FF5266]" />
                ) : (
                  <FileDown className="h-3.5 w-3.5 text-[#FF5266]" />
                )}
                {exportingPdf ? 'Exporting PDF…' : 'Export PDF'}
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
            {readOnly ? (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-[#F4B544]/35 bg-[#F4B544]/10 px-3 py-1 font-medium text-[#F4B544]">
                <Lock className="h-3 w-3 shrink-0" />
                Read-only view (Viewer role) — editing and regeneration are locked. Copy, .md, PDF export, and Print remain available.
              </span>
            ) : (
              <>
                <span className="inline-flex items-center gap-1.5 rounded-full border border-edge bg-surface px-3 py-1 font-medium">
                  {saveState === 'saving' ? (
                    <>
                      <Loader2 className="h-3 w-3 animate-spin text-[#F4B544]" />
                      <span className="text-[#F4B544]">Autosaving...</span>
                    </>
                  ) : saveState === 'error' ? (
                    <span className="text-[#FF5266]">Save failed</span>
                  ) : saveState === 'dirty' ? (
                    <span className="text-[#F4B544]">Unsaved edits</span>
                  ) : (
                    <>
                      <CheckCircle2 className="h-3 w-3 text-[#25D98A]" />
                      <span className="text-[#25D98A]">All changes saved</span>
                    </>
                  )}
                </span>
                <span className="inline-flex items-center gap-1">
                  <button type="button" onClick={regenerate} disabled={busy || saveState === 'saving'} className="btn-ghost btn-sm">
                    {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
                    Regenerate from scope
                  </button>
                  <InfoTooltip
                    label="About regenerating brief"
                    text="Rebuilds every brief section directly from current confirmed requirements and overwrites manual edits."
                  />
                </span>
              </>
            )}
          </div>
        </div>

        {project.source === 'mock' && <MockNotice reason={project.fallbackReason} what="brief source" />}
        {error && (
          <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#F21D36]/40 bg-[#F21D36]/10 px-4 py-3 text-xs text-[#FF5266]">
            <span>{error}</span>
            {conflictError && (
              <button
                type="button"
                className="btn-secondary btn-sm !py-1"
                disabled={busy}
                onClick={reloadLatest}
              >
                Reload latest
              </button>
            )}
          </div>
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
                readOnly={readOnly}
                className={cx(
                  'mt-2 w-full border-0 bg-transparent p-0 text-3xl font-bold tracking-[-0.03em] text-ink outline-none sm:text-4xl',
                  readOnly ? 'cursor-default focus:ring-0' : 'focus:text-ink'
                )}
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
                        {isModified && !readOnly && (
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
                      readOnly={readOnly}
                      value={val}
                      onFocus={() => setActiveSection(k)}
                      onChange={(e) => handleFieldChange(k, e.target.value)}
                      rows={bigAreas.has(k) ? 3 : Math.max(1, val.split('\n').length)}
                      className={cx(
                        'w-full resize-y rounded-xl border border-transparent px-3.5 py-2.5 text-[14px] leading-relaxed text-ink outline-none transition print:resize-none print:border-0 print:bg-transparent print:p-0',
                        readOnly
                          ? 'cursor-default resize-none bg-surface/40 focus:border-transparent focus:ring-0'
                          : 'bg-surface/60 hover:border-edge focus:border-[#F21D36] focus:bg-surface',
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
