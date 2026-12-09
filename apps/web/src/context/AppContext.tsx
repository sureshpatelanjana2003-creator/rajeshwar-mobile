'use client';

import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { dictionaries, Dictionary, Locale } from '@/i18n/dictionaries';
import { apiRequest, setAccessToken } from '@/lib/api';

export interface UserProfile {
  id: string;
  fullName: string;
  username: string;
  preferredLanguage: Locale;
  roles: string[];
  permissions: string[];
}

export interface ShopInfo {
  id: string;
  shopName: string;
  shopNameHi?: string | null;
  ownerName: string;
  phone: string;
  address?: string | null;
  gstin?: string | null;
  invoicePrefix: string;
  defaultLanguage: Locale;
  staffApprovalThreshold: string;
}

interface AppContextValue {
  user: UserProfile | null;
  shop: ShopInfo | null;
  locale: Locale;
  t: Dictionary;
  darkMode: boolean;
  loadingAuth: boolean;
  setSession: (user: UserProfile, shop: ShopInfo | null, accessToken: string) => void;
  refreshMe: () => Promise<void>;
  logout: () => Promise<void>;
  setLocale: (loc: Locale) => Promise<void>;
  toggleDarkMode: () => void;
  hasPermission: (perm: string) => boolean;
  isOwner: boolean;
}

const AppContext = createContext<AppContextValue | null>(null);

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [shop, setShop] = useState<ShopInfo | null>(null);
  const [locale, setLocaleState] = useState<Locale>('hi');
  const [darkMode, setDarkMode] = useState(false);
  const [loadingAuth, setLoadingAuth] = useState(true);

  const refreshMe = useCallback(async () => {
    try {
      const data = await apiRequest<{ user: UserProfile; shop: ShopInfo | null }>('/auth/me');
      setUser(data.user);
      setShop(data.shop);
      const savedLocale =
        (typeof window !== 'undefined' && (window.localStorage.getItem('msfm_locale') as Locale)) ||
        data.user.preferredLanguage ||
        'hi';
      setLocaleState(savedLocale === 'en' ? 'en' : 'hi');
    } catch {
      setUser(null);
      setAccessToken(null);
    } finally {
      setLoadingAuth(false);
    }
  }, []);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const savedTheme = window.localStorage.getItem('msfm_theme');
      const isDark = savedTheme === 'dark';
      setDarkMode(isDark);
      document.documentElement.classList.toggle('dark', isDark);

      const savedLocale = window.localStorage.getItem('msfm_locale');
      if (savedLocale === 'en' || savedLocale === 'hi') {
        setLocaleState(savedLocale);
      }

      if ('serviceWorker' in navigator) {
        navigator.serviceWorker.register('/sw.js').catch(() => undefined);
      }
    }
    refreshMe();
  }, [refreshMe]);

  const setSession = (u: UserProfile, s: ShopInfo | null, accessToken: string) => {
    setAccessToken(accessToken);
    setUser(u);
    setShop(s);
    const nextLocale = u.preferredLanguage || 'hi';
    setLocaleState(nextLocale);
    if (typeof window !== 'undefined') {
      window.localStorage.setItem('msfm_locale', nextLocale);
    }
  };

  const logout = async () => {
    try {
      await apiRequest('/auth/logout', { method: 'POST' });
    } catch {
      // ignore
    } finally {
      setAccessToken(null);
      setUser(null);
    }
  };

  const setLocale = async (loc: Locale) => {
    setLocaleState(loc);
    if (typeof window !== 'undefined') {
      window.localStorage.setItem('msfm_locale', loc);
    }
    if (user) {
      try {
        await apiRequest('/auth/language', {
          method: 'PATCH',
          body: JSON.stringify({ language: loc }),
        });
      } catch {
        // local preference still saved
      }
    }
  };

  const toggleDarkMode = () => {
    setDarkMode((prev) => {
      const next = !prev;
      if (typeof window !== 'undefined') {
        document.documentElement.classList.toggle('dark', next);
        window.localStorage.setItem('msfm_theme', next ? 'dark' : 'light');
      }
      return next;
    });
  };

  const isOwner = Boolean(user?.roles.includes('OWNER'));

  const hasPermission = useCallback(
    (perm: string) => {
      if (!user) return false;
      if (user.roles.includes('OWNER')) return true;
      return user.permissions.includes(perm);
    },
    [user],
  );

  return (
    <AppContext.Provider
      value={{
        user,
        shop,
        locale,
        t: dictionaries[locale] as Dictionary,
        darkMode,
        loadingAuth,
        setSession,
        refreshMe,
        logout,
        setLocale,
        toggleDarkMode,
        hasPermission,
        isOwner,
      }}
    >
      {children}
    </AppContext.Provider>
  );
}

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}
