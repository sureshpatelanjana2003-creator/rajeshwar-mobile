'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { formatINR } from '@msfm/shared';
import { FileSpreadsheet } from 'lucide-react';
import { useApp } from '@/context/AppContext';
import { apiRequest, downloadProtectedFile } from '@/lib/api';

export function AccountingView() {
  const { t, locale } = useApp();
  const [subTab, setSubTab] = useState<'tb' | 'pnl' | 'bs' | 'je'>('tb');
  const [tb, setTb] = useState<{
    rows: Array<{ code: string; nameEn: string; nameHi: string; debitBalance: string; creditBalance: string }>;
    totalDebit: string;
    totalCredit: string;
    isBalanced: boolean;
  } | null>(null);
  const [pnl, setPnl] = useState<{
    incomeItems: Array<{ code: string; nameEn: string; nameHi: string; amount: string }>;
    cogsItems: Array<{ code: string; nameEn: string; nameHi: string; amount: string }>;
    expenseItems: Array<{ code: string; nameEn: string; nameHi: string; amount: string }>;
    totalIncome: string;
    totalCogs: string;
    grossProfit: string;
    totalOperatingExpenses: string;
    netProfit: string;
  } | null>(null);
  const [bs, setBs] = useState<{
    assets: Array<{ code: string; nameEn: string; nameHi: string; amount: string }>;
    liabilities: Array<{ code: string; nameEn: string; nameHi: string; amount: string }>;
    equity: Array<{ code: string; nameEn: string; nameHi: string; amount: string }>;
    currentPeriodProfit: string;
    totalAssets: string;
    totalLiabilitiesAndEquity: string;
    isBalanced: boolean;
  } | null>(null);
  const [journals, setJournals] = useState<Array<{
    id: string;
    entryNo: string;
    entryDate: string;
    sourceType: string;
    description: string;
    totalDebit: string;
    totalCredit: string;
    status: string;
    lines: Array<{ id: string; debitAmount: string; creditAmount: string; coa: { code: string; nameEn: string; nameHi: string } }>;
  }>>([]);

  const loadData = useCallback(async () => {
    const [tbData, pnlData, bsData, jeData] = await Promise.all([
      apiRequest<NonNullable<typeof tb>>('/accounting/trial-balance'),
      apiRequest<NonNullable<typeof pnl>>('/accounting/profit-and-loss'),
      apiRequest<NonNullable<typeof bs>>('/accounting/balance-sheet'),
      apiRequest<typeof journals>('/accounting/journal-entries'),
    ]);
    setTb(tbData);
    setPnl(pnlData);
    setBs(bsData);
    setJournals(jeData);
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-xl sm:text-2xl font-bold">{t.accounting.title}</h2>
        <button
          onClick={() => downloadProtectedFile('/reports/financials/excel', 'financial-statements.xlsx')}
          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-semibold"
        >
          <FileSpreadsheet className="w-4 h-4" />
          {t.common.exportExcel}
        </button>
      </div>

      <div className="flex flex-wrap gap-2">
        {(
          [
            ['tb', t.accounting.trialBalance],
            ['pnl', t.accounting.pnl],
            ['bs', t.accounting.balanceSheet],
            ['je', t.accounting.journal],
          ] as const
        ).map(([k, label]) => (
          <button
            key={k}
            onClick={() => setSubTab(k)}
            className={`px-4 py-2 rounded-xl text-xs font-semibold ${
              subTab === k
                ? 'bg-blue-600 text-white'
                : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {subTab === 'tb' && tb && (
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 overflow-x-auto">
          <div className="p-3 border-b border-slate-200 dark:border-slate-800 flex justify-between items-center text-sm font-bold">
            <span>{t.accounting.trialBalance}</span>
            <span className={tb.isBalanced ? 'text-emerald-600' : 'text-rose-600'}>
              {tb.isBalanced ? t.accounting.balanced : 'UNBALANCED'}
            </span>
          </div>
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 dark:bg-slate-800 text-xs uppercase text-slate-500">
              <tr>
                <th className="p-3">Code</th>
                <th className="p-3">Account</th>
                <th className="p-3 text-right">Debit</th>
                <th className="p-3 text-right">Credit</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {tb.rows.map((r) => (
                <tr key={r.code}>
                  <td className="p-3 font-mono text-xs">{r.code}</td>
                  <td className="p-3">{locale === 'hi' ? r.nameHi : r.nameEn}</td>
                  <td className="p-3 text-right">{formatINR(r.debitBalance)}</td>
                  <td className="p-3 text-right">{formatINR(r.creditBalance)}</td>
                </tr>
              ))}
              <tr className="font-bold bg-slate-50 dark:bg-slate-800">
                <td colSpan={2} className="p-3">TOTAL</td>
                <td className="p-3 text-right">{formatINR(tb.totalDebit)}</td>
                <td className="p-3 text-right">{formatINR(tb.totalCredit)}</td>
              </tr>
            </tbody>
          </table>
        </div>
      )}

      {subTab === 'pnl' && pnl && (
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 space-y-4 text-sm">
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
            <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/30">
              <div className="text-xs text-emerald-700">Revenue</div>
              <div className="text-lg font-bold text-emerald-700">{formatINR(pnl.totalIncome)}</div>
            </div>
            <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/30">
              <div className="text-xs text-amber-700">COGS</div>
              <div className="text-lg font-bold text-amber-700">{formatINR(pnl.totalCogs)}</div>
            </div>
            <div className="p-3 rounded-xl bg-blue-50 dark:bg-blue-950/30">
              <div className="text-xs text-blue-700">Gross Profit</div>
              <div className="text-lg font-bold text-blue-700">{formatINR(pnl.grossProfit)}</div>
            </div>
            <div className="p-3 rounded-xl bg-indigo-50 dark:bg-indigo-950/30">
              <div className="text-xs text-indigo-700">Net Profit</div>
              <div className="text-lg font-bold text-indigo-700">{formatINR(pnl.netProfit)}</div>
            </div>
          </div>

          <div className="space-y-2">
            {[...pnl.incomeItems, ...pnl.cogsItems, ...pnl.expenseItems].map((i) => (
              <div key={i.code} className="flex justify-between py-1.5 border-b border-slate-100 dark:border-slate-800">
                <span>
                  <span className="font-mono text-xs text-slate-400 mr-2">{i.code}</span>
                  {locale === 'hi' ? i.nameHi : i.nameEn}
                </span>
                <span className="font-semibold">{formatINR(i.amount)}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {subTab === 'bs' && bs && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 space-y-2 text-sm">
            <h3 className="font-bold text-blue-600">Assets</h3>
            {bs.assets.map((a) => (
              <div key={a.code} className="flex justify-between py-1 border-b border-slate-100 dark:border-slate-800">
                <span>{locale === 'hi' ? a.nameHi : a.nameEn}</span>
                <span className="font-semibold">{formatINR(a.amount)}</span>
              </div>
            ))}
            <div className="flex justify-between pt-2 font-bold">
              <span>Total Assets</span>
              <span>{formatINR(bs.totalAssets)}</span>
            </div>
          </div>

          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 space-y-2 text-sm">
            <h3 className="font-bold text-emerald-600">Liabilities & Equity</h3>
            {[...bs.liabilities, ...bs.equity].map((l) => (
              <div key={l.code} className="flex justify-between py-1 border-b border-slate-100 dark:border-slate-800">
                <span>{locale === 'hi' ? l.nameHi : l.nameEn}</span>
                <span className="font-semibold">{formatINR(l.amount)}</span>
              </div>
            ))}
            <div className="flex justify-between py-1 border-b border-slate-100 dark:border-slate-800">
              <span>Current Period Net Profit</span>
              <span className="font-semibold">{formatINR(bs.currentPeriodProfit)}</span>
            </div>
            <div className="flex justify-between pt-2 font-bold">
              <span>Total Liabilities & Equity</span>
              <span>{formatINR(bs.totalLiabilitiesAndEquity)}</span>
            </div>
          </div>
        </div>
      )}

      {subTab === 'je' && (
        <div className="space-y-3">
          {journals.map((je) => (
            <div
              key={je.id}
              className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 text-xs sm:text-sm"
            >
              <div className="flex justify-between font-bold mb-2">
                <span>
                  {je.entryNo} • {je.entryDate.slice(0, 10)} • {je.description}
                </span>
                <span className="text-emerald-600">
                  Dr {formatINR(je.totalDebit)} = Cr {formatINR(je.totalCredit)}
                </span>
              </div>
              <div className="space-y-1 pl-3 border-l-2 border-blue-200 dark:border-blue-800">
                {je.lines.map((l) => (
                  <div key={l.id} className="flex justify-between text-xs">
                    <span>
                      {l.coa.code} — {locale === 'hi' ? l.coa.nameHi : l.coa.nameEn}
                    </span>
                    <span>
                      {Number(l.debitAmount) > 0
                        ? `Dr ${formatINR(l.debitAmount)}`
                        : `Cr ${formatINR(l.creditAmount)}`}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
