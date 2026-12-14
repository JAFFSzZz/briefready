import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight, History, Plus, Search, Trash2 } from 'lucide-react';
import PageHeader from '../components/PageHeader';
import InfoTooltip from '../components/ui/InfoTooltip';
import EmptyState from '../components/EmptyState';
import SegmentedControl from '../components/ui/SegmentedControl';
import { SourceBadge, StatusPill } from '../components/StatusBadge';
import { useAuth } from '../hooks/AuthContext';
import { useProjects } from '../hooks/ProjectsContext';
import { useToast } from '../hooks/ToastContext';
import { computeReadiness, projectStats, projectStatus } from '../utils/project';
import { cx, formatDate } from '../utils/helpers';

const STATUS_FILTERS = [
  { value: 'all', label: 'All projects' },
  { value: 'amber', label: 'Needs clarification' },
  { value: 'green', label: 'Brief ready' },
  { value: 'red', label: 'Conflicts' },
];

export default function HistoryPage() {
  const navigate = useNavigate();
  const { isDemo } = useAuth();
  const { projects, activeProject, setActiveId, deleteProject } = useProjects();
  const { toast } = useToast();

  const [query, setQuery] = useState('');
  const [toneFilter, setToneFilter] = useState('all');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return projects.filter((p) => {
      const st = projectStatus(p);
      const matchTone = toneFilter === 'all' || st.tone === toneFilter;
      const matchQuery =
        !q ||
        p.name.toLowerCase().includes(q) ||
        (p.category || '').toLowerCase().includes(q) ||
        (p.messages?.[0]?.text || '').toLowerCase().includes(q);
      return matchTone && matchQuery;
    });
  }, [projects, query, toneFilter]);

  return (
    <div className="space-y-6">
      <PageHeader
        badge={
          <span className="inline-flex items-center gap-1.5 rounded-full border border-[#F21D36]/30 bg-[#F21D36]/10 px-2.5 py-0.5 text-[11px] font-medium text-[#FF6678]">
            <History className="h-3 w-3" />
            Project Archive
            <InfoTooltip
              label="About Change History"
              side="bottom"
              text="Track approved changes to project scope and saved project analyses."
            />
          </span>
        }
        title="Analysis history"
        subtitle="All project scope analyses saved in your authenticated BREIFLEY account. Search, filter, or jump straight back into any workspace."
        actions={
          !isDemo && (
            <Link to="/app/new" className="btn-primary btn-sm !py-2">
              <Plus className="h-3.5 w-3.5" />
              New Analysis
            </Link>
          )
        }
      />

      {projects.length ? (
        <>
          {/* Linear-style Filter & Search Toolbar */}
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <SegmentedControl
              options={STATUS_FILTERS}
              value={toneFilter}
              onChange={setToneFilter}
              layoutId="history-filter"
            />

            <div className="relative sm:w-64">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted" />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search saved analyses…"
                className="input !py-1.5 !pl-8 !text-xs"
              />
            </div>
          </div>

          {filtered.length ? (
            <div className="overflow-hidden rounded-2xl border border-edge bg-surface/90 divide-y divide-edge">
              {filtered.map((p) => {
                const st = projectStatus(p);
                const stats = projectStats(p);
                const readiness = computeReadiness(p);
                const isCurrent = p.id === activeProject?.id;
                return (
                  <div
                    key={p.id}
                    className={cx(
                      'flex flex-col gap-3 p-4 transition hover:bg-white/[0.025] sm:flex-row sm:items-center',
                      isCurrent && 'bg-[#F21D36]/[0.04]'
                    )}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="truncate text-sm font-semibold text-ink">{p.name}</h3>
                        {isCurrent && (
                          <span className="rounded-full bg-[#F21D36]/15 px-2 py-0.5 text-[10px] font-medium text-[#FF6678]">
                            Active
                          </span>
                        )}
                        <StatusPill tone={st.tone}>{st.label}</StatusPill>
                        <SourceBadge source={p.source} />
                      </div>

                      <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs tabular-nums text-muted">
                        <span>{p.category || 'General'}</span>
                        <span className="text-[#25D98A]">{stats.confirmed} confirmed</span>
                        <span className="text-[#F4B544]">{stats.unclear} unclear</span>
                        <span className="text-[#FF6678]">{stats.missing} missing</span>
                        <span>{formatDate(p.createdAt)}</span>
                      </div>
                    </div>

                    {/* Readiness Mini Track */}
                    <div className="flex items-center gap-2.5 sm:mr-2">
                      <div className="h-1.5 w-20 overflow-hidden rounded-full bg-panel">
                        <div
                          className="h-full rounded-full bg-gradient-to-r from-[#F21D36] to-[#25D98A]"
                          style={{ width: `${readiness.score}%` }}
                        />
                      </div>
                      <span className="text-xs font-semibold tabular-nums text-ink">{readiness.score}%</span>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      <Link to={`/app/analysis/${p.id}`} className="btn-primary btn-sm">
                        Workspace
                        <ArrowRight className="h-3.5 w-3.5" />
                      </Link>
                      <button
                        type="button"
                        onClick={() => {
                          setActiveId(p.id);
                          navigate('/app');
                        }}
                        className="btn-secondary btn-sm"
                      >
                        Dashboard
                      </button>
                      <Link to="/app/briefs" onClick={() => setActiveId(p.id)} className="btn-ghost btn-sm">
                        Brief
                      </Link>
                      {!isDemo && p.currentUserRole !== 'viewer' && (
                        <button
                          type="button"
                          className="btn-ghost btn-sm !px-2 hover:!text-[#F21D36]"
                          aria-label={`Delete ${p.name}`}
                          onClick={async () => {
                            if (window.confirm(`Delete "${p.name}"? This cannot be undone.`)) {
                              try {
                                await deleteProject(p.id);
                                toast(`Deleted "${p.name}"`, { tone: 'info' });
                              } catch (e) {
                                toast('Could not delete project', { description: e.message, tone: 'error' });
                              }
                            }
                          }}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="card p-10 text-center text-xs text-muted">
              No saved analyses match your current filter.
            </div>
          )}
        </>
      ) : (
        <EmptyState
          icon={History}
          title="No saved analyses"
          text="Start a new analysis or pick a starter template to populate your project history."
          actionLabel="New Analysis"
          to="/app/new"
        />
      )}
    </div>
  );
}
