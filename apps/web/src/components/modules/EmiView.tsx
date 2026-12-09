'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { calculateEmiSchedule, EmiCalculationMethod, formatINR } from '@msfm/shared';
import { useApp } from '@/context/AppContext';
import { apiRequest } from '@/lib/api';

interface EmiPlanRow {
  id: string;
  calculationMethod: string;
  principalAmount: string;
  emiAmount: string;
  totalPayable: string;
  totalPaid: string;
  totalRemaining: string;
  status: string;
  overdueCount: number;
  customer: { name: string; mobile: string };
  financeSale: {
    fundingMode: string;
    financeCompany?: { name: string } | null;
    sale: { invoiceNo: string };
  };
  installments: Array<{
    id: string;
    installmentNo: number;
    dueDate: string;
    amountDue: string;
    amountPaid: string;
    status: string;
  }>;
}

interface FinanceSaleRow {
  id: string;
  fundingMode: string;
  financePrincipal: string;
  settledAmount: string;
  settlementStatus: string;
  customer: { name: string };
  financeCompany?: { name: string } | null;
  sale: { invoiceNo: string };
}

export function EmiView() {
  const { t, hasPermission } = useApp();
  const [plans, setPlans] = useState<EmiPlanRow[]>([]);
  const [financeSales, setFinanceSales] = useState<FinanceSaleRow[]>([]);
  const [accounts, setAccounts] = useState<Array<{ id: string; name: string; accountType: string }>>([]);
  const [selectedAccountId, setSelectedAccountId] = useState('');

  // EMI Calculator preview state
  const [calcPrincipal, setCalcPrincipal] = useState('20000');
  const [calcRate, setCalcRate] = useState('12');
  const [calcTenure, setCalcTenure] = useState('6');
  const [calcMethod, setCalcMethod] = useState<EmiCalculationMethod>('FLAT_RATE');

  const loadData = useCallback(async () => {
    const [p, fs, accts] = await Promise.all([
      apiRequest<EmiPlanRow[]>('/finance/emi/plans'),
      apiRequest<FinanceSaleRow[]>('/finance/sales'),
      apiRequest<Array<{ id: string; name: string; accountType: string }>>('/accounts'),
    ]);
    setPlans(p);
    setFinanceSales(fs);
    setAccounts(accts);
    if (accts.length && !selectedAccountId) setSelectedAccountId(accts[0].id);
  }, [selectedAccountId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  let preview = null;
  try {
    if (Number(calcPrincipal) > 0 && Number(calcTenure) > 0) {
      preview = calculateEmiSchedule({
        principal: calcPrincipal,
        annualInterestRate: calcRate || '0',
        tenureMonths: Number(calcTenure),
        method: calcMethod,
        firstDueDate: new Date().toISOString().slice(0, 10),
      });
    }
  } catch {
    preview = null;
  }

  const handleCollect = async (installmentId: string, remaining: number) => {
    const amt = window.prompt('Enter installment amount to collect (partial or full):', String(remaining));
    if (!amt || Number(amt) <= 0) return;
    await apiRequest(`/finance/emi/installments/${installmentId}/collect`, {
      method: 'POST',
      body: JSON.stringify({
        amount: amt,
        accountId: selectedAccountId,
        idempotencyKey: `emi-${installmentId}-${Date.now()}`,
      }),
    });
    await loadData();
  };

  const handleSettle = async (fs: FinanceSaleRow) => {
    const remaining = Number(fs.financePrincipal) - Number(fs.settledAmount);
    const charges = window.prompt(`Settling ${formatINR(remaining)} from ${fs.financeCompany?.name}. Enter deducted charges (₹):`, '0');
    if (charges === null) return;
    await apiRequest('/finance/settlements', {
      method: 'POST',
      body: JSON.stringify({
        financeSaleId: fs.id,
        accountId: selectedAccountId,
        grossPrincipal: String(remaining.toFixed(2)),
        deductedCharges: charges || '0',
      }),
    });
    await loadData();
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-xl sm:text-2xl font-bold">{t.emi.title}</h2>
        <select
          value={selectedAccountId}
          onChange={(e) => setSelectedAccountId(e.target.value)}
          className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
        >
          {accounts.map((a) => (
            <option key={a.id} value={a.id}>
              Collection A/c: {a.name} ({a.accountType})
            </option>
          ))}
        </select>
      </div>

      {/* Configurable EMI Calculator */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 space-y-3">
        <h3 className="font-bold text-sm">{t.emi.calculator}</h3>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <input
            type="number"
            value={calcPrincipal}
            onChange={(e) => setCalcPrincipal(e.target.value)}
            placeholder="Principal ₹"
            className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
          />
          <input
            type="number"
            step="0.1"
            value={calcRate}
            onChange={(e) => setCalcRate(e.target.value)}
            placeholder="Rate % p.a."
            className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
          />
          <input
            type="number"
            value={calcTenure}
            onChange={(e) => setCalcTenure(e.target.value)}
            placeholder="Months"
            className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
          />
          <select
            value={calcMethod}
            onChange={(e) => setCalcMethod(e.target.value as EmiCalculationMethod)}
            className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
          >
            <option value="FLAT_RATE">{t.emi.flatRate}</option>
            <option value="REDUCING_BALANCE">{t.emi.reducingBalance}</option>
            <option value="ZERO_COST">{t.emi.zeroCost}</option>
          </select>
        </div>
        {preview && (
          <div className="p-3 rounded-xl bg-blue-50 dark:bg-blue-950/30 text-xs space-y-1">
            <div className="font-bold text-sm text-blue-700 dark:text-blue-300">
              {t.emi.emiAmount}: {formatINR(preview.emiAmount)}/mo • {t.emi.totalPayable}:{' '}
              {formatINR(preview.totalPayable)}
            </div>
            <div className="text-slate-600 dark:text-slate-400">{preview.explanation}</div>
          </div>
        )}
      </div>

      {/* Pending Third-Party Finance Company Settlements */}
      {financeSales.some((f) => f.fundingMode === 'THIRD_PARTY_FINANCE' && f.settlementStatus !== 'SETTLED') && (
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 space-y-3">
          <h3 className="font-bold text-sm">{t.emi.settlements}</h3>
          <div className="space-y-2">
            {financeSales
              .filter((f) => f.fundingMode === 'THIRD_PARTY_FINANCE' && f.settlementStatus !== 'SETTLED')
              .map((fs) => (
                <div
                  key={fs.id}
                  className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-xl bg-amber-50 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-900"
                >
                  <div className="text-sm">
                    <span className="font-bold">{fs.financeCompany?.name}</span> • {fs.sale.invoiceNo} ({fs.customer.name})
                    <div className="text-xs text-slate-500">
                      Principal: {formatINR(fs.financePrincipal)} | Settled: {formatINR(fs.settledAmount)}
                    </div>
                  </div>
                  {hasPermission('finance_company.manage') && (
                    <button
                      onClick={() => handleSettle(fs)}
                      className="px-3 py-1.5 rounded-xl bg-amber-600 text-white text-xs font-semibold"
                    >
                      {t.emi.settleNow}
                    </button>
                  )}
                </div>
              ))}
          </div>
        </div>
      )}

      {/* EMI Plans & Installments */}
      <div className="space-y-4">
        {plans.map((p) => (
          <div
            key={p.id}
            className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 space-y-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="font-bold">
                  {p.customer.name} ({p.customer.mobile}) — {p.financeSale.sale.invoiceNo}
                </div>
                <div className="text-xs text-slate-500">
                  {p.financeSale.fundingMode} • {p.calculationMethod} • EMI: {formatINR(p.emiAmount)}
                </div>
              </div>
              <div className="text-right">
                <span className="px-2.5 py-1 rounded-full text-xs font-bold bg-blue-100 text-blue-700">
                  {p.status}
                </span>
                <div className="text-xs mt-1">
                  Remaining: <strong className="text-rose-600">{formatINR(p.totalRemaining)}</strong>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
              {p.installments.map((inst) => {
                const rem = Number(inst.amountDue) - Number(inst.amountPaid);
                return (
                  <div
                    key={inst.id}
                    className="p-2.5 rounded-xl border border-slate-200 dark:border-slate-800 flex items-center justify-between text-xs"
                  >
                    <div>
                      <div className="font-bold">
                        #{inst.installmentNo} • {inst.dueDate.slice(0, 10)}
                      </div>
                      <div className="text-slate-500">
                        Due: {formatINR(inst.amountDue)} | Paid: {formatINR(inst.amountPaid)}
                      </div>
                    </div>
                    {inst.status === 'PAID' ? (
                      <span className="px-2 py-0.5 rounded-lg bg-emerald-100 text-emerald-700 font-semibold">
                        PAID
                      </span>
                    ) : (
                      hasPermission('emi.collect') && (
                        <button
                          onClick={() => handleCollect(inst.id, rem)}
                          className="px-2.5 py-1.5 rounded-lg bg-blue-600 text-white font-semibold"
                        >
                          {t.emi.collectInstallment}
                        </button>
                      )
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
