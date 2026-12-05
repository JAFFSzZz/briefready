import { FileSearch } from 'lucide-react';
import EmptyState from './EmptyState';

export default function NoProject({ text = 'Analyze a client request first. This workspace operates on a saved project.' }) {
  return (
    <EmptyState
      icon={FileSearch}
      title="No active project yet"
      text={text}
      actionLabel="Start New Analysis"
      to="/app/new"
    />
  );
}
