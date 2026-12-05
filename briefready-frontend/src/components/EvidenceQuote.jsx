import { Quote } from 'lucide-react';
import { cx } from '../utils/helpers';

export default function EvidenceQuote({ evidence }) {
  if (!evidence?.length) {
    return (
      <p className="rounded-xl border border-dashed border-edge bg-surface/60 px-3 py-2 text-xs text-muted">
        No source quote found — this decision was not mentioned in the client’s message.
      </p>
    );
  }
  return (
    <div className="space-y-2">
      {evidence.map((e, i) => (
        <blockquote
          key={i}
          className={cx(
            'flex items-start gap-2.5 rounded-xl border px-3 py-2.5 text-xs leading-relaxed',
            e.role === 'conflicting'
              ? 'border-[#F21D36]/45 bg-[#F21D36]/10 text-ink'
              : 'border-edge bg-surface text-ink'
          )}
        >
          <Quote
            className={cx(
              'mt-0.5 h-3.5 w-3.5 shrink-0',
              e.role === 'conflicting' ? 'text-[#F21D36]' : 'text-[#FF5266]'
            )}
          />
          <div className="min-w-0 flex-1">
            <span className="font-medium">“{e.quote}”</span>
            <span className="mt-1 block font-mono text-[10px] text-muted">
              {e.messageId} · chars {e.start}–{e.end}
              {e.role === 'conflicting' ? ' · CONFLICTING QUOTE' : ''}
            </span>
          </div>
        </blockquote>
      ))}
    </div>
  );
}
