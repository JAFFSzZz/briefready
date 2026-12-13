import { EVENT_LABELS } from '../utils/project';
import { formatDateTime } from '../utils/helpers';

export default function HistoryList({ items, showName = false }) {
  if (!items.length) return <p className="text-xs text-muted">No history events yet.</p>;
  return (
    <ol className="space-y-3 border-l border-edge pl-4">
      {items.map((h, i) => (
        <li key={i} className="relative text-xs">
          <span className="absolute -left-[21px] top-1 h-2 w-2 rounded-full bg-[#F21D36] ring-4 ring-surface" />
          <p className="font-medium text-ink">
            {showName && <span className="text-muted">{h.reqName}: </span>}
            {EVENT_LABELS[h.event] || h.event}
            <span className="ml-2 font-mono text-[10px] font-normal text-muted">
              {formatDateTime(h.timestamp)} ·{' '}
              {h.actor === 'user'
                ? h.proposedBy
                  ? `applied by ${h.actorName || 'user'} (proposed by ${h.proposedBy})`
                  : h.actorName
                    ? `edited by ${h.actorName}`
                    : 'user edit'
                : h.actor}
            </span>
          </p>
          {(h.oldValue || h.newValue) && h.oldValue !== h.newValue && (
            <p className="mt-0.5 text-muted">
              {h.oldValue && <span className={h.superseded ? 'line-through opacity-75' : ''}>{h.oldValue}</span>}
              {h.oldValue && h.newValue && <span className="mx-1.5 text-[#FF5266]">→</span>}
              {h.newValue && <span className="font-medium text-ink">{h.newValue}</span>}
            </p>
          )}
          {h.quote && (
            <p className="mt-0.5 italic text-muted">
              “{h.quote}” <span className="font-mono text-[10px]">({h.sourceMessageId})</span>
            </p>
          )}
        </li>
      ))}
    </ol>
  );
}
