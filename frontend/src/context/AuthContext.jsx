import React, { createContext, useContext, useEffect, useState, useCallback } from 'react';
import api, { setCsrfToken, ensureCsrfToken } from '../api/client';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  const refreshSession = useCallback(async () => {
    try {
      const res = await api.get('/auth/me');
      setUser(res.data.user);
      if (res.data.csrfToken) {
        setCsrfToken(res.data.csrfToken);
      }
    } catch (_err) {
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshSession();
  }, [refreshSession]);

  const login = async ({ email, password }) => {
    await ensureCsrfToken();
    const res = await api.post('/auth/login', { email, password });
    setUser(res.data.user);
    setCsrfToken(res.data.csrfToken);
    return res.data.user;
  };

  const register = async ({ name, email, password }) => {
    await ensureCsrfToken();
    const res = await api.post('/auth/register', { name, email, password });
    setUser(res.data.user);
    setCsrfToken(res.data.csrfToken);
    return res.data.user;
  };

  const logout = async () => {
    try {
      await api.post('/auth/logout');
    } finally {
      setUser(null);
      setCsrfToken(null);
    }
  };

  return (
    <AuthContext.Provider value={{ user, loading, login, register, logout, refreshSession }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
