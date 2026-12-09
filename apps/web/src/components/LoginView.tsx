'use client';

import React, { useState } from 'react';
import { Lock, Moon, Phone, Sun, User, UserPlus } from 'lucide-react';
import { useApp } from '@/context/AppContext';
import { apiRequest, ApiError } from '@/lib/api';

export function LoginView() {
  const { t, locale, setLocale, darkMode, toggleDarkMode, setSession } = useApp();
  const [mode, setMode] = useState<'login' | 'register'>('login');

  // Login state
  const [username, setUsername] = useState('owner');
  const [password, setPassword] = useState('Owner@12345');

  // Registration state
  const [regFullName, setRegFullName] = useState('');
  const [regUsername, setRegUsername] = useState('');
  const [regPhone, setRegPhone] = useState('');
  const [regPassword, setRegPassword] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccessMsg(null);
    setSubmitting(true);
    try {
      const res = await apiRequest<{
        accessToken: string;
        user: {
          id: string;
          fullName: string;
          username: string;
          preferredLanguage: 'hi' | 'en';
          roles: string[];
          permissions: string[];
        };
        shop: {
          id: string;
          shopName: string;
          shopNameHi?: string | null;
          ownerName: string;
          phone: string;
          invoicePrefix: string;
          defaultLanguage: 'hi' | 'en';
          staffApprovalThreshold: string;
        } | null;
      }>('/auth/login', {
        method: 'POST',
        body: JSON.stringify({
          username,
          password,
          deviceInfo: typeof navigator !== 'undefined' ? navigator.userAgent : 'Web PWA',
        }),
      });
      setSession(res.user, res.shop, res.accessToken);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Login failed');
    } finally {
      setSubmitting(false);
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccessMsg(null);
    setSubmitting(true);
    try {
      await apiRequest('/auth/register', {
        method: 'POST',
        body: JSON.stringify({
          fullName: regFullName,
          username: regUsername,
          phone: regPhone || undefined,
          password: regPassword,
          preferredLanguage: locale,
        }),
      });
      setRegFullName('');
      setRegUsername('');
      setRegPhone('');
      setRegPassword('');
      setSuccessMsg(
        locale === 'hi'
          ? 'पंजीकरण अनुरोध सबमिट हो गया! लॉगिन करने से पहले दुकान मालिक से खाता सक्रिय करवाएं।'
          : 'Registration submitted! Ask the Shop Owner to activate your staff account before signing in.',
      );
      setMode('login');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Registration failed');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col justify-center items-center p-4 bg-gradient-to-br from-[#071D49] via-[#0B2A6B] to-[#051230]">
      <div className="w-full max-w-md bg-white dark:bg-slate-900 rounded-2xl shadow-2xl border-2 border-[#D4AF37]/60 p-6 sm:p-8">
        {/* Top bar: Language & Theme */}
        <div className="flex items-center justify-end gap-1.5 mb-2">
          <button
            type="button"
            onClick={() => setLocale(locale === 'hi' ? 'en' : 'hi')}
            className="px-2.5 py-1.5 text-xs font-semibold rounded-lg border border-[#0B2A6B]/30 dark:border-slate-700 text-[#0B2A6B] dark:text-[#F2C94C] hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            {locale === 'hi' ? 'EN' : 'हिं'}
          </button>
          <button
            type="button"
            onClick={toggleDarkMode}
            className="p-2 rounded-lg border border-[#0B2A6B]/30 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
            aria-label="Toggle theme"
          >
            {darkMode ? <Sun className="w-4 h-4 text-[#F2C94C]" /> : <Moon className="w-4 h-4 text-[#0B2A6B]" />}
          </button>
        </div>

        {/* Official Rajeshwar Mobile Brand Logo (never distorted, crisp ivory backdrop in dark mode) */}
        <div className="flex flex-col items-center mb-5">
          <div className="bg-white rounded-2xl px-5 py-3 border border-[#D4AF37]/40 shadow-sm mb-3">
            <img
              src="/brand/rajeshwar-logo-transparent.png"
              alt="Rajeshwar Mobile — Connect • Buy • Grow"
              className="h-24 w-auto object-contain mx-auto select-none"
            />
          </div>
          <p className="text-xs font-semibold tracking-wide text-[#0B2A6B] dark:text-[#F2C94C] uppercase text-center">
            {t.appSubtitle}
          </p>
        </div>

        {/* Login / Registration Tabs */}
        <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-slate-100 dark:bg-slate-800 mb-5">
          <button
            type="button"
            onClick={() => {
              setMode('login');
              setError(null);
            }}
            className={`py-2 rounded-lg text-xs font-bold transition ${
              mode === 'login'
                ? 'bg-[#0B2A6B] text-[#F2C94C] shadow-sm'
                : 'text-slate-600 dark:text-slate-300'
            }`}
          >
            {t.auth.signIn}
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('register');
              setError(null);
            }}
            className={`py-2 rounded-lg text-xs font-bold transition ${
              mode === 'register'
                ? 'bg-[#0B2A6B] text-[#F2C94C] shadow-sm'
                : 'text-slate-600 dark:text-slate-300'
            }`}
          >
            {locale === 'hi' ? 'स्टाफ पंजीकरण' : 'Staff Register'}
          </button>
        </div>

        {successMsg && (
          <div className="mb-4 p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 text-xs font-medium">
            {successMsg}
          </div>
        )}

        {error && (
          <div className="mb-4 p-3 rounded-xl bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-800 text-red-700 dark:text-red-300 text-sm">
            {error}
          </div>
        )}

        {mode === 'login' ? (
          <form onSubmit={handleLogin} className="space-y-4">
            <div>
              <label className="block text-sm font-medium mb-1.5">{t.auth.username}</label>
              <div className="relative">
                <User className="w-4 h-4 text-slate-400 absolute left-3.5 top-3.5" />
                <input
                  type="text"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  required
                  className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 focus:ring-2 focus:ring-[#0B2A6B] outline-none"
                  autoComplete="username"
                />
              </div>
            </div>

            <div>
              <label className="block text-sm font-medium mb-1.5">{t.auth.password}</label>
              <div className="relative">
                <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-3.5" />
                <input
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                  className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 focus:ring-2 focus:ring-[#0B2A6B] outline-none"
                  autoComplete="current-password"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-3 px-4 rounded-xl bg-[#0B2A6B] hover:bg-[#071D49] disabled:opacity-60 text-[#F2C94C] font-bold shadow-md border border-[#D4AF37]/50 transition min-h-[48px]"
            >
              {submitting ? t.auth.signingIn : t.auth.signIn}
            </button>

            <p className="text-xs text-center text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-slate-800/60 p-2.5 rounded-lg">
              {t.auth.demoHint}
            </p>
          </form>
        ) : (
          <form onSubmit={handleRegister} className="space-y-3.5">
            <div>
              <label className="block text-xs font-semibold mb-1">
                {locale === 'hi' ? 'पूरा नाम' : 'Full Name'}
              </label>
              <div className="relative">
                <UserPlus className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
                <input
                  type="text"
                  required
                  value={regFullName}
                  onChange={(e) => setRegFullName(e.target.value)}
                  className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm outline-none"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">{t.auth.username}</label>
              <div className="relative">
                <User className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
                <input
                  type="text"
                  required
                  minLength={3}
                  value={regUsername}
                  onChange={(e) => setRegUsername(e.target.value)}
                  className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm outline-none"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">
                {locale === 'hi' ? 'मोबाइल नंबर' : 'Mobile Number'}
              </label>
              <div className="relative">
                <Phone className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
                <input
                  type="tel"
                  value={regPhone}
                  onChange={(e) => setRegPhone(e.target.value)}
                  className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm outline-none"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">{t.auth.password}</label>
              <div className="relative">
                <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
                <input
                  type="password"
                  required
                  minLength={6}
                  value={regPassword}
                  onChange={(e) => setRegPassword(e.target.value)}
                  className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm outline-none"
                />
              </div>
            </div>
            <button
              type="submit"
              disabled={submitting}
              className="w-full py-3 px-4 rounded-xl bg-[#0B2A6B] hover:bg-[#071D49] disabled:opacity-60 text-[#F2C94C] font-bold shadow-md border border-[#D4AF37]/50 transition min-h-[48px]"
            >
              {submitting
                ? t.common.loading
                : locale === 'hi'
                  ? 'स्टाफ खाता पंजीकृत करें'
                  : 'Register Staff Account'}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
