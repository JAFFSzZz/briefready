import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { motion, useScroll, useSpring, useTransform } from 'framer-motion';
import {
  Activity,
  AlertCircle,
  AlertOctagon,
  AlertTriangle,
  ArrowRight,
  Box,
  Briefcase,
  Calendar,
  CheckCircle2,
  ChevronDown,
  Clock,
  Crosshair,
  DollarSign,
  FileSearch,
  FileText,
  HelpCircle,
  History as HistoryIcon,
  Info,
  Layers,
  Loader2,
  MessageSquare,
  MessageSquareText,
  Pencil,
  ShieldCheck,
  Trash2,
  Wand2,
} from 'lucide-react';
import CopyButton from '../components/CopyButton';
import InfoTooltip from '../components/ui/InfoTooltip';
import DeliverablesChecklist from '../components/DeliverablesChecklist';
import EmptyState from '../components/EmptyState';
import SegmentedBar from '../components/ui/SegmentedBar';
import SegmentedControl from '../components/ui/SegmentedControl';
import ToggleSwitch from '../components/ui/ToggleSwitch';
import { SourceBadge, StatusPill } from '../components/StatusBadge';
import ScopeWorkflowDiagram from '../components/workflow/ScopeWorkflowDiagram';
import { Scroll3DCard, ScrollProgressLaser } from '../components/motion/Scroll3D';
import { useAuth } from '../hooks/AuthContext';
import { useProjects } from '../hooks/ProjectsContext';
import { useToast } from '../hooks/ToastContext';
import * as api from '../services/api';
import { CATEGORIES, EXAMPLE_PRESETS } from '../data/samples';
import { buildSegments } from '../utils/highlight';
import {
  allHistory,
  canRunDashboardDemoFallback,
  computeReadiness,
  createProject,
  EVENT_LABELS,
  extractCriticalRisks,
  isProjectReadOnly,
  openQuestions,
  projectStats,
  projectStatus,
  redactPersonalData,
} from '../utils/project';
import { cx, formatDate, formatDateTime } from '../utils/helpers';

const CommandOrbScene = lazy(() => import('../components/three/CommandOrbScene'));
const Workspace3DStage = lazy(() => import('../components/three/Workspace3DStage'));

const TABS = [
  { id: 'brief', label: 'Structured Brief', icon: Layers },
  { id: 'questions', label: 'Client Questions', icon: HelpCircle },
  { id: 'checklist', label: 'Checklist', icon: CheckCircle2 },
  { id: 'history', label: 'History', icon: HistoryIcon },
];

