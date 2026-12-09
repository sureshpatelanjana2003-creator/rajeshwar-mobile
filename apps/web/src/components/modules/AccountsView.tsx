'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { formatINR } from '@msfm/shared';
import { ArrowRightLeft, Landmark } from 'lucide-react';
import { useApp } from '@/context/AppContext';
import { apiRequest } from '@/lib/api';

interface AccountRow {
  id: string;
  code: string;
  name: string;
  accountType: 'CASH' | 'UPI' | 'BANK';
  currentBalance: string;
  upiId?: string | null;
  bankName?: string | null;
  accountNumberMasked?: string | null;
}

export function AccountsView() {
  const { t, hasPermission } = useApp();
  const [summary, setSummary] = useState<{
    cashBalance: string;
    upiBalance: string;
    bankBalance: string;
    totalLiquidBalance: string;
    accounts: AccountRow[];
  } | null>(null);
  const [closings, setClosings] = useState<Array<{ id: string; closingDate: string; expectedCash: string; actualCountedCash: string; cashVariance: string }>>([]);

  const [fromId, setFromId] = useState('');
  const [toId, setToId] = useState('');
  const [transferAmt, setTransferAmt] = useState('');
  const [transferNotes, setTransferNotes] = useState('');

  const [closingDate, setClosingDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [countedCash, setCountedCash] = useState('');

  const [newName, setNewName] = useState('');
  const [newType, setNewType] = useState<'UPI' | 'BANK'>('BANK');
  const [newOpening, setNewOpening] = useState('0');
  const [msg, setMsg] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    const [sum, cls] = await Promise.all([
      apiRequest<NonNullable<typeof summary>>('/accounts/summary'),
      apiRequest<typeof closings>('/accounts/daily-closings'),
    ]);
    setSummary(sum);
    setClosings(cls);
    if (sum.accounts.length >= 2 && !fromId) {
      setFromId(sum.accounts[0].id);
      setToId(sum.accounts[1].id);
    }
  }, [fromId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleTransfer = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(null);
    await apiRequest('/accounts/transfer', {
      method: 'POST',
      body: JSON.stringify({
        fromAccountId: fromId,
        toAccountId: toId,
        amount: transferAmt,
        notes: transferNotes || undefined,
        idempotencyKey: `trf-${Date.now()}`,
      }),
    });
    setTransferAmt('');
    setTransferNotes('');
    setMsg('Internal transfer completed (Zero P&L impact)');
    await loadData();
  };

  const handleClosing = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(null);
    await apiRequest('/accounts/daily-closing', {
      method: 'POST',
      body: JSON.stringify({
        closingDate,
        actualCountedCash: countedCash,
      }),
    });
    setCountedCash('');
    setMsg('Daily closing recorded');
    await loadData();
  };

  const handleAddAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    await apiRequest('/accounts', {
      method: 'POST',
      body: JSON.stringify({
        name: newName,
        accountType: newType,
        openingBalance: newOpening || '0',
      }),
    });
    setNewName('');
    setNewOpening('0');
    await loadData();
  };

  return (
    <div className="space-y-5">
      <h2 className="text-xl sm:text-2xl font-bold">{t.accounts.title}</h2>

      {msg && <div className="p-3 rounded-xl bg-emerald-50 text-emerald-700 text-xs font-semibold">{msg}</div>}

      {summary && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className="bg-white dark:bg-slate-900 rounded-2xl p-4 border border-slate-200 dark:border-slate-800">
            <div className="text-xs text-slate-500">{t.common.cash}</div>
            <div className="text-lg font-bold text-emerald-600">{formatINR(summary.cashBalance)}</div>
          </div>
          <div className="bg-white dark:bg-slate-900 rounded-2xl p-4 border border-slate-200 dark:border-slate-800">
            <div className="text-xs text-slate-500">{t.common.upi}</div>
            <div className="text-lg font-bold text-blue-600">{formatINR(summary.upiBalance)}</div>
          </div>
          <div className="bg-white dark:bg-slate-900 rounded-2xl p-4 border border-slate-200 dark:border-slate-800">
            <div className="text-xs text-slate-500">{t.common.bank}</div>
            <div className="text-lg font-bold text-indigo-600">{formatINR(summary.bankBalance)}</div>
          </div>
          <div className="bg-white dark:bg-slate-900 rounded-2xl p-4 border border-slate-200 dark:border-slate-800">
            <div className="text-xs text-slate-500">Total Liquid</div>
            <div className="text-lg font-bold">{formatINR(summary.totalLiquidBalance)}</div>
          </div>
        </div>
      )}

      {/* Account Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        {summary?.accounts.map((a) => (
          <div
            key={a.id}
            className="bg-white dark:bg-slate-900 rounded-2xl p-4 border border-slate-200 dark:border-slate-800 flex items-center justify-between"
          >
            <div>
              <div className="flex items-center gap-1.5 font-bold text-sm">
                <Landmark className="w-4 h-4 text-blue-600" />
                {a.name}
              </div>
              <div className="text-xs text-slate-500">
                {a.accountType} {a.upiId ? `• ${a.upiId}` : ''} {a.bankName ? `• ${a.bankName}` : ''}
              </div>
            </div>
            <div className="text-base font-bold">{formatINR(a.currentBalance)}</div>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {hasPermission('account.transfer') && summary && (
          <form
            onSubmit={handleTransfer}
            className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 space-y-3"
          >
            <h3 className="font-bold text-sm flex items-center gap-1.5">
              <ArrowRightLeft className="w-4 h-4 text-blue-600" />
              {t.accounts.transfer}
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <select
                value={fromId}
                onChange={(e) => setFromId(e.target.value)}
                className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
              >
                {summary.accounts.map((a) => (
                  <option key={a.id} value={a.id}>
                    From: {a.name} ({formatINR(a.currentBalance)})
                  </option>
                ))}
              </select>
              <select
                value={toId}
                onChange={(e) => setToId(e.target.value)}
                className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
              >
                {summary.accounts.map((a) => (
                  <option key={a.id} value={a.id}>
                    To: {a.name} ({formatINR(a.currentBalance)})
                  </option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input
                type="number"
                step="0.01"
                required
                placeholder={t.common.amount}
                value={transferAmt}
                onChange={(e) => setTransferAmt(e.target.value)}
                className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
              />
              <input
                placeholder={t.common.notes}
                value={transferNotes}
                onChange={(e) => setTransferNotes(e.target.value)}
                className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
              />
            </div>
            <button type="submit" className="px-5 py-2 rounded-xl bg-blue-600 text-white text-sm font-semibold">
              {t.accounts.transfer}
            </button>
          </form>
        )}

        {hasPermission('account.closing') && (
          <form
            onSubmit={handleClosing}
            className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 space-y-3"
          >
            <h3 className="font-bold text-sm">{t.accounts.dailyClosing}</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input
                type="date"
                value={closingDate}
                onChange={(e) => setClosingDate(e.target.value)}
                className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
              />
              <input
                type="number"
                step="0.01"
                required
                placeholder={t.accounts.countedCash}
                value={countedCash}
                onChange={(e) => setCountedCash(e.target.value)}
                className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
              />
            </div>
            <button type="submit" className="px-5 py-2 rounded-xl bg-emerald-600 text-white text-sm font-semibold">
              {t.accounts.dailyClosing}
            </button>
          </form>
        )}
      </div>

      {hasPermission('settings.manage') && (
        <form
          onSubmit={handleAddAccount}
          className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 flex flex-wrap gap-3 items-center"
        >
          <span className="text-sm font-bold">{t.accounts.addAccount}:</span>
          <input
            required
            placeholder="Account Name"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
          />
          <select
            value={newType}
            onChange={(e) => setNewType(e.target.value as 'UPI' | 'BANK')}
            className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
          >
            <option value="UPI">UPI</option>
            <option value="BANK">BANK</option>
          </select>
          <input
            type="number"
            step="0.01"
            placeholder="Opening Balance"
            value={newOpening}
            onChange={(e) => setNewOpening(e.target.value)}
            className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm w-36"
          />
          <button type="submit" className="px-4 py-2 rounded-xl bg-blue-600 text-white text-sm font-semibold">
            {t.common.add}
          </button>
        </form>
      )}

      {closings.length > 0 && (
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 dark:bg-slate-800 text-xs uppercase text-slate-500">
              <tr>
                <th className="p-3">{t.common.date}</th>
                <th className="p-3 text-right">Expected Cash</th>
                <th className="p-3 text-right">Counted Cash</th>
                <th className="p-3 text-right">Variance</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {closings.map((c) => (
                <tr key={c.id}>
                  <td className="p-3">{c.closingDate.slice(0, 10)}</td>
                  <td className="p-3 text-right">{formatINR(c.expectedCash)}</td>
                  <td className="p-3 text-right">{formatINR(c.actualCountedCash)}</td>
                  <td className="p-3 text-right font-bold">{formatINR(c.cashVariance)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
