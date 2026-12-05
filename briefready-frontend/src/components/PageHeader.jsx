export default function PageHeader({ title, subtitle, badge, actions }) {
  return (
    <div className="mb-6 flex flex-col gap-3 border-b border-edge/60 pb-5 sm:flex-row sm:items-end sm:justify-between">
      <div>
        {badge && <div className="mb-2">{badge}</div>}
        <h1 className="text-2xl font-semibold tracking-[-0.03em] text-ink sm:text-[30px]">{title}</h1>
        {subtitle && <p className="mt-1 max-w-2xl text-sm leading-relaxed text-muted">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}
