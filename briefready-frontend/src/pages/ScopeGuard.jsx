import { lazy, Suspense, useState } from 'react';
import { Link } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Ban,
  Box,
  CheckCircle2,
  Clock,
  Loader2,
  Pencil,
  Plus,
  Save,
  ShieldAlert,
  ShieldCheck,
  X,
} from 'lucide-react';
import PageHeader from '../components/PageHeader';
import ProjectPicker from '../components/ProjectPicker';
import NoProject from '../components/NoProject';
import EvidenceQuote from '../components/EvidenceQuote';
import MockNotice from '../components/MockNotice';
import SegmentedBar from '../components/ui/SegmentedBar';
import SegmentedControl from '../components/ui/SegmentedControl';
import { SpotlightCard } from '../components/motion/PageTransition';
import { ScopeBadge, StatusBadge, TypeBadge } from '../components/StatusBadge';

const Workspace3DStage = lazy(() => import('../components/three/Workspace3DStage'));
import { useAuth } from '../hooks/AuthContext';
import { useProjects } from '../hooks/ProjectsContext';
import { useToast } from '../hooks/ToastContext';
import * as api from '../services/api';
import { cx, nowISO } from '../utils/helpers';

const SECTIONS = [
  {
    key: 'included',
    title: 'Included scope',
    hint: 'Explicitly confirmed by the client with source evidence.',
    border: 'border-l-[#25D98A]',
    spotTone: 'emerald',
    icon: CheckCircle2,
    iconColor: 'text-[#25D98A]',
  },
  {
    key: 'pending',
    title: 'Pending & potential additions',
    hint: 'Tentative ideas, vague adjectives, or deferred items. Outside confirmed scope until agreed.',
    border: 'border-l-[#F4B544]',
    spotTone: 'amber',
    icon: Clock,
    iconColor: 'text-[#F4B544]',
  },
  {
    key: 'excluded',
    title: 'Explicitly not included (exclusion clauses)',
    hint: 'Clearly rejected by the client. Edit exclusion wording or add client-confirmed exclusions.',
    border: 'border-l-[#F21D36]',
    spotTone: 'crimson',
    icon: Ban,
    iconColor: 'text-[#FF6678]',
  },
];

const EMPTY = {
  included: 'No items are confirmed as included yet.',
  pending: 'No pending additions or vague scope items.',
  excluded: 'No items have been explicitly rejected yet. Remember: unrequested work is not excluded—it is simply outside scope until agreed.',
};