export default function Dashboard() {
  const navigate = useNavigate();
  const { projects, projectsLoading, activeProject, settings, setActiveId, addProject, deleteProject } = useProjects();
  const { isDemo } = useAuth();
  const { toast } = useToast();
  const readOnly = isProjectReadOnly({ project: activeProject });
  const canCreateProject = !isDemo && !readOnly;

  const [draftText, setDraftText] = useState(activeProject?.messages?.[0]?.text || EXAMPLE_PRESETS[0].text);
  const [category, setCategory] = useState(activeProject?.category || 'E-commerce');
  const [redactPII, setRedactPII] = useState(settings.defaultRedactPII ?? true);
  const [editing, setEditing] = useState(false);
  const [exampleOpen, setExampleOpen] = useState(false);
  const [activeTab, setActiveTab] = useState('brief');
  const [analyzing, setAnalyzing] = useState(false);
  const [pipelineStep, setPipelineStep] = useState(7);
  const [error, setError] = useState('');
  const [selectedReqId, setSelectedReqId] = useState(null);
  const [selectedStage, setSelectedStage] = useState('extract');
  const [evidenceScanned, setEvidenceScanned] = useState(false);
  const [evidencePulse, setEvidencePulse] = useState(false);
  const [showFormula, setShowFormula] = useState(false);
  const [view3DSpatial, setView3DSpatial] = useState(false);

  const headerRef = useRef(null);
  const workflowRef = useRef(null);
  const pulseResetRef = useRef(null);
  const { scrollYProgress: headerScroll } = useScroll({
    target: headerRef,
    offset: ['start start', 'end start'],
  });
  const headerSmooth = useSpring(headerScroll, { stiffness: 120, damping: 28 });
  const sentinelRotateX = useTransform(headerSmooth, [0, 1], [0, 12]);
  const sentinelScale = useTransform(headerSmooth, [0, 1], [1, 0.94]);

  useEffect(() => {
    if (activeProject) {
      setDraftText(activeProject.messages?.[0]?.text || '');
      setCategory(activeProject.category || 'E-commerce');
      setEditing(false);
      setSelectedReqId(null);
      setEvidenceScanned(false);
    }
  }, [activeProject?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    return () => {
      if (pulseResetRef.current) clearTimeout(pulseResetRef.current);
    };
  }, []);

  const portfolioTotals = useMemo(() => {
    return projects.reduce(
      (acc, p) => {
        const s = projectStats(p);
        const r = computeReadiness(p);
        return {
          confirmed: acc.confirmed + s.confirmed,
          unclear: acc.unclear + s.unclear + s.deferred + s.conflict,
          missing: acc.missing + s.missing,
          readinessSum: acc.readinessSum + r.score,
        };
      },
      { confirmed: 0, unclear: 0, missing: 0, readinessSum: 0 }
    );
  }, [projects]);

  const stats = useMemo(
    () => (activeProject ? projectStats(activeProject) : { confirmed: 0, unclear: 0, missing: 0 }),
    [activeProject]
  );
  const activeTotal = Math.max(1, stats.confirmed + stats.unclear + stats.missing);

  const activeStatus = useMemo(() => (activeProject ? projectStatus(activeProject) : null), [activeProject]);
  const readiness = useMemo(() => computeReadiness(activeProject), [activeProject]);
  const criticalRisks = useMemo(() => extractCriticalRisks(activeProject), [activeProject]);
  const questions = useMemo(() => (activeProject ? openQuestions(activeProject) : []), [activeProject]);

  const openDecisionCount = stats.unclear + stats.missing + (stats.deferred || 0) + (stats.conflict || 0);
  const verifiedQuoteCount = useMemo(
    () => (activeProject?.requirements || []).reduce((sum, r) => sum + (r.evidence?.length || 0), 0),
    [activeProject]
  );
  const excludedCount = useMemo(
    () => (activeProject?.requirements || []).filter((r) => r.scope === 'excluded').length,
    [activeProject]
  );

  function handleSentinelScanComplete() {
    setView3DSpatial(false);
    setSelectedStage('verify');
    setEvidenceScanned(true);
    setEvidencePulse(true);
    if (pulseResetRef.current) clearTimeout(pulseResetRef.current);
    pulseResetRef.current = setTimeout(() => setEvidencePulse(false), 1800);
    workflowRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }

  function handleSentinelOpenEvidence() {
    if (activeProject) navigate(`/app/analysis/${activeProject.id}`);
  }

  const recentActivity = useMemo(() => {
    return projects
      .flatMap((p) => allHistory(p).slice(0, 3).map((h) => ({ ...h, projectName: p.name, projectId: p.id })))
      .sort((a, b) => (a.timestamp < b.timestamp ? 1 : -1))
      .slice(0, 6);
  }, [projects]);

  const confirmedReqs = useMemo(
    () => (activeProject?.requirements || []).filter((r) => r.status === 'confirmed' && r.scope !== 'excluded'),
    [activeProject]
  );
  const unclearReqs = useMemo(
    () => (activeProject?.requirements || []).filter((r) => ['unclear', 'deferred', 'conflict'].includes(r.status)),
    [activeProject]
  );
  const missingReqs = useMemo(
    () => (activeProject?.requirements || []).filter((r) => r.status === 'missing'),
    [activeProject]
  );

  const isDraftSynced = activeProject && draftText === activeProject.messages?.[0]?.text;
  const segments = useMemo(() => {
    if (!activeProject || !isDraftSynced) return [{ text: draftText }];
    return buildSegments(draftText, activeProject.requirements, 'msg_1');
  }, [activeProject, draftText, isDraftSynced]);

  async function runAnalysis(customText = draftText, customCategory = category, customName = null) {
    if (!canRunDashboardDemoFallback({ isDemo, project: activeProject })) return;
    const raw = customText.trim();
    if (!raw) {
      setError('Paste a client request first so BREIFLEY can analyze it.');
      return;
    }
    setError('');
    setEditing(false);
    setAnalyzing(true);
    setPipelineStep(0);

    const processedText = redactPII ? redactPersonalData(customText) : customText;
    if (redactPII && processedText !== customText) {
      setDraftText(processedText);
    }

    const start = performance.now();
    const timers = [1, 2, 3, 4, 5, 6].map((step, i) =>
      setTimeout(() => setPipelineStep(step), (i + 1) * 145)
    );

    try {
      const inferredName = customName || (customCategory ? `${customCategory} Project` : 'Client Scope Analysis');
      const { data, source, fallbackReason } = await api.analyzeRequest({
        text: processedText,
        name: inferredName,
        category: customCategory,
        messageId: 'msg_1',
        persist: true,
        analysisDuration: `${Math.max(1.2, (performance.now() - start) / 1000).toFixed(1)}s`,
      });
      const elapsed = ((performance.now() - start) / 1000).toFixed(1);
      if (data.project) {
        await addProject(data.project, { alreadyPersisted: true });
      } else {
        const proj = createProject({
          name: inferredName,
          category: customCategory,
          text: processedText,
          data,
          source,
          fallbackReason,
        });
        proj.analysisDuration = `${Math.max(1.2, Number(elapsed)).toFixed(1)}s`;
        await addProject(proj);
      }
      setPipelineStep(7);
      toast(`Analysis complete for "${inferredName}"`, {
        description: source === 'mock' ? 'Analyzed via local demonstration rules.' : 'Analyzed via live backend API.',
        tone: 'success',
      });
    } catch (e) {
      setError(e.message || 'Analysis failed. Please try again.');
      toast('Analysis failed', { description: e.message, tone: 'error' });
      setPipelineStep(7);
    } finally {
      timers.forEach(clearTimeout);
      setAnalyzing(false);
    }
  }

  function pickPreset(preset) {
    if (!canRunDashboardDemoFallback({ isDemo, project: activeProject })) return;
    setExampleOpen(false);
    setDraftText(preset.text);
    setCategory(preset.category);
    runAnalysis(preset.text, preset.category, preset.name);
  }

  if (!projects.length) {
    return (
      <div className="space-y-6">
        <div className="depth-surface grid items-center gap-6 rounded-2xl border border-edge p-6 lg:grid-cols-12">
          <div className="lg:col-span-8">
            <h1 className="text-2xl font-semibold tracking-[-0.025em] text-ink sm:text-3xl">
              Welcome{settings.displayName ? `, ${settings.displayName}` : ' to BREIFLEY'}
            </h1>
            <p className="mt-1.5 text-sm text-muted">
              Turn informal client messages into quote-verified scopes and buildable briefs.
            </p>
          </div>
          <div className="h-32 overflow-hidden rounded-xl border border-edge bg-[#09090B] lg:col-span-4">
            <Suspense fallback={null}>
              <CommandOrbScene active={analyzing} />
            </Suspense>
          </div>
        </div>

        {isDemo ? (
          <div className="card p-8 text-center">
            <p className="text-sm font-semibold text-ink">
              {projectsLoading ? 'Loading demo workspace…' : 'Demo project unavailable right now'}
            </p>
            <p className="mx-auto mt-2 max-w-md text-xs text-muted">
              {projectsLoading
                ? 'Fetching the preloaded UrbanCart demonstration workspace.'
                : 'Use Reset Demo Data above to restore UrbanCart, or create a free account to analyze custom client requests.'}
            </p>
          </div>
        ) : (
          <EmptyState
            icon={FileSearch}
            title="No project analyses yet"
            text="Paste a client's raw request to inspect confirmed facts, vague wording, and missing scope decisions—or load the e-commerce demonstration sample."
            actionLabel="Analyze a Request"
            to="/app/new"
            secondary={
              canRunDashboardDemoFallback({ isDemo, project: activeProject }) ? (
                <button
                  type="button"
                  disabled={analyzing}
                  onClick={() => pickPreset(EXAMPLE_PRESETS[0])}
                  className="btn-secondary"
                >
                  {analyzing ? <Loader2 className="h-4 w-4 animate-spin" /> : <Wand2 className="h-4 w-4 text-[#FF6678]" />}
                  Load E-commerce Demo
                </button>
              ) : null
            }
          />
        )}
      </div>
    );
  }

  const radius = 34;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference - (readiness.score / 100) * circumference;
  const ringStroke =
    readiness.riskTone === 'green'
      ? '#25D98A'
      : readiness.riskTone === 'amber'
        ? '#F4B544'
        : '#F21D36';

  return (
    <div className="space-y-6">
      <ScrollProgressLaser />

      {/* 1. Project Overview & Contextual Actions */}
      <section ref={headerRef} className="grid items-center gap-5 lg:grid-cols-12">
        <div className="space-y-3 lg:col-span-8">
          <div className="flex flex-wrap items-center gap-2">
            {activeStatus && <StatusPill tone={activeStatus.tone}>{activeStatus.label}</StatusPill>}
            {activeProject && (
              <Link to="/app/settings" title="Configure live backend API or local demo fallback">
                <SourceBadge source={activeProject.source} />
              </Link>
            )}
            {analyzing && (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-[#F21D36]/40 bg-[#F21D36]/12 px-2.5 py-0.5 text-[11px] font-medium text-[#FF6678]">
                <Loader2 className="h-3 w-3 animate-spin" />
                Running pipeline
              </span>
            )}
          </div>

          <div>
            <h1 className="text-2xl font-semibold tracking-[-0.03em] text-ink sm:text-[30px]">
              {activeProject?.name || (settings.displayName ? `Welcome back, ${settings.displayName}` : 'Scope Operations')}
            </h1>
            <p className="mt-1 max-w-2xl text-sm leading-relaxed text-muted">
              {openDecisionCount > 0 ? (
                <>
                  <strong className="font-semibold tabular-nums text-ink">
                    {openDecisionCount} decision{openDecisionCount === 1 ? '' : 's'}
                  </strong>{' '}
                  need your attention. Review the outstanding scope before generating the final brief.
                </>
              ) : (
                'All essential scope decisions are confirmed. Review and sign off the verified project brief.'
              )}
            </p>
          </div>

          {/* Single contextual primary CTA + focused secondary workspace actions (no duplicate New Analysis CTA) */}
          <div className="flex flex-wrap items-center gap-2 pt-0.5">
            {openDecisionCount > 0 && activeProject ? (
              <Link to={`/app/analysis/${activeProject.id}`} className="btn-primary btn-sm !px-4 !py-2">
                Review open decisions
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            ) : (
              <Link to="/app/briefs" className="btn-primary btn-sm !px-4 !py-2">
                Review Verified Brief
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            )}

            {openDecisionCount > 0 ? (
              <Link to="/app/briefs" className="btn-secondary btn-sm !py-2">
                <FileText className="h-3.5 w-3.5 text-muted" />
                View Brief
              </Link>
            ) : (
              activeProject && (
                <Link to={`/app/analysis/${activeProject.id}`} className="btn-secondary btn-sm !py-2">
                  <FileSearch className="h-3.5 w-3.5 text-muted" />
                  Analysis Workspace
                </Link>
              )
            )}

            <Link to="/app/scopeguard" className="btn-secondary btn-sm !py-2" title="Review confirmed, pending, and excluded requirements">
              <ShieldCheck className="h-3.5 w-3.5 text-muted" />
              ScopeGuard
            </Link>

            <Link to="/app/replies" className="btn-ghost btn-sm !py-2" title="Convert client feedback into proposed scope changes">
              <MessageSquare className="h-3.5 w-3.5" />
              Client Replies
              {stats.pendingProposals > 0 && (
                <span className="rounded-full bg-[#F4B544]/20 px-1.5 py-0.2 text-[11px] font-semibold tabular-nums text-[#F4B544]">
                  {stats.pendingProposals}
                </span>
              )}
            </Link>
          </div>
        </div>

        <div style={{ perspective: '900px' }} className="lg:col-span-4">
          <motion.div
            style={{ rotateX: sentinelRotateX, scale: sentinelScale, transformStyle: 'preserve-3d' }}
            className={cx(
              'relative h-36 overflow-hidden rounded-2xl border bg-[#09090B] transition-colors will-change-transform',
              selectedStage === 'verify' && evidenceScanned
                ? 'border-[#F21D36]/75 shadow-[0_0_24px_rgba(242,29,54,0.22)]'
                : 'border-edge hover:border-[#F21D36]/50'
            )}
          >
            <Suspense fallback={null}>
              <CommandOrbScene
                active={analyzing}
                evidenceActive={selectedStage === 'verify' && evidenceScanned}
                onScanComplete={handleSentinelScanComplete}
                onOpenEvidence={handleSentinelOpenEvidence}
              />
            </Suspense>
            <div className="pointer-events-none absolute bottom-2.5 left-3.5 right-3.5 z-10 flex items-center justify-between text-xs">
              <span className="inline-flex items-center gap-1.5 font-medium text-ink/90">
                <span>Scope Sentinel</span>
              </span>
              <span className="tabular-nums text-muted">
                {analyzing ? 'Scanning…' : `${verifiedQuoteCount} quotes · ${stats.confirmed}/${activeTotal} confirmed`}
              </span>
            </div>
          </motion.div>
        </div>
      </section>

      {/* 2. Unified Scope Distribution & Readiness Summary Ribbon */}
      <section className="grid divide-y divide-edge rounded-2xl border border-edge bg-surface/85 lg:grid-cols-12 lg:divide-x lg:divide-y-0">
        {/* Part A: Confirmed / Unclear / Missing unified composition */}
        <div className="p-4 sm:px-5 lg:col-span-5">
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-xs font-medium text-muted">Active scope distribution</span>
            <span className="text-xs font-semibold tabular-nums text-ink">{activeTotal} items</span>
          </div>
          <SegmentedBar
            heightClass="h-2.5"
            className="mt-2.5"
            segments={[
              { value: stats.confirmed, colorClass: 'bg-[#25D98A]', label: 'confirmed' },
              { value: stats.unclear, colorClass: 'bg-[#F4B544]', label: 'unclear' },
              { value: stats.missing, colorClass: 'bg-[#F21D36]', label: 'missing' },
            ]}
          />
          <div className="mt-2.5 grid grid-cols-3 gap-2 text-[11px] tabular-nums">
            <div className="flex items-center gap-1.5 text-[#25D98A]">
              <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-[#25D98A]" />
              <span className="font-semibold">{stats.confirmed}</span>
              <span className="text-muted">Confirmed</span>
            </div>
            <div className="flex items-center gap-1.5 text-[#F4B544]">
              <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-[#F4B544]" />
              <span className="font-semibold">{stats.unclear}</span>
              <span className="text-muted">Unclear</span>
            </div>
            <div className="flex items-center gap-1.5 text-[#FF6678]">
              <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-[#F21D36]" />
              <span className="font-semibold">{stats.missing}</span>
              <span className="text-muted">Missing</span>
            </div>
          </div>
        </div>

        {/* Part B: Scope Readiness with proper progress track, risk label, and documented formula */}
        <div className="p-4 sm:px-5 lg:col-span-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <span className="text-xs font-medium text-muted">Scope readiness</span>
              <InfoTooltip
                label="About scope readiness"
                text="Live score from confirmed deliverables vs unresolved gaps, vague terms, pending proposals, and conflicts for this active project."
              />
              <button
                type="button"
                onClick={() => setShowFormula((v) => !v)}
                aria-expanded={showFormula}
                className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] font-medium text-muted transition hover:bg-white/[0.06] hover:text-ink"
                title="View documented readiness formula"
              >
                <Info className="h-3 w-3" />
                Formula
              </button>
            </div>
            <span
              className={cx(
                'rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1 ring-inset',
                readiness.riskTone === 'green' && 'bg-[#25D98A]/12 text-[#25D98A] ring-[#25D98A]/30',
                readiness.riskTone === 'amber' && 'bg-[#F4B544]/12 text-[#F4B544] ring-[#F4B544]/30',
                readiness.riskTone === 'red' && 'bg-[#F21D36]/14 text-[#FF6678] ring-[#F21D36]/35'
              )}
            >
              {readiness.riskLabel}
            </span>
          </div>

          <div className="mt-2 flex items-baseline justify-between gap-2">
            <div className="flex items-baseline gap-1.5 tabular-nums">
              <span className="text-2xl font-semibold tracking-tight text-ink">{readiness.score}</span>
              <span className="text-xs text-muted">/ 100</span>
            </div>
            <span className="truncate text-[11px] text-muted">{readiness.summary}</span>
          </div>

          {/* Proper progress track with threshold ticks at 48 (Medium) and 78 (Low Risk) */}
          <div className="relative mt-2 h-2 w-full overflow-hidden rounded-full bg-panel ring-1 ring-inset ring-edge/80">
            <div
              className="h-full rounded-full transition-all duration-500"
              style={{ width: `${readiness.score}%`, backgroundColor: ringStroke }}
            />
            <span aria-hidden="true" className="absolute inset-y-0 left-[48%] w-px bg-canvas/70" />
            <span aria-hidden="true" className="absolute inset-y-0 left-[78%] w-px bg-canvas/70" />
          </div>

          {showFormula && (
            <div className="mt-2.5 rounded-lg border border-edge bg-panel/90 p-2.5 text-xs leading-relaxed text-muted">
              <p className="font-mono text-[11px] text-ink">
                score = clamp(5..98, coverageScore(20..95) − criticalPenalty(0..25) − conflictPenalty) = {readiness.score}/100
              </p>
              <p className="mt-1">
                Calculated by shared <code className="text-ink">computeReadiness()</code>: weights confirmed vs open/deferred/conflicting items and caps at 65 while pending proposals or 2+ critical gaps remain (48+ Medium Risk, 78+ Low Risk with zero open proposals/conflicts).
              </p>
            </div>
          )}
        </div>

        {/* Part C: Workspace Totals */}
        <div className="p-4 sm:px-5 lg:col-span-3">
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-xs font-medium text-muted">Workspace totals</span>
            <span className="text-xs text-muted">Active workspace</span>
          </div>
          <div className="mt-3 flex items-center justify-between gap-3 tabular-nums">
            <div>
              <p className="text-lg font-semibold leading-none text-ink">{projects.length}</p>
              <p className="mt-1 text-[11px] text-muted">Project{projects.length === 1 ? '' : 's'}</p>
            </div>
            <div className="h-7 w-px bg-edge" />
            <div>
              <p className="text-lg font-semibold leading-none text-[#25D98A]">{portfolioTotals.confirmed}</p>
              <p className="mt-1 text-[11px] text-muted">Confirmed</p>
            </div>
            <div className="h-7 w-px bg-edge" />
            <div>
              <p className="text-lg font-semibold leading-none text-[#F4B544]">
                {portfolioTotals.unclear + portfolioTotals.missing}
              </p>
              <p className="mt-1 text-[11px] text-muted">Open</p>
            </div>
          </div>
        </div>
      </section>

      {/* 3. Connected Interactive 7-Stage Scope Workflow / 3D Spatial Constellation Switcher */}
      <div ref={workflowRef} className="space-y-3 scroll-mt-20">
        <div className="flex flex-wrap items-center justify-between gap-2 px-0.5">
          <div className="flex items-center gap-2 text-xs text-muted">
            <span className="font-medium text-ink">Workspace view</span>
            <InfoTooltip
              label="About workspace view"
              text="Toggle between the 7-stage verification pipeline and interactive 3D constellation of project requirements."
            />
            <span>· Switch between the 7-stage execution pipeline and live 3D scope topology</span>
          </div>
          <SegmentedControl
            layoutId="dashboard-view-mode"
            value={view3DSpatial ? 'spatial' : 'pipeline'}
            onChange={(v) => setView3DSpatial(v === 'spatial')}
            options={[
              { value: 'pipeline', label: '7-Stage Pipeline' },
              { value: 'spatial', label: '3D Spatial Map', icon: Box },
            ]}
          />
        </div>

        {view3DSpatial && activeProject ? (
          <Suspense fallback={<div className="skeleton h-[320px] w-full !rounded-2xl" />}>
            <Workspace3DStage
              mode="constellation"
              heightClass="h-[310px] sm:h-[340px]"
              requirements={activeProject.requirements}
              selectedId={selectedReqId}
              onSelectNode={(req) => {
                setSelectedReqId(req.id);
                setActiveTab('brief');
                toast(`Focused "${req.name}"`, {
                  description: req.evidence?.[0]?.quote
                    ? `Source quote: “${req.evidence[0].quote}”`
                    : 'Missing decision — open Analysis Workspace to resolve.',
                  tone: 'info',
                  duration: 2400,
                });
              }}
              caption="Drag to orbit · Click any requirement node to highlight in brief"
            />
          </Suspense>
        ) : (
          <ScopeWorkflowDiagram
            project={activeProject}
            running={analyzing}
            activeStep={pipelineStep}
            selectedStage={selectedStage}
            onSelectStage={(id) => {
              setSelectedStage(id);
              if (id !== 'verify') setEvidenceScanned(false);
            }}
            evidencePulse={evidencePulse}
          />
        )}
      </div>

      {/* 4. Asymmetrical 12-Column Primary Workspace */}
      <div className="grid items-start gap-6 xl:grid-cols-12">
        <div className="space-y-6 xl:col-span-7">
          <section className="card p-5">
            <div className="mb-3.5 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <MessageSquareText className="h-4 w-4 text-[#F21D36]" />
                <h2 className="text-[15px] font-semibold tracking-tight text-ink">Original client request</h2>
                <InfoTooltip
                  label="About Analyze Brief"
                  text="Extract requirements and supporting evidence from the client's brief."
                />
              </div>

              {canCreateProject && (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setEditing((v) => !v)}
                    className="btn-secondary btn-sm !py-1"
                  >
                    <Pencil className="h-3 w-3" />
                    {editing ? 'Highlights' : 'Edit text'}
                  </button>

                  <div className="relative">
                    <button
                      type="button"
                      onClick={() => setExampleOpen((o) => !o)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[#F21D36]/35 bg-[#F21D36]/10 px-3 py-1 text-xs font-medium text-[#FF6678] transition hover:bg-[#F21D36]/20"
                    >
                      Example
                      <ChevronDown className="h-3.5 w-3.5" />
                    </button>
                    {exampleOpen && (
                      <>
                        <div className="fixed inset-0 z-20" onClick={() => setExampleOpen(false)} />
                        <div className="absolute right-0 z-30 mt-1.5 w-64 rounded-xl border border-edge bg-panel p-1.5 shadow-2xl">
                          {EXAMPLE_PRESETS.map((preset) => (
                            <button
                              key={preset.id}
                              type="button"
                              onClick={() => pickPreset(preset)}
                              className="w-full rounded-lg px-3 py-2 text-left transition hover:bg-[#F21D36]/10"
                            >
                              <p className="text-xs font-semibold text-ink">{preset.label}</p>
                              <p className="mt-0.5 line-clamp-1 text-[11px] text-muted">{preset.description}</p>
                            </button>
                          ))}
                        </div>
                      </>
                    )}
                  </div>
                </div>
              )}
            </div>

            {(editing || !isDraftSynced) && canCreateProject ? (
              <textarea
                value={draftText}
                onChange={(e) => {
                  setDraftText(e.target.value);
                  if (error) setError('');
                }}
                rows={4}
                placeholder="Paste the client's original email or chat message here..."
                className="input min-h-[118px] resize-y text-[15px] leading-relaxed"
              />
            ) : (
              <div
                onClick={() => {
                  if (canCreateProject) setEditing(true);
                }}
                title={canCreateProject ? 'Click a highlighted phrase to inspect, or empty space to edit' : 'Click a highlighted phrase to inspect evidence'}
                className={cx(
                  'surface-box min-h-[118px] p-4 transition hover:border-[#F21D36]/45',
                  canCreateProject && 'cursor-text'
                )}
              >
                <p className="whitespace-pre-wrap text-[15px] leading-8 text-ink">
                  <span className="text-muted">“</span>
                  {segments.map((seg, idx) =>
                    seg.reqId ? (
                      <button
                        key={idx}
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelectedReqId(seg.reqId);
                          setActiveTab('brief');
                        }}
                        className={cx(
                          'mx-0.5 inline rounded-md px-1.5 py-0.5 font-medium transition',
                          seg.status === 'confirmed'
                            ? 'border-b-2 border-solid border-[#25D98A] bg-[#25D98A]/16 text-ink hover:bg-[#25D98A]/26'
                            : 'bg-[#F4B544]/16 text-ink underline decoration-[#F4B544] decoration-dashed decoration-2 underline-offset-[5px] hover:bg-[#F4B544]/26',
                          selectedReqId === seg.reqId && 'ring-2 ring-[#F21D36]'
                        )}
                      >
                        {seg.text}
                      </button>
                    ) : (
                      <span key={idx}>{seg.text}</span>
                    )
                  )}
                  <span className="text-muted">”</span>
                </p>
              </div>
            )}

            {error && (
              <p role="alert" className="mt-2.5 flex items-center gap-1.5 rounded-xl border border-[#F21D36]/40 bg-[#F21D36]/10 px-3 py-2 text-xs font-medium text-[#FF6678]">
                <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                {error}
              </p>
            )}

            {canCreateProject && (
              <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-3">
                  <div className="relative flex items-center">
                    <Briefcase className="pointer-events-none absolute left-3 h-3.5 w-3.5 text-[#FF6678]" />
                    <select
                      aria-label="Project category"
                      value={category}
                      onChange={(e) => setCategory(e.target.value)}
                      className="input !w-auto !py-2 !pl-9 !pr-8 text-xs font-medium"
                    >
                      {CATEGORIES.map((c) => (
                        <option key={c} value={c}>{c}</option>
                      ))}
                    </select>
                  </div>

                  <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-muted">
                    <ShieldCheck className="h-4 w-4 text-[#FF6678]" />
                    <span>Redact PII</span>
                    <ToggleSwitch checked={redactPII} onChange={setRedactPII} />
                  </label>
                </div>

                <button
                  type="button"
                  onClick={() => runAnalysis()}
                  disabled={analyzing}
                  className="btn-primary !px-5 !py-2 text-xs font-semibold sm:text-sm"
                >
                  {analyzing ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Running Pipeline…
                    </>
                  ) : (
                    <>
                      Run Scope Analysis
                      <ArrowRight className="h-4 w-4" />
                    </>
                  )}
                </button>
              </div>
            )}
          </section>

          <section className="card overflow-hidden">
            <div className="flex items-center gap-1 overflow-x-auto border-b border-edge px-4 pt-3">
              {TABS.map(({ id, label, icon: Icon }) => {
                const isActive = activeTab === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setActiveTab(id)}
                    className={cx(
                      'inline-flex shrink-0 items-center gap-1.5 border-b-2 px-3 pb-3 pt-1 text-xs font-medium transition',
                      isActive ? 'border-[#F21D36] text-ink' : 'border-transparent text-muted hover:text-ink'
                    )}
                  >
                    <Icon className={cx('h-3.5 w-3.5', isActive && 'text-[#FF6678]')} />
                    <span>{label}</span>
                    {id === 'questions' && questions.length > 0 && (
                      <span className="rounded-full bg-[#F21D36]/15 px-1.5 text-[10px] font-semibold tabular-nums text-[#FF6678]">
                        {questions.length}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            <div className="p-5">
              {activeTab === 'brief' && (
                <div className="grid gap-5 md:grid-cols-12">
                  <div className="space-y-5 md:col-span-7">
                    <div>
                      <div className="mb-2.5 flex items-center justify-between">
                        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#25D98A]">
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          Confirmed Facts
                        </span>
                        <span className="text-[11px] tabular-nums text-muted">{confirmedReqs.length} items</span>
                      </div>
                      <ul className="space-y-1.5 border-l-2 border-[#25D98A]/50 pl-3.5 text-xs leading-relaxed text-ink/90">
                        {confirmedReqs.map((r) => (
                          <li
                            key={r.id}
                            className={cx(
                              'rounded-md px-1.5 py-0.5 transition',
                              selectedReqId === r.id && 'bg-[#25D98A]/18 ring-1 ring-[#25D98A]/50'
                            )}
                          >
                            <strong className="font-semibold text-ink">{r.name}:</strong>{' '}
                            {r.value && r.value.toLowerCase() !== r.name.toLowerCase()
                              ? r.value
                              : 'Confirmed in request'}
                          </li>
                        ))}
                      </ul>
                    </div>

                    <div className="border-t border-edge pt-4">
                      <div className="mb-2.5 flex items-center justify-between">
                        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#F4B544]">
                          <HelpCircle className="h-3.5 w-3.5" />
                          Unclear & Ambiguous Terms
                        </span>
                        <span className="text-[11px] tabular-nums text-muted">{unclearReqs.length} items</span>
                      </div>
                      <ul className="space-y-1.5 border-l-2 border-dashed border-[#F4B544]/60 pl-3.5 text-xs leading-relaxed text-ink/90">
                        {unclearReqs.map((r) => (
                          <li
                            key={r.id}
                            className={cx(
                              'rounded-md px-1.5 py-0.5 transition',
                              selectedReqId === r.id && 'bg-[#F4B544]/18 ring-1 ring-[#F4B544]/50'
                            )}
                          >
                            <strong className="font-semibold text-ink">{r.name}:</strong>{' '}
                            {r.value ? `“${r.value}”` : 'Needs clarification'}
                            {r.key === 'vague:fast' && ' (no target date)'}
                            {r.key === 'vague:modern' && ' (no visual reference)'}
                            {r.key === 'vague:affordable' && ' (no numeric range)'}
                          </li>
                        ))}
                      </ul>
                    </div>
                  </div>

                  <div className="rounded-xl border border-[#F21D36]/25 bg-[#F21D36]/[0.05] p-4 md:col-span-5">
                    <div className="mb-3 flex items-center justify-between">
                      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#FF6678]">
                        <AlertOctagon className="h-3.5 w-3.5" />
                        Missing Decisions
                      </span>
                      <span className="text-[11px] tabular-nums text-[#FF6678]">{missingReqs.length}</span>
                    </div>
                    <ul className="space-y-2 text-xs text-ink/90">
                      {missingReqs.map((r) => (
                        <li key={r.id} className="flex items-center justify-between gap-2">
                          <span className={cx(r.priority === 'high' && 'font-semibold text-ink')}>{r.name}</span>
                          {r.priority === 'high' && (
                            <span className="rounded bg-[#F21D36]/18 px-1.5 py-0.5 text-[10px] font-medium text-[#FF6678]">
                              Critical
                            </span>
                          )}
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>
              )}

              {activeTab === 'questions' && (
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs text-muted">Prioritized by schedule and scope risk.</p>
                    {questions.length > 0 && (
                      <CopyButton
                        text={() => questions.map((q, i) => `${i + 1}. ${q.text}`).join('\n')}
                        label="Copy all"
                        toastTitle="Copied all client questions"
                        className="btn-secondary btn-sm"
                      />
                    )}
                  </div>
                  <ol className="divide-y divide-edge rounded-xl border border-edge bg-surface">
                    {questions.slice(0, 6).map((q, idx) => (
                      <li key={q.id} className="flex items-start gap-3 p-3">
                        <span className="grid h-5 w-5 shrink-0 place-items-center rounded-full bg-[#F21D36]/15 text-[11px] font-semibold tabular-nums text-[#FF6678]">
                          {idx + 1}
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className="text-xs font-medium text-ink">{q.text}</p>
                          <p className="mt-0.5 text-[11px] capitalize text-muted">
                            {q.priority} priority · {q.name}
                          </p>
                        </div>
                        <CopyButton text={q.text} label="Copy" className="btn-ghost btn-sm" />
                      </li>
                    ))}
                  </ol>
                </div>
              )}

              {activeTab === 'checklist' && (
                <DeliverablesChecklist project={activeProject} compact />
              )}

              {activeTab === 'history' && (
                <div className="divide-y divide-edge rounded-xl border border-edge bg-surface">
                  {projects.slice(0, 6).map((p) => {
                    const st = projectStatus(p);
                    const isCurrent = p.id === activeProject?.id;
                    return (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => {
                          setActiveId(p.id);
                          setActiveTab('brief');
                        }}
                        className={cx(
                          'flex w-full items-center justify-between gap-3 p-3 text-left transition hover:bg-[#F21D36]/10',
                          isCurrent && 'bg-[#F21D36]/12'
                        )}
                      >
                        <div className="min-w-0">
                          <p className="truncate text-xs font-semibold text-ink">{p.name}</p>
                          <p className="text-[11px] text-muted">
                            {p.category || 'General'} · {formatDate(p.createdAt)}
                          </p>
                        </div>
                        <StatusPill tone={st.tone}>{st.label}</StatusPill>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </section>
        </div>

        <Scroll3DCard tilt={6} offsetY={20} className="xl:col-span-5">
          <aside className="card flex flex-col divide-y divide-edge">
            <div className="p-5">
              <div className="mb-4 flex items-center justify-between gap-2">
                <h2 className="text-[15px] font-semibold text-ink">Risk & Readiness Inspector</h2>
                <span className="inline-flex items-center gap-1 text-[11px] tabular-nums text-muted">
                  <Clock className="h-3 w-3 text-[#FF6678]" />
                  {analyzing
                    ? 'Running…'
                    : `${activeProject?.source === 'mock' ? 'Demo rules' : 'Live API'} · ${activeProject?.analysisDuration || '3.8s'}`}
                </span>
              </div>

              {analyzing ? (
                <div className="flex items-center gap-4">
                  <div className="skeleton h-20 w-20 shrink-0 !rounded-full" />
                  <div className="flex-1 space-y-2">
                    <div className="skeleton h-4 w-28" />
                    <div className="skeleton h-3 w-44" />
                  </div>
                </div>
              ) : (
                <div className="flex items-center gap-4">
                  <div className="relative h-20 w-20 shrink-0">
                    <svg className="h-full w-full -rotate-90" viewBox="0 0 84 84">
                      <circle cx="42" cy="42" r={radius} fill="none" stroke="currentColor" strokeWidth="7" className="text-edge" />
                      <circle
                        cx="42"
                        cy="42"
                        r={radius}
                        fill="none"
                        stroke={ringStroke}
                        strokeWidth="7"
                        strokeLinecap="round"
                        strokeDasharray={circumference}
                        strokeDashoffset={dashOffset}
                        className="transition-all duration-700"
                      />
                    </svg>
                    <div className="absolute inset-0 flex items-center justify-center tabular-nums">
                      <span className="text-xl font-semibold text-ink">{readiness.score}</span>
                    </div>
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-semibold text-ink">Readiness Score</span>
                      <span
                        className={cx(
                          'rounded-md px-2 py-0.5 text-[10px] font-semibold ring-1 ring-inset',
                          readiness.riskTone === 'green' && 'bg-[#25D98A]/12 text-[#25D98A] ring-[#25D98A]/30',
                          readiness.riskTone === 'amber' && 'bg-[#F4B544]/12 text-[#F4B544] ring-[#F4B544]/30',
                          readiness.riskTone === 'red' && 'bg-[#F21D36]/15 text-[#FF6678] ring-[#F21D36]/35'
                        )}
                      >
                        {readiness.riskLabel}
                      </span>
                    </div>
                    <p className="mt-1 text-xs leading-relaxed text-muted">{readiness.summary}</p>
                  </div>
                </div>
              )}
            </div>

            <div className="p-5">
              <h3 className="mb-3 flex items-center gap-2 text-xs font-semibold text-muted">
                <AlertTriangle className="h-3.5 w-3.5 text-[#F4B544]" />
                Critical scope risks
              </h3>
              {criticalRisks.length ? (
                <div className="space-y-2.5">
                  {criticalRisks.map((risk) => (
                    <div
                      key={risk.id}
                      className="flex items-center justify-between gap-3 rounded-xl border border-edge bg-surface px-3 py-2.5"
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        <span className="grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-[#F21D36]/12 text-[#FF6678]">
                          {risk.type === 'budget' ? (
                            <DollarSign className="h-3.5 w-3.5" />
                          ) : risk.type === 'timeline' ? (
                            <Calendar className="h-3.5 w-3.5" />
                          ) : (
                            <AlertCircle className="h-3.5 w-3.5" />
                          )}
                        </span>
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-ink">{risk.label}</p>
                          <p className="truncate text-[11px] text-muted">{risk.detail}</p>
                        </div>
                      </div>
                      <span className="shrink-0 rounded-md border border-[#F4B544]/30 bg-[#F4B544]/10 px-2 py-0.5 text-[10px] font-medium text-[#F4B544]">
                        {risk.badge}
                      </span>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-[#25D98A]">No critical budget or timeline risks detected.</p>
              )}
            </div>

            <div className="p-5">
              <h3 className="mb-3 flex items-center gap-2 text-xs font-semibold text-muted">
                <Crosshair className="h-3.5 w-3.5 text-[#FF6678]" />
                Evidence & next actions
              </h3>
              <ul className="space-y-2.5 text-xs">
                <li className="flex items-center justify-between gap-2">
                  <span className="text-muted">
                    <strong className="font-medium text-ink">Source quote anchors</strong> verified against msg_1
                  </span>
                  <span className="shrink-0 font-semibold tabular-nums text-[#25D98A]">{verifiedQuoteCount}</span>
                </li>
                <li className="flex items-center justify-between gap-2">
                  <span className="text-muted">
                    <strong className="font-medium text-ink">Client questions</strong> waiting for answers
                  </span>
                  <span className="shrink-0 font-semibold tabular-nums text-[#F4B544]">{questions.length}</span>
                </li>
                <li className="flex items-center justify-between gap-2">
                  <span className="text-muted">
                    <strong className="font-medium text-ink">ScopeGuard</strong> explicit exclusions
                  </span>
                  <span className="shrink-0 font-semibold tabular-nums text-ink">{excludedCount}</span>
                </li>
                <li className="flex items-center justify-between gap-2">
                  <span className="text-muted">
                    <strong className="font-medium text-ink">Pending reply diffs</strong> to review
                  </span>
                  <span className="shrink-0 font-semibold tabular-nums text-ink">{stats.pendingProposals || 0}</span>
                </li>
              </ul>

              <div className="mt-5 grid gap-2 sm:grid-cols-2">
                <button
                  type="button"
                  onClick={() => activeProject && navigate(`/app/analysis/${activeProject.id}`)}
                  className="btn-primary btn-sm !py-2.5 text-xs font-semibold"
                >
                  <FileSearch className="h-3.5 w-3.5" />
                  {openDecisionCount > 0 ? 'Resolve Open Scope' : 'Inspect Evidence'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (activeProject) setActiveId(activeProject.id);
                    navigate('/app/briefs');
                  }}
                  className="btn-secondary btn-sm !py-2.5 text-xs font-medium"
                >
                  <FileText className="h-3.5 w-3.5 text-[#FF6678]" />
                  Open Project Brief
                </button>
              </div>
            </div>
          </aside>
        </Scroll3DCard>
      </div>

      {/* 5. Linear/Vercel Compact Project Directory Table + Open Activity Timeline */}
      <div className="grid items-start gap-8 border-t border-edge pt-6 lg:grid-cols-12">
        <section className="lg:col-span-8">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-ink">Projects Directory</h2>
            <Link to="/app/history" className="text-xs font-medium text-[#FF6678] hover:underline">
              All history ({projects.length})
            </Link>
          </div>
          <div className="overflow-x-auto rounded-2xl border border-edge bg-surface/80">
            <table className="w-full min-w-[540px] text-left text-xs">
              <thead>
                <tr className="border-b border-edge text-[11px] font-medium text-muted">
                  <th className="px-4 py-2.5">Project</th>
                  <th className="px-3 py-2.5">Status</th>
                  <th className="px-3 py-2.5">Readiness</th>
                  <th className="px-3 py-2.5">Updated</th>
                  <th className="px-4 py-2.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-edge">
                {projects.slice(0, 6).map((p) => {
                  const st = projectStatus(p);
                  const r = computeReadiness(p);
                  const isCurrent = p.id === activeProject?.id;
                  return (
                    <tr
                      key={p.id}
                      className={cx('transition hover:bg-white/[0.025]', isCurrent && 'bg-[#F21D36]/[0.04]')}
                    >
                      <td className="px-4 py-3">
                        <button
                          type="button"
                          onClick={() => setActiveId(p.id)}
                          className="font-semibold text-ink transition hover:text-[#FF6678]"
                        >
                          {p.name}
                        </button>
                        <p className="text-[11px] text-muted">{p.category || 'General'}</p>
                      </td>
                      <td className="px-3 py-3">
                        <StatusPill tone={st.tone}>{st.label}</StatusPill>
                      </td>
                      <td className="px-3 py-3 tabular-nums">
                        <div className="flex items-center gap-2">
                          <div className="h-1.5 w-16 overflow-hidden rounded-full bg-panel">
                            <div
                              className="h-full rounded-full bg-gradient-to-r from-[#F21D36] to-[#25D98A]"
                              style={{ width: `${r.score}%` }}
                            />
                          </div>
                          <span className="font-medium text-ink">{r.score}%</span>
                        </div>
                      </td>
                      <td className="px-3 py-3 text-muted">{formatDate(p.updatedAt || p.createdAt)}</td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-1">
                          <Link to={`/app/analysis/${p.id}`} className="btn-secondary btn-sm !py-1">
                            Inspect
                          </Link>
                          {!isDemo && p.currentUserRole !== 'viewer' && (
                            <button
                              type="button"
                              className="btn-ghost btn-sm !px-1.5 hover:!text-[#F21D36]"
                              aria-label={`Delete ${p.name}`}
                              onClick={async () => {
                                if (window.confirm(`Delete "${p.name}"? This cannot be undone.`)) {
                                  try {
                                    await deleteProject(p.id);
                                    toast(`Deleted "${p.name}"`, { tone: 'info' });
                                  } catch (e) {
                                    toast('Could not delete project', { description: e.message, tone: 'error' });
                                  }
                                }
                              }}
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>

        <section className="lg:col-span-4">
          <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold text-ink">
            <Activity className="h-4 w-4 text-[#F21D36]" />
            Activity Timeline
          </h2>
          {recentActivity.length ? (
            <ol className="space-y-3.5 border-l border-edge pl-4">
              {recentActivity.map((item, idx) => (
                <li key={`${item.projectId}-${idx}`} className="relative text-xs">
                  <span className="absolute -left-[21px] top-1.5 h-2 w-2 rounded-full bg-[#F21D36] ring-4 ring-canvas" />
                  <p className="font-medium text-ink">
                    {EVENT_LABELS[item.event] || item.event}{' '}
                    <span className="text-muted">· {item.reqName}</span>
                  </p>
                  <p className="mt-0.5 text-[11px] text-muted">
                    {item.projectName} · {formatDateTime(item.timestamp)}
                  </p>
                </li>
              ))}
            </ol>
          ) : (
            <p className="text-xs text-muted">Activity will appear here as requirements are extracted and updated.</p>
          )}
        </section>
      </div>
    </div>
  );
}
