import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { load, save } from '../utils/storage';
import { nowISO } from '../utils/helpers';
import { useAuth } from './AuthContext';
import * as api from '../services/api';

const Ctx = createContext(null);
const DEFAULT_SETTINGS = {
  displayName: '',
  role: 'Product & Freelance Studio',
  apiBaseUrl: '',
  allowMock: import.meta.env.DEV,
  theme: 'dark',
  autoSaveBrief: true,
  defaultRedactPII: true,
  compactCards: false,
};

function readLegacyLocalProjects() {
  const legacy = load('projects', null);
  return Array.isArray(legacy) && legacy.length > 0 ? legacy : [];
}

export function ProjectsProvider({ children }) {
  const { user, authLoading } = useAuth();
  const [projects, setProjects] = useState([]);
  const [projectsLoading, setProjectsLoading] = useState(false);
  const [projectsError, setProjectsError] = useState('');
  const [legacyProjects, setLegacyProjects] = useState(readLegacyLocalProjects);
  const [activeId, setActiveId] = useState(() => load('activeId', null));
  const [demoResetNonce, setDemoResetNonce] = useState(0);
  const [settings, setSettings] = useState(() => {
    const stored = load('settings', {});
    const theme = stored.theme || (stored.darkMode === false ? 'dark' : 'dark');
    return { ...DEFAULT_SETTINGS, ...stored, theme };
  });
  const [storageError, setStorageError] = useState(false);

  // Only non-sensitive UI preferences are stored in localStorage
  useEffect(() => {
    save('activeId', activeId);
  }, [activeId]);

  useEffect(() => {
    setStorageError(!save('settings', settings));
  }, [settings]);

  useEffect(() => {
    const root = document.documentElement;
    if (settings.theme === 'light') {
      root.classList.remove('dark');
      root.classList.add('light');
    } else {
      root.classList.add('dark');
      root.classList.remove('light');
    }
  }, [settings.theme]);

  const refreshProjects = useCallback(async () => {
    if (!user) {
      setProjects([]);
      setProjectsError('');
      return [];
    }
    setProjectsLoading(true);
    setProjectsError('');
    try {
      const res = await api.listProjectsRemote();
      const list = Array.isArray(res?.projects) ? res.projects : [];
      setProjects(list);
      setActiveId((cur) => (list.some((p) => p.id === cur) ? cur : list[0]?.id || null));
      return list;
    } catch (err) {
      setProjectsError(err.message || 'Could not load projects from server.');
      return [];
    } finally {
      setProjectsLoading(false);
    }
  }, [user]);

  useEffect(() => {
    if (authLoading) return;
    if (!user) {
      setProjects([]);
      setProjectsError('');
      return;
    }
    refreshProjects();
  }, [user, authLoading, refreshProjects]);

  const replaceProject = useCallback((updated) => {
    if (!updated?.id) return;
    setProjects((prev) => {
      const exists = prev.some((p) => p.id === updated.id);
      return exists ? prev.map((p) => (p.id === updated.id ? updated : p)) : [updated, ...prev];
    });
  }, []);

  const refreshProject = useCallback(
    async (id) => {
      if (!id) return null;
      const res = await api.getProjectRemote(id);
      if (res?.project) {
        replaceProject(res.project);
        return res.project;
      }
      return null;
    },
    [replaceProject]
  );

  const addProject = useCallback(async (p, { alreadyPersisted = false } = {}) => {
    if (alreadyPersisted) {
      setProjects((prev) => [p, ...prev]);
      setActiveId(p.id);
      return p;
    }
    const res = await api.createProjectRemote(p);
    const saved = res.project;
    setProjects((prev) => [saved, ...prev]);
    setActiveId(saved.id);
    return saved;
  }, []);

  const updateProject = useCallback((id, fn) => {
    setProjects((prev) => prev.map((p) => (p.id === id ? { ...fn(p), updatedAt: nowISO() } : p)));
  }, []);

  const deleteProject = useCallback(
    async (id, expectedVersion) => {
      const target = projects.find((p) => p.id === id);
      const ver = expectedVersion ?? target?.version;
      await api.deleteProjectRemote(id, ver);
      setProjects((prev) => prev.filter((p) => p.id !== id));
      setActiveId((cur) => (cur === id ? null : cur));
    },
    [projects]
  );

  const clearProjects = useCallback(async () => {
    const owned = projects.filter((p) => !p.currentUserRole || p.currentUserRole === 'owner');
    await Promise.all(owned.map((p) => api.deleteProjectRemote(p.id, p.version)));
    const deletedIds = new Set(owned.map((p) => p.id));
    setProjects((prev) => prev.filter((p) => !deletedIds.has(p.id)));
    setActiveId((cur) => (cur && deletedIds.has(cur) ? null : cur));
  }, [projects]);

  const resetEverything = useCallback(async () => {
    await clearProjects();
    setSettings(DEFAULT_SETTINGS);
  }, [clearProjects]);

  const resetDemoProject = useCallback(
    async (id = 'proj_breifley_demo') => {
      const res = await api.resetDemoProjectRemote(id);
      if (res?.project) {
        replaceProject(res.project);
        setActiveId(res.project.id);
        setDemoResetNonce((n) => n + 1);
        return res.project;
      }
      return null;
    },
    [replaceProject]
  );

  const importLegacyProjects = useCallback(async () => {
    if (!legacyProjects.length) return 0;
    const imported = [];
    for (const lp of legacyProjects) {
      const res = await api.createProjectRemote(lp);
      if (res?.project) imported.push(res.project);
    }
    setProjects((prev) => [...imported, ...prev]);
    if (imported[0]?.id) setActiveId(imported[0].id);
    try {
      localStorage.removeItem('briefready:projects');
    } catch {
      // ignore
    }
    setLegacyProjects([]);
    return imported.length;
  }, [legacyProjects]);

  const dismissLegacyProjects = useCallback(() => {
    try {
      localStorage.removeItem('briefready:projects');
    } catch {
      // ignore
    }
    setLegacyProjects([]);
  }, []);

  const updateSettings = useCallback((patch) => {
    setSettings((s) => ({ ...s, ...patch }));
  }, []);

  const activeProject = projects.find((p) => p.id === activeId) || projects[0] || null;
  const value = useMemo(
    () => ({
      projects,
      projectsLoading,
      projectsError,
      refreshProjects,
      activeProject,
      setActiveId,
      replaceProject,
      refreshProject,
      addProject,
      updateProject,
      deleteProject,
      clearProjects,
      resetEverything,
      resetDemoProject,
      demoResetNonce,
      legacyProjects,
      importLegacyProjects,
      dismissLegacyProjects,
      settings,
      updateSettings,
      storageError,
    }),
    [
      projects,
      projectsLoading,
      projectsError,
      refreshProjects,
      activeProject,
      replaceProject,
      refreshProject,
      addProject,
      updateProject,
      deleteProject,
      clearProjects,
      resetEverything,
      resetDemoProject,
      demoResetNonce,
      legacyProjects,
      importLegacyProjects,
      dismissLegacyProjects,
      settings,
      updateSettings,
      storageError,
    ]
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export const useProjects = () => {
  const v = useContext(Ctx);
  if (!v) throw new Error('useProjects must be used inside ProjectsProvider');
  return v;
};
