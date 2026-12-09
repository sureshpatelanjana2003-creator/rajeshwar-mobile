'use client';

import React, { useState } from 'react';
import { AppShell, ModuleKey } from '@/components/AppShell';
import { LoginView } from '@/components/LoginView';
import { AccountingView } from '@/components/modules/AccountingView';
import { AccountsView } from '@/components/modules/AccountsView';
import { CustomersView } from '@/components/modules/CustomersView';
import { DashboardView } from '@/components/modules/DashboardView';
import { EmiView } from '@/components/modules/EmiView';
import { ExpensesView } from '@/components/modules/ExpensesView';
import { HisabView } from '@/components/modules/HisabView';
import { ReportsView } from '@/components/modules/ReportsView';
import { SalesView } from '@/components/modules/SalesView';
import { SettingsBackupView } from '@/components/modules/SettingsBackupView';
import { StaffView } from '@/components/modules/StaffView';
import { SuppliersView } from '@/components/modules/SuppliersView';
import { useApp } from '@/context/AppContext';

export default function HomePage() {
  const { user, loadingAuth, t } = useApp();
  const [activeTab, setActiveTab] = useState<ModuleKey>('dashboard');

  if (loadingAuth) {
    return (
      <div className="min-h-screen flex items-center justify-center text-sm font-medium text-slate-500">
        {t.common.loading}
      </div>
    );
  }

  if (!user) {
    return <LoginView />;
  }

  const renderModule = () => {
    switch (activeTab) {
      case 'dashboard':
        return <DashboardView onNavigate={setActiveTab} />;
      case 'hisab':
        return <HisabView />;
      case 'sales':
        return <SalesView />;
      case 'customers':
        return <CustomersView />;
      case 'emi':
        return <EmiView />;
      case 'expenses':
        return <ExpensesView />;
      case 'accounts':
        return <AccountsView />;
      case 'suppliers':
        return <SuppliersView />;
      case 'accounting':
        return <AccountingView />;
      case 'reports':
        return <ReportsView />;
      case 'staff':
        return <StaffView />;
      case 'backup':
        return <SettingsBackupView />;
      default:
        return <DashboardView onNavigate={setActiveTab} />;
    }
  };

  return (
    <AppShell activeTab={activeTab} onSelectTab={setActiveTab}>
      {renderModule()}
    </AppShell>
  );
}
