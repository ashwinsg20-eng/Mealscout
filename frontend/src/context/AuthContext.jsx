import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { api, ensureCsrf, isServerDown, markGuest } from '../services/api.js';

const AuthCtx = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUserState] = useState(null);
  const setUser = useCallback((u) => {
    markGuest(!u);
    setUserState(u);
  }, []);
  const [loading, setLoading] = useState(true);

  const loadProfile = useCallback(async () => {
    try {
      const { data } = await api.get('/auth/profile');
      setUser(data.user);
    } catch (e) {
      // while the server is unreachable nobody knows; the profile is asked for again when it is back
      if (!isServerDown(e) && e.response?.status === 401) setUser(null);
    } finally {
      setLoading(false);
    }
  }, [setUser]);

  useEffect(() => {
    ensureCsrf().catch(() => {});
    loadProfile();
    const out = () => setUser(null);
    window.addEventListener('ms:logged-out', out);
    window.addEventListener('ms:server-up', loadProfile);
    return () => {
      window.removeEventListener('ms:logged-out', out);
      window.removeEventListener('ms:server-up', loadProfile);
    };
  }, [loadProfile, setUser]);

  const login = async (email, password, remember) => {
    await ensureCsrf();
    const { data } = await api.post('/auth/login', { email, password, remember });
    if (data.user) setUser(data.user);
    return data;
  };
  const login2fa = async (challengeToken, code) => {
    const { data } = await api.post('/auth/2fa/login', { challengeToken, code });
    setUser(data.user);
    return data;
  };
  const loginGoogle = async (credential) => {
    await ensureCsrf();
    const { data } = await api.post('/auth/google', { credential });
    if (data.user) setUser(data.user);
    return data;
  };
  const register = async (form) => {
    await ensureCsrf();
    const { data } = await api.post('/auth/register', form);
    if (data.user) setUser(data.user); // no email service: signed in at once
    return data;
  };
  const verifyEmail = async (token) => {
    await ensureCsrf();
    const { data } = await api.post('/auth/verify-email', { token });
    if (data.user) setUser(data.user);
    return data;
  };
  const logout = async () => {
    await ensureCsrf().catch(() => {});
    await api.post('/auth/logout');
    setUser(null);
  };

  return <AuthCtx.Provider value={{ user, setUser, loading, login, register, verifyEmail, login2fa, loginGoogle, logout, reload: loadProfile }}>{children}</AuthCtx.Provider>;
}

export const useAuth = () => useContext(AuthCtx);