export default function ScopeGuard() {
  const { activeProject: project, updateProject, replaceProject } = useProjects();
  const { isDemo } = useAuth();
  const { toast } = useToast();

  const [filter, setFilter] = useState('all');
  const [category, setCategory] = useState('all');
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState('');
  const [show3D, setShow3D] = useState(true);
  const [shieldPulse, setShieldPulse] = useState(0);

  // Editable exclusion clause state
  const [editingId, setEditingId] = useState(null);
  const [editDraft, setEditDraft] = useState({ name: '', value: '' });
  const [savingClauseEdit, setSavingClauseEdit] = useState(false);
  const [addingClause, setAddingClause] = useState(false);
  const [addingClauseBusy, setAddingClauseBusy] = useState(false);
  const [newClause, setNewClause] = useState({ name: '', value: 'Explicitly excluded by client', quote: '' });

  if (!project) return <NoProject />;

  const readOnly = Boolean(isDemo || project.currentUserRole === 'viewer');

  const items = { included: [], pending: [], excluded: [] };
  project.requirements.forEach((r) => {
    if (r.status === 'missing') return;
    items[r.scope]?.push({
      id: r.id,
      name: r.name,
      value: r.value,
      status: r.status,
      scope: r.scope,
      category: r.category,
      evidence: r.evidence,
      explanation: r.explanation,
    });
  });

  (project.proposals || [])
    .filter((p) => p.decision === 'pending' && p.type === 'Add')
    .forEach((p) => {
      items.pending.push({
        id: p.id,
        name: p.reqName,
        value: p.proposedValue,
        status: 'unclear',
        scope: 'pending',
        category: p.category,
        proposed: true,
        evidence: [{ messageId: p.messageId, quote: p.quote, start: p.start, end: p.end }],
        explanation: 'New request from a client reply. Remains outside confirmed scope until accepted.',
      });
    });

  const categories = [...new Set(Object.values(items).flat().map((i) => i.category))];
  const missingCount = project.requirements.filter((r) => r.status === 'missing').length;
  const visible = (k) => items[k].filter((i) => category === 'all' || i.category === category);

  async function validate() {
    setChecking(true);
    setShieldPulse((n) => n + 1);
    setError('');
    try {
      const { data, source } = await api.validateScope({
        projectId: project.id,
        project,
        expectedVersion: project.version,
      });
      if (data.project) {
        replaceProject(data.project);
      } else {
        updateProject(project.id, (p) => ({ ...p, scopeCheck: { ...data, source } }));
      }
      toast(data.ok ? 'ScopeGuard check passed' : `${data.issues.length} scope issue(s) detected`, {
        tone: data.ok ? 'success' : 'warning',
      });
    } catch (e) {
      setError(e.message);
      toast(e?.status === 409 ? 'Version conflict detected' : 'Scope validation failed', {
        description: e.message,
        tone: 'error',
      });
    }
    setChecking(false);
  }

  function startEditClause(item) {
    setEditingId(item.id);
    setEditDraft({ name: item.name, value: item.value || '' });
  }

  async function saveEditClause(id) {
    if (savingClauseEdit) return;
    const patch = {
      name: editDraft.name.trim() || undefined,
      value: editDraft.value.trim(),
      status: 'confirmed',
      expectedVersion: project.version,
    };
    setSavingClauseEdit(true);
    try {
      const res = await api.updateRequirementRemote(project.id, id, patch);
      if (res?.project) replaceProject(res.project);
      setEditingId(null);
      toast('Exclusion clause updated', { description: 'Change recorded in requirement audit trail.', tone: 'success' });
    } catch (e) {
      toast('Failed to save exclusion clause', { description: e.message, tone: 'error' });
    } finally {
      setSavingClauseEdit(false);
    }
  }

  async function addExclusionClause(e) {
    e.preventDefault();
    if (addingClauseBusy || !newClause.name.trim()) return;
    const nextNum = Math.max(0, ...project.requirements.map((r) => Number(r.id.slice(1)) || 0)) + 1;
    const clause = {
      id: `R${nextNum}`,
      key: `exclusion:${Date.now()}`,
      name: newClause.name.trim(),
      value: newClause.value.trim() || 'Explicitly excluded by client',
      status: 'confirmed',
      scope: 'excluded',
      category: 'Scope Exclusions',
      priority: 'medium',
      evidence: newClause.quote.trim()
        ? [{ messageId: 'manual_clause', quote: newClause.quote.trim(), start: 0, end: newClause.quote.trim().length }]
        : [],
      explanation: 'Manually added exclusion clause confirmed with the client.',
      question: null,
      history: [
        {
          event: 'excluded',
          oldValue: null,
          newValue: newClause.value.trim() || 'Explicitly excluded by client',
          sourceMessageId: null,
          quote: newClause.quote.trim() || null,
          actor: 'user',
          timestamp: nowISO(),
        },
      ],
    };
    setAddingClauseBusy(true);
    try {
      const res = await api.addRequirementRemote(project.id, {
        ...clause,
        expectedVersion: project.version,
      });
      if (res?.project) replaceProject(res.project);
      setNewClause({ name: '', value: 'Explicitly excluded by client', quote: '' });
      setAddingClause(false);
      toast(`Added exclusion clause "${clause.name}"`, { tone: 'success' });
    } catch (err) {
      toast('Failed to add exclusion clause', { description: err.message, tone: 'error' });
    } finally {
      setAddingClauseBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        badge={
          <span className="inline-flex items-center gap-1.5 rounded-full border border-[#F21D36]/30 bg-[#F21D36]/10 px-2.5 py-0.5 text-[11px] font-semibold text-[#FF5266]">
            <ShieldCheck className="h-3 w-3" />
            Scope Boundary Control
          </span>
        }
        title="ScopeGuard"
        subtitle="Protect against silent scope creep by separating included work, pending additions, and explicitly excluded clauses."
        actions={
          <>
            <button
              type="button"
              className={cx('btn-sm !py-2', show3D ? 'btn-secondary border-[#F21D36]/45 text-ink' : 'btn-ghost')}
              onClick={() => setShow3D((v) => !v)}
            >
              <Box className="h-3.5 w-3.5 text-[#FF6678]" />
              {show3D ? 'Hide 3D Shield' : '3D Shield'}
            </button>
            {!readOnly && (
              <>
                <button type="button" className="btn-secondary btn-sm !py-2" onClick={() => setAddingClause((v) => !v)}>
                  <Plus className="h-3.5 w-3.5 text-[#FF5266]" />
                  Add Exclusion Clause
                </button>
                <button type="button" className="btn-primary btn-sm !py-2" onClick={validate} disabled={checking}>
                  {checking ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <ShieldCheck className="h-3.5 w-3.5" />}
                  Validate Scope
                </button>
              </>
            )}
          </>
        }
      />

      <ProjectPicker />

      {/* Unified ScopeGuard Boundary Telemetry Ribbon */}
      <section className="overflow-hidden rounded-2xl border border-edge bg-surface/90">
        <SegmentedBar
          heightClass="h-2"
          rounded={false}
          segments={[
            { value: items.included.length, colorClass: 'bg-[#25D98A]', label: 'included' },
            { value: items.pending.length, colorClass: 'bg-[#F4B544]', label: 'pending' },
            { value: items.excluded.length, colorClass: 'bg-[#F21D36]', label: 'excluded' },
          ]}
        />
        <div className="grid divide-y divide-edge sm:grid-cols-3 sm:divide-x sm:divide-y-0">
          {[
            { k: 'included', label: 'Included commitments', count: items.included.length, tone: 'text-[#25D98A]', dot: 'bg-[#25D98A]' },
            { k: 'pending', label: 'Pending / tentative', count: items.pending.length, tone: 'text-[#F4B544]', dot: 'bg-[#F4B544]' },
            { k: 'excluded', label: 'Explicit exclusions', count: items.excluded.length, tone: 'text-[#FF6678]', dot: 'bg-[#F21D36]' },
          ].map((seg) => (
            <button
              key={seg.k}
              type="button"
              onClick={() => setFilter(filter === seg.k ? 'all' : seg.k)}
              className={cx(
                'flex items-center justify-between px-5 py-3.5 text-left transition hover:bg-white/[0.03]',
                filter === seg.k && 'bg-[#F21D36]/[0.08]'
              )}
            >
              <div>
                <span className="inline-flex items-center gap-1.5 text-xs text-muted">
                  <span className={cx('h-1.5 w-1.5 rounded-full', seg.dot)} />
                  {seg.label}
                </span>
                <p className={cx('mt-1 text-2xl font-semibold tracking-tight tabular-nums', seg.tone)}>{seg.count}</p>
              </div>
              <span className="text-[11px] font-medium text-muted">
                {filter === seg.k ? 'Showing' : 'Filter'}
              </span>
            </button>
          ))}
        </div>
        <div className="flex items-start gap-2.5 border-t border-edge bg-[#F21D36]/[0.05] px-5 py-2.5 text-xs text-ink/90">
          <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#FF6678]" />
          <p>
            <strong className="font-semibold text-ink">Core ScopeGuard rule:</strong> Not requested does not mean excluded. Only deliverables the client explicitly rejected belong in exclusion clauses.
          </p>
        </div>
      </section>

      {/* Interactive 3D Fresnel ScopeGuard Protective Dome */}
      <AnimatePresence>
        {show3D && (
          <motion.section
            initial={{ opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, height: 0 }}
            transition={{ duration: 0.25 }}
            aria-label="Interactive 3D ScopeGuard boundary shield"
            className="space-y-2"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 px-1 text-xs">
              <div className="flex items-center gap-2">
                <span className="h-1.5 w-1.5 rounded-full bg-[#F21D36] shadow-[0_0_8px_#F21D36]" />
                <span className="font-semibold text-ink">3D ScopeGuard Boundary Field</span>
                <span className="hidden text-muted sm:inline">
                  · Included items stay inside the Fresnel dome; pending additions orbit outside until approved
                </span>
              </div>
              <span className="text-[11px] text-muted">Click any 3D layer to filter cards</span>
            </div>
            <Suspense fallback={<div className="skeleton h-[290px] w-full !rounded-2xl sm:h-[320px]" />}>
              <Workspace3DStage
                mode="scopeguard"
                heightClass="h-[280px] sm:h-[320px]"
                included={items.included}
                pending={items.pending}
                excluded={items.excluded}
                activeFilter={filter}
                pulseKey={shieldPulse}
                shieldHealthy={project.scopeCheck ? project.scopeCheck.ok : true}
                onSelectFilter={(next) => setFilter((cur) => (cur === next ? 'all' : next))}
                caption="Drag to orbit · Click any layer to filter · Validate pulses shield"
              />
            </Suspense>
          </motion.section>
        )}
      </AnimatePresence>

      {project.source === 'mock' && <MockNotice reason={project.fallbackReason} />}

      {error && (
        <p role="alert" className="rounded-xl border border-[#F21D36]/40 bg-[#F21D36]/10 px-4 py-3 text-xs text-[#FF5266]">
          {error}
        </p>
      )}

      {project.scopeCheck && (
        <div
          className={cx(
            'card p-4',
            project.scopeCheck.ok ? 'border-[#25D98A]/40' : 'border-[#F4B544]/40'
          )}
        >
          <p className="flex flex-wrap items-center gap-2 text-sm font-semibold text-ink">
            {project.scopeCheck.ok ? (
              <CheckCircle2 className="h-4 w-4 text-[#25D98A]" />
            ) : (
              <ShieldAlert className="h-4 w-4 text-[#F4B544]" />
            )}
            <span>
              {project.scopeCheck.ok
                ? 'All ScopeGuard evidence checks passed'
                : `${project.scopeCheck.issues.length} scope integrity issue(s) found`}
            </span>
            <span className="font-mono text-[11px] font-normal text-muted">
              · {project.scopeCheck.source === 'mock' ? 'local demo check' : 'backend validation'}
            </span>
          </p>
          {!project.scopeCheck.ok && (
            <ul className="mt-2.5 list-disc space-y-1 pl-5 text-xs text-muted">
              {project.scopeCheck.issues.map((i, n) => (
                <li key={n}>{i.message}</li>
              ))}
            </ul>
          )}
        </div>
      )}

      {/* Animated Add New Exclusion Clause Drawer */}
      <AnimatePresence>
        {addingClause && (
          <motion.form
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.2 }}
            onSubmit={addExclusionClause}
            className="card border-[#F21D36]/40 p-5"
          >
            <div className="mb-3 flex items-center justify-between">
              <h3 className="text-sm font-semibold text-ink">New explicit exclusion clause</h3>
              <button type="button" onClick={() => setAddingClause(false)} disabled={addingClauseBusy} className="btn-ghost btn-sm !p-1">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="label">Excluded feature / item</label>
                <input
                  className="input"
                  required
                  placeholder="e.g. Native iOS/Android Mobile App"
                  value={newClause.name}
                  onChange={(e) => setNewClause({ ...newClause, name: e.target.value })}
                  disabled={addingClauseBusy}
                />
              </div>
              <div>
                <label className="label">Exclusion clause text</label>
                <input
                  className="input"
                  placeholder="e.g. Out of scope for Phase 1 per client agreement"
                  value={newClause.value}
                  onChange={(e) => setNewClause({ ...newClause, value: e.target.value })}
                  disabled={addingClauseBusy}
                />
              </div>
            </div>
            <div className="mt-3">
              <label className="label">Client quote / reference (optional)</label>
              <input
                className="input"
                placeholder="e.g. “We only need a web storefront right now, no mobile app.”"
                value={newClause.quote}
                onChange={(e) => setNewClause({ ...newClause, quote: e.target.value })}
                disabled={addingClauseBusy}
              />
            </div>
            <div className="mt-4 flex gap-2">
              <button type="submit" disabled={addingClauseBusy} className="btn-primary btn-sm">
                {addingClauseBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
                {addingClauseBusy ? 'Saving…' : 'Save exclusion clause'}
              </button>
              <button type="button" onClick={() => setAddingClause(false)} disabled={addingClauseBusy} className="btn-secondary btn-sm">
                Cancel
              </button>
            </div>
          </motion.form>
        )}
      </AnimatePresence>

      {/* Filter Bar */}
      <div className="flex flex-wrap items-center gap-3">
        <SegmentedControl
          layoutId="scopeguard-filter"
          value={filter}
          onChange={setFilter}
          options={[
            { value: 'all', label: 'All' },
            { value: 'included', label: 'Included', count: items.included.length },
            { value: 'pending', label: 'Pending', count: items.pending.length },
            { value: 'excluded', label: 'Excluded', count: items.excluded.length },
          ]}
        />

        <select
          className="input !w-auto !py-1.5 text-xs"
          value={category}
          onChange={(e) => setCategory(e.target.value)}
          aria-label="Filter by category"
        >
          <option value="all">All categories</option>
          {categories.map((c) => (
            <option key={c}>{c}</option>
          ))}
        </select>
      </div>

      {/* Sections */}
      <div className="space-y-8">
        {SECTIONS.filter((s) => filter === 'all' || filter === s.key).map((s) => {
          const Icon = s.icon;
          const list = visible(s.key);
          return (
            <section key={s.key}>
              <div className="mb-3 flex items-center justify-between gap-2">
                <div>
                  <h2 className="flex items-center gap-2 text-base font-semibold tracking-tight text-ink">
                    <Icon className={cx('h-4 w-4', s.iconColor)} />
                    <span>{s.title}</span>
                    <span className="text-xs font-medium tabular-nums text-muted">({list.length})</span>
                  </h2>
                  <p className="mt-0.5 text-xs text-muted">{s.hint}</p>
                </div>
              </div>

              {list.length ? (
                <div className="grid gap-3.5 md:grid-cols-2">
                  {list.map((i) => {
                    const isEditing = editingId === i.id;
                    return (
                      <SpotlightCard
                        as="article"
                        key={i.id}
                        tone={s.spotTone}
                        className={cx('card border-l-[3px] p-4', s.border)}
                      >
                        <div className="flex flex-wrap items-center gap-2">
                          <StatusBadge status={i.status} />
                          <ScopeBadge scope={i.scope} />
                          {i.proposed && <TypeBadge type="Add" />}
                          <span className="font-mono text-[11px] text-muted">{i.category}</span>
                          {s.key === 'excluded' && !isEditing && !readOnly && (
                            <button
                              type="button"
                              onClick={() => startEditClause(i)}
                              className="btn-ghost btn-sm ml-auto"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                              Edit clause
                            </button>
                          )}
                        </div>

                        {isEditing ? (
                          <div className="mt-3 space-y-2.5">
                            <input
                              className="input !py-1.5 text-xs font-semibold"
                              value={editDraft.name}
                              onChange={(e) => setEditDraft({ ...editDraft, name: e.target.value })}
                              disabled={savingClauseEdit}
                            />
                            <textarea
                              className="input min-h-[68px] text-xs"
                              value={editDraft.value}
                              onChange={(e) => setEditDraft({ ...editDraft, value: e.target.value })}
                              disabled={savingClauseEdit}
                            />
                            <div className="flex gap-2">
                              <button type="button" onClick={() => saveEditClause(i.id)} disabled={savingClauseEdit} className="btn-primary btn-sm">
                                {savingClauseEdit ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
                                {savingClauseEdit ? 'Saving…' : 'Save'}
                              </button>
                              <button type="button" onClick={() => setEditingId(null)} disabled={savingClauseEdit} className="btn-secondary btn-sm">
                                Cancel
                              </button>
                            </div>
                          </div>
                        ) : (
                          <>
                            <h3 className="mt-2.5 text-sm font-semibold text-ink">{i.name}</h3>
                            {i.value && <p className="mt-1 text-xs text-ink/90">{i.value}</p>}
                            <div className="mt-3">
                              <EvidenceQuote evidence={i.evidence} />
                            </div>
                            <p className="mt-2.5 text-xs leading-relaxed text-muted">{i.explanation}</p>
                            {i.proposed && (
                              <Link
                                to="/app/replies"
                                className="mt-2.5 inline-block text-xs font-semibold text-[#FF6678] hover:underline"
                              >
                                Review proposal in Client Replies →
                              </Link>
                            )}
                          </>
                        )}
                      </SpotlightCard>
                    );
                  })}
                </div>
              ) : (
                <p className="card p-5 text-xs text-muted">{EMPTY[s.key]}</p>
              )}
            </section>
          );
        })}
      </div>

      {missingCount > 0 && (
        <p className="text-xs text-muted">
          {missingCount} missing decision(s) are open gaps, not scope items yet. Inspect them in the{' '}
          <Link className="font-semibold text-[#FF5266] hover:underline" to={`/app/analysis/${project.id}`}>
            Analysis Workspace →
          </Link>
        </p>
      )}
    </div>
  );
}
