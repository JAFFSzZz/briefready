import { useEffect, useMemo, useState } from 'react';
import { Check } from 'lucide-react';
import CopyButton from './CopyButton';
import { buildChecklist } from '../utils/brief';
import { load, save } from '../utils/storage';
import { cx } from '../utils/helpers';

/**
 * Reusable interactive deliverables & sign-off checklist shared across Dashboard and Project Brief.
 */
export default function DeliverablesChecklist({
  project,
  showProgress = true,
  compact = false,
  headerText = 'Interactive verification checklist for the active scope.',
}) {
  const storageKey = project?.id ? `checklist_${project.id}` : null;
  const [checkedMap, setCheckedMap] = useState(() => (storageKey ? load(storageKey, {}) : {}));

  useEffect(() => {
    setCheckedMap(storageKey ? load(storageKey, {}) : {});
  }, [storageKey]);

  useEffect(() => {
    if (storageKey) save(storageKey, checkedMap);
  }, [storageKey, checkedMap]);

  const lines = useMemo(() => {
    if (!project) return [];
    return buildChecklist(project)
      .split('\n')
      .filter((l) => l.startsWith('[ ] '))
      .map((l) => l.slice(4));
  }, [project]);

  const checkedCount = lines.filter((_, i) => Boolean(checkedMap[`${project?.id}-${i}`])).length;
  const pct = lines.length ? Math.round((checkedCount / lines.length) * 100) : 0;

  if (!lines.length) {
    return <p className="text-xs text-muted">No checklist items available yet.</p>;
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs tabular-nums text-muted">
          {showProgress ? `${checkedCount} of ${lines.length} items checked` : headerText}
        </p>
        <CopyButton
          text={() => (project ? buildChecklist(project) : '')}
          label="Copy checklist"
          toastTitle="Copied deliverables checklist"
          className="no-print btn-secondary btn-sm"
        />
      </div>

      {showProgress && (
        <div className="no-print h-1.5 w-full overflow-hidden rounded-full bg-surface">
          <div
            className="h-full rounded-full bg-[#25D98A] transition-all duration-300"
            style={{ width: `${pct}%` }}
          />
        </div>
      )}

      <ul className={compact ? 'space-y-1.5' : 'space-y-2'}>
        {lines.map((line, i) => {
          const key = `${project?.id}-${i}`;
          const done = Boolean(checkedMap[key]);
          return (
            <li key={key}>
              <button
                type="button"
                onClick={() => setCheckedMap((prev) => ({ ...prev, [key]: !prev[key] }))}
                className={cx(
                  'surface-box flex w-full items-center gap-3 text-left text-xs transition hover:border-[#F21D36]/45',
                  compact ? 'px-3 py-2' : 'px-3.5 py-2.5'
                )}
              >
                <span
                  className={cx(
                    'grid h-4 w-4 shrink-0 place-items-center rounded border transition',
                    done ? 'border-[#25D98A] bg-[#25D98A] text-[#080809]' : 'border-edge'
                  )}
                >
                  {done && <Check className="h-3 w-3" strokeWidth={3} />}
                </span>
                <span className={cx(done ? 'text-muted line-through' : 'text-ink')}>{line}</span>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
