import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import Lenis from 'lenis';
import {
  AlertCircle,
  ArrowRight,
  ArrowUpRight,
  CheckCircle2,
  Crosshair,
  FileText,
  Layers,
  Loader2,
  Lock,
  MessageSquareText,
  Play,
  Radar,
  ShieldCheck,
  UserCheck,
} from 'lucide-react';
import Logo from '../components/Logo';
import InfoTooltip from '../components/ui/InfoTooltip';
import ScopeWorkflowDiagram from '../components/workflow/ScopeWorkflowDiagram';
import { Scroll3DUnfold, ScrollProgressLaser } from '../components/motion/Scroll3D';
import { prefersReducedMotion } from '../components/three/WebGLErrorBoundary';
import { useAuth } from '../hooks/AuthContext';
import { DEFAULT_ECOMMERCE_REQUEST } from '../data/samples';
import { mockAnalyze } from '../services/mockEngine';
import { computeReadiness, createProject, projectStats } from '../utils/project';
import { cx } from '../utils/helpers';

const Landing3DWorld = lazy(() => import('../components/three/Landing3DWorld'));

const HERO_ANNOTATIONS = {
  ecommerce: {
    phrase: 'e-commerce website',
    code: 'REQ-01 · chars 16–34',
    status: 'Confirmed',
    tone: 'text-[#25D98A] bg-[#25D98A]/12 ring-[#25D98A]/35',
    note: 'Core deliverable explicitly requested verbatim. Locked into Confirmed Scope.',
  },
  quickly: {
    phrase: 'quickly',
    code: 'RSK-01 · chars 35–42',
    status: 'Unclear · Schedule risk',
    tone: 'text-[#F4B544] bg-[#F4B544]/12 ring-[#F4B544]/35',
    note: 'Subjective timeline wording with no target date. Generates a prioritized deadline question.',
  },
  reasonable: {
    phrase: 'reasonable',
    code: 'RSK-02 · chars 126–136',
    status: 'Unclear · Budget risk',
    tone: 'text-[#F4B544] bg-[#F4B544]/12 ring-[#F4B544]/35',
    note: 'No numeric budget range specified. Flagged as a critical scope risk before pricing.',
  },
  logo: {
    phrase: 'We already have a logo.',
    code: 'REQ-05 · chars 139–162',
    status: 'Confirmed asset',
    tone: 'text-[#25D98A] bg-[#25D98A]/12 ring-[#25D98A]/35',
    note: 'Client-supplied brand asset confirmed verbatim and logged under Responsibilities.',
  },
};

