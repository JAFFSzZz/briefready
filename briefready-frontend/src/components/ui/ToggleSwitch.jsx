import { cx } from '../../utils/helpers';

/**
 * Accessible reusable switch control (ARIA role="switch").
 */
export default function ToggleSwitch({
  checked,
  onChange,
  disabled = false,
  size = 'md',
  label,
  className = '',
}) {
  const isSm = size === 'sm';
  return (
    <button
      type="button"
      role="switch"
      aria-checked={Boolean(checked)}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={cx(
        'relative inline-flex shrink-0 items-center rounded-full transition-colors disabled:cursor-not-allowed disabled:opacity-50',
        isSm ? 'h-4 w-8' : 'h-5 w-9',
        checked ? 'bg-[#F21D36]' : 'bg-edge',
        className
      )}
    >
      <span
        className={cx(
          'inline-block transform rounded-full bg-white shadow transition-transform',
          isSm ? 'h-3 w-3' : 'h-3.5 w-3.5',
          checked ? (isSm ? 'translate-x-4' : 'translate-x-4') : 'translate-x-1'
        )}
      />
    </button>
  );
}
