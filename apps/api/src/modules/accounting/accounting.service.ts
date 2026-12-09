import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import Decimal from 'decimal.js';
import { addMoney, moneyStr, subMoney, sumMoney, toMoney } from '@msfm/shared';
import { PrismaService } from '../../prisma/prisma.service';
import { SequenceService } from '../../common/sequence/sequence.service';

export interface JournalLineInput {
  coaId: string;
  ledgerAccountId?: string | null;
  debitAmount?: Decimal.Value;
  creditAmount?: Decimal.Value;
  lineDescription?: string;
}

export interface PostJournalInput {
  entryDate: Date;
  sourceType: string;
  sourceId: string;
  description: string;
  createdBy: string;
  lines: JournalLineInput[];
  reversedEntryId?: string;
}

@Injectable()
export class AccountingService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly sequenceService: SequenceService,
  ) {}

  async getCoaByCode(tx: Prisma.TransactionClient, code: string) {
    const coa = await tx.chartOfAccount.findUnique({ where: { code } });
    if (!coa) {
      throw new NotFoundException(`Chart of Account ${code} not found`);
    }
    return coa;
  }

  async postJournalEntry(
    tx: Prisma.TransactionClient,
    input: PostJournalInput,
  ) {
    if (!input.lines || input.lines.length < 2) {
      throw new BadRequestException('Journal entry requires at least 2 lines');
    }

    const normalizedLines = input.lines.map((line) => {
      const debit = toMoney(line.debitAmount ?? 0);
      const credit = toMoney(line.creditAmount ?? 0);
      if (debit.lt(0) || credit.lt(0)) {
        throw new BadRequestException('Debit/credit amounts cannot be negative');
      }
      if ((debit.gt(0) && credit.gt(0)) || (debit.eq(0) && credit.eq(0))) {
        throw new BadRequestException(
          'Each journal line must have either a positive debit or a positive credit',
        );
      }
      return {
        coaId: line.coaId,
        ledgerAccountId: line.ledgerAccountId ?? null,
        debitAmount: debit,
        creditAmount: credit,
        lineDescription: line.lineDescription ?? null,
      };
    });

    const totalDebit = sumMoney(normalizedLines.map((l) => l.debitAmount));
    const totalCredit = sumMoney(normalizedLines.map((l) => l.creditAmount));

    if (totalDebit.lte(0) || !totalDebit.equals(totalCredit)) {
      throw new BadRequestException(
        `Unbalanced journal entry: debit ${moneyStr(totalDebit)} != credit ${moneyStr(totalCredit)}`,
      );
    }

    const entryNo = await this.sequenceService.nextNumber(
      tx,
      'JE',
      input.entryDate,
    );

    const entry = await tx.journalEntry.create({
      data: {
        entryNo,
        entryDate: input.entryDate,
        sourceType: input.sourceType,
        sourceId: input.sourceId,
        description: input.description,
        totalDebit: moneyStr(totalDebit),
        totalCredit: moneyStr(totalCredit),
        status: 'POSTED',
        reversedEntryId: input.reversedEntryId ?? null,
        createdBy: input.createdBy,
        lines: {
          create: normalizedLines.map((l) => ({
            coaId: l.coaId,
            ledgerAccountId: l.ledgerAccountId,
            debitAmount: moneyStr(l.debitAmount),
            creditAmount: moneyStr(l.creditAmount),
            lineDescription: l.lineDescription,
          })),
        },
      },
      include: { lines: true },
    });

    for (const l of normalizedLines) {
      if (l.ledgerAccountId) {
        await tx.ledgerAccount.update({
          where: { id: l.ledgerAccountId },
          data: {
            currentDebitBalance: { increment: Number(moneyStr(l.debitAmount)) },
            currentCreditBalance: { increment: Number(moneyStr(l.creditAmount)) },
          },
        });
      }
    }

    return entry;
  }

  async reverseJournalEntry(
    tx: Prisma.TransactionClient,
    journalEntryId: string,
    userId: string,
    reason: string,
  ) {
    const original = await tx.journalEntry.findUnique({
      where: { id: journalEntryId },
      include: { lines: true },
    });
    if (!original) {
      throw new NotFoundException('Journal entry not found');
    }
    if (original.status === 'REVERSED') {
      throw new BadRequestException('Journal entry is already reversed');
    }

    await tx.journalEntry.update({
      where: { id: original.id },
      data: { status: 'REVERSED' },
    });

    return this.postJournalEntry(tx, {
      entryDate: new Date(),
      sourceType: `${original.sourceType}_REVERSAL`,
      sourceId: original.sourceId,
      description: `Reversal of ${original.entryNo}: ${reason}`,
      createdBy: userId,
      reversedEntryId: original.id,
      lines: original.lines.map((l) => ({
        coaId: l.coaId,
        ledgerAccountId: l.ledgerAccountId,
        debitAmount: l.creditAmount.toString(),
        creditAmount: l.debitAmount.toString(),
        lineDescription: `Reversal: ${l.lineDescription ?? original.description}`,
      })),
    });
  }

  async applyAccountMovement(
    tx: Prisma.TransactionClient,
    params: {
      accountId: string;
      transactionId: string;
      direction: 'IN' | 'OUT';
      amount: Decimal.Value;
      referenceNo?: string | null;
      occurredAt?: Date;
      createdBy: string;
      allowNegative?: boolean;
    },
  ) {
    const amt = toMoney(params.amount);
    if (amt.lte(0)) {
      throw new BadRequestException('Account movement amount must be positive');
    }

    const lockedRows = await tx.$queryRaw<
      Array<{ id: string; name: string; current_balance: string; coa_id: string; is_active: boolean }>
    >`
      SELECT id, name, current_balance::text, coa_id, is_active
      FROM accounts
      WHERE id = ${params.accountId}::uuid
      FOR UPDATE
    `;

    const account = lockedRows[0];
    if (!account) {
      throw new NotFoundException('Account not found');
    }
    if (!account.is_active) {
      throw new BadRequestException(`Account "${account.name}" is inactive`);
    }

    const before = toMoney(account.current_balance);
    const after =
      params.direction === 'IN' ? addMoney(before, amt) : subMoney(before, amt);

    if (!params.allowNegative && after.lt(0)) {
      throw new BadRequestException(
        `Insufficient balance in ${account.name}. Available: ₹${moneyStr(before)}, Requested: ₹${moneyStr(amt)}`,
      );
    }

    await tx.account.update({
      where: { id: account.id },
      data: { currentBalance: moneyStr(after) },
    });

    const acctTxn = await tx.accountTransaction.create({
      data: {
        accountId: account.id,
        transactionId: params.transactionId,
        direction: params.direction,
        amount: moneyStr(amt),
        balanceBefore: moneyStr(before),
        balanceAfter: moneyStr(after),
        referenceNo: params.referenceNo ?? null,
        occurredAt: params.occurredAt ?? new Date(),
        createdBy: params.createdBy,
      },
    });

    return { account, acctTxn, balanceBefore: before, balanceAfter: after };
  }

  async getChartOfAccounts() {
    return this.prisma.chartOfAccount.findMany({
      orderBy: { code: 'asc' },
    });
  }

  async getJournalEntries(params: {
    from?: string;
    to?: string;
    sourceType?: string;
    limit?: number;
  }) {
    const where: Prisma.JournalEntryWhereInput = {};
    if (params.from || params.to) {
      where.entryDate = {};
      if (params.from) where.entryDate.gte = new Date(params.from);
      if (params.to) where.entryDate.lte = new Date(params.to);
    }
    if (params.sourceType) {
      where.sourceType = params.sourceType;
    }

    return this.prisma.journalEntry.findMany({
      where,
      orderBy: [{ entryDate: 'desc' }, { createdAt: 'desc' }],
      take: params.limit ?? 100,
      include: {
        lines: {
          include: {
            coa: { select: { code: true, nameEn: true, nameHi: true, accountClass: true } },
          },
        },
        creator: { select: { id: true, fullName: true, username: true } },
      },
    });
  }

  async getGeneralLedger(coaId: string, from?: string, to?: string) {
    const coa = await this.prisma.chartOfAccount.findUnique({ where: { id: coaId } });
    if (!coa) {
      throw new NotFoundException('Chart of account not found');
    }

    const fromDate = from ? new Date(from) : null;
    const toDate = to ? new Date(to) : null;

    const allLines = await this.prisma.journalLine.findMany({
      where: {
        coaId,
        journalEntry: toDate ? { entryDate: { lte: toDate } } : undefined,
      },
      include: {
        journalEntry: {
          select: {
            entryNo: true,
            entryDate: true,
            sourceType: true,
            description: true,
            status: true,
            createdAt: true,
          },
        },
      },
      orderBy: [
        { journalEntry: { entryDate: 'asc' } },
        { journalEntry: { createdAt: 'asc' } },
      ],
    });

    let openingBalance = new Decimal(0);
    const entries: Array<Record<string, unknown>> = [];

    const sign = coa.normalBalance === 'DEBIT' ? 1 : -1;
    let running = new Decimal(0);

    for (const line of allLines) {
      const dr = toMoney(line.debitAmount.toString());
      const cr = toMoney(line.creditAmount.toString());
      const delta = sign === 1 ? subMoney(dr, cr) : subMoney(cr, dr);

      if (fromDate && line.journalEntry.entryDate < fromDate) {
        openingBalance = addMoney(openingBalance, delta);
        running = openingBalance;
      } else {
        running = addMoney(running, delta);
        entries.push({
          id: line.id,
          entryNo: line.journalEntry.entryNo,
          entryDate: line.journalEntry.entryDate,
          sourceType: line.journalEntry.sourceType,
          description: line.lineDescription || line.journalEntry.description,
          debitAmount: moneyStr(dr),
          creditAmount: moneyStr(cr),
          runningBalance: moneyStr(running),
        });
      }
    }

    return {
      account: coa,
      openingBalance: moneyStr(openingBalance),
      closingBalance: moneyStr(running),
      entries,
    };
  }

  async getTrialBalance(asOfDate?: string) {
    const dateFilter = asOfDate ? new Date(asOfDate) : undefined;
    const coas = await this.prisma.chartOfAccount.findMany({
      orderBy: { code: 'asc' },
    });

    const sums = await this.prisma.$queryRaw<
      Array<{ coa_id: string; total_dr: string; total_cr: string }>
    >`
      SELECT
        jl.coa_id,
        COALESCE(SUM(jl.debit_amount), 0)::text AS total_dr,
        COALESCE(SUM(jl.credit_amount), 0)::text AS total_cr
      FROM journal_lines jl
      JOIN journal_entries je ON je.id = jl.journal_entry_id
      WHERE (${dateFilter ?? null}::date IS NULL OR je.entry_date <= ${dateFilter ?? null}::date)
      GROUP BY jl.coa_id
    `;

    const sumMap = new Map(sums.map((s) => [s.coa_id, s]));

    let grandDebit = new Decimal(0);
    let grandCredit = new Decimal(0);

    const rows = coas.map((coa) => {
      const s = sumMap.get(coa.id);
      const dr = toMoney(s?.total_dr ?? 0);
      const cr = toMoney(s?.total_cr ?? 0);
      const net = subMoney(dr, cr);

      const debitBalance = net.gt(0) ? net : new Decimal(0);
      const creditBalance = net.lt(0) ? net.abs() : new Decimal(0);

      grandDebit = addMoney(grandDebit, debitBalance);
      grandCredit = addMoney(grandCredit, creditBalance);

      return {
        coaId: coa.id,
        code: coa.code,
        nameEn: coa.nameEn,
        nameHi: coa.nameHi,
        accountClass: coa.accountClass,
        totalDebit: moneyStr(dr),
        totalCredit: moneyStr(cr),
        debitBalance: moneyStr(debitBalance),
        creditBalance: moneyStr(creditBalance),
      };
    });

    return {
      asOfDate: asOfDate ?? new Date().toISOString().slice(0, 10),
      rows: rows.filter((r) => r.totalDebit !== '0.00' || r.totalCredit !== '0.00'),
      totalDebit: moneyStr(grandDebit),
      totalCredit: moneyStr(grandCredit),
      isBalanced: grandDebit.equals(grandCredit),
    };
  }

  async getProfitAndLoss(from?: string, to?: string) {
    const fromDate = from ? new Date(from) : null;
    const toDate = to ? new Date(to) : null;

    const rows = await this.prisma.$queryRaw<
      Array<{
        coa_id: string;
        code: string;
        name_en: string;
        name_hi: string;
        account_class: string;
        total_dr: string;
        total_cr: string;
      }>
    >`
      SELECT
        coa.id AS coa_id,
        coa.code,
        coa.name_en,
        coa.name_hi,
        coa.account_class::text AS account_class,
        COALESCE(SUM(jl.debit_amount), 0)::text AS total_dr,
        COALESCE(SUM(jl.credit_amount), 0)::text AS total_cr
      FROM chart_of_accounts coa
      LEFT JOIN journal_lines jl ON jl.coa_id = coa.id
      LEFT JOIN journal_entries je ON je.id = jl.journal_entry_id
        AND (${fromDate}::date IS NULL OR je.entry_date >= ${fromDate}::date)
        AND (${toDate}::date IS NULL OR je.entry_date <= ${toDate}::date)
      WHERE coa.account_class IN ('INCOME', 'EXPENSE')
      GROUP BY coa.id, coa.code, coa.name_en, coa.name_hi, coa.account_class
      ORDER BY coa.code ASC
    `;

    const incomeItems: Array<Record<string, string>> = [];
    const cogsItems: Array<Record<string, string>> = [];
    const expenseItems: Array<Record<string, string>> = [];

    let totalIncome = new Decimal(0);
    let totalCogs = new Decimal(0);
    let totalExpenses = new Decimal(0);

    for (const r of rows) {
      const dr = toMoney(r.total_dr);
      const cr = toMoney(r.total_cr);

      if (r.account_class === 'INCOME') {
        const amt = subMoney(cr, dr);
        if (!amt.isZero()) {
          totalIncome = addMoney(totalIncome, amt);
          incomeItems.push({
            coaId: r.coa_id,
            code: r.code,
            nameEn: r.name_en,
            nameHi: r.name_hi,
            amount: moneyStr(amt),
          });
        }
      } else {
        const amt = subMoney(dr, cr);
        if (!amt.isZero()) {
          if (r.code === '5010') {
            totalCogs = addMoney(totalCogs, amt);
            cogsItems.push({
              coaId: r.coa_id,
              code: r.code,
              nameEn: r.name_en,
              nameHi: r.name_hi,
              amount: moneyStr(amt),
            });
          } else {
            totalExpenses = addMoney(totalExpenses, amt);
            expenseItems.push({
              coaId: r.coa_id,
              code: r.code,
              nameEn: r.name_en,
              nameHi: r.name_hi,
              amount: moneyStr(amt),
            });
          }
        }
      }
    }

    const grossProfit = subMoney(totalIncome, totalCogs);
    const netProfit = subMoney(grossProfit, totalExpenses);

    return {
      from: from ?? null,
      to: to ?? null,
      incomeItems,
      cogsItems,
      expenseItems,
      totalIncome: moneyStr(totalIncome),
      totalCogs: moneyStr(totalCogs),
      grossProfit: moneyStr(grossProfit),
      totalOperatingExpenses: moneyStr(totalExpenses),
      netProfit: moneyStr(netProfit),
    };
  }

  async getBalanceSheet(asOfDate?: string) {
    const dateFilter = asOfDate ? new Date(asOfDate) : null;
    const pnl = await this.getProfitAndLoss(undefined, asOfDate);

    const rows = await this.prisma.$queryRaw<
      Array<{
        coa_id: string;
        code: string;
        name_en: string;
        name_hi: string;
        account_class: string;
        total_dr: string;
        total_cr: string;
      }>
    >`
      SELECT
        coa.id AS coa_id,
        coa.code,
        coa.name_en,
        coa.name_hi,
        coa.account_class::text AS account_class,
        COALESCE(SUM(jl.debit_amount), 0)::text AS total_dr,
        COALESCE(SUM(jl.credit_amount), 0)::text AS total_cr
      FROM chart_of_accounts coa
      LEFT JOIN journal_lines jl ON jl.coa_id = coa.id
      LEFT JOIN journal_entries je ON je.id = jl.journal_entry_id
        AND (${dateFilter}::date IS NULL OR je.entry_date <= ${dateFilter}::date)
      WHERE coa.account_class IN ('ASSET', 'LIABILITY', 'EQUITY')
      GROUP BY coa.id, coa.code, coa.name_en, coa.name_hi, coa.account_class
      ORDER BY coa.code ASC
    `;

    const assets: Array<Record<string, string>> = [];
    const liabilities: Array<Record<string, string>> = [];
    const equity: Array<Record<string, string>> = [];

    let totalAssets = new Decimal(0);
    let totalLiabilities = new Decimal(0);
    let totalEquity = new Decimal(0);

    for (const r of rows) {
      const dr = toMoney(r.total_dr);
      const cr = toMoney(r.total_cr);

      if (r.account_class === 'ASSET') {
        const amt = subMoney(dr, cr);
        if (!amt.isZero()) {
          totalAssets = addMoney(totalAssets, amt);
          assets.push({
            coaId: r.coa_id,
            code: r.code,
            nameEn: r.name_en,
            nameHi: r.name_hi,
            amount: moneyStr(amt),
          });
        }
      } else if (r.account_class === 'LIABILITY') {
        const amt = subMoney(cr, dr);
        if (!amt.isZero()) {
          totalLiabilities = addMoney(totalLiabilities, amt);
          liabilities.push({
            coaId: r.coa_id,
            code: r.code,
            nameEn: r.name_en,
            nameHi: r.name_hi,
            amount: moneyStr(amt),
          });
        }
      } else {
        const amt = subMoney(cr, dr);
        if (!amt.isZero()) {
          totalEquity = addMoney(totalEquity, amt);
          equity.push({
            coaId: r.coa_id,
            code: r.code,
            nameEn: r.name_en,
            nameHi: r.name_hi,
            amount: moneyStr(amt),
          });
        }
      }
    }

    const netProfit = toMoney(pnl.netProfit);
    const totalEquityWithProfit = addMoney(totalEquity, netProfit);
    const totalLiabilitiesAndEquity = addMoney(totalLiabilities, totalEquityWithProfit);

    return {
      asOfDate: asOfDate ?? new Date().toISOString().slice(0, 10),
      assets,
      liabilities,
      equity,
      currentPeriodProfit: moneyStr(netProfit),
      totalAssets: moneyStr(totalAssets),
      totalLiabilities: moneyStr(totalLiabilities),
      totalEquity: moneyStr(totalEquityWithProfit),
      totalLiabilitiesAndEquity: moneyStr(totalLiabilitiesAndEquity),
      isBalanced: totalAssets.equals(totalLiabilitiesAndEquity),
    };
  }
}