const STORY_SCENES = [
  {
    id: 'scene-request',
    num: '02',
    label: 'Client Request',
    stageCaption: 'Reading verbatim client message',
    accent: 'text-ink',
    dot: 'bg-white',
    icon: MessageSquareText,
    heading: 'The original client message enters untouched.',
    body: 'Paste raw emails, chat threads, or call notes. BREIFLEY preserves every sentence verbatim as an immutable source document and optionally redacts emails or phone numbers before analysis.',
    evidence: 'msg_1 · “Build a modern e-commerce website quickly.. We already have a logo.”',
  },
  {
    id: 'scene-intelligence',
    num: '03',
    label: 'Intelligence',
    stageCaption: 'Seven-stage workflow active',
    accent: 'text-[#FF6678]',
    dot: 'bg-[#F21D36]',
    icon: Layers,
    heading: 'Seven connected stages audit the entire scope.',
    body: 'Request, Extract, Assumptions, Gap Audit, Evidence, Brief, and ScopeGuard operate as one observable pipeline—so you can inspect inputs, outputs, and quote offsets at every step.',
    evidence: '7 stages connected · Request → Extract → Assumptions → Gap Audit → Evidence → Brief → ScopeGuard',
  },
  {
    id: 'scene-verification',
    num: '04',
    label: 'Verification',
    stageCaption: 'Separating Confirmed, Unclear & Missing',
    accent: 'text-[#25D98A]',
    dot: 'bg-[#25D98A]',
    icon: Crosshair,
    heading: 'Confirmed, Unclear, and Missing separate cleanly.',
    body: 'Explicit commitments lock into emerald Confirmed scope, subjective phrases like “quickly” and “reasonable” isolate into amber Unclear warnings, and omitted decisions surface as crimson Missing gaps.',
    evidence: '5 Confirmed · 3 Unclear · 7 Missing — every extracted quote linked by exact character offsets',
  },
  {
    id: 'scene-scopeguard',
    num: '05',
    label: 'ScopeGuard',
    stageCaption: 'Locking ScopeGuard protective boundary',
    accent: 'text-[#FF6678]',
    dot: 'bg-[#F21D36]',
    icon: ShieldCheck,
    heading: 'A clear protective boundary around agreed work.',
    body: 'ScopeGuard separates included commitments, pending questions, and explicit client exclusions—never rejecting unmentioned work by assumption and protecting your build from silent scope creep.',
    evidence: 'Included commitments locked · Unmentioned items stay pending · Exclusions require client proof',
  },
  {
    id: 'scene-brief',
    num: '06',
    label: 'Verified Brief',
    stageCaption: 'Assembling verified project brief',
    accent: 'text-[#25D98A]',
    dot: 'bg-[#25D98A]',
    icon: CheckCircle2,
    heading: 'A buildable project brief assembles from verified facts.',
    body: 'Generate an editable, print-ready project brief where confirmed scope is clearly stated and unresolved decisions stay explicitly marked “To be confirmed” until your client replies.',
    evidence: 'Readiness 63/100 (Medium Risk · Demo) · Editable Brief + Deliverables Checklist + Reply Diffs',
  },
];

const NAV_SECTIONS = [
  { id: 'scene-beginning', num: '01', label: 'Beginning' },
  { id: 'scene-request', num: '02', label: 'Client Request' },
  { id: 'scene-intelligence', num: '03', label: 'Intelligence' },
  { id: 'scene-verification', num: '04', label: 'Verification' },
  { id: 'scene-scopeguard', num: '05', label: 'ScopeGuard' },
  { id: 'scene-brief', num: '06', label: 'Verified Brief' },
  { id: 'workflow', num: '', label: 'Workflow' },
  { id: 'preview', num: '', label: 'Inspector' },
];

const STAGE_CAPTIONS = {
  'scene-beginning': { num: '01', text: 'Scope Sentinel ready · Tracking cursor' },
  'scene-request': { num: '02', text: 'Reading verbatim client message' },
  'scene-intelligence': { num: '03', text: 'Seven-stage workflow active' },
  'scene-verification': { num: '04', text: 'Separating Confirmed, Unclear & Missing' },
  'scene-scopeguard': { num: '05', text: 'Locking ScopeGuard protective boundary' },
  'scene-brief': { num: '06', text: 'Verified project brief assembled' },
};

