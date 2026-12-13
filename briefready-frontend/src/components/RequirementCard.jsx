import { useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { ChevronDown, ChevronUp, Crosshair, History, Loader2, Pencil, Save, X } from 'lucide-react';
import { StatusBadge, ScopeBadge } from './StatusBadge';
import EvidenceQuote from './EvidenceQuote';
import HistoryList from './HistoryList';
import { useToast } from '../hooks/ToastContext';
import { cx } from '../utils/helpers';

export default function RequirementCard({ req, selected, onSave, onLocate, compact = false, readOnly = false }) {
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [expanded, setExpanded] = useState(!compact);
  const [showHistory, setShowHistory] = useState(false);
  const [draft, setDraft] = useState({ name: req.name, value: req.value, status: req.status });
  const { toast } = useToast();

  const hasSource = req.evidence?.length > 0;

  function startEdit() {
    setDraft({ name: req.name, value: req.value, status: req.status });
    setEditing(true);
    setExpanded(true);
  }

  async function save() {
    if (saving) return;
    const nextName = draft.name.trim() || req.name;
    setSaving(true);
    try {
      await onSave(req.id, {
        name: nextName,
        value: draft.value,
        status: draft.status,
      });
      setEditing(false);
      toast(`Updated "${nextName}"`, {
        description: 'Previous value preserved in requirement history.',
        tone: 'success',
      });
    } catch {
      // Keep editor open with user draft preserved; caller displays the failure toast.
    } finally {
      setSaving(false);
    }
  }

  const statusChrome =
    req.status === 'confirmed'
      ? 'border-l-[#25D98A] bg-gradient-to-r from-[#25D98A]/[0.04] via-transparent to-transparent'
      : req.status === 'unclear'
        ? 'border-l-[#F4B544] bg-gradient-to-r from-[#F4B544]/[0.05] via-transparent to-transparent'
        : req.status === 'missing' || req.status === 'conflict'
          ? 'border-l-[#F21D36] bg-gradient-to-r from-[#F21D36]/[0.05] via-transparent to-transparent'
          : 'border-l-edge';

  return (
    <article
      id={`req-${req.id}`}
      className={cx(
        'card border-l-[3px] p-4 transition-all duration-200',
        statusChrome,
        selected && 'border-[#F21D36]/75 ring-1 ring-[#F21D36]/55 shadow-red-soft'
      )}
    >
      <div className="flex flex-wrap items-center gap-2">
        <StatusBadge status={req.status} />
        {req.status === 'confirmed' && <ScopeBadge scope={req.scope} />}
        <span className="font-mono text-[11px] text-muted">
          {req.id} · {req.category}
        </span>

        <div className="ml-auto flex items-center gap-1">
          {hasSource && onLocate && !editing && (
            <button
              type="button"
              onClick={() => onLocate(req.id)}
              className="btn-ghost btn-sm !text-[#FF6678] hover:!bg-[#F21D36]/12"
              title="Highlight matching phrase in original client message"
            >
              <Crosshair className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Locate quote</span>
            </button>
          )}
          {!editing && !readOnly && (
            <button type="button" onClick={startEdit} className="btn-ghost btn-sm">
              <Pencil className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Edit</span>
            </button>
          )}
          {!editing && (
            <button
              type="button"
              onClick={() => setExpanded((v) => !v)}
              aria-expanded={expanded}
              aria-label={expanded ? 'Collapse details' : 'Expand details'}
              className="btn-ghost btn-sm !px-1.5"
            >
              {expanded ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
            </button>
          )}
        </div>
      </div>

      {editing ? (
        <div className="mt-3.5 space-y-3">
          <div>
            <label className="label">Title</label>
            <input
              className="input"
              value={draft.name}
              onChange={(e) => setDraft({ ...draft, name: e.target.value })}
              disabled={saving}
            />
          </div>
          <div>
            <label className="label">Value</label>
            <textarea
              className="input min-h-[76px]"
              value={draft.value}
              onChange={(e) => setDraft({ ...draft, value: e.target.value })}
              placeholder="Extracted value or clarified detail"
              disabled={saving}
            />
          </div>
          <div>
            <label className="label">Status</label>
            <select
              className="input"
              value={draft.status}
              onChange={(e) => setDraft({ ...draft, status: e.target.value })}
              disabled={saving}
            >
              {['confirmed', 'unclear', 'missing', 'proposed', 'deferred', 'conflict'].map((s) => (
                <option key={s} value={s}>
                  {s[0].toUpperCase() + s.slice(1)}
                </option>
              ))}
            </select>
          </div>
          <p className="text-xs text-muted">
            Recorded as a manual user edit. The previous value stays preserved in history.
          </p>
          <div className="flex gap-2">
            <button type="button" onClick={save} disabled={saving} className="btn-primary btn-sm">
              {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
              {saving ? 'Saving…' : 'Save changes'}
            </button>
            <button type="button" onClick={() => setEditing(false)} disabled={saving} className="btn-secondary btn-sm">
              <X className="h-3.5 w-3.5" />
              Cancel
            </button>
          </div>
        </div>
      ) : (
        <>
          <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
            {hasSource && onLocate ? (
              <button
                type="button"
                onClick={() => onLocate(req.id)}
                className="text-left text-[15px] font-semibold text-ink transition hover:text-[#FF6678]"
              >
                {req.name}
              </button>
            ) : (
              <h3 className="text-[15px] font-semibold text-ink">{req.name}</h3>
            )}

            {req.status === 'missing' && (
              <span className="rounded-md bg-[#F21D36]/14 px-2 py-0.5 text-[10px] font-semibold text-[#FF6678]">
                Decision needed
              </span>
            )}
            {req.status === 'unclear' && req.priority === 'high' && (
              <span className="rounded-md bg-[#F4B544]/14 px-2 py-0.5 text-[10px] font-semibold text-[#F4B544]">
                High risk
              </span>
            )}
          </div>
          {req.value && <p className="mt-1 text-sm text-ink/90">{req.value}</p>}

          <AnimatePresence initial={false}>
            {expanded && (
              <motion.div
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: 'auto' }}
                exit={{ opacity: 0, height: 0 }}
                transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
                className="overflow-hidden"
              >
                <div className="mt-3 space-y-3">
                  <EvidenceQuote evidence={req.evidence} />
                  <p className="text-xs leading-relaxed text-muted">
                    <span className="font-semibold text-ink">Reasoning: </span>
                    {req.explanation}
                  </p>
                  <div className="flex items-center justify-between pt-0.5">
                    <button
                      type="button"
                      onClick={() => setShowHistory(!showHistory)}
                      className="inline-flex items-center gap-1.5 text-xs font-medium text-[#FF6678] transition hover:underline"
                    >
                      <History className="h-3.5 w-3.5" />
                      {showHistory ? 'Hide' : 'Show'} audit trail ({req.history.length})
                    </button>
                  </div>
                  {showHistory && (
                    <div className="rounded-xl border border-edge bg-surface p-3">
                      <HistoryList items={[...req.history].reverse()} />
                    </div>
                  )}
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </>
      )}
    </article>
  );
}
