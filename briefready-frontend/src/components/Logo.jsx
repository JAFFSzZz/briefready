import { Link } from 'react-router-dom';
import { FileCheck2 } from 'lucide-react';

export default function Logo({ to = '/', compact = false }) {
  return (
    <Link to={to} className="group inline-flex items-center gap-2.5 font-display font-bold tracking-tight">
      <span className="relative grid h-8 w-8 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-[#F21D36] to-[#A90D22] text-white shadow-red-glow transition group-hover:scale-105">
        <FileCheck2 className="h-4 w-4" strokeWidth={2.4} />
      </span>
      {!compact && (
        <span className="text-[16px] tracking-tight text-ink">
          Brief<span className="text-[#FF5266]">Ready</span>
        </span>
      )}
    </Link>
  );
}
