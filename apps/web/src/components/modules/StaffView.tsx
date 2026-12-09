'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Shield, UserCheck, UserX } from 'lucide-react';
import { useApp } from '@/context/AppContext';
import { apiRequest } from '@/lib/api';

interface StaffUser {
  id: string;
  fullName: string;
  username: string;
  phone?: string | null;
  isActive: boolean;
  roles: string[];
  permissions: string[];
}

interface Perm {
  code: string;
  module: string;
  description: string;
}

export function StaffView() {
  const { t } = useApp();
  const [users, setUsers] = useState<StaffUser[]>([]);
  const [perms, setPerms] = useState<Perm[]>([]);
  const [selectedUser, setSelectedUser] = useState<StaffUser | null>(null);
  const [selectedPerms, setSelectedPerms] = useState<string[]>([]);

  const [fullName, setFullName] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [phone, setPhone] = useState('');

  const loadData = useCallback(async () => {
    const [u, p] = await Promise.all([
      apiRequest<StaffUser[]>('/staff'),
      apiRequest<Perm[]>('/staff/permissions'),
    ]);
    setUsers(u);
    setPerms(p);
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    await apiRequest('/staff', {
      method: 'POST',
      body: JSON.stringify({ fullName, username, password, phone: phone || undefined }),
    });
    setFullName('');
    setUsername('');
    setPassword('');
    setPhone('');
    await loadData();
  };

  const handleToggleStatus = async (u: StaffUser) => {
    await apiRequest(`/staff/${u.id}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ isActive: !u.isActive }),
    });
    await loadData();
  };

  const handleSavePermissions = async () => {
    if (!selectedUser) return;
    await apiRequest(`/staff/${selectedUser.id}/permissions`, {
      method: 'PATCH',
      body: JSON.stringify({ permissionCodes: selectedPerms }),
    });
    setSelectedUser(null);
    await loadData();
  };

  return (
    <div className="space-y-5">
      <h2 className="text-xl sm:text-2xl font-bold">{t.nav.staff}</h2>

      <form
        onSubmit={handleCreate}
        className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 grid grid-cols-1 sm:grid-cols-5 gap-3"
      >
        <input
          required
          placeholder="Full Name"
          value={fullName}
          onChange={(e) => setFullName(e.target.value)}
          className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
        />
        <input
          required
          placeholder="Username"
          value={username}
          onChange={(e) => setUsername(e.target.value)}
          className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
        />
        <input
          required
          type="password"
          placeholder="Password (min 6)"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
        />
        <input
          placeholder="Phone"
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
          className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
        />
        <button type="submit" className="px-4 py-2 rounded-xl bg-blue-600 text-white text-sm font-semibold">
          Create Staff
        </button>
      </form>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800">
          {users.map((u) => (
            <div key={u.id} className="p-4 flex items-center justify-between gap-2">
              <div>
                <div className="font-bold text-sm">
                  {u.fullName} <span className="text-xs text-slate-400">(@{u.username})</span>
                </div>
                <div className="text-xs text-slate-500">
                  Roles: {u.roles.join(', ')} • {u.permissions.length} permissions
                </div>
              </div>
              {!u.roles.includes('OWNER') && (
                <div className="flex gap-2">
                  <button
                    onClick={() => {
                      setSelectedUser(u);
                      setSelectedPerms(u.permissions);
                    }}
                    className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold flex items-center gap-1"
                  >
                    <Shield className="w-3.5 h-3.5 text-blue-600" /> Perms
                  </button>
                  <button
                    onClick={() => handleToggleStatus(u)}
                    className={`p-2 rounded-lg border text-xs font-semibold ${
                      u.isActive ? 'border-rose-200 text-rose-600' : 'border-emerald-200 text-emerald-600'
                    }`}
                  >
                    {u.isActive ? <UserX className="w-3.5 h-3.5" /> : <UserCheck className="w-3.5 h-3.5" />}
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>

        {selectedUser && (
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 space-y-3">
            <div className="flex justify-between items-center">
              <h3 className="font-bold text-sm">Permissions: {selectedUser.fullName}</h3>
              <button
                onClick={handleSavePermissions}
                className="px-4 py-1.5 rounded-xl bg-emerald-600 text-white text-xs font-semibold"
              >
                {t.common.save}
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-80 overflow-y-auto text-xs">
              {perms.map((p) => {
                const checked = selectedPerms.includes(p.code);
                return (
                  <label key={p.code} className="flex items-center gap-2 p-2 rounded-lg bg-slate-50 dark:bg-slate-800">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() =>
                        setSelectedPerms((prev) =>
                          checked ? prev.filter((x) => x !== p.code) : [...prev, p.code],
                        )
                      }
                    />
                    <span>{p.code}</span>
                  </label>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
