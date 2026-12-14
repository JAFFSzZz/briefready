import { FolderKanban } from 'lucide-react';
import { useProjects } from '../hooks/ProjectsContext';

export default function ProjectPicker({ label = 'Active project' }) {
  const { projects, activeProject, setActiveId } = useProjects();
  const safeProjects = Array.isArray(projects) ? projects : [];
  if (!safeProjects.length) return null;
  return (
    <div className="no-print mb-5 flex flex-wrap items-center gap-3">
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-muted">
        <FolderKanban className="h-3.5 w-3.5 text-[#FF5266]" />
        {label}
      </span>
      <select
        aria-label={label}
        className="input max-w-xs !py-1.5 !text-xs font-medium"
        value={activeProject?.id || ''}
        onChange={(e) => setActiveId(e.target.value)}
      >
        {safeProjects.map((p) => (
          <option key={p.id} value={p.id}>
            {p.name}
            {p.category ? ` · ${p.category}` : ''}
          </option>
        ))}
      </select>
    </div>
  );
}
