'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { formatINR } from '@msfm/shared';
import { FileDown, FileSpreadsheet, RotateCcw, Search } from 'lucide-react';
import { useApp } from '@/context/AppContext';
import { apiRequest, downloadProtectedFile } from '@/lib/api';

interface Category {
  id: string;
  code: string;
  nameEn: string;
  nameHi: string;
  flowType: 'RECEIVED' | 'PAID' | 'TRANSFER';
}

interface Account {
  id: string;
  name: string;
  accountType: 'CASH' | 'UPI' | 'BANK';
  currentBalance: string;
}

interface Party {
  id: string;
  name: string;
  mobile: string;
}

interface HisabItem {
  id: string;
  transactionNo: string;
  txnDate: string;
  txnTime: string;
  flowType: 'RECEIVED' | 'PAID' | 'TRANSFER';
  subType: string;
  amount: string;
  paymentMethod: string;
  description: string;
  notes?: string | null;
  referenceNo?: string | null;
  status: string;
  account: { name: string };
  category?: { nameEn: string; nameHi: string } | null;
  customer?: { name: string } | null;
  supplier?: { name: string } | null;
  creator: { fullName: string };
}

export function HisabView() {
  const { t, locale, hasPermission } = useApp();
  const [flowType, setFlowType] = useState<'RECEIVED' | 'PAID'>('RECEIVED');
  const [categories, setCategories] = useState<Category[]>([]);
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [customers, setCustomers] = useState<Party[]>([]);
  const [suppliers, setSuppliers] = useState<Party[]>([]);
  const [entries, setEntries] = useState<HisabItem[]>([]);
  const [summary, setSummary] = useState({ totalReceived: '0.00', totalPaid: '0.00', netMovement: '0.00' });

  // Form state
  const [categoryCode, setCategoryCode] = useState('DIRECT_SALE_RECEIPT');
  const [accountId, setAccountId] = useState('');
  const [amount, setAmount] = useState('');
  const [txnDate, setTxnDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [customerId, setCustomerId] = useState('');
  const [supplierId, setSupplierId] = useState('');
  const [referenceNo, setReferenceNo] = useState('');
  const [description, setDescription] = useState('');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  // Filters
  const [search, setSearch] = useState('');
  const [filterFrom, setFilterFrom] = useState('');
  const [filterTo, setFilterTo] = useState('');

  const loadMaster = useCallback(async () => {
    const [cats, accts, custs, supps] = await Promise.all([
      apiRequest<Category[]>('/hisab/categories'),
      apiRequest<Account[]>('/accounts'),
      apiRequest<Party[]>('/customers').catch(() => []),
      apiRequest<Party[]>('/suppliers').catch(() => []),
    ]);
    setCategories(cats);
    setAccounts(accts);
    setCustomers(custs);
    setSuppliers(supps);
    if (accts.length && !accountId) setAccountId(accts[0].id);
  }, [accountId]);

  const loadEntries = useCallback(async () => {
    const qs = new URLSearchParams();
    if (search.trim()) qs.set('search', search.trim());
    if (filterFrom) qs.set('from', filterFrom);
    if (filterTo) qs.set('to', filterTo);
    const res = await apiRequest<{ items: HisabItem[]; summary: typeof summary }>(`/hisab?${qs.toString()}`);
    setEntries(res.items);
    setSummary(res.summary);
  }, [search, filterFrom, filterTo]);

  useEffect(() => {
    loadMaster();
  }, [loadMaster]);

  useEffect(() => {
    loadEntries();
  }, [loadEntries]);

  const filteredCategories = categories.filter((c) => c.flowType === flowType);

  const handleFlowSwitch = (next: 'RECEIVED' | 'PAID') => {
    setFlowType(next);
    const first = categories.find((c) => c.flowType === next);
    if (first) setCategoryCode(first.code);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr(null);
    setMsg(null);
    setSubmitting(true);
    try {
      await apiRequest('/hisab', {
        method: 'POST',
        body: JSON.stringify({
          flowType,
          categoryCode,
          amount,
          accountId,
          txnDate,
          customerId: customerId || undefined,
          supplierId: supplierId || undefined,
          referenceNo: referenceNo || undefined,
          description,
          notes: notes || undefined,
          idempotencyKey: `hisab-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        }),
      });
      setAmount('');
      setDescription('');
      setNotes('');
      setReferenceNo('');
      setMsg(locale === 'hi' ? 'लेन-देन सफलतापूर्वक दर्ज हो गया' : 'Transaction posted successfully');
      await Promise.all([loadEntries(), loadMaster()]);
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Failed to save entry');
    } finally {
      setSubmitting(false);
    }
  };

  const handleReverse = async (id: string) => {
    const reason = window.prompt(t.hisab.reverseReason);
    if (!reason || reason.trim().length < 3) return;
    try {
      await apiRequest(`/hisab/${id}/reverse`, {
        method: 'POST',
        body: JSON.stringify({ reason }),
      });
      await Promise.all([loadEntries(), loadMaster()]);
    } catch (e) {
      alert(e instanceof Error ? e.message : 'Reversal failed');
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h2 className="text-xl sm:text-2xl font-bold">{t.hisab.title}</h2>
          <p className="text-xs text-slate-500">{t.hisab.subtitle}</p>
        </div>
        <div className="flex gap-2">
          <button
            onClick={() => downloadProtectedFile('/reports/hisab/pdf', 'daily-hisab.pdf')}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-semibold hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <FileDown className="w-4 h-4" />
            {t.common.exportPdf}
          </button>
          <button
            onClick={() => downloadProtectedFile('/reports/hisab/excel', 'daily-hisab.xlsx')}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-semibold hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <FileSpreadsheet className="w-4 h-4" />
            {t.common.exportExcel}
          </button>
        </div>
      </div>

      {/* Quick Entry Form */}
      {hasPermission('hisab.create') && (
        <form
          onSubmit={handleSubmit}
          className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 sm:p-5 space-y-4"
        >
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => handleFlowSwitch('RECEIVED')}
              className={`flex-1 py-2.5 px-4 rounded-xl text-sm font-bold transition ${
                flowType === 'RECEIVED'
                  ? 'bg-emerald-600 text-white shadow'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
              }`}
            >
              + {t.hisab.moneyReceived}
            </button>
            <button
              type="button"
              onClick={() => handleFlowSwitch('PAID')}
              className={`flex-1 py-2.5 px-4 rounded-xl text-sm font-bold transition ${
                flowType === 'PAID'
                  ? 'bg-rose-600 text-white shadow'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
              }`}
            >
              - {t.hisab.moneyPaid}
            </button>
          </div>

          {msg && <div className="p-2.5 rounded-xl bg-emerald-50 text-emerald-700 text-xs font-medium">{msg}</div>}
          {err && <div className="p-2.5 rounded-xl bg-red-50 text-red-700 text-xs font-medium">{err}</div>}

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div>
              <label className="block text-xs font-semibold mb-1">{t.hisab.category}</label>
              <select
                value={categoryCode}
                onChange={(e) => setCategoryCode(e.target.value)}
                className="w-full px-3 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
              >
                {filteredCategories.map((c) => (
                  <option key={c.id} value={c.code}>
                    {locale === 'hi' ? c.nameHi : c.nameEn}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold mb-1">{t.common.account}</label>
              <select
                value={accountId}
                onChange={(e) => setAccountId(e.target.value)}
                className="w-full px-3 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
              >
                {accounts.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name} ({a.accountType}) — {formatINR(a.currentBalance)}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold mb-1">{t.common.amount}</label>
              <input
                type="number"
                step="0.01"
                min="0.01"
                required
                placeholder="0.00"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                className="w-full px-3 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-bold"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold mb-1">{t.common.date}</label>
              <input
                type="date"
                required
                value={txnDate}
                onChange={(e) => setTxnDate(e.target.value)}
                className="w-full px-3 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
              />
            </div>

            {flowType === 'RECEIVED' && (
              <div>
                <label className="block text-xs font-semibold mb-1">{t.common.customer}</label>
                <select
                  value={customerId}
                  onChange={(e) => setCustomerId(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                >
                  <option value="">-- Optional --</option>
                  {customers.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} ({c.mobile})
                    </option>
                  ))}
                </select>
              </div>
            )}

            {flowType === 'PAID' && (
              <div>
                <label className="block text-xs font-semibold mb-1">{t.common.supplier}</label>
                <select
                  value={supplierId}
                  onChange={(e) => setSupplierId(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                >
                  <option value="">-- Optional --</option>
                  {suppliers.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} ({s.mobile})
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold mb-1">{t.common.referenceNo}</label>
              <input
                type="text"
                value={referenceNo}
                onChange={(e) => setReferenceNo(e.target.value)}
                placeholder="UPI /UTR / Bill #"
                className="w-full px-3 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold mb-1">{t.common.description}</label>
              <input
                type="text"
                required
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder={locale === 'hi' ? 'लेन-देन का विवरण लिखें...' : 'Enter description...'}
                className="w-full px-3 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
              />
            </div>
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={submitting}
              className="px-6 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold shadow-sm min-h-[44px]"
            >
              {submitting ? t.common.loading : t.common.save}
            </button>
          </div>
        </form>
      )}

      {/* Summary Cards */}
      <div className="grid grid-cols-3 gap-3">
        <div className="bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 rounded-2xl p-3">
          <div className="text-xs text-emerald-700 dark:text-emerald-300">{t.hisab.moneyReceived}</div>
          <div className="text-base sm:text-lg font-bold text-emerald-800 dark:text-emerald-200">
            {formatINR(summary.totalReceived)}
          </div>
        </div>
        <div className="bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800 rounded-2xl p-3">
          <div className="text-xs text-rose-700 dark:text-rose-300">{t.hisab.moneyPaid}</div>
          <div className="text-base sm:text-lg font-bold text-rose-800 dark:text-rose-200">
            {formatINR(summary.totalPaid)}
          </div>
        </div>
        <div className="bg-blue-50 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-800 rounded-2xl p-3">
          <div className="text-xs text-blue-700 dark:text-blue-300">{t.hisab.netMovement}</div>
          <div className="text-base sm:text-lg font-bold text-blue-800 dark:text-blue-200">
            {formatINR(summary.netMovement)}
          </div>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap gap-2 bg-white dark:bg-slate-900 p-3 rounded-2xl border border-slate-200 dark:border-slate-800">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t.common.search}
            className="w-full pl-9 pr-3 py-2 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
          />
        </div>
        <input
          type="date"
          value={filterFrom}
          onChange={(e) => setFilterFrom(e.target.value)}
          className="px-3 py-2 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
        />
        <input
          type="date"
          value={filterTo}
          onChange={(e) => setFilterTo(e.target.value)}
          className="px-3 py-2 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
        />
      </div>

      {/* Register Table */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 overflow-x-auto">
        <table className="w-full text-sm text-left">
          <thead className="bg-slate-50 dark:bg-slate-800 text-xs uppercase text-slate-500">
            <tr>
              <th className="p-3">{t.hisab.txnNo}</th>
              <th className="p-3">{t.common.date}</th>
              <th className="p-3">{t.hisab.category}</th>
              <th className="p-3">{t.common.description}</th>
              <th className="p-3">{t.common.account}</th>
              <th className="p-3 text-right">{t.common.amount}</th>
              <th className="p-3 text-right">{t.common.actions}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {entries.length === 0 ? (
              <tr>
                <td colSpan={7} className="p-6 text-center text-slate-500">
                  {t.common.noData}
                </td>
              </tr>
            ) : (
              entries.map((item) => (
                <tr key={item.id} className={item.status === 'REVERSED' ? 'opacity-50 line-through' : ''}>
                  <td className="p-3 font-mono text-xs">{item.transactionNo}</td>
                  <td className="p-3 whitespace-nowrap">{item.txnDate.slice(0, 10)}</td>
                  <td className="p-3">
                    <span
                      className={`px-2 py-0.5 rounded-full text-xs font-semibold ${
                        item.flowType === 'RECEIVED'
                          ? 'bg-emerald-100 text-emerald-700'
                          : item.flowType === 'PAID'
                            ? 'bg-rose-100 text-rose-700'
                            : 'bg-blue-100 text-blue-700'
                      }`}
                    >
                      {locale === 'hi'
                        ? item.category?.nameHi || item.subType
                        : item.category?.nameEn || item.subType}
                    </span>
                  </td>
                  <td className="p-3">
                    <div className="font-medium">{item.description}</div>
                    {item.customer && <div className="text-xs text-slate-500">{item.customer.name}</div>}
                    {item.supplier && <div className="text-xs text-slate-500">{item.supplier.name}</div>}
                  </td>
                  <td className="p-3 text-xs">
                    {item.account.name} ({item.paymentMethod})
                  </td>
                  <td
                    className={`p-3 text-right font-bold whitespace-nowrap ${
                      item.flowType === 'RECEIVED' ? 'text-emerald-600' : 'text-rose-600'
                    }`}
                  >
                    {item.flowType === 'RECEIVED' ? '+' : '-'}
                    {formatINR(item.amount)}
                  </td>
                  <td className="p-3 text-right whitespace-nowrap space-x-1">
                    <button
                      onClick={() =>
                        downloadProtectedFile(
                          `/reports/receipts/${item.id}/pdf`,
                          `receipt-${item.transactionNo}.pdf`,
                        )
                      }
                      className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100"
                      title={t.common.print}
                    >
                      <FileDown className="w-3.5 h-3.5" />
                    </button>
                    {hasPermission('hisab.reverse') && item.status === 'POSTED' && item.flowType !== 'TRANSFER' && (
                      <button
                        onClick={() => handleReverse(item.id)}
                        className="p-1.5 rounded-lg border border-rose-200 text-rose-600 hover:bg-rose-50"
                        title={t.common.reverse}
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
