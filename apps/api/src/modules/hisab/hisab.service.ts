import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, TransactionFlowType } from '@prisma/client';
import { addMoney, moneyStr, subMoney, sumMoney, toMoney } from '@msfm/shared';
import { PrismaService } from '../../prisma/prisma.service';
import { AccountingService } from '../accounting/accounting.service';
import { CustomersService } from '../customers/customers.service';
import { SequenceService } from '../../common/sequence/sequence.service';
import { AuditService } from '../../common/audit/audit.service';
import { CreateHisabEntryDto, UpdateHisabMetaDto } from './dto/hisab.dto';

@Injectable()
export class HisabService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly accountingService: AccountingService,
    private readonly customersService: CustomersService,
    private readonly sequenceService: SequenceService,
    private readonly auditService: AuditService,
  ) {}

  async listCategories() {
    return this.prisma.transactionCategory.findMany({
      where: { isActive: true },
      orderBy: [{ flowType: 'asc' }, { nameEn: 'asc' }],
    });
  }

  async listEntries(filters: {
    from?: string;
    to?: string;
    flowType?: TransactionFlowType;
    paymentMethod?: 'CASH' | 'UPI' | 'BANK';
    categoryId?: string;
    search?: string;
    limit?: number;
  }) {
    const where: Prisma.TransactionWhereInput = {};
    if (filters.from || filters.to) {
      where.txnDate = {};
      if (filters.from) where.txnDate.gte = new Date(filters.from);
      if (filters.to) where.txnDate.lte = new Date(filters.to);
    }
    if (filters.flowType) where.flowType = filters.flowType;
    if (filters.paymentMethod) where.paymentMethod = filters.paymentMethod;
    if (filters.categoryId) where.categoryId = filters.categoryId;
    if (filters.search?.trim()) {
      const q = filters.search.trim();
      where.OR = [
        { transactionNo: { contains: q, mode: 'insensitive' } },
        { description: { contains: q, mode: 'insensitive' } },
        { notes: { contains: q, mode: 'insensitive' } },
        { referenceNo: { contains: q, mode: 'insensitive' } },
      ];
    }

    const items = await this.prisma.transaction.findMany({
      where,
      orderBy: [{ txnDate: 'desc' }, { txnTime: 'desc' }],
      take: filters.limit ?? 200,
      include: {
        account: { select: { id: true, name: true, accountType: true } },
        targetAccount: { select: { id: true, name: true, accountType: true } },
        category: { select: { id: true, code: true, nameEn: true, nameHi: true } },
        customer: { select: { id: true, name: true, mobile: true, customerCode: true } },
        supplier: { select: { id: true, name: true, supplierCode: true } },
        creator: { select: { id: true, fullName: true, username: true } },
      },
    });

    const posted = items.filter((i) => i.status === 'POSTED');
    const totalReceived = sumMoney(
      posted.filter((i) => i.flowType === 'RECEIVED').map((i) => i.amount.toString()),
    );
    const totalPaid = sumMoney(
      posted.filter((i) => i.flowType === 'PAID').map((i) => i.amount.toString()),
    );

    return {
      items,
      summary: {
        count: items.length,
        totalReceived: moneyStr(totalReceived),
        totalPaid: moneyStr(totalPaid),
        netMovement: moneyStr(subMoney(totalReceived, totalPaid)),
      },
    };
  }

  async createEntry(dto: CreateHisabEntryDto, userId: string) {
    if (dto.flowType === 'TRANSFER' as string) {
      throw new BadRequestException('Use /accounts/transfer for internal transfers');
    }

    const amt = toMoney(dto.amount);
    if (amt.lte(0)) {
      throw new BadRequestException('Transaction amount must be greater than zero');
    }

    if (dto.idempotencyKey) {
      const existing = await this.prisma.transaction.findUnique({
        where: { idempotencyKey: dto.idempotencyKey },
      });
      if (existing) return existing;
    }

    // If customer collection/advance, route through unified CustomersService
    if (
      dto.flowType === 'RECEIVED' &&
      dto.customerId &&
      (dto.categoryCode === 'UDHAAR_COLLECTION' || dto.categoryCode === 'ADVANCE_RECEIVED')
    ) {
      const res = await this.customersService.collectPayment(
        dto.customerId,
        {
          amount: moneyStr(amt),
          accountId: dto.accountId,
          isAdvance: dto.categoryCode === 'ADVANCE_RECEIVED',
          paymentDate: dto.txnDate,
          referenceNo: dto.referenceNo,
          notes: dto.notes || dto.description,
          idempotencyKey: dto.idempotencyKey,
        },
        userId,
      );
      return res.transaction;
    }

    const txnDate = dto.txnDate ? new Date(dto.txnDate) : new Date();

    return this.prisma.$transaction(async (tx) => {
      const account = await tx.account.findUnique({ where: { id: dto.accountId } });
      if (!account) throw new NotFoundException('Account not found');

      const category = await tx.transactionCategory.findUnique({
        where: { code: dto.categoryCode },
      });
      if (!category) {
        throw new NotFoundException(`Transaction category "${dto.categoryCode}" not found`);
      }
      if (category.flowType !== dto.flowType) {
        throw new BadRequestException(
          `Category ${category.nameEn} is for ${category.flowType}, not ${dto.flowType}`,
        );
      }

      if (dto.categoryCode === 'SUPPLIER_PAYMENT' && !dto.supplierId) {
        throw new BadRequestException('Supplier must be selected for supplier payments');
      }

      const acctLedger = await tx.ledgerAccount.findFirst({
        where: { referenceType: 'CASH_UPI_BANK', referenceId: account.id },
      });

      const txnNo = await this.sequenceService.nextNumber(tx, 'TXN', txnDate);

      // Build balanced double-entry lines
      const lines =
        dto.flowType === 'RECEIVED'
          ? [
              {
                coaId: account.coaId,
                ledgerAccountId: acctLedger?.id ?? null,
                debitAmount: moneyStr(amt),
                lineDescription: `${category.nameEn} -> ${account.name}`,
              },
              {
                coaId: category.defaultCoaId,
                creditAmount: moneyStr(amt),
                lineDescription: dto.description,
              },
            ]
          : [
              {
                coaId: category.defaultCoaId,
                debitAmount: moneyStr(amt),
                lineDescription: dto.description,
              },
              {
                coaId: account.coaId,
                ledgerAccountId: acctLedger?.id ?? null,
                creditAmount: moneyStr(amt),
                lineDescription: `Paid from ${account.name}`,
              },
            ];

      const je = await this.accountingService.postJournalEntry(tx, {
        entryDate: txnDate,
        sourceType: 'HISAB_ENTRY',
        sourceId: account.id,
        description: `${category.nameEn}: ${dto.description}`,
        createdBy: userId,
        lines,
      });

      const txn = await tx.transaction.create({
        data: {
          transactionNo: txnNo,
          txnDate,
          flowType: dto.flowType,
          subType: category.code,
          amount: moneyStr(amt),
          paymentMethod: account.accountType,
          accountId: account.id,
          categoryId: category.id,
          customerId: dto.customerId ?? null,
          supplierId: dto.supplierId ?? null,
          referenceNo: dto.referenceNo?.trim() || null,
          description: dto.description.trim(),
          notes: dto.notes?.trim() || null,
          status: 'POSTED',
          idempotencyKey: dto.idempotencyKey ?? null,
          journalEntryId: je.id,
          createdBy: userId,
        },
        include: {
          account: { select: { id: true, name: true, accountType: true } },
          category: { select: { id: true, code: true, nameEn: true, nameHi: true } },
        },
      });

      await this.accountingService.applyAccountMovement(tx, {
        accountId: account.id,
        transactionId: txn.id,
        direction: dto.flowType === 'RECEIVED' ? 'IN' : 'OUT',
        amount: amt,
        referenceNo: dto.referenceNo,
        occurredAt: txnDate,
        createdBy: userId,
      });

      // Handle Supplier Payment allocation & supplier ledger
      if (dto.flowType === 'PAID' && dto.supplierId) {
        await tx.$executeRaw`SELECT id FROM suppliers WHERE id = ${dto.supplierId}::uuid FOR UPDATE`;
        const latestSupp = await tx.supplierLedger.findFirst({
          where: { supplierId: dto.supplierId },
          orderBy: [{ entryDate: 'desc' }, { createdAt: 'desc' }],
        });
        const currPayable = latestSupp ? toMoney(latestSupp.runningBalance.toString()) : toMoney('0');
        const nextPayable = subMoney(currPayable, amt);

        const receiptNo = await this.sequenceService.nextNumber(tx, 'RCPT', txnDate);
        const payment = await tx.payment.create({
          data: {
            receiptNo,
            partyType: 'SUPPLIER',
            supplierId: dto.supplierId,
            accountId: account.id,
            paymentMethod: account.accountType,
            amount: moneyStr(amt),
            unallocatedAmount: '0.00',
            paymentDate: txnDate,
            referenceNo: dto.referenceNo?.trim() || null,
            notes: dto.notes?.trim() || null,
            transactionId: txn.id,
            createdBy: userId,
          },
        });

        // Allocate against unpaid purchases FIFO
        let rem = amt;
        const unpaidPurchases = await tx.purchase.findMany({
          where: { supplierId: dto.supplierId, paymentStatus: { in: ['UNPAID', 'PARTIAL'] } },
          orderBy: [{ purchaseDate: 'asc' }, { createdAt: 'asc' }],
        });
        for (const p of unpaidPurchases) {
          if (rem.lte(0)) break;
          const due = toMoney(p.balanceDue.toString());
          if (due.lte(0)) continue;
          const alloc = rem.lte(due) ? rem : due;
          await tx.purchase.update({
            where: { id: p.id },
            data: {
              paidAmount: moneyStr(addMoney(p.paidAmount.toString(), alloc)),
              balanceDue: moneyStr(subMoney(due, alloc)),
              paymentStatus: subMoney(due, alloc).eq(0) ? 'PAID' : 'PARTIAL',
            },
          });
          await tx.paymentAllocation.create({
            data: {
              paymentId: payment.id,
              targetType: 'PURCHASE',
              targetId: p.id,
              allocatedAmount: moneyStr(alloc),
            },
          });
          rem = subMoney(rem, alloc);
        }

        await tx.supplierLedger.create({
          data: {
            supplierId: dto.supplierId,
            entryDate: txnDate,
            entryType: 'PAYMENT',
            referenceType: 'PAYMENT',
            referenceId: payment.id,
            debitAmount: moneyStr(amt),
            creditAmount: '0.00',
            runningBalance: moneyStr(nextPayable),
            notes: `${txnNo}: ${dto.description}`,
            createdBy: userId,
          },
        });
      }

      // If category is an expense category (EXP_*), also mirror into expenses register
      if (dto.flowType === 'PAID' && category.code.startsWith('EXP_')) {
        const expenseNo = await this.sequenceService.nextNumber(tx, 'EXP', txnDate);
        await tx.expense.create({
          data: {
            expenseNo,
            expenseDate: txnDate,
            categoryId: category.id,
            amount: moneyStr(amt),
            accountId: account.id,
            paymentMethod: account.accountType,
            description: dto.description.trim(),
            approvalStatus: 'APPROVED',
            approvedBy: userId,
            transactionId: txn.id,
            createdBy: userId,
          },
        });
      }

      await this.auditService.log(
        {
          userId,
          action: 'HISAB_ENTRY_CREATED',
          entityType: 'transactions',
          entityId: txn.id,
          newValues: {
            transactionNo: txnNo,
            flowType: dto.flowType,
            subType: category.code,
            amount: moneyStr(amt),
          },
        },
        tx,
      );

      return txn;
    });
  }

  async updateMeta(id: string, dto: UpdateHisabMetaDto, userId: string) {
    const existing = await this.prisma.transaction.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Transaction not found');

    const updated = await this.prisma.transaction.update({
      where: { id },
      data: {
        description: dto.description?.trim(),
        notes: dto.notes !== undefined ? dto.notes.trim() || null : undefined,
        referenceNo: dto.referenceNo !== undefined ? dto.referenceNo.trim() || null : undefined,
      },
    });

    await this.auditService.log({
      userId,
      action: 'HISAB_META_UPDATED',
      entityType: 'transactions',
      entityId: id,
      oldValues: { description: existing.description, notes: existing.notes, referenceNo: existing.referenceNo },
      newValues: dto,
    });

    return updated;
  }

  async reverseEntry(id: string, reason: string, userId: string) {
    return this.prisma.$transaction(async (tx) => {
      const txn = await tx.transaction.findUnique({ where: { id } });
      if (!txn) throw new NotFoundException('Transaction not found');
      if (txn.status === 'REVERSED') {
        throw new BadRequestException('Transaction is already reversed');
      }
      if (txn.flowType === 'TRANSFER') {
        throw new BadRequestException('Internal transfer reversals must be created as a reverse transfer');
      }

      await tx.transaction.update({
        where: { id: txn.id },
        data: { status: 'REVERSED', reversedBy: userId },
      });

      if (txn.journalEntryId) {
        await this.accountingService.reverseJournalEntry(
          tx,
          txn.journalEntryId,
          userId,
          reason,
        );
      }

      // Reverse account balance movement
      await this.accountingService.applyAccountMovement(tx, {
        accountId: txn.accountId,
        transactionId: txn.id,
        direction: txn.flowType === 'RECEIVED' ? 'OUT' : 'IN',
        amount: txn.amount.toString(),
        referenceNo: `REV-${txn.transactionNo}`,
        createdBy: userId,
        allowNegative: true,
      });

      // If customer payment, add reversing debit to customer ledger
      if (txn.customerId && txn.flowType === 'RECEIVED') {
        await this.customersService.appendCustomerLedger(tx, {
          customerId: txn.customerId,
          entryDate: new Date(),
          entryType: 'REVERSAL',
          referenceType: 'TRANSACTION',
          referenceId: txn.id,
          debitAmount: txn.amount.toString(),
          notes: `Reversal of ${txn.transactionNo}: ${reason}`,
          createdBy: userId,
        });
      }

      await this.auditService.log(
        {
          userId,
          action: 'HISAB_ENTRY_REVERSED',
          entityType: 'transactions',
          entityId: txn.id,
          newValues: { transactionNo: txn.transactionNo, reason },
        },
        tx,
      );

      return tx.transaction.findUniqueOrThrow({ where: { id: txn.id } });
    });
  }

  async getById(id: string) {
    const txn = await this.prisma.transaction.findUnique({
      where: { id },
      include: {
        account: true,
        targetAccount: true,
        category: true,
        customer: true,
        supplier: true,
        creator: { select: { id: true, fullName: true, username: true } },
        journalEntry: { include: { lines: { include: { coa: true } } } },
      },
    });
    if (!txn) throw new NotFoundException('Transaction not found');
    return txn;
  }
}