export default function Landing() {
  const navigate = useNavigate();
  const { user, enterDemo } = useAuth();
  const [activeKey, setActiveKey] = useState('quickly');
  const [activeSectionId, setActiveSectionId] = useState('scene-beginning');
  const [storyPct, setStoryPct] = useState(0);
  const [demoLoading, setDemoLoading] = useState(false);
  const [demoError, setDemoError] = useState('');
  const current = HERO_ANNOTATIONS[activeKey];

  async function handleTryDemo() {
    if (demoLoading) return;
    setDemoError('');
    setDemoLoading(true);
    try {
      const res = await enterDemo();
      const dest = res?.demoProjectId ? `/app/analysis/${res.demoProjectId}` : '/app';
      navigate(dest);
    } catch (err) {
      setDemoError(err?.message || 'Unable to launch demo workspace right now. Please try again.');
    } finally {
      setDemoLoading(false);
    }
  }

  const storyRef = useRef(null);
  const scrollRef = useRef({ progress: 0, smooth: 0 });

  const demoProject = useMemo(() => {
    const data = mockAnalyze({ text: DEFAULT_ECOMMERCE_REQUEST, messageId: 'msg_1' });
    const proj = createProject({
      name: 'Modern E-commerce Website',
      category: 'E-commerce',
      text: DEFAULT_ECOMMERCE_REQUEST,
      data,
      source: 'mock',
    });
    proj.analysisDuration = '3.8s';
    return proj;
  }, []);

  const demoStats = useMemo(() => projectStats(demoProject), [demoProject]);
  const demoReadiness = useMemo(() => computeReadiness(demoProject), [demoProject]);
  const storyScenes = useMemo(
    () =>
      STORY_SCENES.map((sc) => {
        if (sc.id === 'scene-verification') {
          return {
            ...sc,
            evidence: `${demoStats.confirmed} Confirmed · ${demoStats.unclear} Unclear · ${demoStats.missing} Missing — every extracted quote linked by exact character offsets`,
          };
        }
        if (sc.id === 'scene-brief') {
          return {
            ...sc,
            evidence: `Readiness ${demoReadiness.score}/100 (${demoReadiness.riskLabel} · Initial sample) · Editable Brief + Deliverables Checklist + Reply Diffs`,
          };
        }
        return sc;
      }),
    [demoStats, demoReadiness]
  );

  useEffect(() => {
    const updateProgress = () => {
      const storyEl = storyRef.current;
      if (storyEl) {
        const rect = storyEl.getBoundingClientRect();
        const total = Math.max(1, storyEl.offsetHeight - window.innerHeight);
        const p = Math.max(0, Math.min(1, -rect.top / total));
        scrollRef.current.progress = p;
        setStoryPct(Math.round(p * 100));
      }

      const anchorY = window.innerHeight * 0.38;
      let currentId = NAV_SECTIONS[0].id;
      for (const sec of NAV_SECTIONS) {
        const el = document.getElementById(sec.id);
        if (!el) continue;
        if (el.getBoundingClientRect().top <= anchorY) {
          currentId = sec.id;
        }
      }
      setActiveSectionId(currentId);
    };

    updateProgress();

    if (prefersReducedMotion()) {
      window.addEventListener('scroll', updateProgress, { passive: true });
      window.addEventListener('resize', updateProgress, { passive: true });
      return () => {
        window.removeEventListener('scroll', updateProgress);
        window.removeEventListener('resize', updateProgress);
      };
    }

    const lenis = new Lenis({
      duration: 1.1,
      easing: (t) => Math.min(1, 1.001 - Math.pow(2, -10 * t)),
      smoothWheel: true,
    });

    lenis.on('scroll', updateProgress);

    let rafId = 0;
    function raf(time) {
      lenis.raf(time);
      rafId = requestAnimationFrame(raf);
    }
    rafId = requestAnimationFrame(raf);

    window.addEventListener('resize', updateProgress, { passive: true });
    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', updateProgress);
      lenis.destroy();
    };
  }, []);

  function triggerSentinelScan() {
    window.dispatchEvent(new CustomEvent('briefready-sentinel-scan'));
  }

  const stageMeta = STAGE_CAPTIONS[activeSectionId] || STAGE_CAPTIONS['scene-brief'];

  return (
    <div className="relative min-h-screen bg-canvas text-ink">
      <ScrollProgressLaser />

      {/* Primary Sticky Header + Compact Sticky Section Navigator */}
      <header className="sticky top-0 z-30 border-b border-edge/70 bg-canvas/85 backdrop-blur-xl">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3 sm:px-6">
          <Logo />
          <div className="flex items-center gap-2">
            {user ? (
              <Link
                to="/app"
                className="hidden items-center gap-2 rounded-full border border-edge bg-surface px-2.5 py-1 text-xs font-medium text-ink transition hover:border-[#F21D36]/45 sm:inline-flex"
              >
                <span className="grid h-5 w-5 place-items-center rounded-full bg-[#F21D36]/18 text-[10px] font-semibold text-[#FF6678]">
                  {user.initials}
                </span>
                <span className="max-w-[120px] truncate">{user.name}</span>
              </Link>
            ) : (
              <>
                <button
                  type="button"
                  onClick={handleTryDemo}
                  disabled={demoLoading}
                  className="btn-secondary btn-sm !py-2 text-xs font-semibold"
                >
                  {demoLoading ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin text-[#FF6678]" />
                  ) : (
                    <Play className="h-3.5 w-3.5 text-[#FF6678]" />
                  )}
                  Try Demo
                </button>
                <Link to="/login" className="btn-ghost text-xs">
                  Sign in
                </Link>
                <Link to="/register" className="btn-secondary btn-sm hidden !py-2 text-xs sm:inline-flex">
                  Register
                </Link>
              </>
            )}
            <Link to="/app" className="btn-primary btn-sm !px-4 !py-2">
              Open Workspace
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </div>

        <nav
          aria-label="Story chapters and sections"
          className="relative border-t border-edge/60 bg-surface/75 backdrop-blur-md"
        >
          <div className="mx-auto flex max-w-6xl items-center gap-1 overflow-x-auto px-4 py-1.5 sm:px-6">
            {NAV_SECTIONS.map((s) => {
              const active = s.id === activeSectionId;
              return (
                <a
                  key={s.id}
                  href={`#${s.id}`}
                  className={cx(
                    'inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium transition-colors',
                    active
                      ? 'bg-[#F21D36] text-white shadow-[0_0_14px_rgba(242,29,54,0.4)]'
                      : 'text-muted hover:bg-white/[0.06] hover:text-ink'
                  )}
                >
                  {s.num && (
                    <span className={cx('tabular-nums text-[10px]', active ? 'text-white/85' : 'text-muted/80')}>
                      {s.num}
                    </span>
                  )}
                  <span>{s.label}</span>
                </a>
              );
            })}
          </div>
          <div aria-hidden="true" className="h-[1.5px] w-full bg-edge/50">
            <div
              className="h-full bg-gradient-to-r from-[#F21D36] to-[#FF6678] transition-all duration-150"
              style={{ width: `${storyPct}%` }}
            />
          </div>
        </nav>
      </header>

      {/* SIX-SCENE PINNED SCROLLYTELLING SECTION */}
      {/* Single pinned 3D studio stage sits cleanly on the right beside Scenes 01–06, then hands off cleanly */}
      <section
        ref={storyRef}
        className="relative mx-auto max-w-6xl px-4 pb-16 pt-6 sm:px-6 lg:pt-8"
      >
        <div className="grid items-start gap-8 lg:grid-cols-12 lg:gap-10">
          {/* SCENE 01 — THE BEGINNING (HERO) */}
          <div
            id="scene-beginning"
            className="flex flex-col justify-center scroll-mt-28 py-6 lg:col-span-6 lg:col-start-1 lg:row-start-1 lg:min-h-[calc(100vh-124px)] lg:py-8"
          >
            <div className="inline-flex w-fit items-center gap-2 rounded-full border border-edge bg-surface/85 px-3 py-1 text-xs font-medium text-muted">
              <span className="h-1.5 w-1.5 rounded-full bg-[#F21D36] shadow-[0_0_8px_#F21D36]" />
              Scene 01 · Evidence-backed scope clarification
            </div>

            <h1 className="mt-5 text-5xl font-bold leading-[1.03] tracking-[-0.04em] text-ink sm:text-6xl lg:text-[62px]">
              Make vague ideas.{' '}
              <span className="block bg-gradient-to-r from-[#FF6678] via-[#F21D36] to-[#FF5266] bg-clip-text text-transparent">
                Buildable.
              </span>
            </h1>

            <p className="mt-5 max-w-lg text-[15.5px] leading-relaxed text-muted sm:text-[16.5px]">
              Scroll to watch BREIFLEY turn an informal client request into quote-verified facts, flagged assumptions, ScopeGuard boundaries, and a buildable project brief.
            </p>

            <div className="mt-7 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={handleTryDemo}
                disabled={demoLoading}
                className="btn-primary !px-6 !py-3 text-sm font-semibold"
              >
                {demoLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" />}
                {demoLoading ? 'Loading Demo…' : 'Try Live Demo'}
              </button>
              <Link to="/app" className="btn-secondary !px-5 !py-3 text-sm font-semibold">
                {user ? 'Open Workspace' : 'Sign In / Workspace'}
                <ArrowRight className="h-4 w-4" />
              </Link>
              <button
                type="button"
                onClick={triggerSentinelScan}
                className="btn-ghost text-xs text-muted hover:text-ink"
              >
                <Radar className="h-3.5 w-3.5 text-[#FF6678]" />
                Pulse Sentinel
              </button>
            </div>
            {demoError && (
              <p
                role="alert"
                className="mt-3 flex items-center gap-2 rounded-xl border border-[#F21D36]/40 bg-[#F21D36]/10 px-3.5 py-2 text-xs font-medium text-[#FF6678]"
              >
                <AlertCircle className="h-4 w-4 shrink-0" />
                <span>{demoError}</span>
              </p>
            )}

            <div className="mt-10 flex flex-wrap items-center gap-x-6 gap-y-3 border-t border-edge/80 pt-5">
              <div>
                <p className="text-xl font-semibold tabular-nums text-[#25D98A]">{demoStats.confirmed}</p>
                <p className="text-xs text-muted">Confirmed facts (sample)</p>
              </div>
              <div className="h-7 w-px bg-edge" />
              <div>
                <p className="text-xl font-semibold tabular-nums text-[#F4B544]">{demoStats.unclear}</p>
                <p className="text-xs text-muted">Vague terms caught</p>
              </div>
              <div className="h-7 w-px bg-edge" />
              <div>
                <p className="text-xl font-semibold tabular-nums text-[#FF6678]">{demoStats.missing}</p>
                <p className="text-xs text-muted">Missing decisions</p>
              </div>
              <div className="hidden h-7 w-px bg-edge sm:block" />
              <div>
                <div className="flex items-center gap-2">
                  <p className="text-xl font-semibold tabular-nums text-ink">{demoReadiness.score}/100</p>
                  <span
                    className={cx(
                      'rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1 ring-inset',
                      demoReadiness.riskTone === 'green' && 'bg-[#25D98A]/12 text-[#25D98A] ring-[#25D98A]/30',
                      demoReadiness.riskTone === 'amber' && 'bg-[#F4B544]/12 text-[#F4B544] ring-[#F4B544]/30',
                      demoReadiness.riskTone === 'red' && 'bg-[#F21D36]/14 text-[#FF6678] ring-[#F21D36]/35'
                    )}
                  >
                    {demoReadiness.riskLabel}
                  </span>
                </div>
                <p className="mt-0.5 inline-flex items-center gap-1.5 text-xs text-muted">
                  <span>Sample intake readiness</span>
                  <InfoTooltip
                    label="About sample intake readiness"
                    text="Calculated dynamically from the unclarified two-sentence starter message below before client follow-up. Clicking Try Live Demo opens the post-reply UrbanCart project with higher readiness."
                  />
                </p>
              </div>
            </div>
          </div>

          {/* DEDICATED PINNED 3D STUDIO STAGE (Strictly ONE Canvas, seamlessly feathered into #080809) */}
          <div className="relative h-[340px] sm:h-[420px] lg:sticky lg:top-[104px] lg:col-span-6 lg:col-start-7 lg:row-span-2 lg:row-start-1 lg:h-[calc(100vh-118px)] lg:max-h-[680px]">
            <Suspense fallback={null}>
              <Landing3DWorld scrollRef={scrollRef} />
            </Suspense>

            {/* Clean floating status pill (top-right, matching studio HUD) */}
            <button
              type="button"
              onClick={triggerSentinelScan}
              title="Click to pulse Scope Sentinel scan"
              className="absolute right-2 top-3 z-10 inline-flex flex-col items-start gap-0.5 rounded-xl border border-edge/90 bg-surface/85 px-3 py-1.5 text-left backdrop-blur-md transition hover:border-[#F21D36]/50 hover:bg-surface"
            >
              <span className="text-[11.5px] font-semibold text-muted">Scope Sentinel</span>
              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-ink">
                <span className="h-1.5 w-1.5 rounded-full bg-[#25D98A] shadow-[0_0_8px_#25D98A]" />
                Tracking cursor · Click to scan
              </span>
            </button>

            {/* Minimal synced 3D scene caption pinned cleanly to the stage footer */}
            <div className="pointer-events-none absolute bottom-3 left-1/2 z-10 -translate-x-1/2">
              <div className="inline-flex items-center gap-2 whitespace-nowrap rounded-full border border-edge/85 bg-surface/85 px-3.5 py-1.5 text-xs backdrop-blur-md">
                <span className="font-semibold tabular-nums text-[#FF6678]">{stageMeta.num} / 06</span>
                <span className="h-3 w-px bg-edge" />
                <span className="font-medium text-ink/90">{stageMeta.text}</span>
              </div>
            </div>
          </div>

          {/* SCENES 02 -> 06 EDITORIAL SCROLL CHAPTERS (Left column alongside pinned 3D stage) */}
          <div className="space-y-12 py-4 lg:col-span-6 lg:col-start-1 lg:row-start-2 lg:space-y-24 lg:py-8">
            {storyScenes.map((sc) => {
              const Icon = sc.icon;
              const isCurrent = activeSectionId === sc.id;
              return (
                <article
                  id={sc.id}
                  key={sc.id}
                  className="flex items-center scroll-mt-32 lg:min-h-[54vh]"
                >
                  <div
                    className={cx(
                      'w-full rounded-2xl border p-6 transition-all duration-300 sm:p-7',
                      isCurrent
                        ? 'border-[#F21D36]/55 bg-surface/95 shadow-[0_16px_44px_-24px_rgba(242,29,54,0.45)]'
                        : 'border-edge bg-surface/75'
                    )}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className={cx('inline-flex items-center gap-2 text-xs font-semibold', sc.accent)}>
                        <Icon className="h-4 w-4" />
                        {sc.label}
                      </span>
                      <span className="text-xs font-medium tabular-nums text-muted">Scene {sc.num} of 06</span>
                    </div>

                    <h2 className="mt-3.5 text-2xl font-bold tracking-[-0.025em] text-ink sm:text-[26px]">
                      {sc.heading}
                    </h2>

                    <p className="mt-2.5 text-sm leading-relaxed text-muted sm:text-[15px]">{sc.body}</p>

                    <div className="mt-5 flex items-start gap-2.5 border-t border-edge pt-4 text-xs">
                      <span className={cx('mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full', sc.dot)} />
                      <p className="text-xs leading-relaxed text-ink/90">{sc.evidence}</p>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        </div>
      </section>

      {/* CLEAN LOWER PRODUCT SECTIONS — ZERO 3D CLUTTER BEHIND CONTENT */}
      <div className="relative z-10 border-t border-edge/80 bg-canvas">
        {/* INTERACTIVE SEVEN-STAGE WORKFLOW & EVIDENCE INSPECTOR */}
        <section id="workflow" className="mx-auto max-w-6xl px-4 py-20 sm:px-6 scroll-mt-28">
          <div className="mb-8 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
            <div className="max-w-2xl">
              <p className="text-xs font-semibold text-[#FF6678]">Interactive Scope Pipeline</p>
              <h2 className="mt-2 text-3xl font-bold tracking-[-0.03em] text-ink sm:text-4xl">
                Every stage connected, observable, and quote-backed.
              </h2>
              <p className="mt-2 text-sm text-muted">
                Click any of the seven stages below—especially Evidence—to inspect real quote offsets and checks from the demonstration project.
              </p>
            </div>
            <Link to="/app" className="inline-flex items-center gap-1 text-xs font-semibold text-[#FF6678] hover:underline">
              Run your own request in Workspace
              <ArrowUpRight className="h-3.5 w-3.5" />
            </Link>
          </div>

          <Scroll3DUnfold maxTilt={8}>
            <ScopeWorkflowDiagram project={demoProject} />
          </Scroll3DUnfold>
        </section>

        {/* INTERACTIVE DOCUMENT VERIFICATION INSPECTOR */}
        <section id="preview" className="mx-auto max-w-6xl px-4 py-14 sm:px-6 scroll-mt-28">
          <div className="mb-6 flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <p className="text-xs font-semibold text-[#FF6678]">Bidirectional Source Linking</p>
              <h2 className="mt-1.5 text-2xl font-bold tracking-[-0.025em] text-ink sm:text-3xl">
                Click any phrase to inspect the exact evidence link.
              </h2>
            </div>
            <span className="text-xs text-muted">Interactive demo sample</span>
          </div>

          <div className="grid items-stretch gap-6 rounded-3xl border border-edge bg-surface p-6 lg:grid-cols-12 sm:p-8">
            <div className="lg:col-span-7">
              <p className="rounded-2xl border border-edge bg-canvas p-5 text-[15px] leading-9 text-ink">
                “Build a modern{' '}
                <button
                  type="button"
                  onClick={() => setActiveKey('ecommerce')}
                  className={cx(
                    'rounded-md border-b-2 border-solid border-[#25D98A] bg-[#25D98A]/18 px-1.5 py-0.5 font-medium transition hover:bg-[#25D98A]/28',
                    activeKey === 'ecommerce' && 'ring-2 ring-[#F21D36]'
                  )}
                >
                  e-commerce website
                </button>{' '}
                <button
                  type="button"
                  onClick={() => setActiveKey('quickly')}
                  className={cx(
                    'rounded-md bg-[#F4B544]/16 px-1.5 py-0.5 font-medium underline decoration-[#F4B544] decoration-dashed decoration-2 underline-offset-[5px] transition hover:bg-[#F4B544]/26',
                    activeKey === 'quickly' && 'ring-2 ring-[#F21D36]'
                  )}
                >
                  quickly
                </button>
                .. We need product pages, secure payments and an admin dashboard. Keep the budget{' '}
                <button
                  type="button"
                  onClick={() => setActiveKey('reasonable')}
                  className={cx(
                    'rounded-md bg-[#F4B544]/16 px-1.5 py-0.5 font-medium underline decoration-[#F4B544] decoration-dashed decoration-2 underline-offset-[5px] transition hover:bg-[#F4B544]/26',
                    activeKey === 'reasonable' && 'ring-2 ring-[#F21D36]'
                  )}
                >
                  reasonable
                </button>
                ..{' '}
                <button
                  type="button"
                  onClick={() => setActiveKey('logo')}
                  className={cx(
                    'rounded-md border-b-2 border-solid border-[#25D98A] bg-[#25D98A]/18 px-1.5 py-0.5 font-medium transition hover:bg-[#25D98A]/28',
                    activeKey === 'logo' && 'ring-2 ring-[#F21D36]'
                  )}
                >
                  We already have a logo.
                </button>
                ”
              </p>
            </div>

            <div className="flex flex-col justify-between rounded-2xl border border-[#F21D36]/35 bg-[#F21D36]/[0.06] p-5 lg:col-span-5">
              <div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-mono text-[11px] font-medium text-muted">{current.code}</span>
                  <span className={cx('rounded-full px-2.5 py-0.5 text-[11px] font-semibold ring-1 ring-inset', current.tone)}>
                    {current.status}
                  </span>
                </div>
                <p className="mt-3 text-lg font-semibold text-ink">“{current.phrase}”</p>
                <p className="mt-2 text-xs leading-relaxed text-muted">{current.note}</p>
              </div>
              <Link
                to="/app/analysis"
                className="mt-5 inline-flex items-center gap-1.5 text-xs font-semibold text-[#FF6678] hover:underline"
              >
                Open full interactive Analysis Workspace
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          </div>
        </section>

        {/* TRUST PRINCIPLES */}
        <section id="trust" className="border-y border-edge/80 bg-surface/65 py-14">
          <div className="mx-auto grid max-w-6xl divide-y divide-edge px-4 sm:px-6 md:grid-cols-4 md:divide-x md:divide-y-0">
            {[
              [FileText, 'Zero assumptions', 'Clarifies what the client actually wrote—never fabricates dates or pricing.'],
              [Lock, 'Privacy-first', 'No login required. Personal data redaction strips emails and phones locally.'],
              [UserCheck, 'Human-approved diffs', 'Client replies propose changes you review and accept individually.'],
              [ShieldCheck, 'ScopeGuard proof', 'Unrequested work stays pending—only explicit rejections become exclusions.'],
            ].map(([Icon, title, desc], i) => (
              <div key={title} className={cx('py-5 md:py-0', i > 0 && 'md:pl-6', i < 3 && 'md:pr-6')}>
                <Icon className="h-4 w-4 text-[#FF6678]" />
                <h3 className="mt-3 text-sm font-semibold text-ink">{title}</h3>
                <p className="mt-1.5 text-xs leading-relaxed text-muted">{desc}</p>
              </div>
            ))}
          </div>
        </section>

        {/* FINALE CTA */}
        <section className="mx-auto max-w-4xl px-4 py-20 text-center sm:px-6">
          <div
            className="w-full rounded-3xl border border-[#F21D36]/30 bg-surface px-6 py-12 shadow-2xl sm:px-12"
            style={{
              backgroundImage:
                'radial-gradient(ellipse 60% 55% at 50% 0%, rgba(242,29,54,0.14), transparent 72%)',
            }}
          >
            <p className="text-xs font-semibold text-[#FF6678]">BREIFLEY Workspace</p>
            <h2 className="mt-3 text-3xl font-bold tracking-[-0.035em] text-ink sm:text-5xl">
              Know what is agreed{' '}
              <span className="bg-gradient-to-r from-[#FF6678] to-[#F21D36] bg-clip-text text-transparent">
                before you build.
              </span>
            </h2>
            <p className="mx-auto mt-4 max-w-xl text-sm text-muted sm:text-base">
              Enter the workspace with a pre-loaded demonstration analysis or drop in your own client message.
            </p>
            <div className="mt-8 flex flex-wrap justify-center gap-3">
              <button
                type="button"
                onClick={handleTryDemo}
                disabled={demoLoading}
                className="btn-primary !px-7 !py-3 text-sm font-semibold"
              >
                {demoLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" />}
                {demoLoading ? 'Loading Demo…' : 'Try Demo Workspace'}
              </button>
              <Link to="/app" className="btn-secondary !px-6 !py-3 text-sm font-semibold">
                Open Workspace
                <ArrowRight className="h-4 w-4" />
              </Link>
            </div>
          </div>
        </section>

        {/* Footer */}
        <footer className="border-t border-edge bg-canvas">
          <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-4 py-7 text-xs text-muted sm:px-6">
            <Logo compact />
            <p>BREIFLEY · Team Git Together · CodeAstra India 2026</p>
            <div className="flex items-center gap-5">
              <Link to="/app" className="transition hover:text-ink">Workspace</Link>
              <Link to="/app/new" className="transition hover:text-ink">New Analysis</Link>
              <Link to="/app/settings" className="transition hover:text-ink">Settings</Link>
            </div>
          </div>
        </footer>
      </div>
    </div>
  );
}
