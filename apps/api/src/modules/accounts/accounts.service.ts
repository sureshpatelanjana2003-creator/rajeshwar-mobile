import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { AccountType, Prisma } from '@prisma/client';
import Decimal from 'decimal.js';
import { addMoney, moneyStr, subMoney, sumMoney, toMoney } from '@msfm/shared';
import { PrismaService } from '../../prisma/prisma.service';
import { AccountingService } from '../accounting/accounting.service';
import { SequenceService } from '../../common/sequence/sequence.service';
import { AuditService } from '../../common/audit/audit.service';
import {
  BankReconciliationDto,
  CreateAccountDto,
  DailyClosingDto,
  TransferFundsDto,
} from './dto/accounts.dto';

@Injectable()
export class AccountsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly accountingService: AccountingService,
    private readonly sequenceService: SequenceService,
    private readonly auditService: AuditService,
  ) {}

  private coaCodeForAccountType(type: AccountType): string {
    switch (type) {
      case 'CASH':
        return '1010';
      case 'UPI':
        return '1020';
      case 'BANK':
        return '1030';
    }
  }

  async listAccounts(includeInactive = false) {
    return this.prisma.account.findMany({
      where: includeInactive ? undefined : { isActive: true },
      orderBy: [{ accountType: 'asc' }, { isDefault: 'desc' }, { name: 'asc' }],
    });
  }

  async getSummaryBalances() {
    const accounts = await this.prisma.account.findMany({
      where: { isActive: true },
    });
    const cash = sumMoney(
      accounts.filter((a) => a.accountType === 'CASH').map((a) => a.currentBalance.toString()),
    );
    const upi = sumMoney(
      accounts.filter((a) => a.accountType === 'UPI').map((a) => a.currentBalance.toString()),
    );
    const bank = sumMoney(
      accounts.filter((a) => a.accountType === 'BANK').map((a) => a.currentBalance.toString()),
    );

    return {
      cashBalance: moneyStr(cash),
      upiBalance: moneyStr(upi),
      bankBalance: moneyStr(bank),
      totalLiquidBalance: moneyStr(sumMoney([cash, upi, bank])),
      accounts,
    };
  }

  async createAccount(dto: CreateAccountDto, userId: string) {
    const opening = toMoney(dto.openingBalance ?? '0');
    if (opening.lt(0)) {
      throw new BadRequestException('Opening balance cannot be negative');
    }

    const coaCode = this.coaCodeForAccountType(dto.accountType);

    return this.prisma.$transaction(async (tx) => {
      const coa = await this.accountingService.getCoaByCode(tx, coaCode);
      const count = await tx.account.count({ where: { accountType: dto.accountType } });
      const code = `${dto.accountType}-${String(count + 1).padStart(2, '0')}-${Date.now().toString().slice(-4)}`;

      const account = await tx.account.create({
        data: {
          code,
          name: dto.name.trim(),
          accountType: dto.accountType,
          bankName: dto.bankName?.trim() || null,
          accountNumberMasked: dto.accountNumberMasked?.trim() || null,
          ifsc: dto.ifsc?.trim() || null,
          upiId: dto.upiId?.trim() || null,
          openingBalance: moneyStr(opening),
          currentBalance: '0.00',
          coaId: coa.id,
          isDefault: false,
          isActive: true,
        },
      });

      const ledgerAccount = await tx.ledgerAccount.create({
        data: {
          coaId: coa.id,
          name: account.name,
          referenceType: 'CASH_UPI_BANK',
          referenceId: account.id,
        },
      });

      if (opening.gt(0)) {
        const capitalCoa = await this.accountingService.getCoaByCode(tx, '3010');
        const category = await tx.transactionCategory.findUnique({
          where: { code: 'OWNER_CAPITAL' },
        });
        const txnNo = await this.sequenceService.nextNumber(tx, 'TXN');

        const je = await this.accountingService.postJournalEntry(tx, {
          entryDate: new Date(),
          sourceType: 'ACCOUNT_OPENING',
          sourceId: account.id,
          description: `Opening balance for ${account.name}`,
          createdBy: userId,
          lines: [
            {
              coaId: coa.id,
              ledgerAccountId: ledgerAccount.id,
              debitAmount: moneyStr(opening),
              lineDescription: `Opening balance - ${account.name}`,
            },
            {
              coaId: capitalCoa.id,
              creditAmount: moneyStr(opening),
              lineDescription: 'Owner Capital (Opening Balance)',
            },
          ],
        });

        const txn = await tx.transaction.create({
          data: {
            transactionNo: txnNo,
            txnDate: new Date(),
            flowType: 'RECEIVED',
            subType: 'OWNER_CAPITAL',
            amount: moneyStr(opening),
            paymentMethod: dto.accountType,
            accountId: account.id,
            categoryId: category?.id ?? null,
            description: `Opening balance for ${account.name}`,
            status: 'POSTED',
            journalEntryId: je.id,
            createdBy: userId,
          },
        });

        await this.accountingService.applyAccountMovement(tx, {
          accountId: account.id,
          transactionId: txn.id,
          direction: 'IN',
          amount: opening,
          createdBy: userId,
        });
      }

      await this.auditService.log(
        {
          userId,
          action: 'ACCOUNT_CREATED',
          entityType: 'accounts',
          entityId: account.id,
          newValues: { name: account.name, accountType: account.accountType, openingBalance: moneyStr(opening) },
        },
        tx,
      );

      return tx.account.findUniqueOrThrow({ where: { id: account.id } });
    });
  }

  async transferFunds(dto: TransferFundsDto, userId: string) {
    if (dto.fromAccountId === dto.toAccountId) {
      throw new BadRequestException('Source and destination accounts must be different');
    }

    const amt = toMoney(dto.amount);
    if (amt.lte(0)) {
      throw new BadRequestException('Transfer amount must be greater than zero');
    }

    if (dto.idempotencyKey) {
      const existing = await this.prisma.transaction.findUnique({
        where: { idempotencyKey: dto.idempotencyKey },
      });
      if (existing) {
        return existing;
      }
    }

    const txnDate = dto.txnDate ? new Date(dto.txnDate) : new Date();

    return this.prisma.$transaction(async (tx) => {
      const fromAccount = await tx.account.findUnique({ where: { id: dto.fromAccountId } });
      const toAccount = await tx.account.findUnique({ where: { id: dto.toAccountId } });
      if (!fromAccount || !toAccount) {
        throw new NotFoundException('Source or destination account not found');
      }

      const category = await tx.transactionCategory.findUnique({
        where: { code: 'INTERNAL_TRANSFER' },
      });

      const fromLedger = await tx.ledgerAccount.findFirst({
        where: { referenceType: 'CASH_UPI_BANK', referenceId: fromAccount.id },
      });
      const toLedger = await tx.ledgerAccount.findFirst({
        where: { referenceType: 'CASH_UPI_BANK', referenceId: toAccount.id },
      });

      const txnNo = await this.sequenceService.nextNumber(tx, 'TXN', txnDate);

      // Post balanced journal entry: Dr Destination / Cr Source (zero P&L impact)
      const je = await this.accountingService.postJournalEntry(tx, {
        entryDate: txnDate,
        sourceType: 'INTERNAL_TRANSFER',
        sourceId: fromAccount.id,
        description: `Transfer from ${fromAccount.name} to ${toAccount.name}`,
        createdBy: userId,
        lines: [
          {
            coaId: toAccount.coaId,
            ledgerAccountId: toLedger?.id ?? null,
            debitAmount: moneyStr(amt),
            lineDescription: `Transfer in: ${toAccount.name}`,
          },
          {
            coaId: fromAccount.coaId,
            ledgerAccountId: fromLedger?.id ?? null,
            creditAmount: moneyStr(amt),
            lineDescription: `Transfer out: ${fromAccount.name}`,
          },
        ],
      });

      const txn = await tx.transaction.create({
        data: {
          transactionNo: txnNo,
          txnDate,
          flowType: 'TRANSFER',
          subType: 'INTERNAL_TRANSFER',
          amount: moneyStr(amt),
          paymentMethod: fromAccount.accountType,
          accountId: fromAccount.id,
          targetAccountId: toAccount.id,
          categoryId: category?.id ?? null,
          referenceNo: dto.referenceNo?.trim() || null,
          description: `Internal transfer: ${fromAccount.name} -> ${toAccount.name}`,
          notes: dto.notes?.trim() || null,
          status: 'POSTED',
          idempotencyKey: dto.idempotencyKey ?? null,
          journalEntryId: je.id,
          createdBy: userId,
        },
      });

      await this.accountingService.applyAccountMovement(tx, {
        accountId: fromAccount.id,
        transactionId: txn.id,
        direction: 'OUT',
        amount: amt,
        referenceNo: dto.referenceNo,
        occurredAt: txnDate,
        createdBy: userId,
      });

      await this.accountingService.applyAccountMovement(tx, {
        accountId: toAccount.id,
        transactionId: txn.id,
        direction: 'IN',
        amount: amt,
        referenceNo: dto.referenceNo,
        occurredAt: txnDate,
        createdBy: userId,
      });

      await this.auditService.log(
        {
          userId,
          action: 'ACCOUNT_TRANSFER',
          entityType: 'transactions',
          entityId: txn.id,
          newValues: {
            from: fromAccount.name,
            to: toAccount.name,
            amount: moneyStr(amt),
          },
        },
        tx,
      );

      return txn;
    });
  }

  async getAccountStatement(accountId: string, from?: string, to?: string) {
    const account = await this.prisma.account.findUnique({ where: { id: accountId } });
    if (!account) {
      throw new NotFoundException('Account not found');
    }

    const where: Prisma.AccountTransactionWhereInput = { accountId };
    if (from || to) {
      where.occurredAt = {};
      if (from) where.occurredAt.gte = new Date(`${from}T00:00:00.000Z`);
      if (to) where.occurredAt.lte = new Date(`${to}T23:59:59.999Z`);
    }

    const movements = await this.prisma.accountTransaction.findMany({
      where,
      orderBy: { occurredAt: 'desc' },
      take: 200,
      include: {
        transaction: {
          select: {
            transactionNo: true,
            flowType: true,
            subType: true,
            description: true,
            notes: true,
            referenceNo: true,
            status: true,
          },
        },
      },
    });

    return { account, movements };
  }

  async createDailyClosing(dto: DailyClosingDto, userId: string) {
    const closingDate = new Date(dto.closingDate);
    const existing = await this.prisma.dailyClosing.findUnique({
      where: { closingDate },
    });
    if (existing) {
      throw new ConflictException(`Daily closing already recorded for ${dto.closingDate}`);
    }

    const prevClosing = await this.prisma.dailyClosing.findFirst({
      where: { closingDate: { lt: closingDate } },
      orderBy: { closingDate: 'desc' },
    });

    const dayTxns = await this.prisma.transaction.findMany({
      where: {
        txnDate: closingDate,
        status: 'POSTED',
      },
    });

    const totalReceived = sumMoney(
      dayTxns.filter((t) => t.flowType === 'RECEIVED').map((t) => t.amount.toString()),
    );
    const totalPaid = sumMoney(
      dayTxns.filter((t) => t.flowType === 'PAID').map((t) => t.amount.toString()),
    );

    const balances = await this.getSummaryBalances();
    const expectedCash = toMoney(balances.cashBalance);
    const actualCash = toMoney(dto.actualCountedCash);
    const cashVariance = subMoney(actualCash, expectedCash);

    const openingCash = prevClosing ? toMoney(prevClosing.actualCountedCash.toString()) : new Decimal(0);
    const openingUpi = prevClosing ? toMoney(prevClosing.closingUpi.toString()) : new Decimal(0);
    const openingBank = prevClosing ? toMoney(prevClosing.closingBank.toString()) : new Decimal(0);

    const closing = await this.prisma.dailyClosing.create({
      data: {
        closingDate,
        openingCash: moneyStr(openingCash),
        openingUpi: moneyStr(openingUpi),
        openingBank: moneyStr(openingBank),
        totalReceived: moneyStr(totalReceived),
        totalPaid: moneyStr(totalPaid),
        expectedCash: moneyStr(expectedCash),
        actualCountedCash: moneyStr(actualCash),
        cashVariance: moneyStr(cashVariance),
        closingUpi: balances.upiBalance,
        closingBank: balances.bankBalance,
        notes: dto.notes?.trim() || null,
        closedBy: userId,
      },
    });

    await this.auditService.log({
      userId,
      action: 'DAILY_CLOSING_RECORDED',
      entityType: 'daily_closings',
      entityId: closing.id,
      newValues: {
        closingDate: dto.closingDate,
        expectedCash: moneyStr(expectedCash),
        actualCash: moneyStr(actualCash),
        cashVariance: moneyStr(cashVariance),
      },
    });

    return closing;
  }

  async listDailyClosings() {
    return this.prisma.dailyClosing.findMany({
      orderBy: { closingDate: 'desc' },
      take: 60,
      include: {
        closer: { select: { id: true, fullName: true, username: true } },
      },
    });
  }

  async createReconciliation(dto: BankReconciliationDto, userId: string) {
    const account = await this.prisma.account.findUnique({ where: { id: dto.accountId } });
    if (!account) {
      throw new NotFoundException('Account not found');
    }

    const statementBal = toMoney(dto.statementClosingBalance);
    const bookBal = toMoney(account.currentBalance.toString());
    const diff = subMoney(statementBal, bookBal);

    const rec = await this.prisma.bankReconciliation.create({
      data: {
        accountId: account.id,
        statementFrom: new Date(dto.statementFrom),
        statementTo: new Date(dto.statementTo),
        statementClosingBalance: moneyStr(statementBal),
        bookClosingBalance: moneyStr(bookBal),
        unreconciledDifference: moneyStr(diff),
        status: diff.isZero() ? 'RECONCILED' : 'OPEN',
        notes: dto.notes?.trim() || null,
        reconciledBy: userId,
      },
    });

    await this.auditService.log({
      userId,
      action: 'BANK_RECONCILIATION_CREATED',
      entityType: 'bank_reconciliations',
      entityId: rec.id,
      newValues: { accountId: account.id, diff: moneyStr(diff), status: rec.status },
    });

    return rec;
  }

  async listReconciliations() {
    return this.prisma.bankReconciliation.findMany({
      orderBy: { reconciledAt: 'desc' },
      take: 50,
      include: {
        account: { select: { id: true, name: true, accountType: true } },
        reconciler: { select: { id: true, fullName: true } },
      },
    });
  }

  async toggleStatus(accountId: string, isActive: boolean, userId: string) {
    const account = await this.prisma.account.findUnique({ where: { id: accountId } });
    if (!account) throw new NotFoundException('Account not found');
    if (account.isDefault && !isActive) {
      throw new BadRequestException('Default shop accounts cannot be deactivated');
    }

    const updated = await this.prisma.account.update({
      where: { id: accountId },
      data: { isActive },
    });
    await this.auditService.log({
      userId,
      action: isActive ? 'ACCOUNT_ACTIVATED' : 'ACCOUNT_DEACTIVATED',
      entityType: 'accounts',
      entityId: accountId,
    });
    return updated;
  }
}
