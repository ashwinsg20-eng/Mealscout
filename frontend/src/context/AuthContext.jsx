import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { api, ensureCsrf } from '../services/api.js';

const AuthCtx = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  const loadProfile = useCallback(async () => {
    try {
      const { data } = await api.get('/auth/profile');
      setUser(data.user);
    } catch {
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    ensureCsrf().catch(() => {});
    loadProfile();
    const out = () => setUser(null);
    window.addEventListener('ms:logged-out', out);
    return () => window.removeEventListener('ms:logged-out', out);
  }, [loadProfile]);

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
  const logout = async () => {
    await api.post('/auth/logout').catch(() => {});
    setUser(null);
  };

  return <AuthCtx.Provider value={{ user, setUser, loading, login, login2fa, loginGoogle, logout, reload: loadProfile }}>{children}</AuthCtx.Provider>;
}

export const useAuth = () => useContext(AuthCtx);
