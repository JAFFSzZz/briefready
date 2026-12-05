import { buildSegments } from '../utils/highlight';
import { cx } from '../utils/helpers';

export default function AnnotatedText({
  text,
  requirements,
  messageId = 'msg_1',
  selectedId,
  flashId,
  onSelect,
}) {
  const segments = buildSegments(text, requirements, messageId);
  const reqMap = Object.fromEntries((requirements || []).map((r) => [r.id, r]));

  return (
    <p className="whitespace-pre-wrap break-words text-[15px] leading-9 text-ink">
      {segments.map((s, i) => {
        if (!s.reqId) return <span key={i}>{s.text}</span>;
        const req = reqMap[s.reqId];
        const isSelected = selectedId === s.reqId;
        const isFlashing = flashId === s.reqId;

        const tone =
          s.status === 'confirmed'
            ? 'bg-[#25D98A]/18 text-ink border-b-2 border-solid border-[#25D98A] hover:bg-[#25D98A]/28'
            : s.status === 'conflict'
              ? 'bg-[#F21D36]/24 text-ink border-b-2 border-solid border-[#F21D36] hover:bg-[#F21D36]/34'
              : 'bg-[#F4B544]/16 text-ink underline decoration-[#F4B544] decoration-dashed decoration-2 underline-offset-[5px] hover:bg-[#F4B544]/26';

        const dotColor =
          s.status === 'confirmed'
            ? 'bg-[#25D98A]'
            : s.status === 'conflict'
              ? 'bg-[#F21D36]'
              : 'bg-[#F4B544]';

        return (
          <span key={`${s.reqId}-${i}`} className="group relative inline">
            <button
              id={`hl-${s.reqId}`}
              type="button"
              onClick={() => onSelect?.(s.reqId)}
              aria-pressed={isSelected}
              className={cx(
                'mx-0.5 inline rounded-md px-1.5 py-0.5 text-left font-medium transition-all duration-150',
                tone,
                isSelected && 'ring-2 ring-[#F21D36] ring-offset-1 ring-offset-surface',
                isFlashing && 'animate-highlight-flash'
              )}
            >
              {s.text}
            </button>
            {req && (
              <span
                role="tooltip"
                className="pointer-events-none absolute -top-9 left-1/2 z-30 hidden -translate-x-1/2 whitespace-nowrap rounded-lg border border-edge bg-panel px-2.5 py-1 text-[11px] font-medium text-ink shadow-xl group-hover:inline-flex group-focus-within:inline-flex items-center gap-1.5"
              >
                <span className={cx('h-1.5 w-1.5 rounded-full', dotColor)} />
                <span>{req.name}</span>
                <span className="text-muted capitalize">· {req.status}</span>
              </span>
            )}
          </span>
        );
      })}
    </p>
  );
}
