'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { formatINR } from '@msfm/shared';
import { FileDown, Plus } from 'lucide-react';
import { useApp } from '@/context/AppContext';
import { apiRequest, downloadProtectedFile } from '@/lib/api';

interface SaleRow {
  id: string;
  invoiceNo: string;
  saleDate: string;
  saleType: string;
  totalAmount: string;
  paidAmount: string;
  balanceDue: string;
  grossProfit: string;
  paymentStatus: string;
  customer: { name: string; mobile: string };
  items: Array<{ brand: string; model: string; imeiSnapshot?: string | null }>;
}

interface ImeiItem {
  id: string;
  imei1: string;
  purchasePrice: string;
  sellingPrice: string;
  product: { brand: string; model: string };
}

export function SalesView() {
  const { t, hasPermission } = useApp();
  const [sales, setSales] = useState<SaleRow[]>([]);
  const [summary, setSummary] = useState({ totalRevenue: '0.00', totalGrossProfit: '0.00' });
  const [customers, setCustomers] = useState<Array<{ id: string; name: string; mobile: string }>>([]);
  const [accounts, setAccounts] = useState<Array<{ id: string; name: string; accountType: string }>>([]);
  const [stockImeis, setStockImeis] = useState<ImeiItem[]>([]);
  const [companies, setCompanies] = useState<Array<{ id: string; name: string }>>([]);

  const [showForm, setShowForm] = useState(false);
  const [customerId, setCustomerId] = useState('');
  const [saleType, setSaleType] = useState('CASH');
  const [accountId, setAccountId] = useState('');
  const [selectedImeiId, setSelectedImeiId] = useState('');
  const [brand, setBrand] = useState('');
  const [model, setModel] = useState('');
  const [imei, setImei] = useState('');
  const [purchasePrice, setPurchasePrice] = useState('');
  const [sellingPrice, setSellingPrice] = useState('');
  const [paidAmount, setPaidAmount] = useState('');

  // Finance config
  const [fundingMode, setFundingMode] = useState<'THIRD_PARTY_FINANCE' | 'SHOP_EMI'>('THIRD_PARTY_FINANCE');
  const [financeCompanyId, setFinanceCompanyId] = useState('');
  const [downPayment, setDownPayment] = useState('0');
  const [tenureMonths, setTenureMonths] = useState('6');
  const [interestRate, setInterestRate] = useState('12.00');
  const [calcMethod, setCalcMethod] = useState<'FLAT_RATE' | 'REDUCING_BALANCE' | 'ZERO_COST'>('FLAT_RATE');
  const [err, setErr] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    const [salesRes, custs, accts, imeis, comps] = await Promise.all([
      apiRequest<{ items: SaleRow[]; summary: typeof summary }>('/sales'),
      apiRequest<Array<{ id: string; name: string; mobile: string }>>('/customers'),
      apiRequest<Array<{ id: string; name: string; accountType: string }>>('/accounts'),
      apiRequest<ImeiItem[]>('/suppliers/inventory/imei?status=IN_STOCK').catch(() => []),
      apiRequest<Array<{ id: string; name: string }>>('/finance/companies').catch(() => []),
    ]);
    setSales(salesRes.items);
    setSummary(salesRes.summary);
    setCustomers(custs);
    setAccounts(accts);
    setStockImeis(imeis);
    setCompanies(comps);
    if (custs.length && !customerId) setCustomerId(custs[0].id);
    if (accts.length && !accountId) setAccountId(accts[0].id);
    if (comps.length && !financeCompanyId) setFinanceCompanyId(comps[0].id);
  }, [customerId, accountId, financeCompanyId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleSelectStockImei = (id: string) => {
    setSelectedImeiId(id);
    const found = stockImeis.find((x) => x.id === id);
    if (found) {
      setBrand(found.product.brand);
      setModel(found.product.model);
      setImei(found.imei1);
      setPurchasePrice(found.purchasePrice);
      setSellingPrice(found.sellingPrice);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr(null);
    try {
      const payload: Record<string, unknown> = {
        customerId,
        saleType,
        accountId: saleType !== 'CREDIT' || Number(paidAmount) > 0 ? accountId : undefined,
        paidAmount:
          saleType === 'CREDIT' || saleType === 'MIXED' ? paidAmount || '0' : undefined,
        items: [
          {
            productImeiId: selectedImeiId || undefined,
            brand,
            model,
            imei: imei || undefined,
            purchasePrice,
            sellingPrice,
          },
        ],
      };

      if (saleType === 'FINANCE') {
        payload.financeConfig = {
          fundingMode,
          financeCompanyId: fundingMode === 'THIRD_PARTY_FINANCE' ? financeCompanyId : undefined,
          downPayment: downPayment || '0',
          tenureMonths: Number(tenureMonths),
          annualInterestRate: interestRate || '0',
          calculationMethod: calcMethod,
        };
      }

      await apiRequest('/sales', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      setShowForm(false);
      setSelectedImeiId('');
      setBrand('');
      setModel('');
      setImei('');
      setPurchasePrice('');
      setSellingPrice('');
      await loadData();
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Failed to create sale');
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl sm:text-2xl font-bold">{t.sales.title}</h2>
          <p className="text-xs text-slate-500">
            Revenue: {formatINR(summary.totalRevenue)} • {t.sales.grossProfit}:{' '}
            {formatINR(summary.totalGrossProfit)}
          </p>
        </div>
        {hasPermission('sales.create') && (
          <button
            onClick={() => setShowForm(!showForm)}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-blue-600 text-white text-sm font-semibold"
          >
            <Plus className="w-4 h-4" />
            {t.sales.newSale}
          </button>
        )}
      </div>

      {showForm && (
        <form
          onSubmit={handleSubmit}
          className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 space-y-4"
        >
          {err && <div className="p-2.5 rounded-xl bg-red-50 text-red-700 text-xs">{err}</div>}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold mb-1">{t.common.customer}</label>
              <select
                required
                value={customerId}
                onChange={(e) => setCustomerId(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
              >
                {customers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} ({c.mobile})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold mb-1">{t.sales.saleType}</label>
              <select
                value={saleType}
                onChange={(e) => setSaleType(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
              >
                <option value="CASH">Cash</option>
                <option value="UPI">UPI</option>
                <option value="BANK">Bank</option>
                <option value="CREDIT">Credit / Udhaar</option>
                <option value="FINANCE">Finance / EMI</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold mb-1">{t.common.account}</label>
              <select
                value={accountId}
                onChange={(e) => setAccountId(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
              >
                {accounts.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name} ({a.accountType})
                  </option>
                ))}
              </select>
            </div>
          </div>

          {stockImeis.length > 0 && (
            <div>
              <label className="block text-xs font-semibold mb-1">{t.sales.inStockImei}</label>
              <select
                value={selectedImeiId}
                onChange={(e) => handleSelectStockImei(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
              >
                <option value="">-- Manual entry --</option>
                {stockImeis.map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.product.brand} {x.product.model} | IMEI: {x.imei1} | Cost: {formatINR(x.purchasePrice)}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-5 gap-3">
            <input
              required
              placeholder={t.sales.brand}
              value={brand}
              onChange={(e) => setBrand(e.target.value)}
              className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
            />
            <input
              required
              placeholder={t.sales.model}
              value={model}
              onChange={(e) => setModel(e.target.value)}
              className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
            />
            <input
              placeholder={t.sales.imei}
              value={imei}
              onChange={(e) => setImei(e.target.value)}
              className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
            />
            <input
              required
              type="number"
              step="0.01"
              placeholder={t.sales.purchasePrice}
              value={purchasePrice}
              onChange={(e) => setPurchasePrice(e.target.value)}
              className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
            />
            <input
              required
              type="number"
              step="0.01"
              placeholder={t.sales.sellingPrice}
              value={sellingPrice}
              onChange={(e) => setSellingPrice(e.target.value)}
              className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-bold"
            />
          </div>

          {saleType === 'CREDIT' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input
                type="number"
                step="0.01"
                placeholder={t.customers.initialPaid}
                value={paidAmount}
                onChange={(e) => setPaidAmount(e.target.value)}
                className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
              />
            </div>
          )}

          {saleType === 'FINANCE' && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-3 rounded-xl bg-blue-50 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-900">
              <select
                value={fundingMode}
                onChange={(e) => setFundingMode(e.target.value as 'THIRD_PARTY_FINANCE' | 'SHOP_EMI')}
                className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
              >
                <option value="THIRD_PARTY_FINANCE">Third-Party Finance Company</option>
                <option value="SHOP_EMI">Shop-Managed EMI</option>
              </select>
              {fundingMode === 'THIRD_PARTY_FINANCE' && (
                <select
                  value={financeCompanyId}
                  onChange={(e) => setFinanceCompanyId(e.target.value)}
                  className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                >
                  {companies.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              )}
              <input
                type="number"
                step="0.01"
                placeholder={t.sales.downPayment}
                value={downPayment}
                onChange={(e) => setDownPayment(e.target.value)}
                className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
              />
              <select
                value={calcMethod}
                onChange={(e) =>
                  setCalcMethod(e.target.value as 'FLAT_RATE' | 'REDUCING_BALANCE' | 'ZERO_COST')
                }
                className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
              >
                <option value="FLAT_RATE">{t.emi.flatRate}</option>
                <option value="REDUCING_BALANCE">{t.emi.reducingBalance}</option>
                <option value="ZERO_COST">{t.emi.zeroCost}</option>
              </select>
              <input
                type="number"
                placeholder={t.emi.tenure}
                value={tenureMonths}
                onChange={(e) => setTenureMonths(e.target.value)}
                className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
              />
              <input
                type="number"
                step="0.01"
                placeholder={t.emi.interestRate}
                value={interestRate}
                onChange={(e) => setInterestRate(e.target.value)}
                className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
              />
            </div>
          )}

          <div className="flex justify-end">
            <button type="submit" className="px-6 py-2.5 rounded-xl bg-blue-600 text-white text-sm font-semibold">
              {t.common.save}
            </button>
          </div>
        </form>
      )}

      {/* Sales Table */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 overflow-x-auto">
        <table className="w-full text-sm text-left">
          <thead className="bg-slate-50 dark:bg-slate-800 text-xs uppercase text-slate-500">
            <tr>
              <th className="p-3">Invoice</th>
              <th className="p-3">{t.common.date}</th>
              <th className="p-3">{t.common.customer}</th>
              <th className="p-3">Mobile / IMEI</th>
              <th className="p-3">Type</th>
              <th className="p-3 text-right">Total</th>
              <th className="p-3 text-right">{t.sales.grossProfit}</th>
              <th className="p-3 text-right">PDF</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {sales.map((s) => (
              <tr key={s.id}>
                <td className="p-3 font-mono text-xs">{s.invoiceNo}</td>
                <td className="p-3">{s.saleDate.slice(0, 10)}</td>
                <td className="p-3">
                  <div className="font-medium">{s.customer.name}</div>
                  <div className="text-xs text-slate-500">{s.customer.mobile}</div>
                </td>
                <td className="p-3 text-xs">
                  {s.items.map((i, idx) => (
                    <div key={idx}>
                      {i.brand} {i.model} {i.imeiSnapshot ? `(${i.imeiSnapshot})` : ''}
                    </div>
                  ))}
                </td>
                <td className="p-3">
                  <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-slate-100 dark:bg-slate-800">
                    {s.saleType} ({s.paymentStatus})
                  </span>
                </td>
                <td className="p-3 text-right font-bold">{formatINR(s.totalAmount)}</td>
                <td className="p-3 text-right text-emerald-600 font-semibold">
                  {formatINR(s.grossProfit)}
                </td>
                <td className="p-3 text-right">
                  <button
                    onClick={() =>
                      downloadProtectedFile(
                        `/reports/sales/${s.id}/invoice.pdf`,
                        `invoice-${s.invoiceNo}.pdf`,
                      )
                    }
                    className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100"
                  >
                    <FileDown className="w-4 h-4" />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
