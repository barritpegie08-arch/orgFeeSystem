import React, { createContext, useContext, useState } from 'react';
import { api } from './api';

// Auth context: keeps the signed-in user for the whole React app.
// The JWT itself lives in an httpOnly cookie managed by the server — the
// browser sends it automatically, JavaScript can never read it.
const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [mustChangePassword, setMustChange] = useState(false);
  const [ready, setReady] = useState(false);

  // Restore an existing session on page reload (the cookie is validated once).
  React.useEffect(() => {
    (async () => {
      try {
        const data = await api.get('/api/auth/session');
        setUser(data.user);
        setMustChange(!!data.user.mustChangePassword);
      } catch {
        setUser(null);
      }
      setReady(true);
    })();
  }, []);

  const login = (userInfo, mustChange) => {
    setUser(userInfo);
    setMustChange(!!mustChange);
  };

  // Clear the UI immediately, then tell the server to invalidate the cookie.
  const logout = () => {
    setUser(null);
    setMustChange(false);
    api.post('/api/auth/logout').catch(() => {});
  };

  return (
    <AuthContext.Provider value={{ user, ready, mustChangePassword, setMustChange, login, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

export const useAuth = () => useContext(AuthContext);
