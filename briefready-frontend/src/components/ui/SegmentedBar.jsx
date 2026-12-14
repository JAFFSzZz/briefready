import { cx } from '../../utils/helpers';

/**
 * Reusable proportional multi-segment distribution bar.
 * segments: Array<{ value: number, colorClass: string, label: string }>
 */
export default function SegmentedBar({ segments = [], heightClass = 'h-2', rounded = true, className = '' }) {
  const safeSegments = Array.isArray(segments) ? segments : [];
  const total = Math.max(
    1,
    safeSegments.reduce((sum, s) => sum + Math.max(0, Number(s.value) || 0), 0)
  );
  const ariaLabel = safeSegments.map((s) => `${s.value} ${s.label}`).join(', ');

  return (
    <div
      role="img"
      aria-label={ariaLabel}
      className={cx(
        'flex w-full overflow-hidden bg-panel',
        heightClass,
        rounded && 'rounded-full ring-1 ring-inset ring-edge/80',
        className
      )}
    >
      {safeSegments.map((seg) => {
        const pct = (Math.max(0, Number(seg.value) || 0) / total) * 100;
        return (
          <div
            key={seg.label}
            style={{ width: `${pct}%` }}
            className={cx('h-full transition-all duration-500', seg.colorClass)}
          />
        );
      })}
    </div>
  );
}
