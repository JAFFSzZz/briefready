import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import * as api from '../services/api';

const AuthCtx = createContext(null);

function cleanLegacyAuthStorage() {
  try {
    localStorage.removeItem('briefready:auth_accounts');
    localStorage.removeItem('briefready:auth_session');
  } catch {
    // ignore storage errors
  }
}

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [authLoading, setAuthLoading] = useState(true);

  useEffect(() => {
    cleanLegacyAuthStorage();
    let mounted = true;
    api
      .fetchSession()
      .then((res) => {
        if (mounted) setUser(res?.user || null);
      })
      .catch(() => {
        if (mounted) setUser(null);
      })
      .finally(() => {
        if (mounted) setAuthLoading(false);
      });
    return () => {
      mounted = false;
    };
  }, []);

  const login = useCallback(async ({ email, password }) => {
    const normalized = email.trim().toLowerCase();
    if (!normalized || !password) {
      throw new Error('Enter your email and password to continue.');
    }
    const res = await api.loginRequest({ email: normalized, password });
    setUser(res.user);
    return res.user;
  }, []);

  const register = useCallback(async ({ name, role, email, password }) => {
    const cleanName = name.trim();
    const cleanRole = (role || 'Product & Freelance Studio').trim();
    const normalized = email.trim().toLowerCase();

    if (cleanName.length < 2) {
      throw new Error('Please enter your name (at least 2 characters).');
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized)) {
      throw new Error('Please enter a valid email address.');
    }
    if (password.length < 8) {
      throw new Error('Password must be at least 8 characters long.');
    }

    const res = await api.registerRequest({ name: cleanName, role: cleanRole, email: normalized, password });
    setUser(res.user);
    return res.user;
  }, []);

  const logout = useCallback(async () => {
    try {
      await api.logoutRequest();
    } finally {
      setUser(null);
    }
  }, []);

  const enterDemo = useCallback(async () => {
    const res = await api.demoSessionRequest();
    setUser(res.user);
    return res;
  }, []);

  const value = useMemo(
    () => ({
      user,
      authLoading,
      isAuthenticated: Boolean(user),
      isDemo: Boolean(user?.isDemo),
      login,
      register,
      enterDemo,
      logout,
    }),
    [user, authLoading, login, register, enterDemo, logout]
  );

  return <AuthCtx.Provider value={value}>{children}</AuthCtx.Provider>;
}

export const useAuth = () => useContext(AuthCtx);
