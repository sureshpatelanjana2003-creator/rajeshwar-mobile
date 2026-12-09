'use client';

import React, { useState } from 'react';
import {
  BookOpen,
  Calculator,
  CreditCard,
  FileSpreadsheet,
  HandCoins,
  Landmark,
  LayoutDashboard,
  LogOut,
  Menu,
  Moon,
  Package,
  Receipt,
  Settings,
  Smartphone,
  Sun,
  Users,
  X,
} from 'lucide-react';
import { useApp } from '@/context/AppContext';

export type ModuleKey =
  | 'dashboard'
  | 'hisab'
  | 'sales'
  | 'customers'
  | 'emi'
  | 'expenses'
  | 'accounts'
  | 'suppliers'
  | 'accounting'
  | 'reports'
  | 'staff'
  | 'backup';

interface NavItem {
  key: ModuleKey;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  permission?: string;
  ownerOnly?: boolean;
}

export function AppShell({
  activeTab,
  onSelectTab,
  children,
}: {
  activeTab: ModuleKey;
  onSelectTab: (tab: ModuleKey) => void;
  children: React.ReactNode;
}) {
  const { user, shop, locale, t, darkMode, toggleDarkMode, setLocale, logout, hasPermission, isOwner } =
    useApp();
  const [drawerOpen, setDrawerOpen] = useState(false);

  const navItems: NavItem[] = [
    { key: 'dashboard', label: t.nav.dashboard, icon: LayoutDashboard, permission: 'dashboard.view' },
    { key: 'hisab', label: t.nav.hisab, icon: BookOpen, permission: 'hisab.view' },
    { key: 'sales', label: t.nav.sales, icon: Smartphone, permission: 'sales.view' },
    { key: 'customers', label: t.nav.customers, icon: HandCoins, permission: 'customer.view' },
    { key: 'emi', label: t.nav.emi, icon: CreditCard, permission: 'emi.view' },
    { key: 'expenses', label: t.nav.expenses, icon: Receipt, permission: 'expense.view' },
    { key: 'accounts', label: t.nav.accounts, icon: Landmark, permission: 'account.view' },
    { key: 'suppliers', label: t.nav.suppliers, icon: Package, permission: 'supplier.manage' },
    { key: 'accounting', label: t.nav.accounting, icon: Calculator, permission: 'accounting.view' },
    { key: 'reports', label: t.nav.reports, icon: FileSpreadsheet, permission: 'reports.view' },
    { key: 'staff', label: t.nav.staff, icon: Users, permission: 'staff.manage', ownerOnly: true },
    { key: 'backup', label: t.nav.backup, icon: Settings, permission: 'settings.manage', ownerOnly: true },
  ];

  const visibleItems = navItems.filter((item) => {
    if (item.ownerOnly && !isOwner) return false;
    if (item.permission && !hasPermission(item.permission)) return false;
    return true;
  });

  const bottomNavItems: NavItem[] = visibleItems.slice(0, 4);

  const shopDisplayName =
    locale === 'hi' && shop?.shopNameHi ? shop.shopNameHi : shop?.shopName || 'Rajeshwar Mobile';

  const selectAndClose = (key: ModuleKey) => {
    onSelectTab(key);
    setDrawerOpen(false);
  };

  return (
    <div className="min-h-screen flex flex-col lg:flex-row bg-slate-50 dark:bg-slate-950">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:w-64 lg:flex-col lg:fixed lg:inset-y-0 bg-[#071D49] text-white border-r border-[#D4AF37]/30 z-30">
        <div className="p-3.5 border-b border-[#D4AF37]/25 flex flex-col items-center gap-2">
          <div className="w-full bg-white rounded-xl py-2 px-3 border border-[#D4AF37]/50 shadow-sm flex items-center justify-center">
            <img
              src="/brand/rajeshwar-logo-transparent.png"
              alt="Rajeshwar Mobile"
              className="h-14 w-auto object-contain select-none"
            />
          </div>
          <div className="w-full text-center min-w-0">
            <p className="text-[11px] font-semibold text-[#F2C94C] truncate">
              {isOwner ? t.common.owner : t.common.staff} • {user?.fullName}
            </p>
          </div>
        </div>

        <nav className="flex-1 overflow-y-auto p-3 space-y-1">
          {visibleItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.key;
            return (
              <button
                key={item.key}
                onClick={() => selectAndClose(item.key)}
                className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition ${
                  active
                    ? 'bg-[#D4AF37] text-[#071D49] font-bold shadow-sm'
                    : 'text-slate-200 hover:bg-[#0B2A6B] hover:text-white'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-3 border-t border-[#D4AF37]/25 space-y-2">
          <div className="flex items-center gap-2">
            <button
              onClick={() => setLocale(locale === 'hi' ? 'en' : 'hi')}
              className="flex-1 py-2 px-3 text-xs font-semibold rounded-lg border border-[#D4AF37]/40 text-[#F2C94C] hover:bg-[#0B2A6B]"
            >
              {locale === 'hi' ? 'Switch: English' : 'बदलें: हिंदी'}
            </button>
            <button
              onClick={toggleDarkMode}
              className="p-2 rounded-lg border border-[#D4AF37]/40 hover:bg-[#0B2A6B]"
              aria-label="Theme"
            >
              {darkMode ? <Sun className="w-4 h-4 text-[#F2C94C]" /> : <Moon className="w-4 h-4 text-slate-200" />}
            </button>
          </div>
          <button
            onClick={logout}
            className="w-full flex items-center justify-center gap-2 py-2 px-3 rounded-lg text-xs font-semibold text-rose-300 hover:bg-rose-950/50"
          >
            <LogOut className="w-4 h-4" />
            {t.common.logout}
          </button>
        </div>
      </aside>

      {/* Mobile Drawer Overlay */}
      {drawerOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/60 backdrop-blur-xs"
            onClick={() => setDrawerOpen(false)}
          />
          <div className="relative w-72 max-w-[85vw] bg-[#071D49] text-white h-full flex flex-col shadow-2xl z-10 border-r border-[#D4AF37]/30">
            <div className="p-3.5 border-b border-[#D4AF37]/25 flex items-center justify-between gap-2">
              <div className="bg-white rounded-xl px-2.5 py-1.5 border border-[#D4AF37]/40 flex-1 flex justify-center">
                <img
                  src="/brand/rajeshwar-logo-transparent.png"
                  alt="Rajeshwar Mobile"
                  className="h-11 w-auto object-contain"
                />
              </div>
              <button
                onClick={() => setDrawerOpen(false)}
                className="p-2 rounded-lg hover:bg-[#0B2A6B]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="px-4 py-2 text-xs text-[#F2C94C] font-medium border-b border-[#D4AF37]/15">
              {user?.fullName} ({isOwner ? t.common.owner : t.common.staff})
            </div>
            <nav className="flex-1 overflow-y-auto p-3 space-y-1">
              {visibleItems.map((item) => {
                const Icon = item.icon;
                const active = activeTab === item.key;
                return (
                  <button
                    key={item.key}
                    onClick={() => selectAndClose(item.key)}
                    className={`w-full flex items-center gap-3 px-3.5 py-3 rounded-xl text-sm font-medium transition ${
                      active
                        ? 'bg-[#D4AF37] text-[#071D49] font-bold'
                        : 'text-slate-200 hover:bg-[#0B2A6B]'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
            <div className="p-3 border-t border-[#D4AF37]/25">
              <button
                onClick={logout}
                className="w-full flex items-center justify-center gap-2 py-2.5 rounded-xl bg-rose-950/60 text-rose-300 text-sm font-semibold"
              >
                <LogOut className="w-4 h-4" />
                {t.common.logout}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 lg:pl-64 flex flex-col min-h-screen">
        {/* Mobile Sticky Top App Header with Official Rajeshwar Mobile Logo */}
        <header className="sticky top-0 z-20 lg:hidden bg-[#071D49] text-white border-b border-[#D4AF37]/40 px-3 py-2 flex items-center justify-between gap-2 shadow-sm">
          <div className="flex items-center gap-2 min-w-0">
            <button
              onClick={() => setDrawerOpen(true)}
              className="p-2 rounded-xl bg-[#0B2A6B] border border-[#D4AF37]/30 active:scale-95"
              aria-label="Open menu"
            >
              <Menu className="w-5 h-5 text-[#F2C94C]" />
            </button>
            <div className="bg-white rounded-lg px-2 py-0.5 border border-[#D4AF37]/40 shrink-0">
              <img
                src="/brand/rajeshwar-logo-transparent.png"
                alt={shopDisplayName}
                className="h-8 w-auto object-contain"
              />
            </div>
            <div className="min-w-0">
              <div className="text-[11px] font-semibold text-[#F2C94C] truncate">
                {visibleItems.find((i) => i.key === activeTab)?.label}
              </div>
            </div>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              onClick={() => setLocale(locale === 'hi' ? 'en' : 'hi')}
              className="px-2.5 py-1.5 text-xs font-bold rounded-lg border border-[#D4AF37]/40 text-[#F2C94C]"
            >
              {locale === 'hi' ? 'EN' : 'हिं'}
            </button>
            <button
              onClick={toggleDarkMode}
              className="p-2 rounded-lg border border-[#D4AF37]/40"
              aria-label="Theme"
            >
              {darkMode ? <Sun className="w-4 h-4 text-[#F2C94C]" /> : <Moon className="w-4 h-4 text-slate-200" />}
            </button>
          </div>
        </header>

        <main className="flex-1 p-3 sm:p-5 lg:p-6 pb-24 lg:pb-8 max-w-7xl w-full mx-auto">
          {children}
        </main>

        {/* Mobile Bottom Navigation Bar (Android APK / PWA Friendly) */}
        <nav className="lg:hidden fixed bottom-0 inset-x-0 z-30 bg-white/95 dark:bg-[#071D49]/95 backdrop-blur border-t border-[#D4AF37]/30 safe-bottom">
          <div className="grid grid-cols-5 h-16">
            {bottomNavItems.map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.key;
              return (
                <button
                  key={item.key}
                  onClick={() => selectAndClose(item.key)}
                  className={`flex flex-col items-center justify-center gap-0.5 text-[10px] font-semibold px-1 ${
                    active ? 'text-[#0B2A6B] dark:text-[#F2C94C]' : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  <Icon className="w-5 h-5" />
                  <span className="truncate max-w-full">{item.label.split(' ')[0]}</span>
                </button>
              );
            })}
            <button
              onClick={() => setDrawerOpen(true)}
              className="flex flex-col items-center justify-center gap-0.5 text-[10px] font-semibold text-slate-500 dark:text-slate-400"
            >
              <Menu className="w-5 h-5" />
              <span>{locale === 'hi' ? 'मेनू' : 'More'}</span>
            </button>
          </div>
        </nav>
      </div>
    </div>
  );
}
