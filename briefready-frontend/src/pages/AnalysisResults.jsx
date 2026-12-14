import { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import {
  AlertTriangle,
  ArrowRight,
  Box,
  ChevronLeft,
  ChevronRight,
  Crosshair,
  FileText,
  HelpCircle,
  Link2,
  MessageSquare,
  Search,
  ShieldCheck,
} from 'lucide-react';
import PageHeader from '../components/PageHeader';
import InfoTooltip from '../components/ui/InfoTooltip';
import RequirementCard from '../components/RequirementCard';
import AnnotatedText from '../components/AnnotatedText';
import EvidenceQuote from '../components/EvidenceQuote';
import SegmentedBar from '../components/ui/SegmentedBar';
import SegmentedControl from '../components/ui/SegmentedControl';
import { SpotlightCard } from '../components/motion/PageTransition';
import { StatusBadge, SourceBadge } from '../components/StatusBadge';

const Workspace3DStage = lazy(() => import('../components/three/Workspace3DStage'));
import MockNotice from '../components/MockNotice';
import CopyButton from '../components/CopyButton';
import NoProject from '../components/NoProject';
import { useProjects } from '../hooks/ProjectsContext';
import { useToast } from '../hooks/ToastContext';
import * as api from '../services/api';
import { computeReadiness, isProjectReadOnly, openQuestions, projectStats } from '../utils/project';
import { cx } from '../utils/helpers';

const FILTERS = [
  { value: 'all', label: 'All' },
  { value: 'confirmed', label: 'Confirmed' },
  { value: 'unclear', label: 'Unclear' },
  { value: 'missing', label: 'Missing' },
];

const MOBILE_PANELS = [
  ['requirements', 'Requirements'],
  ['document', 'Original Text'],
  ['missing', 'Missing Gaps'],
  ['questions', 'Questions'],
];

const CATEGORY_ORDER = [
  'Deliverables',
  'Pages',
  'Features',
  'Content',
  'Deadline',
  'Responsibilities',
  'Milestones',
  'Acceptance criteria',
  'Constraints',
];

const PRIORITY_TONE = {
  high: 'bg-[#F21D36]/15 text-[#FF5266] ring-[#F21D36]/35',
  medium: 'bg-[#F4B544]/12 text-[#F4B544] ring-[#F4B544]/30',
  low: 'bg-zinc-500/15 text-muted ring-zinc-500/30',
};

export default function AnalysisResults() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { projects, activeProject, settings, setActiveId, replaceProject } = useProjects();
  const { toast } = useToast();
  const project = id ? projects.find((p) => p.id === id) : activeProject;
  const readOnly = isProjectReadOnly({ project });

  const [filter, setFilter] = useState('all');
  const [query, setQuery] = useState('');
  const [selectedId, setSelectedId] = useState(null);
  const [flashId, setFlashId] = useState(null);
  const [mobilePanel, setMobilePanel] = useState('requirements');
  const [show3D, setShow3D] = useState(true);

  useEffect(() => {
    if (project) setActiveId(project.id);
  }, [project?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const stats = useMemo(() => (project ? projectStats(project) : null), [project]);
  const readiness = useMemo(() => (project ? computeReadiness(project) : null), [project]);
  const questions = useMemo(() => (project ? openQuestions(project) : []), [project]);

  const quotedIds = useMemo(() => {
    if (!project?.messages?.[0]) return [];
    const origId = project.messages[0].id;
    return project.requirements
      .filter((r) => r.evidence?.some((e) => e.messageId === origId))
      .map((r) => r.id);
  }, [project]);

  // Grammarly / Hypothesis keyboard shortcut: [ and ] step through evidence quotes
  useEffect(() => {
    if (!quotedIds.length) return;
    const onKey = (e) => {
      const tag = document.activeElement?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === '[' || e.key === ']') {
        e.preventDefault();
        const dir = e.key === ']' ? 1 : -1;
        setSelectedId((prev) => {
          const idx = quotedIds.indexOf(prev);
          const nextIdx = idx === -1 ? (dir > 0 ? 0 : quotedIds.length - 1) : (idx + dir + quotedIds.length) % quotedIds.length;
          const nextId = quotedIds[nextIdx];
          setFlashId(nextId);
          setTimeout(() => setFlashId((cur) => (cur === nextId ? null : cur)), 1400);
          requestAnimationFrame(() => {
            document.getElementById(`req-${nextId}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
          });
          return nextId;
        });
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [quotedIds]);

  if (!project || !stats) {
    return <NoProject text="This analysis could not be found. It may have been cleared from browser storage." />;
  }

  const original = project.messages[0];
  const selected = project.requirements.find((r) => r.id === selectedId);
  const missing = project.requirements.filter((r) => r.status === 'missing');
  const vagueItems = project.requirements.filter((r) => r.key?.startsWith('vague:') && r.status === 'unclear');
  const quotedReqs = project.requirements.filter((r) => r.evidence?.some((e) => e.messageId === original.id));
  const selectedQuoteIdx = quotedReqs.findIndex((r) => r.id === selectedId);

  function stepQuote(dir) {
    if (!quotedReqs.length) return;
    const nextIdx =
      selectedQuoteIdx === -1
        ? dir > 0
          ? 0
          : quotedReqs.length - 1
        : (selectedQuoteIdx + dir + quotedReqs.length) % quotedReqs.length;
    const target = quotedReqs[nextIdx];
    selectFromDocument(target.id);
    setFlashId(target.id);
    setTimeout(() => setFlashId((prev) => (prev === target.id ? null : prev)), 1400);
  }

  const filteredReqs = project.requirements.filter((r) => {
    const matchesStatus = filter === 'all' || r.status === filter;
    const q = query.trim().toLowerCase();
    const matchesQuery =
      !q ||
      r.name.toLowerCase().includes(q) ||
      (r.value || '').toLowerCase().includes(q) ||
      (r.category || '').toLowerCase().includes(q) ||
      (r.explanation || '').toLowerCase().includes(q);
    return matchesStatus && matchesQuery;
  });

  // Direction 1: Highlight in original document -> scroll to Requirement Card
  function selectFromDocument(rid) {
    setSelectedId(rid);
    setFilter('all');
    setQuery('');
    requestAnimationFrame(() => {
      document.getElementById(`req-${rid}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    });
  }

  // Direction 2: Click Requirement Card / Locate -> visually locate & flash quote in Original Request
  function locateInDocument(rid) {
    setSelectedId(rid);
    setFlashId(rid);
    // On mobile viewports (< xl), switch to the Document tab so user sees the located quote
    if (window.innerWidth < 1280) {
      setMobilePanel('document');
    }
    setTimeout(() => {
      const el = document.getElementById(`hl-${rid}`);
      el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 60);
    setTimeout(() => setFlashId((prev) => (prev === rid ? null : prev)), 1900);
  }

  const save = async (rid, changes) => {
    try {
      const res = await api.updateRequirementRemote(project.id, rid, {
        ...changes,
        expectedVersion: project.version,
      });
      if (res?.project) replaceProject(res.project);
    } catch (e) {
      const isConflict = e?.status === 409 || e?.code === 'VERSION_CONFLICT';
      toast(isConflict ? 'Version conflict detected' : 'Failed to save requirement edit', {
        description: e.message,
        tone: 'error',
      });
      throw e;
    }
  };
  const questionsText = () => questions.map((q, i) => `${i + 1}. ${q.text}`).join('\n');

  const summaryItems = [
    { label: 'Confirmed', value: stats.confirmed, key: 'confirmed', dot: 'bg-[#25D98A]', tone: 'text-[#25D98A]' },
    { label: 'Unclear', value: stats.unclear, key: 'unclear', dot: 'bg-[#F4B544]', tone: 'text-[#F4B544]' },
    { label: 'Missing', value: stats.missing, key: 'missing', dot: 'bg-[#F21D36]', tone: 'text-[#FF6678]' },
    { label: 'Potential additions', value: stats.potentialAdditions, key: null, dot: 'bg-ink/60', tone: 'text-ink' },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        badge={
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-edge bg-surface px-2.5 py-0.5 text-[11px] font-medium text-ink">
              <span className="h-1.5 w-1.5 rounded-full bg-[#F21D36]" />
              Analysis Workspace
              <InfoTooltip
                label="About Analysis Workspace"
                side="bottom"
                text="Extract requirements and supporting evidence from the client's brief."
              />
            </span>
            <SourceBadge source={project.source} />
            <span className="rounded-full border border-edge bg-surface px-2.5 py-0.5 text-[11px] font-medium tabular-nums text-muted">
              Readiness {readiness.score}/100 · {readiness.riskLabel}
            </span>
          </div>
        }
        title={project.name}
        subtitle={`Bidirectional evidence workspace${project.category ? ` · ${project.category}` : ''}. Click any highlighted phrase or requirement card to verify exact quotes.`}
        actions={
          <>
            <button
              type="button"
              onClick={() => setShow3D((v) => !v)}
              className={cx(
                'btn-sm !py-2',
                show3D ? 'btn-secondary border-[#F21D36]/45 text-ink' : 'btn-ghost'
              )}
            >
              <Box className="h-3.5 w-3.5 text-[#FF6678]" />
              {show3D ? 'Hide 3D Map' : '3D Scope Map'}
            </button>
            <Link to="/app/scopeguard" className="btn-secondary btn-sm !py-2">
              <ShieldCheck className="h-4 w-4 text-[#FF5266]" />
              ScopeGuard
            </Link>
            <Link to="/app/briefs" className="btn-primary btn-sm !py-2">
              <FileText className="h-4 w-4" />
              Open Project Brief
            </Link>
          </>
        }
      />

      {project.source === 'mock' && <MockNotice reason={project.fallbackReason} />}

      {/* Unified Linear Scope Distribution & Quick Filter Ribbon */}
      <section className="overflow-hidden rounded-2xl border border-edge bg-surface/90">
        <SegmentedBar
          heightClass="h-1.5"
          rounded={false}
          segments={[
            { value: stats.confirmed, colorClass: 'bg-[#25D98A]', label: 'confirmed' },
            { value: stats.unclear, colorClass: 'bg-[#F4B544]', label: 'unclear' },
            { value: stats.missing, colorClass: 'bg-[#F21D36]', label: 'missing' },
          ]}
        />
        <div className="grid grid-cols-2 divide-y divide-edge lg:grid-cols-4 lg:divide-x lg:divide-y-0">
          {summaryItems.map((c) => {
            const active = c.key && filter === c.key;
            return (
              <button
                key={c.label}
                type="button"
                onClick={() => (c.key ? setFilter(filter === c.key ? 'all' : c.key) : navigate('/app/scopeguard'))}
                className={cx(
                  'flex items-center justify-between gap-3 px-4 py-3.5 text-left transition hover:bg-white/[0.03]',
                  active && 'bg-[#F21D36]/[0.08]'
                )}
              >
                <div>
                  <span className="inline-flex items-center gap-1.5 text-xs text-muted">
                    <span className={cx('h-1.5 w-1.5 rounded-full', c.dot)} />
                    {c.label}
                  </span>
                  <p className={cx('mt-1 text-2xl font-semibold tracking-tight tabular-nums', c.tone)}>{c.value}</p>
                </div>
                <span className="text-[11px] font-medium text-muted">
                  {active ? 'Filtered' : c.key ? 'Filter' : 'ScopeGuard →'}
                </span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Interactive 3D Scope Constellation (Bidirectional sync with quotes & cards) */}
      <AnimatePresence>
        {show3D && (
          <motion.section
            initial={{ opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, height: 0 }}
            transition={{ duration: 0.25 }}
            aria-label="Interactive 3D scope constellation"
            className="space-y-2"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 px-1 text-xs">
              <div className="flex items-center gap-2">
                <span className="h-1.5 w-1.5 rounded-full bg-[#F21D36] shadow-[0_0_8px_#F21D36]" />
                <span className="font-semibold text-ink">3D Scope Constellation</span>
                <span className="hidden text-muted sm:inline">
                  · Every node is a real requirement orbiting verbatim source <span className="font-mono">{original.id}</span>
                </span>
              </div>
              <span className="text-[11px] text-muted">Click a 3D node to locate its quote</span>
            </div>
            <Suspense
              fallback={<div className="skeleton h-[300px] w-full !rounded-2xl sm:h-[330px]" />}
            >
              <Workspace3DStage
                mode="constellation"
                heightClass="h-[290px] sm:h-[330px]"
                requirements={project.requirements}
                selectedId={selectedId}
                activeFilter={filter}
                onSelectNode={(req) => {
                  if (req.evidence?.length) {
                    locateInDocument(req.id);
                  } else {
                    selectFromDocument(req.id);
                  }
                }}
              />
            </Suspense>
          </motion.section>
        )}
      </AnimatePresence>

      {/* Mobile / Tablet Dedicated Segmented Workspace Switcher */}
      <div className="flex gap-1 overflow-x-auto rounded-xl border border-edge bg-surface p-1 xl:hidden">
        {MOBILE_PANELS.map(([k, label]) => (
          <button
            key={k}
            type="button"
            onClick={() => setMobilePanel(k)}
            className={cx(
              'flex-1 whitespace-nowrap rounded-lg px-3 py-2 text-xs font-semibold transition',
              mobilePanel === k ? 'bg-[#F21D36] text-white shadow-sm' : 'text-muted hover:text-ink'
            )}
          >
            {label}
          </button>
        ))}
      </div>

      {/* Primary Split Workspace (Desktop: Sticky Document + Analysis Stream | Mobile: Tabbed) */}
      <div className="grid items-start gap-6 xl:grid-cols-12">
        {/* LEFT ON DESKTOP (Sticky Original Client Request + Contextual Annotation Card) */}
        <aside className={cx('xl:col-span-5', mobilePanel !== 'document' && 'hidden xl:block')}>
          <div className="space-y-4 xl:sticky xl:top-20">
            <SpotlightCard className="card p-5">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-semibold text-ink">Original client request</h2>
                  <p className="text-[11px] text-muted">
                    <span className="font-mono">{original.id}</span> · Verbatim source
                  </p>
                </div>

                {/* Grammarly / Hypothesis Quote Stepper ([ / ] keyboard shortcuts) */}
                {quotedReqs.length > 0 && (
                  <div
                    className="flex items-center gap-1 rounded-lg border border-edge bg-surface p-0.5"
                    title="Step through source quotes (shortcuts: [ and ])"
                  >
                    <button
                      type="button"
                      onClick={() => stepQuote(-1)}
                      aria-label="Previous evidence quote"
                      className="rounded-md p-1 text-muted transition hover:bg-white/5 hover:text-ink"
                    >
                      <ChevronLeft className="h-3.5 w-3.5" />
                    </button>
                    <span className="px-1.5 text-[11px] font-medium tabular-nums text-muted">
                      {selectedQuoteIdx >= 0 ? `${selectedQuoteIdx + 1}/${quotedReqs.length}` : `${quotedReqs.length} quotes`}
                    </span>
                    <button
                      type="button"
                      onClick={() => stepQuote(1)}
                      aria-label="Next evidence quote"
                      className="rounded-md p-1 text-muted transition hover:bg-white/5 hover:text-ink"
                    >
                      <ChevronRight className="h-3.5 w-3.5" />
                    </button>
                  </div>
                )}
              </div>

              <div className="mb-3.5 flex flex-wrap items-center gap-4 text-[11px] text-muted">
                <span className="inline-flex items-center gap-1.5">
                  <span className="inline-block h-0.5 w-4 bg-[#25D98A]" />
                  Confirmed (solid)
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="inline-block h-0.5 w-4 border-b-2 border-dashed border-[#F4B544]" />
                  Unclear (dashed)
                </span>
              </div>

              <div className="surface-box p-4">
                <AnnotatedText
                  text={original.text}
                  requirements={project.requirements}
                  messageId={original.id}
                  selectedId={selectedId}
                  flashId={flashId}
                  onSelect={selectFromDocument}
                />
              </div>

              {missing.length > 0 && (
                <div className="mt-3 rounded-xl border border-[#F21D36]/25 bg-[#F21D36]/[0.04] p-3">
                  <p className="mb-2 text-[11px] font-semibold text-[#FF6678]">
                    Missing detail markers by category ({missing.length})
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {missing.map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => selectFromDocument(m.id)}
                        className={cx(
                          'inline-flex items-center gap-1.5 rounded-lg border px-2 py-1 text-[11px] font-medium transition',
                          selectedId === m.id
                            ? 'border-[#F21D36] bg-[#F21D36]/15 text-ink'
                            : 'border-[#F21D36]/30 bg-surface text-muted hover:border-[#F21D36]/55 hover:text-ink'
                        )}
                      >
                        <span className="h-1.5 w-1.5 rounded-full bg-[#F21D36]" />
                        <span className="text-[#FF6678]">{m.category}:</span>
                        <span>{m.name}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {selected && (
                <div className="mt-3 flex items-center justify-between gap-2 rounded-lg border border-[#F21D36]/30 bg-[#F21D36]/[0.07] px-3 py-2 text-xs">
                  <span className="inline-flex items-center gap-1.5 font-medium text-ink">
                    <Link2 className="h-3.5 w-3.5 text-[#FF6678]" />
                    Linked to <strong>{selected.id}</strong> · {selected.name}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setMobilePanel('requirements');
                      requestAnimationFrame(() =>
                        document.getElementById(`req-${selected.id}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' })
                      );
                    }}
                    className="text-[11px] font-semibold text-[#FF6678] hover:underline"
                  >
                    Jump to card
                  </button>
                </div>
              )}

              <p className="mt-3 text-[11px] text-muted">
                Stored verbatim without modification. Click any highlight or press{' '}
                <kbd className="rounded border border-edge bg-surface px-1 font-mono text-[10px]">[</kbd>{' '}
                <kbd className="rounded border border-edge bg-surface px-1 font-mono text-[10px]">]</kbd> to step through quotes.
              </p>
            </SpotlightCard>

            {/* Contextual Annotation Card */}
            <SpotlightCard className="card border-[#F21D36]/30 p-5">
              <div className="flex items-center justify-between gap-2">
                <h3 className="flex items-center gap-1.5 text-xs font-semibold text-[#FF6678]">
                  <Crosshair className="h-3.5 w-3.5" />
                  Connected evidence annotation
                </h3>
                {selected && (
                  <button
                    type="button"
                    onClick={() => {
                      setMobilePanel('requirements');
                      requestAnimationFrame(() =>
                        document.getElementById(`req-${selected.id}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' })
                      );
                    }}
                    className="text-[11px] font-semibold text-[#FF6678] hover:underline xl:hidden"
                  >
                    Open card →
                  </button>
                )}
              </div>

              <AnimatePresence mode="wait">
                {selected ? (
                  <motion.div
                    key={selected.id}
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -4 }}
                    transition={{ duration: 0.18 }}
                    className="mt-3 space-y-3"
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      <StatusBadge status={selected.status} />
                      <span className="text-sm font-semibold text-ink">{selected.name}</span>
                    </div>
                    <EvidenceQuote evidence={selected.evidence} />
                    <p className="text-xs leading-relaxed text-muted">{selected.explanation}</p>
                    {selected.question && (
                      <div className="rounded-xl border border-[#F4B544]/25 bg-[#F4B544]/[0.06] p-3">
                        <div className="flex items-center justify-between gap-2">
                          <p className="text-[11px] font-semibold text-[#F4B544]">Suggested client question</p>
                          <CopyButton text={selected.question} label="Copy" className="btn-ghost btn-sm !py-0.5 !text-[10.5px]" />
                        </div>
                        <p className="mt-1 text-xs leading-relaxed text-ink">{selected.question}</p>
                      </div>
                    )}
                  </motion.div>
                ) : (
                  <motion.p
                    key="empty"
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    className="mt-2.5 text-xs leading-relaxed text-muted"
                  >
                    Select a highlighted phrase above—or click <strong className="text-ink">Locate</strong> on any requirement card—to inspect its verbatim source quote and reasoning here.
                  </motion.p>
                )}
              </AnimatePresence>
            </SpotlightCard>

            {/* Vague Wording Radar Summary */}
            {vagueItems.length > 0 && (
              <div className="card p-4">
                <h3 className="mb-2.5 flex items-center gap-1.5 text-xs font-semibold text-[#F4B544]">
                  <AlertTriangle className="h-3.5 w-3.5" />
                  Vague wording indicators ({vagueItems.length})
                </h3>
                <div className="flex flex-wrap gap-2">
                  {vagueItems.map((v) => (
                    <button
                      key={v.id}
                      type="button"
                      onClick={() => locateInDocument(v.id)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[#F4B544]/30 bg-[#F4B544]/10 px-2.5 py-1 text-xs font-medium text-[#F4B544] transition hover:bg-[#F4B544]/20"
                    >
                      <span>“{v.value}”</span>
                      <span className="text-[10px] opacity-75">→ {v.name}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        </aside>

        {/* RIGHT ON DESKTOP (Requirements Stream) */}
        <section className={cx('xl:col-span-7', mobilePanel !== 'requirements' && 'hidden xl:block')}>
          <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <SegmentedControl
              options={FILTERS}
              value={filter}
              onChange={setFilter}
              layoutId="analysis-req-filter"
            />

            <div className="relative sm:w-56">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted" />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Filter requirements..."
                className="input !py-1.5 !pl-8 !text-xs"
              />
            </div>
          </div>

          {readOnly && (
            <p className="mb-3 rounded-xl border border-[#F4B544]/30 bg-[#F4B544]/10 px-3.5 py-2 text-xs text-[#F4B544]">
              Read-only view (Viewer role) — manual requirement editing is restricted to editors and owners. Click any card or highlighted phrase to inspect verbatim evidence.
            </p>
          )}

          <div className="space-y-3">
            {filteredReqs.length ? (
              filteredReqs.map((r) => (
                <RequirementCard
                  key={r.id}
                  req={r}
                  selected={selectedId === r.id}
                  compact={settings.compactCards}
                  onSave={save}
                  onLocate={locateInDocument}
                  readOnly={readOnly}
                />
              ))
            ) : (
              <p className="card p-8 text-center text-sm text-muted">
                No requirements match this filter.
              </p>
            )}
          </div>
        </section>
      </div>

      {/* Missing Decision Explanations */}
      <section className={cx(mobilePanel !== 'missing' && 'hidden xl:block')}>
        <div className="mb-3">
          <h2 className="text-base font-semibold tracking-tight text-ink">Missing decision explanations</h2>
          <p className="text-xs text-muted">
            Only decision categories relevant to this project type are surfaced — no irrelevant mandatory fields.
          </p>
        </div>

        {missing.length ? (
          <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
            {CATEGORY_ORDER.filter((c) => missing.some((m) => m.category === c)).map((c) => (
              <SpotlightCard key={c} className="card p-4">
                <h3 className="text-xs font-semibold text-[#FF6678]">{c}</h3>
                <ul className="mt-2.5 space-y-2.5 text-xs leading-relaxed text-muted">
                  {missing
                    .filter((m) => m.category === c)
                    .map((m) => (
                      <li key={m.id} className="rounded-lg border border-edge bg-surface p-2.5">
                        <p className="font-semibold text-ink">{m.name}</p>
                        <p className="mt-0.5">{m.explanation}</p>
                      </li>
                    ))}
                </ul>
              </SpotlightCard>
            ))}
          </div>
        ) : (
          <p className="card p-5 text-sm text-[#25D98A]">
            Nothing is missing. Every relevant decision category has been clarified.
          </p>
        )}
      </section>

      {/* Prioritized Client Questions */}
      <section className={cx(mobilePanel !== 'questions' && 'hidden xl:block')}>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="flex items-center gap-2 text-base font-semibold tracking-tight text-ink">
              <HelpCircle className="h-4 w-4 text-[#F21D36]" />
              Prioritized client questions
            </h2>
            <p className="text-xs text-muted">
              Ordered by schedule and scope risk first so you can send one concise email to the client.
            </p>
          </div>
          {questions.length > 0 && (
            <CopyButton
              text={questionsText}
              label="Copy all questions"
              toastTitle="Copied all prioritized client questions"
            />
          )}
        </div>

        {questions.length ? (
          <ol className="card divide-y divide-edge">
            {questions.map((q, i) => (
              <li key={q.id} className="flex flex-col gap-3 p-4 transition hover:bg-white/[0.015] sm:flex-row sm:items-start">
                <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-[#F21D36]/15 text-xs font-semibold tabular-nums text-[#FF6678]">
                  {i + 1}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium text-ink">{q.text}</p>
                  <div className="mt-1.5 flex flex-wrap items-center gap-2">
                    <span
                      className={cx(
                        'rounded-full px-2 py-0.5 text-[10.5px] font-medium capitalize ring-1 ring-inset',
                        PRIORITY_TONE[q.priority] || PRIORITY_TONE.medium
                      )}
                    >
                      {q.priority} priority
                    </span>
                    <span className="text-xs text-muted">{q.name}</span>
                  </div>
                </div>
                <CopyButton text={q.text} label="Copy" className="btn-ghost btn-sm shrink-0" />
              </li>
            ))}
          </ol>
        ) : (
          <p className="card p-5 text-sm text-[#25D98A]">No open questions — ready to finalize the brief.</p>
        )}

        <div className="mt-4 flex justify-end">
          <Link to="/app/replies" className="btn-primary">
            <MessageSquare className="h-4 w-4" />
            Paste Client’s Reply
            <ArrowRight className="h-4 w-4" />
          </Link>
        </div>
      </section>
    </div>
  );
}
