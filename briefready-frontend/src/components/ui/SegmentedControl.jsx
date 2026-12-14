import { motion } from 'framer-motion';
import { cx } from '../../utils/helpers';

/**
 * Reusable segmented control / filter bar with optional Framer Motion shared-pill spring animation.
 * options: Array<{ value: string, label: string, count?: number, icon?: Component }>
 */
export default function SegmentedControl({
  options = [],
  value,
  onChange,
  layoutId,
  fullWidth = false,
  size = 'sm',
  className = '',
}) {
  const safeOptions = Array.isArray(options) ? options : [];
  return (
    <div
      className={cx(
        'inline-flex flex-wrap items-center gap-1 rounded-xl border border-edge bg-surface p-1',
        fullWidth && 'grid',
        className
      )}
      style={fullWidth ? { gridTemplateColumns: `repeat(${Math.max(1, safeOptions.length)}, minmax(0, 1fr))` } : undefined}
    >
      {safeOptions.map((opt) => {
        const active = opt.value === value;
        const Icon = opt.icon;
        return (
          <button
            key={opt.value}
            type="button"
            onClick={() => onChange(opt.value)}
            aria-pressed={active}
            className={cx(
              'relative inline-flex items-center justify-center gap-1.5 rounded-lg font-medium transition-colors',
              size === 'md' ? 'px-3.5 py-2 text-xs font-semibold' : 'px-3 py-1.5 text-xs',
              active ? 'text-white' : 'text-muted hover:text-ink'
            )}
          >
            {active &&
              (layoutId ? (
                <motion.span
                  layoutId={layoutId}
                  transition={{ type: 'spring', stiffness: 400, damping: 32 }}
                  className="absolute inset-0 rounded-lg bg-[#F21D36] shadow-[0_0_14px_rgba(242,29,54,0.35)]"
                />
              ) : (
                <span className="absolute inset-0 rounded-lg bg-[#F21D36]" />
              ))}
            <span className="relative z-10 inline-flex items-center gap-1.5">
              {Icon && <Icon className="h-3.5 w-3.5" />}
              <span>{opt.label}</span>
              {typeof opt.count === 'number' && (
                <span className={cx('tabular-nums text-[11px]', active ? 'text-white/85' : 'opacity-75')}>
                  {opt.count}
                </span>
              )}
            </span>
          </button>
        );
      })}
    </div>
  );
}
