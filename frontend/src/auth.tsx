import { createContext, useContext, useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { api, send, TOKEN_KEY } from './api';
import type { Token, User } from './types';

interface AuthState {
  user: User | null;
  loading: boolean;
  message: string;
  login: (email: string, password: string) => Promise<User>;
  logout: () => void;
}
const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState('');
  useEffect(() => {
    const controller = new AbortController();
    if (!sessionStorage.getItem(TOKEN_KEY)) {
      setLoading(false);
      return;
    }
    api<User>('/users/me', { signal: controller.signal })
      .then(setUser)
      .catch((error) => {
        if (controller.signal.aborted) return;
        if (error.status === 401) sessionStorage.removeItem(TOKEN_KEY);
        setMessage(error.status === 401 ? 'Сессия истекла. Войдите снова' : error.message);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, []);
  useEffect(() => {
    const expired = () => {
      sessionStorage.removeItem(TOKEN_KEY);
      setUser(null);
      setMessage('Сессия истекла. Войдите снова');
    };
    window.addEventListener('session-expired', expired);
    return () => window.removeEventListener('session-expired', expired);
  }, []);
  async function login(email: string, password: string) {
    const result = await send<Token>('/auth/login', 'POST', { email, password });
    sessionStorage.setItem(TOKEN_KEY, result.access_token);
    setUser(result.user);
    setMessage('');
    return result.user;
  }
  function logout() {
    sessionStorage.removeItem(TOKEN_KEY);
    setUser(null);
    setMessage('');
  }
  return (
    <AuthContext.Provider value={{ user, loading, message, login, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error('AuthProvider missing');
  return context;
}
