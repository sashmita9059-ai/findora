import React, { createContext, useContext, useEffect, useState, useCallback } from 'react';
import { api, getStoredToken, setStoredToken, User } from '../lib/api';

interface AuthContextValue {
  user: User | null;
  loading: boolean;
  unreadNotifications: number;
  login: (email: string, password: string) => Promise<User>;
  register: (payload: {
    email: string;
    password: string;
    fullName: string;
    campusId?: string;
    department?: string;
    campusZone?: string;
  }) => Promise<User>;
  logout: () => Promise<void>;
  refreshUser: () => Promise<void>;
  refreshNotificationsCount: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [unreadNotifications, setUnreadNotifications] = useState(0);

  const refreshNotificationsCount = useCallback(async () => {
    if (!getStoredToken()) {
      setUnreadNotifications(0);
      return;
    }
    try {
      const data = await api.get<{ unreadCount: number }>('/api/notifications');
      setUnreadNotifications(data.unreadCount);
    } catch {
      // ignore
    }
  }, []);

  const refreshUser = useCallback(async () => {
    const token = getStoredToken();
    if (!token) {
      setUser(null);
      setLoading(false);
      return;
    }
    try {
      const me = await api.get<User>('/api/auth/me');
      setUser(me);
      await refreshNotificationsCount();
    } catch {
      setStoredToken(null);
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, [refreshNotificationsCount]);

  useEffect(() => {
    refreshUser();
  }, [refreshUser]);

  const login = async (email: string, password: string) => {
    const res = await api.post<{ token: string; user: User }>('/api/auth/login', { email, password });
    setStoredToken(res.token);
    setUser(res.user);
    await refreshNotificationsCount();
    return res.user;
  };

  const register = async (payload: {
    email: string;
    password: string;
    fullName: string;
    campusId?: string;
    department?: string;
    campusZone?: string;
  }) => {
    const res = await api.post<{ token: string; user: User }>('/api/auth/register', payload);
    setStoredToken(res.token);
    setUser(res.user);
    await refreshNotificationsCount();
    return res.user;
  };

  const logout = async () => {
    try {
      await api.post('/api/auth/logout');
    } catch {
      // ignore
    }
    setStoredToken(null);
    setUser(null);
    setUnreadNotifications(0);
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        unreadNotifications,
        login,
        register,
        logout,
        refreshUser,
        refreshNotificationsCount,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
