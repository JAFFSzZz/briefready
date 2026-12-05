import { Inbox } from 'lucide-react';
import { Link } from 'react-router-dom';

export default function EmptyState({ title, text, actionLabel, to, onAction, icon: Icon = Inbox, secondary }) {
  return (
    <div className="card flex flex-col items-center px-6 py-14 text-center">
      <span className="grid h-12 w-12 place-items-center rounded-2xl border border-[#F21D36]/30 bg-[#F21D36]/10 text-[#FF5266] shadow-red-soft">
        <Icon className="h-6 w-6" />
      </span>
      <h3 className="mt-4 font-display text-base font-bold text-ink">{title}</h3>
      <p className="mt-1.5 max-w-md text-sm text-muted">{text}</p>
      <div className="mt-6 flex flex-wrap justify-center gap-2.5">
        {actionLabel &&
          (to ? (
            <Link to={to} className="btn-primary">
              {actionLabel}
            </Link>
          ) : (
            <button type="button" onClick={onAction} className="btn-primary">
              {actionLabel}
            </button>
          ))}
        {secondary}
      </div>
    </div>
  );
}
