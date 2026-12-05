import { FlaskConical } from 'lucide-react';

export default function MockNotice({ reason, what = 'analysis' }) {
  return (
    <div className="mb-5 flex items-start gap-3 rounded-xl border border-[#F4B544]/25 bg-[#F4B544]/[0.07] px-4 py-3 text-xs leading-relaxed text-[#F4B544]">
      <FlaskConical className="mt-0.5 h-4 w-4 shrink-0" />
      <p>
        <strong className="font-semibold text-ink">Frontend demonstration {what}.</strong>{' '}
        <span className="text-muted">
          The backend API was not reachable{reason ? ` (${reason})` : ''}, so local deterministic rules were used.
          Every quote still points to exact character offsets in the client message. Connect the Express API in Settings for live AI processing.
        </span>
      </p>
    </div>
  );
}
