import { Injectable } from '@nestjs/common';
import Decimal from 'decimal.js';
import { addMoney, moneyStr, subMoney, sumMoney, toMoney } from '@msfm/shared';
import { PrismaService } from '../../prisma/prisma.service';
import { AccountingService } from '../accounting/accounting.service';
import { AccountsService } from '../accounts/accounts.service';

export type DashboardPreset =
  | 'TODAY'
  | 'YESTERDAY'
  | 'THIS_WEEK'
  | 'THIS_MONTH'
  | 'PREVIOUS_MONTH'
  | 'CUSTOM';

@Injectable()
export class DashboardService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly accountingService: AccountingService,
    private readonly accountsService: AccountsService,
  ) {}

  private resolveDateRange(preset: DashboardPreset, customFrom?: string, customTo?: string) {
    const now = new Date();
    const todayStr = now.toISOString().slice(0, 10);

    const makeDate = (d: Date) => d.toISOString().slice(0, 10);

    switch (preset) {
      case 'YESTERDAY': {
        const d = new Date(now);
        d.setUTCDate(d.getUTCDate() - 1);
        const s = makeDate(d);
        return { from: s, to: s };
      }
      case 'THIS_WEEK': {
        const d = new Date(now);
        const day = d.getUTCDay();
        const diff = day === 0 ? 6 : day - 1; // Monday start
        d.setUTCDate(d.getUTCDate() - diff);
        return { from: makeDate(d), to: todayStr };
      }
      case 'THIS_MONTH': {
        const from = `${todayStr.slice(0, 7)}-01`;
        return { from, to: todayStr };
      }
      case 'PREVIOUS_MONTH': {
        const y = now.getUTCFullYear();
        const m = now.getUTCMonth(); // 0-indexed
        const firstPrev = new Date(Date.UTC(y, m - 1, 1));
        const lastPrev = new Date(Date.UTC(y, m, 0));
        return { from: makeDate(firstPrev), to: makeDate(lastPrev) };
      }
      case 'CUSTOM': {
        return {
          from: customFrom || todayStr,
          to: customTo || customFrom || todayStr,
        };
      }
      case 'TODAY':
      default:
        return { from: todayStr, to: todayStr };
    }
  }

  async getSummary(preset: DashboardPreset = 'TODAY', customFrom?: string, customTo?: string) {
    const { from, to } = this.resolveDateRange(preset, customFrom, customTo);
    const fromDate = new Date(from);
    const toDate = new Date(to);

    // 1. Live Cash, UPI & Bank balances
    const accountSummary = await this.accountsService.getSummaryBalances();

    // 2. Opening balance as of start of `fromDate` (derived from actual account movements before `fromDate`)
    const priorMovements = await this.prisma.$queryRaw<
      Array<{ direction: string; total: string }>
    >`
      SELECT direction::text, COALESCE(SUM(amount), 0)::text AS total
      FROM account_transactions
      WHERE occurred_at < ${new Date(`${from}T00:00:00.000Z`)}
      GROUP BY direction
    `;
    const priorIn = toMoney(priorMovements.find((m) => m.direction === 'IN')?.total ?? 0);
    const priorOut = toMoney(priorMovements.find((m) => m.direction === 'OUT')?.total ?? 0);
    const openingBalance = subMoney(priorIn, priorOut);

    // 3. Period transactions (excluding internal transfers from income/expense)
    const periodTxns = await this.prisma.transaction.findMany({
      where: {
        txnDate: { gte: fromDate, lte: toDate },
        status: 'POSTED',
      },
      orderBy: { txnDate: 'asc' },
    });

    const receivedTxns = periodTxns.filter((t) => t.flowType === 'RECEIVED');
    const paidTxns = periodTxns.filter((t) => t.flowType === 'PAID');

    const periodIncome = sumMoney(receivedTxns.map((t) => t.amount.toString()));
    const periodExpenses = sumMoney(paidTxns.map((t) => t.amount.toString()));
    const cashReceived = sumMoney(
      receivedTxns.filter((t) => t.paymentMethod === 'CASH').map((t) => t.amount.toString()),
    );
    const upiReceived = sumMoney(
      receivedTxns.filter((t) => t.paymentMethod === 'UPI').map((t) => t.amount.toString()),
    );
    const bankReceived = sumMoney(
      receivedTxns.filter((t) => t.paymentMethod === 'BANK').map((t) => t.amount.toString()),
    );
    const cashPaid = sumMoney(
      paidTxns.filter((t) => t.paymentMethod === 'CASH').map((t) => t.amount.toString()),
    );
    const netCashMovement = subMoney(cashReceived, cashPaid);

    // 4. Customer, Supplier, Finance & EMI Outstandings
    const custBalances = await this.prisma.$queryRaw<Array<{ bal: string }>>`
      SELECT COALESCE(SUM(GREATEST(running_balance, 0)), 0)::text AS bal
      FROM (
        SELECT DISTINCT ON (customer_id) running_balance
        FROM customer_ledger
        ORDER BY customer_id, entry_date DESC, created_at DESC
      ) t
    `;
    const totalCustomerOutstanding = toMoney(custBalances[0]?.bal ?? 0);

    const suppBalances = await this.prisma.$queryRaw<Array<{ bal: string }>>`
      SELECT COALESCE(SUM(GREATEST(running_balance, 0)), 0)::text AS bal
      FROM (
        SELECT DISTINCT ON (supplier_id) running_balance
        FROM supplier_ledger
        ORDER BY supplier_id, entry_date DESC, created_at DESC
      ) t
    `;
    const totalSupplierOutstanding = toMoney(suppBalances[0]?.bal ?? 0);

    const pendingEmiRow = await this.prisma.$queryRaw<Array<{ pending: string }>>`
      SELECT COALESCE(SUM(GREATEST(amount_due - amount_paid, 0)), 0)::text AS pending
      FROM emi_installments
      WHERE status IN ('PENDING', 'PARTIAL', 'OVERDUE')
    `;
    const totalPendingEmi = toMoney(pendingEmiRow[0]?.pending ?? 0);

    const overdueEmiRow = await this.prisma.$queryRaw<Array<{ overdue: string }>>`
      SELECT COALESCE(SUM(GREATEST(amount_due - amount_paid, 0)), 0)::text AS overdue
      FROM emi_installments
      WHERE status IN ('PENDING', 'PARTIAL', 'OVERDUE') AND due_date < CURRENT_DATE
    `;
    const overdueEmiAmt = toMoney(overdueEmiRow[0]?.overdue ?? 0);

    const overdueCustRow = await this.prisma.$queryRaw<Array<{ overdue_cust: string }>>`
      SELECT COALESCE(SUM(GREATEST(latest.running_balance, 0)), 0)::text AS overdue_cust
      FROM (
        SELECT DISTINCT ON (customer_id) customer_id, running_balance
        FROM customer_ledger
        ORDER BY customer_id, entry_date DESC, created_at DESC
      ) latest
      WHERE EXISTS (
        SELECT 1 FROM customer_ledger cl
        WHERE cl.customer_id = latest.customer_id AND cl.due_date < CURRENT_DATE
      ) AND latest.running_balance > 0
    `;
    const overdueCustAmt = toMoney(overdueCustRow[0]?.overdue_cust ?? 0);
    const totalOverdueCollections = addMoney(overdueEmiAmt, overdueCustAmt);

    const financeReceivableRow = await this.prisma.$queryRaw<Array<{ bal: string }>>`
      SELECT COALESCE(SUM(GREATEST(finance_principal - settled_amount, 0)), 0)::text AS bal
      FROM finance_sales
      WHERE funding_mode = 'THIRD_PARTY_FINANCE' AND settlement_status IN ('PENDING', 'PARTIAL')
    `;
    const totalFinanceReceivable = toMoney(financeReceivableRow[0]?.bal ?? 0);

    // 5. Monthly P&L (current calendar month of `toDate`)
    const monthStart = `${to.slice(0, 7)}-01`;
    const monthlyPnl = await this.accountingService.getProfitAndLoss(monthStart, to);

    // 6. Charts
    // 6a. Daily income vs expenses (within selected range, or last 14 days if single-day preset)
    const chartFrom =
      from === to
        ? new Date(new Date(to).getTime() - 13 * 86400000).toISOString().slice(0, 10)
        : from;
    const chartRows = await this.prisma.$queryRaw<
      Array<{ day: string; flow_type: string; total: string }>
    >`
      SELECT txn_date::text AS day, flow_type::text AS flow_type, COALESCE(SUM(amount), 0)::text AS total
      FROM transactions
      WHERE status = 'POSTED'
        AND flow_type IN ('RECEIVED', 'PAID')
        AND txn_date BETWEEN ${new Date(chartFrom)}::date AND ${toDate}::date
      GROUP BY txn_date, flow_type
      ORDER BY txn_date ASC
    `;

    const dayMap = new Map<string, { date: string; income: number; expense: number }>();
    for (const r of chartRows) {
      const entry = dayMap.get(r.day) ?? { date: r.day, income: 0, expense: 0 };
      if (r.flow_type === 'RECEIVED') entry.income = Number(moneyStr(r.total));
      if (r.flow_type === 'PAID') entry.expense = Number(moneyStr(r.total));
      dayMap.set(r.day, entry);
    }

    // 6b. Customer collections trend
    const collectionRows = await this.prisma.$queryRaw<
      Array<{ day: string; total: string }>
    >`
      SELECT payment_date::text AS day, COALESCE(SUM(amount), 0)::text AS total
      FROM payments
      WHERE party_type = 'CUSTOMER'
        AND payment_date BETWEEN ${new Date(chartFrom)}::date AND ${toDate}::date
      GROUP BY payment_date
      ORDER BY payment_date ASC
    `;

    // 6c. Monthly Profit & Loss (last 6 months)
    const monthlyChart: Array<{ month: string; revenue: number; expenses: number; profit: number }> = [];
    const baseDate = new Date(toDate);
    for (let i = 5; i >= 0; i--) {
      const mStart = new Date(Date.UTC(baseDate.getUTCFullYear(), baseDate.getUTCMonth() - i, 1));
      const mEnd = new Date(Date.UTC(baseDate.getUTCFullYear(), baseDate.getUTCMonth() - i + 1, 0));
      const pnl = await this.accountingService.getProfitAndLoss(
        mStart.toISOString().slice(0, 10),
        mEnd.toISOString().slice(0, 10),
      );
      monthlyChart.push({
        month: mStart.toISOString().slice(0, 7),
        revenue: Number(pnl.totalIncome),
        expenses: Number(addMoney(pnl.totalCogs, pnl.totalOperatingExpenses)),
        profit: Number(pnl.netProfit),
      });
    }

    return {
      filter: { preset, from, to },
      kpis: {
        openingBalance: moneyStr(openingBalance),
        todayIncome: moneyStr(periodIncome),
        todayExpenses: moneyStr(periodExpenses),
        cashReceived: moneyStr(cashReceived),
        upiReceived: moneyStr(upiReceived),
        bankReceived: moneyStr(bankReceived),
        paymentsMade: moneyStr(periodExpenses),
        netCashMovement: moneyStr(netCashMovement),
        currentCashBalance: accountSummary.cashBalance,
        currentUpiBalance: accountSummary.upiBalance,
        currentBankBalance: accountSummary.bankBalance,
        totalCustomerOutstanding: moneyStr(totalCustomerOutstanding),
        totalSupplierOutstanding: moneyStr(totalSupplierOutstanding),
        totalPendingEmi: moneyStr(totalPendingEmi),
        totalOverdueCollections: moneyStr(totalOverdueCollections),
        totalFinanceReceivable: moneyStr(totalFinanceReceivable),
        monthlyRevenue: monthlyPnl.totalIncome,
        monthlyExpenses: moneyStr(addMoney(monthlyPnl.totalCogs, monthlyPnl.totalOperatingExpenses)),
        monthlyProfit: monthlyPnl.netProfit,
      },
      charts: {
        dailyIncomeVsExpenses: Array.from(dayMap.values()),
        monthlyProfitAndLoss: monthlyChart,
        paymentMethodBreakdown: [
          { method: 'CASH', amount: Number(moneyStr(cashReceived)) },
          { method: 'UPI', amount: Number(moneyStr(upiReceived)) },
          { method: 'BANK', amount: Number(moneyStr(bankReceived)) },
        ],
        customerCollections: collectionRows.map((c) => ({
          date: c.day,
          amount: Number(moneyStr(c.total)),
        })),
        outstandingBalances: [
          { label: 'Customer Udhaar', amount: Number(moneyStr(totalCustomerOutstanding)) },
          { label: 'Pending Shop EMI', amount: Number(moneyStr(totalPendingEmi)) },
          { label: 'Finance Receivables', amount: Number(moneyStr(totalFinanceReceivable)) },
          { label: 'Supplier Payables', amount: Number(moneyStr(totalSupplierOutstanding)) },
        ],
      },
    };
  }
}
