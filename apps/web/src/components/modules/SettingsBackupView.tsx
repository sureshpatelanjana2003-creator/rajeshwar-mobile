'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Database, RefreshCw } from 'lucide-react';
import { useApp } from '@/context/AppContext';
import { apiRequest } from '@/lib/api';

interface BackupRow {
  id: string;
  fileName: string;
  fileSize: number;
  status: string;
  createdAt: string;
}

interface AuditRow {
  id: string;
  action: string;
  entityType: string;
  createdAt: string;
  user?: { fullName: string; username: string } | null;
}

export function SettingsBackupView() {
  const { t, refreshMe } = useApp();
  const [shopName, setShopName] = useState('');
  const [shopNameHi, setShopNameHi] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [gstin, setGstin] = useState('');
  const [threshold, setThreshold] = useState('5000.00');
  const [backups, setBackups] = useState<BackupRow[]>([]);
  const [audits, setAudits] = useState<AuditRow[]>([]);
  const [msg, setMsg] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    const [settings, bkps, logs] = await Promise.all([
      apiRequest<{ shop: { shopName: string; shopNameHi?: string; phone: string; address?: string; gstin?: string; staffApprovalThreshold: string } | null }>('/settings/shop'),
      apiRequest<BackupRow[]>('/backups'),
      apiRequest<AuditRow[]>('/settings/audit-logs'),
    ]);
    if (settings.shop) {
      setShopName(settings.shop.shopName);
      setShopNameHi(settings.shop.shopNameHi || '');
      setPhone(settings.shop.phone);
      setAddress(settings.shop.address || '');
      setGstin(settings.shop.gstin || '');
      setThreshold(settings.shop.staffApprovalThreshold);
    }
    setBackups(bkps);
    setAudits(logs);
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleSaveShop = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(null);
    await apiRequest('/settings/shop', {
      method: 'PATCH',
      body: JSON.stringify({
        shopName,
        shopNameHi: shopNameHi || undefined,
        phone,
        address: address || undefined,
        gstin: gstin || undefined,
        staffApprovalThreshold: threshold,
      }),
    });
    setMsg('Shop settings updated');
    await refreshMe();
  };

  const handleCreateBackup = async () => {
    setMsg(null);
    const res = await apiRequest<BackupRow>('/backups', { method: 'POST' });
    setMsg(`Backup created: ${res.fileName}`);
    await loadData();
  };

  const handleRestore = async (bkp: BackupRow) => {
    if (!window.confirm(`Restore database from ${bkp.fileName}? Current unsaved changes after backup will be replaced.`)) return;
    await apiRequest(`/backups/${bkp.id}/restore`, { method: 'POST' });
    setMsg(`Database restored from ${bkp.fileName}`);
  };

  return (
    <div className="space-y-5">
      <h2 className="text-xl sm:text-2xl font-bold">{t.nav.backup}</h2>

      {msg && <div className="p-3 rounded-xl bg-emerald-50 text-emerald-700 text-xs font-semibold">{msg}</div>}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <form
          onSubmit={handleSaveShop}
          className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 space-y-3"
        >
          <h3 className="font-bold text-sm">Shop Settings</h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <input
              required
              placeholder="Shop Name (English)"
              value={shopName}
              onChange={(e) => setShopName(e.target.value)}
              className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
            />
            <input
              placeholder="दुकान का नाम (हिंदी)"
              value={shopNameHi}
              onChange={(e) => setShopNameHi(e.target.value)}
              className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
            />
            <input
              required
              placeholder="Phone"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
            />
            <input
              placeholder="GSTIN (Optional)"
              value={gstin}
              onChange={(e) => setGstin(e.target.value)}
              className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
            />
          </div>
          <input
            placeholder="Address"
            value={address}
            onChange={(e) => setAddress(e.target.value)}
            className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
          />
          <div>
            <label className="block text-xs text-slate-500 mb-1">Staff Expense Approval Threshold (₹)</label>
            <input
              type="number"
              step="0.01"
              value={threshold}
              onChange={(e) => setThreshold(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
            />
          </div>
          <button type="submit" className="px-5 py-2 rounded-xl bg-blue-600 text-white text-sm font-semibold">
            {t.common.save}
          </button>
        </form>

        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="font-bold text-sm flex items-center gap-1.5">
              <Database className="w-4 h-4 text-blue-600" />
              PostgreSQL Backup & Restore
            </h3>
            <button
              onClick={handleCreateBackup}
              className="px-3 py-1.5 rounded-xl bg-emerald-600 text-white text-xs font-semibold"
            >
              + Create Backup
            </button>
          </div>
          <div className="space-y-2 max-h-64 overflow-y-auto">
            {backups.map((b) => (
              <div
                key={b.id}
                className="flex items-center justify-between p-2.5 rounded-xl border border-slate-200 dark:border-slate-800 text-xs"
              >
                <div>
                  <div className="font-mono font-semibold">{b.fileName}</div>
                  <div className="text-slate-500">
                    {(b.fileSize / 1024).toFixed(1)} KB • {b.createdAt.slice(0, 16).replace('T', ' ')}
                  </div>
                </div>
                <button
                  onClick={() => handleRestore(b)}
                  className="px-2.5 py-1.5 rounded-lg border border-amber-300 text-amber-700 font-semibold flex items-center gap-1"
                >
                  <RefreshCw className="w-3 h-3" /> Restore
                </button>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Audit History */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 overflow-x-auto">
        <div className="p-3 font-bold text-sm border-b border-slate-200 dark:border-slate-800">
          Security Audit Trail
        </div>
        <table className="w-full text-xs text-left">
          <thead className="bg-slate-50 dark:bg-slate-800 uppercase text-slate-500">
            <tr>
              <th className="p-3">Time</th>
              <th className="p-3">User</th>
              <th className="p-3">Action</th>
              <th className="p-3">Entity</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {audits.slice(0, 30).map((a) => (
              <tr key={a.id}>
                <td className="p-3">{a.createdAt.slice(0, 19).replace('T', ' ')}</td>
                <td className="p-3">{a.user?.fullName || 'System'}</td>
                <td className="p-3 font-semibold">{a.action}</td>
                <td className="p-3 font-mono">{a.entityType}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
