'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { formatINR } from '@msfm/shared';
import { ArrowDownLeft, ArrowUpRight, RefreshCw, Smartphone } from 'lucide-react';
import { useApp } from '@/context/AppContext';
import { apiRequest } from '@/lib/api';
import { ModuleKey } from '../AppShell';

interface DashboardData {
  filter: { preset: string; from: string; to: string };
  kpis: Record<string, string>;
  charts: {
    dailyIncomeVsExpenses: Array<{ date: string; income: number; expense: number }>;
    monthlyProfitAndLoss: Array<{ month: string; revenue: number; expenses: number; profit: number }>;
    paymentMethodBreakdown: Array<{ method: string; amount: number }>;
    customerCollections: Array<{ date: string; amount: number }>;
    outstandingBalances: Array<{ label: string; amount: number }>;
  };
}

const PIE_COLORS = ['#16a34a', '#2563eb', '#9333ea'];

export function DashboardView({ onNavigate }: { onNavigate: (tab: ModuleKey) => void }) {
  const { t } = useApp();
  const [preset, setPreset] = useState<string>('TODAY');
  const [customFrom, setCustomFrom] = useState('');
  const [customTo, setCustomTo] = useState('');
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams({ preset });
      if (preset === 'CUSTOM' && customFrom) {
        qs.set('from', customFrom);
        if (customTo) qs.set('to', customTo);
      }
      const res = await apiRequest<DashboardData>(`/dashboard/summary?${qs.toString()}`);
      setData(res);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load dashboard');
    } finally {
      setLoading(false);
    }
  }, [preset, customFrom, customTo]);

  useEffect(() => {
    if (preset !== 'CUSTOM' || customFrom) {
      loadData();
    }
  }, [loadData, preset, customFrom]);

  const k = data?.kpis;

  const kpiCards = k
    ? [
        { label: t.dashboard.openingBalance, value: formatINR(k.openingBalance), tone: 'slate' },
        { label: t.dashboard.totalIncome, value: formatINR(k.todayIncome), tone: 'emerald' },
        { label: t.dashboard.totalExpenses, value: formatINR(k.todayExpenses), tone: 'rose' },
        { label: t.dashboard.netCashMovement, value: formatINR(k.netCashMovement), tone: 'blue' },
        { label: t.dashboard.cashReceived, value: formatINR(k.cashReceived), tone: 'emerald' },
        { label: t.dashboard.upiReceived, value: formatINR(k.upiReceived), tone: 'blue' },
        { label: t.dashboard.bankReceived, value: formatINR(k.bankReceived), tone: 'indigo' },
        { label: t.dashboard.paymentsMade, value: formatINR(k.paymentsMade), tone: 'rose' },
        { label: t.dashboard.currentCashBalance, value: formatINR(k.currentCashBalance), tone: 'emerald' },
        { label: t.dashboard.currentUpiBalance, value: formatINR(k.currentUpiBalance), tone: 'blue' },
        { label: t.dashboard.currentBankBalance, value: formatINR(k.currentBankBalance), tone: 'indigo' },
        { label: t.dashboard.customerOutstanding, value: formatINR(k.totalCustomerOutstanding), tone: 'amber' },
        { label: t.dashboard.supplierOutstanding, value: formatINR(k.totalSupplierOutstanding), tone: 'orange' },
        { label: t.dashboard.pendingEmi, value: formatINR(k.totalPendingEmi), tone: 'amber' },
        { label: t.dashboard.overdueCollections, value: formatINR(k.totalOverdueCollections), tone: 'rose' },
        { label: t.dashboard.financeReceivable, value: formatINR(k.totalFinanceReceivable), tone: 'purple' },
        { label: t.dashboard.monthlyRevenue, value: formatINR(k.monthlyRevenue), tone: 'emerald' },
        { label: t.dashboard.monthlyExpenses, value: formatINR(k.monthlyExpenses), tone: 'rose' },
        { label: t.dashboard.monthlyProfit, value: formatINR(k.monthlyProfit), tone: 'blue' },
      ]
    : [];

  const presets = ['TODAY', 'YESTERDAY', 'THIS_WEEK', 'THIS_MONTH', 'PREVIOUS_MONTH', 'CUSTOM'] as const;

  return (
    <div className="space-y-5">
      {/* Header & Quick Actions */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h2 className="text-xl sm:text-2xl font-bold">{t.dashboard.title}</h2>
          {data && (
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {data.filter.from} → {data.filter.to}
            </p>
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            onClick={() => onNavigate('hisab')}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold shadow-sm"
          >
            <ArrowDownLeft className="w-4 h-4" />
            {t.hisab.moneyReceived}
          </button>
          <button
            onClick={() => onNavigate('hisab')}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold shadow-sm"
          >
            <ArrowUpRight className="w-4 h-4" />
            {t.hisab.moneyPaid}
          </button>
          <button
            onClick={() => onNavigate('sales')}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold shadow-sm"
          >
            <Smartphone className="w-4 h-4" />
            {t.sales.newSale}
          </button>
          <button
            onClick={loadData}
            className="p-2 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
            aria-label="Refresh"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* Date Filter Bar */}
      <div className="flex flex-wrap items-center gap-2 bg-white dark:bg-slate-900 p-3 rounded-2xl border border-slate-200 dark:border-slate-800">
        {presets.map((p) => (
          <button
            key={p}
            onClick={() => setPreset(p)}
            className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition ${
              preset === p
                ? 'bg-blue-600 text-white'
                : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200'
            }`}
          >
            {t.dashboard.presets[p]}
          </button>
        ))}
        {preset === 'CUSTOM' && (
          <div className="flex flex-wrap items-center gap-2 ml-auto">
            <input
              type="date"
              value={customFrom}
              onChange={(e) => setCustomFrom(e.target.value)}
              className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
            />
            <input
              type="date"
              value={customTo}
              onChange={(e) => setCustomTo(e.target.value)}
              className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
            />
          </div>
        )}
      </div>

      {error && (
        <div className="p-3 rounded-xl bg-red-50 dark:bg-red-950/40 text-red-600 dark:text-red-300 text-sm">
          {error}
        </div>
      )}

      {/* KPI Grid */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-3">
        {kpiCards.map((card, idx) => (
          <div
            key={idx}
            className="bg-white dark:bg-slate-900 rounded-2xl p-3.5 border border-slate-200 dark:border-slate-800 shadow-xs"
          >
            <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400 truncate">
              {card.label}
            </div>
            <div className="text-base sm:text-lg font-bold mt-1 text-slate-900 dark:text-white truncate">
              {card.value}
            </div>
          </div>
        ))}
      </div>

      {/* Charts */}
      {data && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200 dark:border-slate-800">
            <h3 className="text-sm font-bold mb-3">{t.dashboard.chartDaily}</h3>
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data.charts.dailyIncomeVsExpenses}>
                  <CartesianGrid strokeDasharray="3 3" opacity={0.2} />
                  <XAxis dataKey="date" tick={{ fontSize: 11 }} />
                  <YAxis tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Legend />
                  <Bar dataKey="income" name={t.hisab.moneyReceived} fill="#16a34a" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="expense" name={t.hisab.moneyPaid} fill="#e11d48" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200 dark:border-slate-800">
            <h3 className="text-sm font-bold mb-3">{t.dashboard.chartMonthlyPnl}</h3>
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data.charts.monthlyProfitAndLoss}>
                  <CartesianGrid strokeDasharray="3 3" opacity={0.2} />
                  <XAxis dataKey="month" tick={{ fontSize: 11 }} />
                  <YAxis tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Legend />
                  <Bar dataKey="revenue" name={t.dashboard.monthlyRevenue} fill="#2563eb" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="expenses" name={t.dashboard.monthlyExpenses} fill="#f97316" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="profit" name={t.dashboard.monthlyProfit} fill="#16a34a" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200 dark:border-slate-800">
            <h3 className="text-sm font-bold mb-3">{t.dashboard.chartPaymentMethod}</h3>
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={data.charts.paymentMethodBreakdown}
                    dataKey="amount"
                    nameKey="method"
                    cx="50%"
                    cy="50%"
                    outerRadius={80}
                    label
                  >
                    {data.charts.paymentMethodBreakdown.map((_, i) => (
                      <Cell key={i} fill={PIE_COLORS[i % PIE_COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip />
                  <Legend />
                </PieChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200 dark:border-slate-800">
            <h3 className="text-sm font-bold mb-3">{t.dashboard.chartOutstanding}</h3>
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data.charts.outstandingBalances} layout="vertical">
                  <CartesianGrid strokeDasharray="3 3" opacity={0.2} />
                  <XAxis type="number" tick={{ fontSize: 11 }} />
                  <YAxis dataKey="label" type="category" width={130} tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Bar dataKey="amount" fill="#f59e0b" radius={[0, 4, 4, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200 dark:border-slate-800 lg:col-span-2">
            <h3 className="text-sm font-bold mb-3">{t.dashboard.chartCollections}</h3>
            <div className="h-56">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={data.charts.customerCollections}>
                  <CartesianGrid strokeDasharray="3 3" opacity={0.2} />
                  <XAxis dataKey="date" tick={{ fontSize: 11 }} />
                  <YAxis tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Area type="monotone" dataKey="amount" stroke="#2563eb" fill="#93c5fd" />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
