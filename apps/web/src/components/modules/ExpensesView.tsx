'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { formatINR } from '@msfm/shared';
import { Check, Upload, X } from 'lucide-react';
import { useApp } from '@/context/AppContext';
import { apiRequest } from '@/lib/api';

interface ExpenseRow {
  id: string;
  expenseNo: string;
  expenseDate: string;
  amount: string;
  paymentMethod: string;
  vendorName?: string | null;
  description: string;
  approvalStatus: 'PENDING' | 'APPROVED' | 'REJECTED';
  category: { code: string; nameEn: string; nameHi: string };
  account: { name: string };
  receiptAttachment?: { originalFilename: string } | null;
}

export function ExpensesView() {
  const { t, locale, isOwner, hasPermission } = useApp();
  const [items, setItems] = useState<ExpenseRow[]>([]);
  const [breakdown, setBreakdown] = useState<Array<{ code: string; nameEn: string; nameHi: string; total: string }>>([]);
  const [totalApproved, setTotalApproved] = useState('0.00');
  const [categories, setCategories] = useState<Array<{ code: string; nameEn: string; nameHi: string; flowType: string }>>([]);
  const [accounts, setAccounts] = useState<Array<{ id: string; name: string; accountType: string }>>([]);

  const [categoryCode, setCategoryCode] = useState('EXP_RENT');
  const [accountId, setAccountId] = useState('');
  const [amount, setAmount] = useState('');
  const [vendorName, setVendorName] = useState('');
  const [description, setDescription] = useState('');
  const [expenseDate, setExpenseDate] = useState(() => new Date().toISOString().slice(0, 10));

  const loadData = useCallback(async () => {
    const [expRes, cats, accts] = await Promise.all([
      apiRequest<{ items: ExpenseRow[]; totalApproved: string; categoryBreakdown: typeof breakdown }>('/expenses'),
      apiRequest<typeof categories>('/hisab/categories'),
      apiRequest<typeof accounts>('/accounts'),
    ]);
    setItems(expRes.items);
    setTotalApproved(expRes.totalApproved);
    setBreakdown(expRes.categoryBreakdown);
    const expCats = cats.filter((c) => c.code.startsWith('EXP_'));
    setCategories(expCats);
    setAccounts(accts);
    if (expCats.length && !expCats.some((c) => c.code === categoryCode)) setCategoryCode(expCats[0].code);
    if (accts.length && !accountId) setAccountId(accts[0].id);
  }, [accountId, categoryCode]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await apiRequest('/expenses', {
      method: 'POST',
      body: JSON.stringify({
        categoryCode,
        accountId,
        amount,
        expenseDate,
        vendorName: vendorName || undefined,
        description,
      }),
    });
    setAmount('');
    setVendorName('');
    setDescription('');
    await loadData();
  };

  const handleApproval = async (id: string, decision: 'APPROVED' | 'REJECTED') => {
    await apiRequest(`/expenses/${id}/approve`, {
      method: 'POST',
      body: JSON.stringify({ decision }),
    });
    await loadData();
  };

  const handleUploadReceipt = async (expenseId: string, file: File) => {
    const form = new FormData();
    form.append('file', file);
    await apiRequest(`/expenses/${expenseId}/receipt`, {
      method: 'POST',
      body: form,
    });
    await loadData();
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-xl sm:text-2xl font-bold">{t.expenses.title}</h2>
        <div className="text-sm font-bold text-rose-600">
          Total Approved: {formatINR(totalApproved)}
        </div>
      </div>

      {hasPermission('expense.create') && (
        <form
          onSubmit={handleSubmit}
          className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-6 gap-3"
        >
          <select
            value={categoryCode}
            onChange={(e) => setCategoryCode(e.target.value)}
            className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
          >
            {categories.map((c) => (
              <option key={c.code} value={c.code}>
                {locale === 'hi' ? c.nameHi : c.nameEn}
              </option>
            ))}
          </select>
          <select
            value={accountId}
            onChange={(e) => setAccountId(e.target.value)}
            className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
          >
            {accounts.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name} ({a.accountType})
              </option>
            ))}
          </select>
          <input
            type="number"
            step="0.01"
            required
            placeholder={t.common.amount}
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
          />
          <input
            type="date"
            value={expenseDate}
            onChange={(e) => setExpenseDate(e.target.value)}
            className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
          />
          <input
            required
            placeholder={t.common.description}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
          />
          <button type="submit" className="px-4 py-2 rounded-xl bg-rose-600 text-white text-sm font-semibold">
            {t.expenses.addExpense}
          </button>
        </form>
      )}

      {/* Category Summary Pills */}
      {breakdown.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {breakdown.map((b) => (
            <div
              key={b.code}
              className="px-3 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs"
            >
              <span className="text-slate-500">{locale === 'hi' ? b.nameHi : b.nameEn}:</span>{' '}
              <strong className="text-rose-600">{formatINR(b.total)}</strong>
            </div>
          ))}
        </div>
      )}

      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 overflow-x-auto">
        <table className="w-full text-sm text-left">
          <thead className="bg-slate-50 dark:bg-slate-800 text-xs uppercase text-slate-500">
            <tr>
              <th className="p-3">#</th>
              <th className="p-3">{t.common.date}</th>
              <th className="p-3">{t.hisab.category}</th>
              <th className="p-3">{t.common.description}</th>
              <th className="p-3">{t.common.status}</th>
              <th className="p-3 text-right">{t.common.amount}</th>
              <th className="p-3 text-right">{t.common.actions}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {items.map((exp) => (
              <tr key={exp.id}>
                <td className="p-3 font-mono text-xs">{exp.expenseNo}</td>
                <td className="p-3">{exp.expenseDate.slice(0, 10)}</td>
                <td className="p-3">{locale === 'hi' ? exp.category.nameHi : exp.category.nameEn}</td>
                <td className="p-3">{exp.description}</td>
                <td className="p-3">
                  <span
                    className={`px-2 py-0.5 rounded-full text-xs font-semibold ${
                      exp.approvalStatus === 'APPROVED'
                        ? 'bg-emerald-100 text-emerald-700'
                        : exp.approvalStatus === 'PENDING'
                          ? 'bg-amber-100 text-amber-700'
                          : 'bg-red-100 text-red-700'
                    }`}
                  >
                    {exp.approvalStatus}
                  </span>
                </td>
                <td className="p-3 text-right font-bold text-rose-600">{formatINR(exp.amount)}</td>
                <td className="p-3 text-right whitespace-nowrap space-x-1">
                  <label className="inline-flex items-center p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 cursor-pointer hover:bg-slate-100">
                    <Upload className="w-3.5 h-3.5" />
                    <input
                      type="file"
                      accept="image/*,.pdf"
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) handleUploadReceipt(exp.id, f);
                      }}
                    />
                  </label>
                  {isOwner && exp.approvalStatus === 'PENDING' && (
                    <>
                      <button
                        onClick={() => handleApproval(exp.id, 'APPROVED')}
                        className="p-1.5 rounded-lg bg-emerald-600 text-white"
                        title={t.expenses.approve}
                      >
                        <Check className="w-3.5 h-3.5" />
                      </button>
                      <button
                        onClick={() => handleApproval(exp.id, 'REJECTED')}
                        className="p-1.5 rounded-lg bg-rose-600 text-white"
                        title={t.expenses.reject}
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
