import { lazy, Suspense } from 'react';
import { Link, Route, Routes } from 'react-router-dom';
import AppLayout from './layouts/AppLayout';

// Route-level code splitting: each page loads on demand for fast initial paint
const Landing = lazy(() => import('./pages/Landing'));
const AuthPage = lazy(() => import('./pages/AuthPage'));
const Dashboard = lazy(() => import('./pages/Dashboard'));
const NewAnalysis = lazy(() => import('./pages/NewAnalysis'));
const AnalysisResults = lazy(() => import('./pages/AnalysisResults'));
const ScopeGuard = lazy(() => import('./pages/ScopeGuard'));
const ProjectBrief = lazy(() => import('./pages/ProjectBrief'));
const ClientReplies = lazy(() => import('./pages/ClientReplies'));
const SettingsPage = lazy(() => import('./pages/SettingsPage'));
const Templates = lazy(() => import('./pages/Templates'));
const HistoryPage = lazy(() => import('./pages/HistoryPage'));

function RouteLoader() {
  return (
    <div className="flex min-h-[50vh] items-center justify-center p-6">
      <div className="flex items-center gap-3 rounded-xl border border-edge bg-surface px-4 py-2.5 text-xs text-muted">
        <span className="h-2 w-2 animate-pulse rounded-full bg-[#F21D36] shadow-[0_0_8px_#F21D36]" />
        <span>Loading view…</span>
      </div>
    </div>
  );
}

function NotFound() {
  return (
    <div className="grid min-h-screen place-items-center bg-canvas p-6 text-center text-ink">
      <div className="card max-w-md p-8">
        <p className="text-5xl font-bold tracking-tight text-[#F21D36]">404</p>
        <p className="mt-2 text-sm text-muted">That page does not exist in BriefReady.</p>
        <div className="mt-6 flex justify-center gap-2">
          <Link to="/app" className="btn-primary">
            Open Workspace
          </Link>
          <Link to="/" className="btn-secondary">
            Home
          </Link>
        </div>
      </div>
    </div>
  );
}

export default function App() {
  return (
    <Suspense fallback={<RouteLoader />}>
      <Routes>
        <Route path="/" element={<Landing />} />
        <Route path="/login" element={<AuthPage initialMode="login" />} />
        <Route path="/register" element={<AuthPage initialMode="register" />} />
        <Route path="/app" element={<AppLayout />}>
          <Route index element={<Dashboard />} />
          <Route path="new" element={<NewAnalysis />} />
          <Route path="analysis" element={<AnalysisResults />} />
          <Route path="analysis/:id" element={<AnalysisResults />} />
          <Route path="scopeguard" element={<ScopeGuard />} />
          <Route path="briefs" element={<ProjectBrief />} />
          <Route path="replies" element={<ClientReplies />} />
          <Route path="templates" element={<Templates />} />
          <Route path="history" element={<HistoryPage />} />
          <Route path="settings" element={<SettingsPage />} />
        </Route>
        <Route path="*" element={<NotFound />} />
      </Routes>
    </Suspense>
  );
}
