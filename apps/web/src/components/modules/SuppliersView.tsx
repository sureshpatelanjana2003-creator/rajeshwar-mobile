'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { formatINR } from '@msfm/shared';
import { Plus } from 'lucide-react';
import { useApp } from '@/context/AppContext';
import { apiRequest } from '@/lib/api';

interface SupplierRow {
  id: string;
  supplierCode: string;
  name: string;
  mobile: string;
  payableBalance: string;
}

interface InventoryRow {
  id: string;
  imei1: string;
  purchasePrice: string;
  sellingPrice: string;
  status: string;
  product: { brand: string; model: string };
}

export function SuppliersView() {
  const { t, hasPermission } = useApp();
  const [suppliers, setSuppliers] = useState<SupplierRow[]>([]);
  const [inventory, setInventory] = useState<InventoryRow[]>([]);
  const [accounts, setAccounts] = useState<Array<{ id: string; name: string }>>([]);

  const [name, setName] = useState('');
  const [mobile, setMobile] = useState('');

  // Stock Purchase Form
  const [supplierId, setSupplierId] = useState('');
  const [brand, setBrand] = useState('');
  const [model, setModel] = useState('');
  const [imei1, setImei1] = useState('');
  const [purchasePrice, setPurchasePrice] = useState('');
  const [sellingPrice, setSellingPrice] = useState('');
  const [paidAmount, setPaidAmount] = useState('0');
  const [accountId, setAccountId] = useState('');

  const loadData = useCallback(async () => {
    const [supps, inv, accts] = await Promise.all([
      apiRequest<SupplierRow[]>('/suppliers'),
      apiRequest<InventoryRow[]>('/suppliers/inventory/imei'),
      apiRequest<Array<{ id: string; name: string }>>('/accounts'),
    ]);
    setSuppliers(supps);
    setInventory(inv);
    setAccounts(accts);
    if (supps.length && !supplierId) setSupplierId(supps[0].id);
    if (accts.length && !accountId) setAccountId(accts[0].id);
  }, [supplierId, accountId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleAddSupplier = async (e: React.FormEvent) => {
    e.preventDefault();
    await apiRequest('/suppliers', {
      method: 'POST',
      body: JSON.stringify({ name, mobile }),
    });
    setName('');
    setMobile('');
    await loadData();
  };

  const handlePurchase = async (e: React.FormEvent) => {
    e.preventDefault();
    await apiRequest('/suppliers/purchases', {
      method: 'POST',
      body: JSON.stringify({
        supplierId,
        paidAmount: paidAmount || '0',
        accountId: Number(paidAmount) > 0 ? accountId : undefined,
        items: [{ brand, model, imei1, purchasePrice, sellingPrice }],
      }),
    });
    setBrand('');
    setModel('');
    setImei1('');
    setPurchasePrice('');
    setSellingPrice('');
    setPaidAmount('0');
    await loadData();
  };

  return (
    <div className="space-y-5">
      <h2 className="text-xl sm:text-2xl font-bold">{t.nav.suppliers}</h2>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <form
          onSubmit={handleAddSupplier}
          className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 space-y-3"
        >
          <h3 className="font-bold text-sm flex items-center gap-1.5">
            <Plus className="w-4 h-4 text-blue-600" /> Add Supplier
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <input
              required
              placeholder="Supplier Name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
            />
            <input
              required
              placeholder="Mobile"
              value={mobile}
              onChange={(e) => setMobile(e.target.value)}
              className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
            />
            <button type="submit" className="px-4 py-2 rounded-xl bg-blue-600 text-white text-sm font-semibold">
              {t.common.save}
            </button>
          </div>
        </form>

        {hasPermission('purchase.manage') && (
          <form
            onSubmit={handlePurchase}
            className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 space-y-3"
          >
            <h3 className="font-bold text-sm">Record Stock Purchase (IMEI)</h3>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              <select
                value={supplierId}
                onChange={(e) => setSupplierId(e.target.value)}
                className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
              >
                {suppliers.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
              <input
                required
                placeholder="Brand"
                value={brand}
                onChange={(e) => setBrand(e.target.value)}
                className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
              />
              <input
                required
                placeholder="Model"
                value={model}
                onChange={(e) => setModel(e.target.value)}
                className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
              />
              <input
                required
                placeholder="IMEI 1"
                value={imei1}
                onChange={(e) => setImei1(e.target.value)}
                className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
              />
              <input
                required
                type="number"
                placeholder="Cost ₹"
                value={purchasePrice}
                onChange={(e) => setPurchasePrice(e.target.value)}
                className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
              />
              <input
                required
                type="number"
                placeholder="MRP / Selling ₹"
                value={sellingPrice}
                onChange={(e) => setSellingPrice(e.target.value)}
                className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
              />
              <input
                type="number"
                placeholder="Paid Now ₹"
                value={paidAmount}
                onChange={(e) => setPaidAmount(e.target.value)}
                className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
              />
              <select
                value={accountId}
                onChange={(e) => setAccountId(e.target.value)}
                className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
              >
                {accounts.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </select>
              <button type="submit" className="px-4 py-2 rounded-xl bg-emerald-600 text-white text-sm font-semibold">
                Save Stock
              </button>
            </div>
          </form>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 overflow-x-auto">
          <div className="p-3 font-bold text-sm border-b border-slate-200 dark:border-slate-800">
            Suppliers & Payables
          </div>
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 dark:bg-slate-800 text-xs uppercase text-slate-500">
              <tr>
                <th className="p-3">Supplier</th>
                <th className="p-3">Mobile</th>
                <th className="p-3 text-right">Payable</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {suppliers.map((s) => (
                <tr key={s.id}>
                  <td className="p-3 font-medium">{s.name}</td>
                  <td className="p-3">{s.mobile}</td>
                  <td className="p-3 text-right font-bold text-rose-600">{formatINR(s.payableBalance)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 overflow-x-auto">
          <div className="p-3 font-bold text-sm border-b border-slate-200 dark:border-slate-800">
            IMEI Inventory Register
          </div>
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 dark:bg-slate-800 text-xs uppercase text-slate-500">
              <tr>
                <th className="p-3">Phone</th>
                <th className="p-3">IMEI</th>
                <th className="p-3 text-right">Cost</th>
                <th className="p-3">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {inventory.map((i) => (
                <tr key={i.id}>
                  <td className="p-3">
                    {i.product.brand} {i.product.model}
                  </td>
                  <td className="p-3 font-mono text-xs">{i.imei1}</td>
                  <td className="p-3 text-right">{formatINR(i.purchasePrice)}</td>
                  <td className="p-3">
                    <span
                      className={`px-2 py-0.5 rounded-full text-xs font-semibold ${
                        i.status === 'IN_STOCK'
                          ? 'bg-emerald-100 text-emerald-700'
                          : 'bg-slate-100 text-slate-600'
                      }`}
                    >
                      {i.status}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
