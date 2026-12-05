import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertOctagon,
  AlertTriangle,
  ArrowUpRight,
  CheckCircle2,
  Crosshair,
  FileText,
  Loader2,
  MessageSquareText,
  ShieldCheck,
} from 'lucide-react';
import { computeReadiness, projectStats } from '../../utils/project';
import { cx } from '../../utils/helpers';

/**
 * Responsive 7-stage BriefReady workflow pipeline & Evidence Verification inspector.
 * - Large desktop & laptop (1366px): 7-column CSS grid (minmax(0, 1fr)), wrapped labels, no clipping
 * - Tablet (sm..lg): Two connected rows (4 + 3)
 * - Mobile (<sm): Vertical step-by-step timeline
 * All statuses, counts, quotes, and offsets are computed directly from actual project data.
 */
export default function ScopeWorkflowDiagram({
  project,
  running = false,
  activeStep = 7,
  selectedStage,
  onSelectStage,
  evidencePulse = false,
  compact = false,
}) {
  const [internalSelected, setInternalSelected] = useState('extract');
  const selectedId = selectedStage ?? internalSelected;

  function selectStage(id) {
    if (onSelectStage) onSelectStage(id);
    else setInternalSelected(id);
  }

  const { stages, evidenceAudit } = useMemo(() => {
    if (!project) return { stages: [], evidenceAudit: null };
    const stats = projectStats(project);
    const readiness = computeReadiness(project);
    const reqs = project.requirements || [];
    const originalText = project.messages?.[0]?.text || '';
    const wordCount = originalText.split(/\s+/).filter(Boolean).length;

    const confirmed = reqs.filter((r) => r.status === 'confirmed' && r.scope !== 'excluded');
    const unclear = reqs.filter((r) => ['unclear', 'deferred', 'conflict'].includes(r.status));
    const missing = reqs.filter((r) => r.status === 'missing');
    const excluded = reqs.filter((r) => r.scope === 'excluded');

    // Compute real quote & character-offset verification against the verbatim original text
    const verifiedChecks = [];
    const failedChecks = [];

    for (const r of reqs) {
      const evs = r.evidence || [];
      if (!evs.length) {
        if (r.status === 'missing') {
          failedChecks.push({
            reqId: r.id,
            reqName: r.name,
            reason: 'Not mentioned in client message — awaiting client decision.',
            priority: r.priority || 'medium',
          });
        }
        continue;
      }
      for (const ev of evs) {
        const msg = (project.messages || []).find((m) => m.id === ev.messageId) || project.messages?.[0];
        const sourceText = msg?.text || originalText;
        const hasOffsets = typeof ev.start === 'number' && typeof ev.end === 'number' && ev.end > ev.start;
        const slice = hasOffsets ? sourceText.slice(ev.start, ev.end) : '';
        const exactMatch =
          hasOffsets &&
          Boolean(ev.quote) &&
          slice.trim().toLowerCase() === String(ev.quote).trim().toLowerCase();
        const substringMatch =
          !exactMatch && Boolean(ev.quote) && sourceText.toLowerCase().includes(String(ev.quote).toLowerCase());

        // Find enclosing sentence for context
        const quoteIdx = hasOffsets
          ? ev.start
          : ev.quote
            ? sourceText.toLowerCase().indexOf(String(ev.quote).toLowerCase())
            : -1;
        let sentence = sourceText;
        if (quoteIdx >= 0 && sourceText.length > 0) {
          const before = sourceText.lastIndexOf('.', quoteIdx - 1);
          const after = sourceText.indexOf('.', quoteIdx + (ev.quote?.length || 1));
          sentence = sourceText
            .slice(before >= 0 ? before + 1 : 0, after >= 0 ? after + 1 : sourceText.length)
            .trim();
        }

        const check = {
          reqId: r.id,
          reqName: r.name,
          reqStatus: r.status,
          quote: ev.quote || slice,
          sentence,
          messageId: ev.messageId || 'msg_1',
          start: hasOffsets ? ev.start : null,
          end: hasOffsets ? ev.end : null,
          passed: exactMatch || substringMatch,
          resultLabel: exactMatch
            ? 'Exact offset match'
            : substringMatch
              ? 'Text match (offset drift)'
              : 'Unverified offset',
        };

        if (check.passed) verifiedChecks.push(check);
        else {
          failedChecks.push({
            reqId: r.id,
            reqName: r.name,
            reason: `Quote “${ev.quote || 'n/a'}” did not match offsets ${ev.start ?? '?'}–${ev.end ?? '?'}.`,
            priority: 'high',
          });
        }
      }
    }

    const totalQuotes = verifiedChecks.length + failedChecks.filter((f) => f.reason.startsWith('Quote')).length;
    const ungroundedCount = missing.length;

    const list = [
      {
        id: 'request',
        step: '01',
        label: 'Request',
        fullTitle: 'Client Request',
        metric: `${originalText.length} chars`,
        status: originalText.length ? 'complete' : 'pending',
        statusLabel: originalText.length ? 'Captured' : 'Pending',
        accent: '#E4E4EC',
        icon: MessageSquareText,
        input: 'Raw client email, chat, or brief message',
        output: `Stored verbatim as msg_1 (${wordCount} words · ${originalText.length} characters)`,
        summary: 'Original phrasing is preserved read-only so every downstream requirement links back to real words.',
        items: [originalText || 'No source message recorded yet.'],
        link: { to: `/app/analysis/${project.id}`, label: 'Inspect original message' },
      },
      {
        id: 'extract',
        step: '02',
        label: 'Extract',
        fullTitle: 'Scope Extraction',
        metric: `${stats.confirmed} confirmed`,
        status: confirmed.length ? 'complete' : 'attention',
        statusLabel: confirmed.length ? 'Verified facts' : 'None extracted',
        accent: '#25D98A',
        icon: CheckCircle2,
        input: 'Verbatim client clauses & explicit deliverables',
        output: `${confirmed.length} explicit commitment${confirmed.length === 1 ? '' : 's'} locked into scope`,
        summary: 'Only explicitly stated deliverables, features, and client-supplied assets are marked Confirmed.',
        items: confirmed.length
          ? confirmed.map((r) => `${r.name}${r.value && r.value !== r.name ? ` — ${r.value}` : ''}`)
          : ['No explicit commitments confirmed yet.'],
        link: { to: `/app/analysis/${project.id}`, label: 'View confirmed scope' },
      },
      {
        id: 'assumptions',
        step: '03',
        label: 'Assumptions',
        fullTitle: 'Assumption Detection',
        metric: `${stats.unclear} unclear`,
        status: unclear.length ? 'attention' : 'complete',
        statusLabel: unclear.length ? 'Needs clarification' : 'Clear',
        accent: '#F4B544',
        icon: AlertTriangle,
        input: 'Subjective adjectives, vague budgets, and tentative phrasing',
        output: `${unclear.length} ambiguous term${unclear.length === 1 ? '' : 's'} isolated for review`,
        summary: 'Subjective wording is flagged with the exact open decision it hides rather than guessed silently.',
        items: unclear.length
          ? unclear.map((r) => `${r.name}: “${r.value || 'needs detail'}” — ${r.explanation || 'Clarification needed'}`)
          : ['No ambiguous or subjective terms detected.'],
        link: { to: `/app/analysis/${project.id}`, label: 'Review unclear terms' },
      },
      {
        id: 'gaps',
        step: '04',
        label: 'Gap Audit',
        fullTitle: 'Gap Audit',
        metric: `${stats.missing} missing`,
        status: missing.length ? 'action' : 'complete',
        statusLabel: missing.length ? 'Action required' : 'Covered',
        accent: '#F21D36',
        icon: AlertOctagon,
        input: `${project.category || 'Project'} scope checklist vs extracted items`,
        output: `${missing.length} unmentioned decision${missing.length === 1 ? '' : 's'} surfaced`,
        summary: 'Critical decisions omitted from the request are prioritized so they can be answered before quoting.',
        items: missing.length
          ? missing.map((r) => `${r.name}${r.priority === 'high' ? ' (Critical)' : ''}${r.question ? ` — ${r.question}` : ''}`)
          : ['All key scope categories for this project type are answered.'],
        link: { to: `/app/analysis/${project.id}`, label: 'Open decision checklist' },
      },
      {
        id: 'verify',
        step: '05',
        label: 'Evidence',
        fullTitle: 'Evidence Verification',
        metric: `${verifiedChecks.length} quotes`,
        status: failedChecks.some((f) => f.reason.startsWith('Quote'))
          ? 'action'
          : verifiedChecks.length > 0
            ? 'complete'
            : 'pending',
        statusLabel:
          failedChecks.some((f) => f.reason.startsWith('Quote'))
            ? 'Offset review'
            : ungroundedCount > 0
              ? `${verifiedChecks.length} matched · ${ungroundedCount} open`
              : 'All quotes verified',
        accent: '#FF5266',
        icon: Crosshair,
        input: 'Character offsets (start–end) & source message IDs',
        output: `${verifiedChecks.length} of ${Math.max(totalQuotes, verifiedChecks.length)} quote anchor(s) matched verbatim`,
        summary: 'Every extracted fact and unclear term is checked against exact character offsets in the source message.',
        items: [],
        link: { to: `/app/analysis/${project.id}`, label: 'Open source evidence' },
      },
      {
        id: 'brief',
        step: '06',
        label: 'Brief',
        fullTitle: 'Verified Brief',
        metric: `${readiness.score}/100`,
        status: readiness.riskTone === 'green' ? 'complete' : readiness.riskTone === 'amber' ? 'attention' : 'action',
        statusLabel: readiness.riskLabel,
        accent: '#25D98A',
        icon: FileText,
        input: 'Confirmed requirements & explicit TBC placeholders',
        output: `Readiness ${readiness.score}/100 (${readiness.riskLabel}) · unresolved marked TBC`,
        summary: 'Generates an editable client-ready brief built strictly from confirmed commitments and open questions.',
        items: [
          `Readiness score: ${readiness.score}/100 (${readiness.riskLabel})`,
          `${confirmed.length} confirmed item(s) written into scope; ${unclear.length + missing.length} kept as “To be confirmed”.`,
        ],
        link: { to: '/app/briefs', label: 'Open Project Brief' },
      },
      {
        id: 'scopeguard',
        step: '07',
        label: 'ScopeGuard',
        fullTitle: 'ScopeGuard',
        metric: `${excluded.length} excluded`,
        status: stats.conflict ? 'action' : 'complete',
        statusLabel: stats.conflict ? 'Conflict flagged' : `${confirmed.length} in · ${excluded.length} out`,
        accent: '#F21D36',
        icon: ShieldCheck,
        input: 'Included commitments, pending questions, and explicit exclusions',
        output: `${confirmed.length} included · ${unclear.length + missing.length} pending · ${excluded.length} excluded`,
        summary: 'Locks explicit boundaries so out-of-scope requests are clearly documented without rejecting unmentioned work.',
        items: [
          'Unmentioned items stay pending until the client responds.',
          excluded.length
            ? `Explicitly excluded: ${excluded.map((e) => e.name).join(', ')}`
            : 'No explicit exclusions added yet — manage clauses in ScopeGuard.',
        ],
        link: { to: '/app/scopeguard', label: 'Open ScopeGuard' },
      },
    ];

    return {
      stages: list,
      evidenceAudit: {
        checkedCount: verifiedChecks.length + failedChecks.filter((f) => f.reason.startsWith('Quote')).length,
        verifiedChecks,
        failedChecks,
        ungroundedCount,
        originalText,
      },
    };
  }, [project]);

  if (!stages.length) return null;

  const activeNode = stages.find((n) => n.id === selectedId) || stages[0];
  const activeIdx = stages.findIndex((n) => n.id === activeNode.id);

  function renderNodeCard(node, idx, variant = 'grid') {
    const Icon = node.icon;
    const isSelected = node.id === activeNode.id;
    const isNodeRunning = running && activeStep === idx;
    const isNodeDone = !running || activeStep > idx;
    const isEvidenceHighlighted = node.id === 'verify' && evidencePulse;

    return (
      <button
        key={node.id}
        type="button"
        onClick={() => selectStage(node.id)}
        aria-pressed={isSelected}
        className={cx(
          'group relative z-10 flex w-full flex-col rounded-xl border bg-panel text-left transition-all duration-200',
          variant === 'mobile' ? 'p-3.5' : 'p-2.5 xl:p-3',
          isSelected
            ? 'border-[#F21D36] bg-elevated/90 ring-1 ring-[#F21D36]/45 shadow-[0_8px_24px_-12px_rgba(242,29,54,0.5)]'
            : 'border-edge/90 hover:border-ink/30 hover:bg-elevated/50',
          isEvidenceHighlighted && 'ring-2 ring-[#F21D36]/80 shadow-[0_0_24px_rgba(242,29,54,0.45)]'
        )}
      >
        <div className="flex items-center justify-between gap-1.5">
          <span
            className={cx(
              'grid h-6 w-6 shrink-0 place-items-center rounded-lg border transition-colors',
              isSelected ? 'border-[#F21D36]/50 bg-[#F21D36]/12' : 'border-edge bg-surface'
            )}
            style={{ color: node.accent }}
          >
            {isNodeRunning ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin text-[#F21D36]" />
            ) : (
              <Icon className="h-3.5 w-3.5" />
            )}
          </span>
          <span className="text-[11px] font-medium tabular-nums text-muted">{node.step}</span>
        </div>

        {/* Wrapped sentence-case Geist label — never truncated with ellipsis */}
        <p className="mt-2 text-[12.5px] font-semibold leading-snug text-ink break-words">
          {node.label}
        </p>

        <div className="mt-1 flex items-center justify-between gap-1">
          <span className="text-[11px] font-medium tabular-nums" style={{ color: node.accent }}>
            {node.metric}
          </span>
          {variant !== 'mobile' && (
            <span
              aria-hidden="true"
              className={cx(
                'h-1.5 w-1.5 shrink-0 rounded-full',
                !isNodeDone
                  ? 'bg-edge'
                  : node.status === 'complete'
                    ? 'bg-[#25D98A]'
                    : node.status === 'attention'
                      ? 'bg-[#F4B544]'
                      : 'bg-[#F21D36]'
              )}
            />
          )}
        </div>
      </button>
    );
  }

  return (
    <section
      aria-label="BriefReady seven-stage execution workflow"
      className="overflow-hidden rounded-2xl border border-edge bg-surface/90"
    >
      {/* Top Workflow Bar — crisp Geist sentence-case */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-edge px-4 py-3 text-xs sm:px-5">
        <div className="flex flex-wrap items-center gap-2">
          <span
            className={cx(
              'h-2 w-2 rounded-full',
              running ? 'animate-pulse bg-[#F21D36] shadow-[0_0_8px_#F21D36]' : 'bg-[#25D98A]'
            )}
          />
          <h2 className="text-sm font-semibold tracking-tight text-ink">Execution workflow</h2>
          <span className="hidden text-muted sm:inline">· Select any stage to inspect real inputs, outputs, and evidence</span>
        </div>
        <span className="text-xs font-medium tabular-nums text-muted">
          {running ? `Running stage ${Math.min(activeStep + 1, 7)} of 7` : '7 stages connected'}
        </span>
      </div>

      {/* Responsive Pipeline Canvas */}
      <div
        className="px-4 py-5 sm:px-5"
        style={{
          backgroundImage: 'radial-gradient(rgba(255,255,255,0.055) 1px, transparent 1px)',
          backgroundSize: '18px 18px',
        }}
      >
        {/* 1. Large Desktop & Laptop (lg+ including 1366px): 7-column minmax(0, 1fr) grid with connector line behind nodes */}
        <div className="relative hidden lg:block">
          {/* Background horizontal connector track behind the 7 nodes */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute left-[7%] right-[7%] top-[34px] z-0 h-0.5"
          >
            <svg className="h-2 w-full overflow-visible" viewBox="0 0 1000 8" preserveAspectRatio="none">
              <line x1="0" y1="4" x2="1000" y2="4" stroke="rgba(255,255,255,0.12)" strokeWidth="1.5" />
              <line
                x1="0"
                y1="4"
                x2={Math.round((activeIdx / 6) * 1000)}
                y2="4"
                stroke="#25D98A"
                strokeWidth="2"
                strokeDasharray="6 6"
                className="workflow-flow-dash opacity-85"
              />
              <line
                x1={Math.round((activeIdx / 6) * 1000)}
                y1="4"
                x2="1000"
                y2="4"
                stroke="#F21D36"
                strokeWidth="1.5"
                strokeDasharray="4 7"
                className="workflow-flow-dash opacity-45"
              />
            </svg>
          </div>

          <div className="grid grid-cols-7 gap-2.5 xl:gap-3">
            {stages.map((node, idx) => renderNodeCard(node, idx, 'grid'))}
          </div>
        </div>

        {/* 2. Tablet (sm..lg): Two connected rows (4 + 3) */}
        <div className="hidden space-y-4 sm:block lg:hidden">
          <div className="relative">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute left-[12%] right-[12%] top-[34px] z-0 h-0.5 bg-gradient-to-r from-[#25D98A]/50 via-[#F4B544]/40 to-[#F21D36]/50"
            />
            <div className="grid grid-cols-4 gap-3">
              {stages.slice(0, 4).map((node, idx) => renderNodeCard(node, idx, 'grid'))}
            </div>
          </div>

          <div className="relative">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute left-[16%] right-[16%] top-[34px] z-0 h-0.5 bg-gradient-to-r from-[#FF5266]/50 via-[#25D98A]/45 to-[#F21D36]/50"
            />
            <div className="grid grid-cols-3 gap-3">
              {stages.slice(4).map((node, idx) => renderNodeCard(node, idx + 4, 'grid'))}
            </div>
          </div>
        </div>

        {/* 3. Mobile (<sm): Vertical step-by-step connected timeline */}
        <div className="relative space-y-2.5 pl-5 sm:hidden">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute bottom-4 left-[7px] top-4 w-px bg-gradient-to-b from-[#25D98A]/60 via-[#F4B544]/50 to-[#F21D36]/60"
          />
          {stages.map((node, idx) => {
            const isSelected = node.id === activeNode.id;
            return (
              <div key={node.id} className="relative">
                <span
                  aria-hidden="true"
                  className={cx(
                    'absolute -left-[17px] top-5 h-2.5 w-2.5 rounded-full border-2 border-surface',
                    isSelected ? 'bg-[#F21D36] shadow-[0_0_8px_#F21D36]' : 'bg-[#25D98A]'
                  )}
                />
                {renderNodeCard(node, idx, 'mobile')}
              </div>
            );
          })}
        </div>
      </div>

      {/* Rich Workflow Inspector underneath the pipeline */}
      {!compact && (
        <div className="border-t border-edge bg-panel/75 px-4 py-4 sm:px-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="inline-flex items-center rounded-md border border-edge bg-surface px-2 py-0.5 text-xs font-medium tabular-nums text-muted">
                Stage {activeNode.step}
              </span>
              <h3 className="text-sm font-semibold text-ink">{activeNode.fullTitle}</h3>
              <span
                className={cx(
                  'inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-medium ring-1 ring-inset',
                  activeNode.status === 'complete' && 'bg-[#25D98A]/12 text-[#25D98A] ring-[#25D98A]/30',
                  activeNode.status === 'attention' && 'bg-[#F4B544]/12 text-[#F4B544] ring-[#F4B544]/30',
                  activeNode.status === 'action' && 'bg-[#F21D36]/14 text-[#FF6678] ring-[#F21D36]/35',
                  activeNode.status === 'pending' && 'bg-surface text-muted ring-edge'
                )}
              >
                {activeNode.statusLabel}
              </span>
            </div>

            <Link
              to={activeNode.link.to}
              className="inline-flex items-center gap-1 rounded-lg border border-edge bg-surface px-3 py-1.5 text-xs font-medium text-ink transition hover:border-[#F21D36]/50 hover:text-[#FF6678]"
            >
              {activeNode.link.label}
              <ArrowUpRight className="h-3.5 w-3.5" />
            </Link>
          </div>

          <p className="mt-1.5 text-xs text-muted">{activeNode.summary}</p>

          {/* Inputs -> Outputs compact strip */}
          <div className="mt-3 grid gap-2.5 rounded-xl border border-edge bg-surface/75 p-3 text-xs sm:grid-cols-2">
            <div>
              <span className="text-[11px] font-medium text-muted">Input</span>
              <p className="mt-0.5 font-medium text-ink">{activeNode.input}</p>
            </div>
            <div className="sm:border-l sm:border-edge sm:pl-3">
              <span className="text-[11px] font-medium text-muted">Output</span>
              <p className="mt-0.5 font-medium text-ink">{activeNode.output}</p>
            </div>
          </div>

          {/* Dedicated Evidence Verification Inspector (Stage 05) */}
          {activeNode.id === 'verify' && evidenceAudit ? (
            <div className="mt-3.5 grid gap-3 lg:grid-cols-12">
              {/* Verified quote anchors with sentence, exact character offsets, result & link */}
              <div className="space-y-2 lg:col-span-8">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-ink">
                    Checked quote anchors ({evidenceAudit.verifiedChecks.length} verified)
                  </span>
                  <span className="text-[11px] text-muted">Matched against verbatim msg_1</span>
                </div>

                {evidenceAudit.verifiedChecks.length ? (
                  <div className="divide-y divide-edge rounded-xl border border-edge bg-surface/85">
                    {evidenceAudit.verifiedChecks.slice(0, 4).map((chk, idx) => (
                      <div key={`${chk.reqId}-${idx}`} className="flex flex-col gap-1.5 p-3 text-xs sm:flex-row sm:items-start sm:justify-between">
                        <div className="min-w-0 space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-semibold text-ink">{chk.reqName}</span>
                            <span
                              className={cx(
                                'rounded px-1.5 py-0.5 text-[10px] font-medium',
                                chk.reqStatus === 'confirmed'
                                  ? 'bg-[#25D98A]/12 text-[#25D98A]'
                                  : 'bg-[#F4B544]/12 text-[#F4B544]'
                              )}
                            >
                              {chk.reqStatus === 'confirmed' ? 'Confirmed' : 'Unclear'}
                            </span>
                            {chk.start !== null && chk.end !== null && (
                              <span className="font-mono text-[11px] tabular-nums text-muted">
                                {chk.messageId} · chars {chk.start}–{chk.end}
                              </span>
                            )}
                          </div>
                          <p className="text-ink/90">
                            Matched quote: <span className="font-medium text-[#25D98A]">“{chk.quote}”</span>
                          </p>
                          {chk.sentence && chk.sentence !== chk.quote && (
                            <p className="text-[11px] leading-relaxed text-muted">
                              Original sentence: “{chk.sentence}”
                            </p>
                          )}
                        </div>

                        <div className="flex shrink-0 items-center gap-2 sm:flex-col sm:items-end">
                          <span className="inline-flex items-center gap-1 rounded-md bg-[#25D98A]/12 px-2 py-0.5 text-[11px] font-medium text-[#25D98A]">
                            <CheckCircle2 className="h-3 w-3" />
                            {chk.resultLabel}
                          </span>
                          <Link
                            to={`/app/analysis/${project.id}`}
                            className="inline-flex items-center gap-1 text-[11px] font-medium text-[#FF6678] hover:underline"
                          >
                            View in source
                            <ArrowUpRight className="h-3 w-3" />
                          </Link>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="rounded-xl border border-edge bg-surface p-3 text-xs text-muted">
                    No quote anchors extracted yet. Run an analysis to verify offsets.
                  </p>
                )}
              </div>

              {/* Failed or incomplete checks (missing / ungrounded items) */}
              <div className="space-y-2 lg:col-span-4">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-ink">Incomplete or open checks</span>
                  <span className="tabular-nums text-[11px] text-[#FF6678]">
                    {evidenceAudit.failedChecks.length}
                  </span>
                </div>

                {evidenceAudit.failedChecks.length ? (
                  <ul className="divide-y divide-edge rounded-xl border border-[#F21D36]/25 bg-[#F21D36]/[0.04]">
                    {evidenceAudit.failedChecks.slice(0, 4).map((f, i) => (
                      <li key={`${f.reqId}-${i}`} className="p-2.5 text-xs">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-medium text-ink">{f.reqName}</span>
                          <span className="rounded bg-[#F21D36]/15 px-1.5 py-0.5 text-[10px] font-medium text-[#FF6678]">
                            No quote yet
                          </span>
                        </div>
                        <p className="mt-0.5 text-[11px] leading-relaxed text-muted">{f.reason}</p>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <div className="rounded-xl border border-[#25D98A]/30 bg-[#25D98A]/[0.06] p-3 text-xs text-[#25D98A]">
                    All requirements have verified verbatim source quotes.
                  </div>
                )}
              </div>
            </div>
          ) : (
            /* Structured items preview for all other 6 stages */
            <ul className="mt-3 grid gap-2 sm:grid-cols-2">
              {activeNode.items.slice(0, 4).map((item, i) => (
                <li
                  key={i}
                  className="flex items-start gap-2 rounded-xl border border-edge bg-surface/85 px-3 py-2 text-xs text-ink/90"
                >
                  <span
                    className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full"
                    style={{ backgroundColor: activeNode.accent }}
                  />
                  <span className="leading-relaxed">{item}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </section>
  );
}
