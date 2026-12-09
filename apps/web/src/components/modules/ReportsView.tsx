'use client';

import React, { useEffect, useState } from 'react';
import { formatINR } from '@msfm/shared';
import { FileDown, FileSpreadsheet } from 'lucide-react';
import { useApp } from '@/context/AppContext';
import { apiRequest, downloadProtectedFile } from '@/lib/api';

export function ReportsView() {
  const { t } = useApp();
  const [from, setFrom] = useState(() => `${new Date().toISOString().slice(0, 7)}-01`);
  const [to, setTo] = useState(() => new Date().toISOString().slice(0, 10));
  const [overdueCustomers, setOverdueCustomers] = useState<Array<{ name: string; mobile: string; outstandingBalance: string; earliestDueDate: string }>>([]);
  const [overdueEmis, setOverdueEmis] = useState<Array<{ id: string; installmentNo: number; dueDate: string; amountDue: string; amountPaid: string; emiPlan: { customer: { name: string; mobile: string } } }>>([]);

  useEffect(() => {
    apiRequest<typeof overdueCustomers>('/customers/overdue').then(setOverdueCustomers).catch(() => []);
    apiRequest<typeof overdueEmis>('/finance/emi/overdue').then(setOverdueEmis).catch(() => []);
  }, []);

  return (
    <div className="space-y-5">
      <h2 className="text-xl sm:text-2xl font-bold">{t.nav.reports}</h2>

      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 space-y-4">
        <div className="flex flex-wrap gap-3 items-center">
          <input
            type="date"
            value={from}
            onChange={(e) => setFrom(e.target.value)}
            className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
          />
          <input
            type="date"
            value={to}
            onChange={(e) => setTo(e.target.value)}
            className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <button
            onClick={() => downloadProtectedFile(`/reports/hisab/pdf?from=${from}&to=${to}`, `hisab-${from}-${to}.pdf`)}
            className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-3 text-left"
          >
            <FileDown className="w-6 h-6 text-rose-600 shrink-0" />
            <div>
              <div className="font-bold text-sm">Daily Hisab-Kitab (PDF)</div>
              <div className="text-xs text-slate-500">Printable cashbook & transactions</div>
            </div>
          </button>

          <button
            onClick={() => downloadProtectedFile(`/reports/hisab/excel?from=${from}&to=${to}`, `hisab-${from}-${to}.xlsx`)}
            className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-3 text-left"
          >
            <FileSpreadsheet className="w-6 h-6 text-emerald-600 shrink-0" />
            <div>
              <div className="font-bold text-sm">Daily Hisab-Kitab (Excel)</div>
              <div className="text-xs text-slate-500">Complete transaction register .xlsx</div>
            </div>
          </button>

          <button
            onClick={() => downloadProtectedFile(`/reports/financials/excel?from=${from}&to=${to}`, `financials-${from}-${to}.xlsx`)}
            className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-3 text-left"
          >
            <FileSpreadsheet className="w-6 h-6 text-blue-600 shrink-0" />
            <div>
              <div className="font-bold text-sm">P&L + Balance Sheet + Trial Balance</div>
              <div className="text-xs text-slate-500">Multi-sheet accounting workbook .xlsx</div>
            </div>
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 space-y-2">
          <h3 className="font-bold text-sm text-rose-600">Overdue Customer Udhaar</h3>
          {overdueCustomers.length === 0 ? (
            <p className="text-xs text-slate-500">{t.common.noData}</p>
          ) : (
            overdueCustomers.map((c, idx) => (
              <div key={idx} className="flex justify-between text-xs py-1.5 border-b border-slate-100 dark:border-slate-800">
                <span>{c.name} ({c.mobile})</span>
                <strong className="text-rose-600">{formatINR(c.outstandingBalance)}</strong>
              </div>
            ))
          )}
        </div>

        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 space-y-2">
          <h3 className="font-bold text-sm text-amber-600">Overdue EMI Installments</h3>
          {overdueEmis.length === 0 ? (
            <p className="text-xs text-slate-500">{t.common.noData}</p>
          ) : (
            overdueEmis.map((e) => (
              <div key={e.id} className="flex justify-between text-xs py-1.5 border-b border-slate-100 dark:border-slate-800">
                <span>
                  {e.emiPlan.customer.name} (#{e.installmentNo} • {e.dueDate.slice(0, 10)})
                </span>
                <strong className="text-amber-600">
                  {formatINR(Number(e.amountDue) - Number(e.amountPaid))}
                </strong>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
