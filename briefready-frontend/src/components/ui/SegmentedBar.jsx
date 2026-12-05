import { cx } from '../../utils/helpers';

/**
 * Reusable proportional multi-segment distribution bar.
 * segments: Array<{ value: number, colorClass: string, label: string }>
 */
export default function SegmentedBar({ segments, heightClass = 'h-2', rounded = true, className = '' }) {
  const total = Math.max(
    1,
    segments.reduce((sum, s) => sum + Math.max(0, Number(s.value) || 0), 0)
  );
  const ariaLabel = segments.map((s) => `${s.value} ${s.label}`).join(', ');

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
      {segments.map((seg) => {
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
