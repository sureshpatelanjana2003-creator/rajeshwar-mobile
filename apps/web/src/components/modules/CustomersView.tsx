'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { formatINR } from '@msfm/shared';
import { FileDown, Plus, Search, UserX } from 'lucide-react';
import { useApp } from '@/context/AppContext';
import { apiRequest, downloadProtectedFile } from '@/lib/api';

interface CustomerRow {
  id: string;
  customerCode: string;
  name: string;
  mobile: string;
  address?: string | null;
  outstandingBalance: string;
}

interface CustomerDetails {
  customer: CustomerRow & { creditLimit: string; notes?: string | null };
  outstandingBalance: string;
  hasOverdue: boolean;
  ledger: Array<{
    id: string;
    entryDate: string;
    entryType: string;
    debitAmount: string;
    creditAmount: string;
    runningBalance: string;
    dueDate?: string | null;
    notes?: string | null;
  }>;
}

interface Account {
  id: string;
  name: string;
  accountType: string;
}

export function CustomersView() {
  const { t, locale, hasPermission } = useApp();
  const [customers, setCustomers] = useState<CustomerRow[]>([]);
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [search, setSearch] = useState('');
  const [onlyWithDue, setOnlyWithDue] = useState(false);
  const [selected, setSelected] = useState<CustomerDetails | null>(null);

  // Add customer form
  const [showAdd, setShowAdd] = useState(false);
  const [newName, setNewName] = useState('');
  const [newMobile, setNewMobile] = useState('');
  const [newAddress, setNewAddress] = useState('');
  const [newLimit, setNewLimit] = useState('0');

  // Udhaar credit form
  const [udhaarTotal, setUdhaarTotal] = useState('');
  const [udhaarPaid, setUdhaarPaid] = useState('0');
  const [udhaarDueDate, setUdhaarDueDate] = useState('');
  const [udhaarDesc, setUdhaarDesc] = useState('');
  const [udhaarAcct, setUdhaarAcct] = useState('');

  // Collect payment form
  const [payAmount, setPayAmount] = useState('');
  const [payAcct, setPayAcct] = useState('');
  const [payRef, setPayRef] = useState('');
  const [payNotes, setPayNotes] = useState('');
  const [isAdvance, setIsAdvance] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  const loadList = useCallback(async () => {
    const qs = new URLSearchParams();
    if (search.trim()) qs.set('search', search.trim());
    if (onlyWithDue) qs.set('onlyWithDue', 'true');
    const [custs, accts] = await Promise.all([
      apiRequest<CustomerRow[]>(`/customers?${qs.toString()}`),
      apiRequest<Account[]>('/accounts'),
    ]);
    setCustomers(custs);
    setAccounts(accts);
    if (accts.length) {
      if (!udhaarAcct) setUdhaarAcct(accts[0].id);
      if (!payAcct) setPayAcct(accts[0].id);
    }
  }, [search, onlyWithDue, udhaarAcct, payAcct]);

  useEffect(() => {
    loadList();
  }, [loadList]);

  const loadDetails = async (id: string) => {
    const d = await apiRequest<CustomerDetails>(`/customers/${id}`);
    setSelected(d);
  };

  const handleCreateCustomer = async (e: React.FormEvent) => {
    e.preventDefault();
    const created = await apiRequest<CustomerRow>('/customers', {
      method: 'POST',
      body: JSON.stringify({
        name: newName,
        mobile: newMobile,
        address: newAddress || undefined,
        creditLimit: newLimit || '0',
      }),
    });
    setShowAdd(false);
    setNewName('');
    setNewMobile('');
    setNewAddress('');
    await loadList();
    await loadDetails(created.id);
  };

  const handleGiveUdhaar = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selected) return;
    setFeedback(null);
    const res = await apiRequest<{ remainingBalance: string }>(
      `/customers/${selected.customer.id}/udhaar`,
      {
        method: 'POST',
        body: JSON.stringify({
          totalAmount: udhaarTotal,
          initialPaidAmount: udhaarPaid || '0',
          accountId: Number(udhaarPaid) > 0 ? udhaarAcct : undefined,
          dueDate: udhaarDueDate || undefined,
          description: udhaarDesc,
          udhaarType: 'CREDIT_SALE',
        }),
      },
    );
    setUdhaarTotal('');
    setUdhaarPaid('0');
    setUdhaarDesc('');
    setFeedback(`Remaining Balance: ${formatINR(res.remainingBalance)}`);
    await Promise.all([loadList(), loadDetails(selected.customer.id)]);
  };

  const handleCollectPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selected) return;
    setFeedback(null);
    const res = await apiRequest<{ remainingBalance: string }>(
      `/customers/${selected.customer.id}/payments`,
      {
        method: 'POST',
        body: JSON.stringify({
          amount: payAmount,
          accountId: payAcct,
          referenceNo: payRef || undefined,
          notes: payNotes || undefined,
          isAdvance,
          idempotencyKey: `custpay-${Date.now()}`,
        }),
      },
    );
    setPayAmount('');
    setPayRef('');
    setPayNotes('');
    setFeedback(`Updated Balance: ${formatINR(res.remainingBalance)}`);
    await Promise.all([loadList(), loadDetails(selected.customer.id)]);
  };

  const handleDeactivate = async (id: string) => {
    if (!window.confirm(t.common.confirmDeactivate)) return;
    await apiRequest(`/customers/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ isActive: false }),
    });
    setSelected(null);
    await loadList();
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <h2 className="text-xl sm:text-2xl font-bold">{t.customers.title}</h2>
        {hasPermission('customer.create') && (
          <button
            onClick={() => setShowAdd(!showAdd)}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-blue-600 text-white text-sm font-semibold"
          >
            <Plus className="w-4 h-4" />
            {t.customers.addCustomer}
          </button>
        )}
      </div>

      {showAdd && (
        <form
          onSubmit={handleCreateCustomer}
          className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-4 gap-3"
        >
          <input
            required
            placeholder={t.customers.name}
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
          />
          <input
            required
            placeholder={t.customers.mobile}
            value={newMobile}
            onChange={(e) => setNewMobile(e.target.value)}
            className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
          />
          <input
            placeholder={t.customers.address}
            value={newAddress}
            onChange={(e) => setNewAddress(e.target.value)}
            className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
          />
          <div className="flex gap-2">
            <input
              type="number"
              placeholder={t.customers.creditLimit}
              value={newLimit}
              onChange={(e) => setNewLimit(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
            />
            <button type="submit" className="px-4 py-2 rounded-xl bg-emerald-600 text-white text-sm font-semibold">
              {t.common.save}
            </button>
          </div>
        </form>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Customer List */}
        <div className="lg:col-span-5 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 space-y-3">
          <div className="flex gap-2">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={t.common.search}
                className="w-full pl-9 pr-3 py-2 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
              />
            </div>
            <label className="flex items-center gap-1.5 text-xs font-medium px-2">
              <input
                type="checkbox"
                checked={onlyWithDue}
                onChange={(e) => setOnlyWithDue(e.target.checked)}
              />
              {locale === 'hi' ? 'केवल बकाया' : 'Due Only'}
            </label>
          </div>

          <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-[540px] overflow-y-auto">
            {customers.map((c) => (
              <button
                key={c.id}
                onClick={() => loadDetails(c.id)}
                className={`w-full text-left p-3 rounded-xl flex items-center justify-between transition ${
                  selected?.customer.id === c.id
                    ? 'bg-blue-50 dark:bg-blue-950/40'
                    : 'hover:bg-slate-50 dark:hover:bg-slate-800/50'
                }`}
              >
                <div>
                  <div className="font-semibold text-sm">{c.name}</div>
                  <div className="text-xs text-slate-500">
                    {c.mobile} • {c.customerCode}
                  </div>
                </div>
                <div
                  className={`text-sm font-bold ${
                    Number(c.outstandingBalance) > 0 ? 'text-rose-600' : 'text-emerald-600'
                  }`}
                >
                  {formatINR(c.outstandingBalance)}
                </div>
              </button>
            ))}
          </div>
        </div>

        {/* Selected Customer Udhaar & Ledger */}
        <div className="lg:col-span-7 space-y-4">
          {!selected ? (
            <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-8 text-center text-slate-500 text-sm">
              {locale === 'hi'
                ? 'उधार और लेजर देखने के लिए बाईं ओर से कोई ग्राहक चुनें'
                : 'Select a customer on the left to manage udhaar and view ledger'}
            </div>
          ) : (
            <>
              <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="text-lg font-bold">{selected.customer.name}</h3>
                  <p className="text-xs text-slate-500">
                    {selected.customer.mobile} • {selected.customer.customerCode}
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  <div className="text-right">
                    <div className="text-xs text-slate-500">{t.customers.outstanding}</div>
                    <div className="text-xl font-bold text-rose-600">
                      {formatINR(selected.outstandingBalance)}
                    </div>
                  </div>
                  <button
                    onClick={() =>
                      downloadProtectedFile(
                        `/reports/customers/${selected.customer.id}/statement.pdf`,
                        `statement-${selected.customer.customerCode}.pdf`,
                      )
                    }
                    className="p-2.5 rounded-xl border border-slate-300 dark:border-slate-700 hover:bg-slate-100"
                    title={t.common.print}
                  >
                    <FileDown className="w-4 h-4" />
                  </button>
                  {hasPermission('customer.create') && (
                    <button
                      onClick={() => handleDeactivate(selected.customer.id)}
                      className="p-2.5 rounded-xl border border-rose-200 text-rose-600 hover:bg-rose-50"
                      title={t.common.deactivate}
                    >
                      <UserX className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>

              {feedback && (
                <div className="p-3 rounded-xl bg-emerald-50 text-emerald-700 text-sm font-semibold">
                  {feedback}
                </div>
              )}

              {hasPermission('udhaar.manage') && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <form
                    onSubmit={handleGiveUdhaar}
                    className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 space-y-2.5"
                  >
                    <h4 className="font-bold text-sm text-rose-600">{t.customers.giveUdhaar}</h4>
                    <input
                      type="number"
                      step="0.01"
                      required
                      placeholder={t.customers.totalBill}
                      value={udhaarTotal}
                      onChange={(e) => setUdhaarTotal(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                    />
                    <input
                      type="number"
                      step="0.01"
                      placeholder={t.customers.initialPaid}
                      value={udhaarPaid}
                      onChange={(e) => setUdhaarPaid(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                    />
                    <select
                      value={udhaarAcct}
                      onChange={(e) => setUdhaarAcct(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                    >
                      {accounts.map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.name} ({a.accountType})
                        </option>
                      ))}
                    </select>
                    <input
                      type="date"
                      value={udhaarDueDate}
                      onChange={(e) => setUdhaarDueDate(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                    />
                    <input
                      required
                      placeholder={t.common.description}
                      value={udhaarDesc}
                      onChange={(e) => setUdhaarDesc(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                    />
                    <button
                      type="submit"
                      className="w-full py-2.5 rounded-xl bg-rose-600 text-white text-sm font-semibold"
                    >
                      {t.customers.giveUdhaar}
                    </button>
                  </form>

                  <form
                    onSubmit={handleCollectPayment}
                    className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 space-y-2.5"
                  >
                    <h4 className="font-bold text-sm text-emerald-600">{t.customers.collectPayment}</h4>
                    <input
                      type="number"
                      step="0.01"
                      required
                      placeholder={t.common.amount}
                      value={payAmount}
                      onChange={(e) => setPayAmount(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                    />
                    <select
                      value={payAcct}
                      onChange={(e) => setPayAcct(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                    >
                      {accounts.map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.name} ({a.accountType})
                        </option>
                      ))}
                    </select>
                    <input
                      placeholder={t.common.referenceNo}
                      value={payRef}
                      onChange={(e) => setPayRef(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                    />
                    <input
                      placeholder={t.common.notes}
                      value={payNotes}
                      onChange={(e) => setPayNotes(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                    />
                    <label className="flex items-center gap-2 text-xs">
                      <input
                        type="checkbox"
                        checked={isAdvance}
                        onChange={(e) => setIsAdvance(e.target.checked)}
                      />
                      {t.customers.advancePayment}
                    </label>
                    <button
                      type="submit"
                      className="w-full py-2.5 rounded-xl bg-emerald-600 text-white text-sm font-semibold"
                    >
                      {t.customers.collectPayment}
                    </button>
                  </form>
                </div>
              )}

              {/* Ledger Table */}
              <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 overflow-x-auto">
                <div className="p-3 border-b border-slate-200 dark:border-slate-800 font-bold text-sm">
                  {t.customers.ledger}
                </div>
                <table className="w-full text-xs sm:text-sm text-left">
                  <thead className="bg-slate-50 dark:bg-slate-800 text-xs uppercase text-slate-500">
                    <tr>
                      <th className="p-3">{t.common.date}</th>
                      <th className="p-3">Type</th>
                      <th className="p-3 text-right">Debit</th>
                      <th className="p-3 text-right">Credit</th>
                      <th className="p-3 text-right">Balance</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {selected.ledger.map((row) => (
                      <tr key={row.id}>
                        <td className="p-3">{row.entryDate.slice(0, 10)}</td>
                        <td className="p-3">
                          <div className="font-medium">{row.entryType}</div>
                          {row.notes && <div className="text-xs text-slate-500">{row.notes}</div>}
                        </td>
                        <td className="p-3 text-right text-rose-600">{formatINR(row.debitAmount)}</td>
                        <td className="p-3 text-right text-emerald-600">{formatINR(row.creditAmount)}</td>
                        <td className="p-3 text-right font-bold">{formatINR(row.runningBalance)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
