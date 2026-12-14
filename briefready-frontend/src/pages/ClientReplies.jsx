import { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  Check,
  CheckCircle2,
  ClipboardPaste,
  FileText,
  GitCompare,
  HelpCircle,
  Loader2,
  MessageSquareText,
  Sparkles,
  Wand2,
  X,
} from 'lucide-react';
import PageHeader from '../components/PageHeader';
import InfoTooltip from '../components/ui/InfoTooltip';
import ProjectPicker from '../components/ProjectPicker';
import NoProject from '../components/NoProject';
import MockNotice from '../components/MockNotice';
import HistoryList from '../components/HistoryList';
import AnnotatedText from '../components/AnnotatedText';
import { SpotlightCard } from '../components/motion/PageTransition';
import { SourceBadge, StatusBadge, TypeBadge } from '../components/StatusBadge';
import { useProjects } from '../hooks/ProjectsContext';
import { useToast } from '../hooks/ToastContext';
import * as api from '../services/api';
import { SAMPLE_REPLY } from '../data/samples';
import { OPEN, allHistory, isProjectReadOnly, openQuestions } from '../utils/project';
import { buildBrief } from '../utils/brief';
import { cx, formatDateTime, nowISO } from '../utils/helpers';

export default function ClientReplies() {
  const { activeProject: project, updateProject, replaceProject } = useProjects();
  const { toast } = useToast();

  const [text, setText] = useState('');
  const [loading, setLoading] = useState(false);
  const [busyId, setBusyId] = useState(null);
  const [selectedProposalIds, setSelectedProposalIds] = useState({});
  const [selectedHighlightId, setSelectedHighlightId] = useState(null);
  const [error, setError] = useState('');
  const [showAllHistory, setShowAllHistory] = useState(false);

  if (!project) {
    return <NoProject text="Analyze a client request first. Replies are matched against its open requirements." />;
  }

  const readOnly = isProjectReadOnly({ project });

  const brief = buildBrief(project);
  const pendingReqs = project.requirements.filter((r) => OPEN.includes(r.status));
  const questions = openQuestions(project);
  const replies = project.messages.filter((m) => m.type === 'reply');
  const history = allHistory(project).filter((h) => h.event !== 'extracted');
  const pendingProposalCount = (project.proposals || []).filter((x) => x.decision === 'pending').length;
  const acceptedProposalCount = (project.proposals || []).filter((x) => x.decision === 'accepted').length;

  async function analyze() {
    if (!text.trim()) {
      setError('Paste the client’s reply first.');
      return;
    }
    setError('');
    setLoading(true);
    try {
      const messageId = `msg_${project.messages.length + 1}`;
      const { data, source, fallbackReason } = await api.processReply({
        projectId: project.id,
        project,
        text,
        messageId,
        expectedVersion: project.version,
      });
      if (data.project) {
        replaceProject(data.project);
      } else {
        updateProject(project.id, (p) => ({
          ...p,
          messages: [
            ...p.messages,
            {
              id: messageId,
              type: 'reply',
              text,
              createdAt: nowISO(),
              unmatched: data.unmatched || [],
              source,
              fallbackReason: fallbackReason || null,
            },
          ],
          proposals: [...(p.proposals || []), ...data.proposals.map((x) => ({ ...x, messageId, source }))],
        }));
      }
      setText('');
      toast(`Detected ${data.proposals.length} proposed change(s)`, {
        description: 'Review and apply each update individually below.',
        tone: 'success',
      });
    } catch (e) {
      setError(e.message);
      toast('Reply analysis failed', { description: e.message, tone: 'error' });
    }
    setLoading(false);
  }

  async function accept(proposal) {
    setBusyId(proposal.id);
    setError('');
    try {
      const { data } = await api.applyUpdates({
        projectId: project.id,
        project,
        proposal: { ...proposal, decision: 'accepted' },
        approved: true,
        expectedVersion: project.version,
      });
      if (data.project) {
        replaceProject(data.project);
      } else {
        updateProject(project.id, (p) => ({
          ...p,
          requirements: data.requirements,
          briefBase: null,
          proposals: p.proposals.map((x) =>
            x.id === proposal.id ? { ...x, decision: 'accepted', decidedAt: nowISO() } : x
          ),
        }));
      }
      toast(
        proposal.type === 'Conflict'
          ? `Flagged conflict on "${proposal.reqName}"`
          : `Applied update to "${proposal.reqName}"`,
        { tone: proposal.type === 'Conflict' ? 'warning' : 'success' }
      );
    } catch (e) {
      setError(e.message);
      toast('Failed to apply update', { description: e.message, tone: 'error' });
    }
    setBusyId(null);
  }

  async function reject(proposal) {
    setBusyId(proposal.id);
    setError('');
    try {
      const res = await api.rejectProposalRemote(project.id, proposal.id, project.version);
      if (res?.project) replaceProject(res.project);
      toast(`Rejected proposal for "${proposal.reqName}"`, { tone: 'info' });
    } catch (e) {
      setError(e.message);
      toast(e?.status === 409 ? 'Version conflict detected' : 'Failed to reject proposal', {
        description: e.message,
        tone: 'error',
      });
    }
    setBusyId(null);
  }

  async function pasteReply() {
    try {
      const clip = await navigator.clipboard.readText();
      if (clip) {
        setText(clip);
        setError('');
        toast('Pasted client reply', { tone: 'success', duration: 1800 });
      }
    } catch {
      toast('Clipboard permission denied — press Ctrl+V directly', { tone: 'warning' });
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        badge={
          <span className="inline-flex items-center gap-1.5 rounded-full border border-[#F21D36]/30 bg-[#F21D36]/10 px-2.5 py-0.5 text-[11px] font-semibold text-[#FF5266]">
            <GitCompare className="h-3 w-3" />
            Controlled Update Agent
            <InfoTooltip
              label="About Client Replies"
              side="bottom"
              text="Convert client feedback into proposed scope changes."
            />
          </span>
        }
        title="Client Replies & Diff Review"
        subtitle="Paste follow-up answers from the client. BREIFLEY proposes before-and-after updates and flags conflicts so nothing is silently overwritten."
        actions={
          <Link to="/app/briefs" className="btn-secondary btn-sm !py-2">
            <FileText className="h-3.5 w-3.5 text-[#FF5266]" />
            Open Full Brief
          </Link>
        }
      />

      <ProjectPicker />

      {/* Live Diff Review Telemetry Strip */}
      <section className="grid grid-cols-3 divide-x divide-edge rounded-2xl border border-edge bg-surface/90 text-xs">
        <div className="px-4 py-3 sm:px-5">
          <span className="text-muted">Open questions</span>
          <p className="mt-1 text-xl font-semibold tabular-nums text-[#F4B544]">{questions.length}</p>
        </div>
        <div className="px-4 py-3 sm:px-5">
          <span className="text-muted">Pending diffs to review</span>
          <p className="mt-1 text-xl font-semibold tabular-nums text-[#FF6678]">{pendingProposalCount}</p>
        </div>
        <div className="px-4 py-3 sm:px-5">
          <span className="text-muted">Applied updates</span>
          <p className="mt-1 text-xl font-semibold tabular-nums text-[#25D98A]">{acceptedProposalCount}</p>
        </div>
      </section>

      {error && (
        <p role="alert" className="rounded-xl border border-[#F21D36]/40 bg-[#F21D36]/10 px-4 py-3 text-xs text-[#FF5266]">
          {error}
        </p>
      )}

      <div className="grid items-start gap-6 lg:grid-cols-12">
        {/* Left: Client Reply Input + Previous Open Questions */}
        <div className="space-y-5 lg:col-span-7">
          <SpotlightCard className="card p-5">
            <div className="mb-2 flex items-center justify-between gap-2">
              <label htmlFor="reply" className="label !mb-0">
                Client’s latest reply
              </label>
              {!readOnly && (
                <button type="button" onClick={pasteReply} disabled={loading} className="btn-ghost btn-sm !py-1">
                  <ClipboardPaste className="h-3.5 w-3.5 text-[#FF6678]" />
                  Paste
                </button>
              )}
            </div>
            {readOnly && (
              <p className="mb-3 rounded-xl border border-[#F4B544]/30 bg-[#F4B544]/10 px-3 py-2 text-xs text-[#F4B544]">
                Read-only view (Viewer role) — submitting new client replies or approving/rejecting proposals is restricted to editors and owners.
              </p>
            )}
            <textarea
              id="reply"
              className="input min-h-[190px] resize-y text-[14px] leading-relaxed"
              value={text}
              onChange={(e) => {
                setText(e.target.value);
                setError('');
              }}
              onKeyDown={(e) => {
                if ((e.metaKey || e.ctrlKey) && e.key === 'Enter' && !loading && !readOnly) {
                  e.preventDefault();
                  analyze();
                }
              }}
              placeholder={
                readOnly
                  ? 'Read-only view (Viewer role). Inspect the follow-up replies and proposed updates below.'
                  : "Paste the client's follow-up email or chat answer here..."
              }
              disabled={loading || readOnly}
            />
            <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[11px] tabular-nums text-muted">
              <span>{text.length} chars · Press Ctrl+Enter to analyze</span>
              <span>Matched against {pendingReqs.length} open requirement(s)</span>
            </div>
            <div className="mt-4 flex flex-wrap items-center gap-2">
              <button type="button" onClick={analyze} disabled={loading || readOnly} className="btn-primary">
                {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
                {loading ? 'Analyzing Reply…' : 'Analyze Reply'}
              </button>
              {!readOnly && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      setText(SAMPLE_REPLY);
                      setError('');
                    }}
                    disabled={loading}
                    className="btn-secondary"
                  >
                    <Wand2 className="h-4 w-4 text-[#FF6678]" />
                    Use example reply
                  </button>
                  <button type="button" onClick={() => setText('')} disabled={loading || !text} className="btn-ghost">
                    Clear
                  </button>
                </>
              )}
            </div>
          </SpotlightCard>

          {/* Previous Open Questions Reference */}
          <div className="card p-5">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="flex items-center gap-2 text-sm font-semibold text-ink">
                <HelpCircle className="h-4 w-4 text-[#F4B544]" />
                Previous open questions ({questions.length})
              </h2>
            </div>
            {questions.length ? (
              <ul className="max-h-56 space-y-2 overflow-y-auto pr-1 text-xs">
                {questions.map((q, i) => (
                  <li key={q.id} className="surface-box flex items-start gap-2.5 p-2.5">
                    <span className="text-[11px] font-semibold tabular-nums text-[#FF6678]">{i + 1}.</span>
                    <div className="min-w-0 flex-1">
                      <p className="text-ink">{q.text}</p>
                      <p className="mt-0.5 text-[11px] capitalize text-muted">
                        {q.priority} priority · {q.name}
                      </p>
                    </div>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="flex items-center gap-2 text-xs text-[#25D98A]">
                <CheckCircle2 className="h-4 w-4" />
                All questions have been resolved.
              </p>
            )}
          </div>
        </div>

        {/* Right: Live Updated Brief Preview + Open Requirements Status */}
        <aside className="space-y-5 lg:col-span-5">
          <div className="card p-5">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="flex items-center gap-2 text-sm font-semibold text-ink">
                <FileText className="h-4 w-4 text-[#F21D36]" />
                Updated brief preview
              </h2>
              <Link to="/app/briefs" className="inline-flex items-center gap-1 text-xs font-semibold text-[#FF6678] hover:underline">
                Edit <ArrowRight className="h-3 w-3" />
              </Link>
            </div>
            <dl className="space-y-2.5 text-xs">
              {[
                ['Confirmed deliverables', brief.deliverables],
                ['Required features', brief.features],
                ['Deadline', brief.deadline],
                ['Responsibilities', brief.responsibilities],
                ['Explicitly excluded', brief.excluded],
              ].map(([k, v]) => (
                <div key={k} className="surface-box p-3">
                  <dt className="text-[11px] font-medium text-muted">{k}</dt>
                  <dd className={cx('mt-1 whitespace-pre-line', v === 'To be confirmed' ? 'italic text-[#F4B544]' : 'text-ink')}>
                    {v}
                  </dd>
                </div>
              ))}
            </dl>
          </div>

          <div className="card p-5">
            <h2 className="mb-3 text-sm font-semibold text-ink">
              Unresolved requirements ({pendingReqs.length})
            </h2>
            {pendingReqs.length ? (
              <ul className="max-h-56 space-y-2 overflow-y-auto pr-1 text-xs">
                {pendingReqs.map((r) => (
                  <li key={r.id} className="flex items-center justify-between gap-2 rounded-lg border border-edge bg-surface px-3 py-2">
                    <span className="truncate font-medium text-ink">{r.name}</span>
                    <StatusBadge status={r.status} />
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-xs text-[#25D98A]">Every requirement is confirmed.</p>
            )}
          </div>
        </aside>
      </div>

      {/* Proposed Changes (Before & After Comparison) */}
      <section>
        <h2 className="text-base font-semibold tracking-tight text-ink">Proposed changes (before & after)</h2>
        {!replies.length && (
          <div className="card mt-3 flex flex-col items-center p-10 text-center">
            <MessageSquareText className="h-8 w-8 text-muted/50" />
            <p className="mt-2 text-sm text-muted">No client replies analyzed yet. Paste one above or try the example reply.</p>
          </div>
        )}

        {[...replies].reverse().map((m) => {
          const props = project.proposals.filter((x) => x.messageId === m.id);
          const pendingForMsg = props.filter((x) => x.decision === 'pending');
          const selectedForMsg = pendingForMsg.filter((x) => selectedProposalIds[x.id]);
          const replyHighlights = [
            ...props.map((p) => ({
              id: p.id,
              name: `${p.type}: ${p.reqName}`,
              status: p.type === 'Conflict' ? 'conflict' : p.type === 'Defer' ? 'deferred' : p.proposedStatus === 'confirmed' ? 'confirmed' : 'unclear',
              evidence: [{ messageId: m.id, quote: p.quote, start: p.start, end: p.end }],
            })),
            ...(m.unmatched || []).map((u, idx) => ({
              id: `unmatched-${m.id}-${idx}`,
              name: 'Ambiguous statement',
              status: 'unclear',
              evidence: [{ messageId: m.id, quote: u.quote, start: u.start, end: u.end }],
            })),
          ];

          async function acceptSelected() {
            if (!selectedForMsg.length) return;
            setError('');
            let latestProj = project;
            let appliedCount = 0;
            try {
              for (const prop of selectedForMsg) {
                setBusyId(prop.id);
                const { data } = await api.applyUpdates({
                  projectId: latestProj.id,
                  project: latestProj,
                  proposal: { ...prop, decision: 'accepted' },
                  approved: true,
                  expectedVersion: latestProj.version,
                });
                if (data.project) {
                  latestProj = data.project;
                  replaceProject(data.project);
                } else {
                  latestProj = {
                    ...latestProj,
                    requirements: data.requirements,
                    briefBase: null,
                    proposals: latestProj.proposals.map((x) =>
                      x.id === prop.id ? { ...x, decision: 'accepted', decidedAt: nowISO() } : x
                    ),
                  };
                  replaceProject(latestProj);
                }
                appliedCount += 1;
              }
              setSelectedProposalIds((prev) => {
                const next = { ...prev };
                selectedForMsg.forEach((p) => delete next[p.id]);
                return next;
              });
              toast(`Applied ${appliedCount} selected update(s)`, { tone: 'success' });
            } catch (e) {
              setError(e.message);
              toast('Batch update stopped on error', { description: e.message, tone: 'error' });
            } finally {
              setBusyId(null);
            }
          }

          return (
            <div key={m.id} className="mt-5 space-y-3">
              {m.source === 'mock' && <MockNotice reason={m.fallbackReason} what="reply analysis" />}
              <div className="surface-box p-4 text-sm">
                <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
                  <p className="font-mono text-[11px] text-muted">
                    {m.id} · {formatDateTime(m.createdAt)}
                  </p>
                  {pendingForMsg.length > 1 && !readOnly && (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          setSelectedProposalIds((prev) => {
                            const next = { ...prev };
                            const allSelected = selectedForMsg.length === pendingForMsg.length;
                            pendingForMsg.forEach((p) => {
                              if (allSelected) delete next[p.id];
                              else next[p.id] = true;
                            });
                            return next;
                          })
                        }
                        className="btn-ghost btn-sm !py-1 text-[11px]"
                      >
                        {selectedForMsg.length === pendingForMsg.length ? 'Unselect all' : 'Select all pending'}
                      </button>
                      {selectedForMsg.length > 0 && (
                        <button
                          type="button"
                          disabled={busyId !== null}
                          onClick={acceptSelected}
                          className="btn-primary btn-sm !py-1 text-[11px]"
                        >
                          <Check className="h-3 w-3" />
                          Accept Selected ({selectedForMsg.length})
                        </button>
                      )}
                    </div>
                  )}
                </div>
                <AnnotatedText
                  text={m.text}
                  requirements={replyHighlights}
                  messageId={m.id}
                  selectedId={selectedHighlightId}
                  onSelect={(hid) => {
                    setSelectedHighlightId(hid);
                    document.getElementById(`prop-${hid}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
                  }}
                />
              </div>
              {!props.length && <p className="card p-4 text-xs text-muted">No requirement changes detected in this reply.</p>}
              <div className="space-y-3">
                {props.map((p) => (
                  <ProposalCard
                    key={p.id}
                    p={p}
                    busy={busyId !== null}
                    loading={busyId === p.id}
                    readOnly={readOnly}
                    selected={Boolean(selectedProposalIds[p.id])}
                    highlightSelected={selectedHighlightId === p.id}
                    onToggleSelect={() =>
                      setSelectedProposalIds((prev) => ({ ...prev, [p.id]: !prev[p.id] }))
                    }
                    onAccept={() => accept(p)}
                    onReject={() => reject(p)}
                  />
                ))}
              </div>
              {m.unmatched?.length > 0 && (
                <div className="rounded-xl border border-[#F4B544]/35 bg-[#F4B544]/[0.07] p-4 text-xs">
                  <p className="flex items-center gap-2 font-semibold text-[#F4B544]">
                    <AlertTriangle className="h-4 w-4" />
                    Needs a focused follow-up question (nothing was guessed)
                  </p>
                  <ul className="mt-2 space-y-1.5 text-ink">
                    {m.unmatched.map((u, i) => (
                      <li key={i}>
                        “{u.quote}”
                        <span className="mt-0.5 block text-muted">{u.message}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          );
        })}
      </section>

      {/* Requirement Audit Trail */}
      <section>
        <div className="mb-3 flex items-center justify-between">
          <h2 className="inline-flex items-center gap-1.5 text-base font-semibold tracking-tight text-ink">
            <span>Requirement audit trail</span>
            <InfoTooltip
              label="About Change History"
              text="Track approved changes to project scope."
            />
          </h2>
          {history.length > 6 && (
            <button type="button" className="btn-ghost btn-sm" onClick={() => setShowAllHistory(!showAllHistory)}>
              {showAllHistory ? 'Show less' : `Show all (${history.length})`}
            </button>
          )}
        </div>
        <div className="card p-5">
          {history.length ? (
            <HistoryList showName items={showAllHistory ? history : history.slice(0, 6)} />
          ) : (
            <p className="text-xs text-muted">
              Accept, reject, or edit proposals above to build an immutable change history. Old values are never deleted.
            </p>
          )}
        </div>
      </section>
    </div>
  );
}

function ProposalCard({ p, busy, loading, readOnly = false, selected, highlightSelected, onToggleSelect, onAccept, onReject }) {
  const decided = p.decision !== 'pending';
  const isConflict = p.type === 'Conflict';

  return (
    <SpotlightCard
      as="article"
      id={`prop-${p.id}`}
      tone={isConflict ? 'crimson' : 'emerald'}
      className={cx(
        'card p-5',
        isConflict && 'border-[#F21D36]/55',
        highlightSelected && 'ring-1 ring-[#F21D36]/60',
        decided && 'opacity-80'
      )}
    >
      <div className="flex flex-wrap items-center gap-2">
        {!decided && !readOnly && (
          <input
            type="checkbox"
            checked={selected}
            disabled={busy}
            onChange={onToggleSelect}
            aria-label={`Select proposal ${p.reqName}`}
            className="h-4 w-4 accent-[#F21D36] cursor-pointer rounded"
          />
        )}
        <TypeBadge type={p.type} />
        <h3 className="text-sm font-semibold text-ink">{p.reqName}</h3>
        <span className="font-mono text-[11px] text-muted">
          {p.reqId || 'new'} · {p.category}
        </span>
        <span className="ml-auto flex flex-wrap items-center gap-2">
          <SourceBadge source={p.source} />
          {decided ? (
            <span
              className={cx(
                'rounded-full px-2.5 py-0.5 text-[11px] font-medium ring-1 ring-inset',
                p.decision === 'accepted'
                  ? 'bg-[#25D98A]/12 text-[#25D98A] ring-[#25D98A]/30'
                  : 'bg-zinc-500/15 text-muted ring-zinc-500/30'
              )}
            >
              {p.decision === 'accepted' ? (isConflict ? 'Conflict flagged' : 'Resolved & applied') : 'Rejected'}
            </span>
          ) : (
            <span className="rounded-full bg-[#F4B544]/12 px-2.5 py-0.5 text-[11px] font-medium text-[#F4B544] ring-1 ring-inset ring-[#F4B544]/30">
              Pending review
            </span>
          )}
        </span>
      </div>

      {/* Vercel / GitHub Semantic Diff Comparison */}
      <div className="mt-4 grid overflow-hidden rounded-xl border border-edge sm:grid-cols-2 sm:divide-x sm:divide-edge">
        <div className="bg-[#F21D36]/[0.04] p-3">
          <p className="flex items-center gap-1.5 text-[11px] font-medium text-[#FF6678]">
            <span className="font-mono font-bold">−</span> Before (previous)
          </p>
          <p className="mt-1 text-xs text-muted line-through decoration-[#F21D36]/55">{p.previousValue}</p>
        </div>
        <div className="border-t border-edge bg-[#25D98A]/[0.06] p-3 sm:border-t-0">
          <p className="flex items-center gap-1.5 text-[11px] font-medium text-[#25D98A]">
            <span className="font-mono font-bold">+</span> After (proposed)
          </p>
          <p className="mt-1 text-xs font-medium text-ink">
            {isConflict ? `${p.proposedValue} (requires client clarification)` : p.proposedValue}
          </p>
        </div>
      </div>

      <div className="mt-3 space-y-1.5">
        {isConflict && p.previousQuote && (
          <blockquote className="surface-box border-l-[3px] border-l-muted px-3 py-2 text-xs text-muted">
            Earlier quote: “{p.previousQuote}”
          </blockquote>
        )}
        <blockquote
          className={cx(
            'rounded-xl border px-3 py-2 text-xs text-ink',
            isConflict
              ? 'border-[#F21D36]/45 bg-[#F21D36]/10'
              : 'border-edge bg-surface'
          )}
        >
          {isConflict ? 'New conflicting quote: ' : 'Reply quote: '}“{p.quote}”
          <span className="ml-2 font-mono text-[10px] text-muted">
            {p.messageId} · chars {p.start}–{p.end}
          </span>
        </blockquote>
      </div>

      <p className="mt-3 text-xs text-muted">
        <strong className="text-ink">Reasoning: </strong>
        {p.explanation}
      </p>
      <p className="mt-1 text-xs text-muted">
        <strong className="text-ink">Action: </strong>
        {p.action}
      </p>

      {isConflict && p.question && (
        <p className="mt-3 rounded-xl border border-[#F21D36]/35 bg-[#F21D36]/10 px-3 py-2 text-xs text-[#FF5266]">
          <strong>Ask client: </strong>
          {p.question}
        </p>
      )}

      {!decided && !readOnly && (
        <div className="mt-4 flex flex-wrap gap-2">
          <button type="button" onClick={onAccept} disabled={busy} className="btn-primary btn-sm">
            {loading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />}
            {isConflict ? 'Accept & Flag Conflict' : 'Accept & Apply'}
          </button>
          <button type="button" onClick={onReject} disabled={busy} className="btn-secondary btn-sm">
            <X className="h-3.5 w-3.5" />
            Reject
          </button>
        </div>
      )}
    </SpotlightCard>
  );
}
