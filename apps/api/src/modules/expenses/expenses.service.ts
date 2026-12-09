import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Prisma } from '@prisma/client';
import { createHash, randomUUID } from 'node:crypto';
import * as fs from 'node:fs/promises';
import * as path from 'node:path';
import { moneyStr, sumMoney, toMoney } from '@msfm/shared';
import { PrismaService } from '../../prisma/prisma.service';
import { AccountingService } from '../accounting/accounting.service';
import { SequenceService } from '../../common/sequence/sequence.service';
import { AuditService } from '../../common/audit/audit.service';
import { AuthUser } from '../../common/decorators/current-user.decorator';
import { CreateExpenseDto } from './dto/expenses.dto';

@Injectable()
export class ExpensesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly accountingService: AccountingService,
    private readonly sequenceService: SequenceService,
    private readonly auditService: AuditService,
    private readonly configService: ConfigService,
  ) {}

  async listExpenses(filters: {
    from?: string;
    to?: string;
    categoryId?: string;
    approvalStatus?: string;
  }) {
    const where: Prisma.ExpenseWhereInput = {};
    if (filters.from || filters.to) {
      where.expenseDate = {};
      if (filters.from) where.expenseDate.gte = new Date(filters.from);
      if (filters.to) where.expenseDate.lte = new Date(filters.to);
    }
    if (filters.categoryId) where.categoryId = filters.categoryId;
    if (filters.approvalStatus) {
      where.approvalStatus = filters.approvalStatus as Prisma.EnumApprovalStatusFilter;
    }

    const items = await this.prisma.expense.findMany({
      where,
      orderBy: [{ expenseDate: 'desc' }, { createdAt: 'desc' }],
      take: 200,
      include: {
        category: true,
        account: { select: { id: true, name: true, accountType: true } },
        creator: { select: { id: true, fullName: true, username: true } },
        approver: { select: { id: true, fullName: true } },
        receiptAttachment: { select: { id: true, originalFilename: true, mimeType: true } },
      },
    });

    const approved = items.filter((e) => e.approvalStatus === 'APPROVED');
    const byCategoryMap = new Map<string, { code: string; nameEn: string; nameHi: string; total: string }>();
    for (const exp of approved) {
      const prev = byCategoryMap.get(exp.category.code);
      const nextSum = prev
        ? sumMoney([prev.total, exp.amount.toString()])
        : toMoney(exp.amount.toString());
      byCategoryMap.set(exp.category.code, {
        code: exp.category.code,
        nameEn: exp.category.nameEn,
        nameHi: exp.category.nameHi,
        total: moneyStr(nextSum),
      });
    }

    return {
      items,
      totalApproved: moneyStr(sumMoney(approved.map((e) => e.amount.toString()))),
      categoryBreakdown: Array.from(byCategoryMap.values()),
    };
  }

  private async postApprovedExpenseTx(
    tx: Prisma.TransactionClient,
    expenseId: string,
    approverId: string,
  ) {
    const exp = await tx.expense.findUniqueOrThrow({
      where: { id: expenseId },
      include: { category: true, account: true },
    });

    const amt = toMoney(exp.amount.toString());
    const txnNo = await this.sequenceService.nextNumber(tx, 'TXN', exp.expenseDate);

    const je = await this.accountingService.postJournalEntry(tx, {
      entryDate: exp.expenseDate,
      sourceType: 'EXPENSE',
      sourceId: exp.id,
      description: `${exp.category.nameEn}: ${exp.description}`,
      createdBy: approverId,
      lines: [
        {
          coaId: exp.category.defaultCoaId,
          debitAmount: moneyStr(amt),
          lineDescription: exp.description,
        },
        {
          coaId: exp.account.coaId,
          creditAmount: moneyStr(amt),
          lineDescription: `Paid from ${exp.account.name}`,
        },
      ],
    });

    const txn = await tx.transaction.create({
      data: {
        transactionNo: txnNo,
        txnDate: exp.expenseDate,
        flowType: 'PAID',
        subType: exp.category.code,
        amount: moneyStr(amt),
        paymentMethod: exp.account.accountType,
        accountId: exp.accountId,
        categoryId: exp.categoryId,
        description: `${exp.expenseNo}: ${exp.description}`,
        status: 'POSTED',
        journalEntryId: je.id,
        createdBy: exp.createdBy,
        approvedBy: approverId,
      },
    });

    await this.accountingService.applyAccountMovement(tx, {
      accountId: exp.accountId,
      transactionId: txn.id,
      direction: 'OUT',
      amount: amt,
      occurredAt: exp.expenseDate,
      createdBy: approverId,
    });

    return tx.expense.update({
      where: { id: exp.id },
      data: {
        approvalStatus: 'APPROVED',
        approvedBy: approverId,
        transactionId: txn.id,
      },
      include: { category: true, account: true },
    });
  }

  async createExpense(dto: CreateExpenseDto, user: AuthUser) {
    const amt = toMoney(dto.amount);
    if (amt.lte(0)) throw new BadRequestException('Expense amount must be positive');

    const expenseDate = dto.expenseDate ? new Date(dto.expenseDate) : new Date();

    return this.prisma.$transaction(async (tx) => {
      const category = await tx.transactionCategory.findUnique({
        where: { code: dto.categoryCode },
      });
      if (!category || category.flowType !== 'PAID') {
        throw new BadRequestException(`Invalid expense category "${dto.categoryCode}"`);
      }

      const account = await tx.account.findUnique({ where: { id: dto.accountId } });
      if (!account) throw new NotFoundException('Account not found');

      const shop = await tx.shopSetting.findFirst();
      const threshold = toMoney(shop?.staffApprovalThreshold?.toString() ?? '0');
      const isOwner = user.roles.includes('OWNER');
      const needsApproval = !isOwner && threshold.gt(0) && amt.gt(threshold);

      const expenseNo = await this.sequenceService.nextNumber(tx, 'EXP', expenseDate);

      const expense = await tx.expense.create({
        data: {
          expenseNo,
          expenseDate,
          categoryId: category.id,
          amount: moneyStr(amt),
          accountId: account.id,
          paymentMethod: account.accountType,
          vendorName: dto.vendorName?.trim() || null,
          description: dto.description.trim(),
          approvalStatus: needsApproval ? 'PENDING' : 'APPROVED',
          approvedBy: needsApproval ? null : user.id,
          createdBy: user.id,
        },
      });

      if (!needsApproval) {
        const posted = await this.postApprovedExpenseTx(tx, expense.id, user.id);
        await this.auditService.log(
          {
            userId: user.id,
            action: 'EXPENSE_CREATED_POSTED',
            entityType: 'expenses',
            entityId: expense.id,
            newValues: { expenseNo, amount: moneyStr(amt), category: category.code },
          },
          tx,
        );
        return posted;
      }

      await this.auditService.log(
        {
          userId: user.id,
          action: 'EXPENSE_PENDING_APPROVAL',
          entityType: 'expenses',
          entityId: expense.id,
          newValues: { expenseNo, amount: moneyStr(amt), threshold: moneyStr(threshold) },
        },
        tx,
      );

      return tx.expense.findUniqueOrThrow({
        where: { id: expense.id },
        include: { category: true, account: true },
      });
    });
  }

  async approveOrReject(
    expenseId: string,
    decision: 'APPROVED' | 'REJECTED',
    ownerId: string,
  ) {
    return this.prisma.$transaction(async (tx) => {
      const exp = await tx.expense.findUnique({ where: { id: expenseId } });
      if (!exp) throw new NotFoundException('Expense not found');
      if (exp.approvalStatus !== 'PENDING') {
        throw new BadRequestException(`Expense is already ${exp.approvalStatus}`);
      }

      if (decision === 'REJECTED') {
        const rejected = await tx.expense.update({
          where: { id: expenseId },
          data: { approvalStatus: 'REJECTED', approvedBy: ownerId },
        });
        await this.auditService.log(
          {
            userId: ownerId,
            action: 'EXPENSE_REJECTED',
            entityType: 'expenses',
            entityId: expenseId,
          },
          tx,
        );
        return rejected;
      }

      const approved = await this.postApprovedExpenseTx(tx, expenseId, ownerId);
      await this.auditService.log(
        {
          userId: ownerId,
          action: 'EXPENSE_APPROVED',
          entityType: 'expenses',
          entityId: expenseId,
        },
        tx,
      );
      return approved;
    });
  }

  async attachReceipt(
    expenseId: string,
    file: { originalname: string; mimetype: string; size: number; buffer: Buffer },
    userId: string,
  ) {
    const exp = await this.prisma.expense.findUnique({ where: { id: expenseId } });
    if (!exp) throw new NotFoundException('Expense not found');

    const allowed = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'];
    if (!allowed.includes(file.mimetype)) {
      throw new BadRequestException('Only JPG, PNG, WEBP, or PDF receipts are allowed');
    }

    const uploadDir = path.resolve(
      this.configService.get<string>('UPLOAD_DIR', './storage/uploads'),
    );
    await fs.mkdir(uploadDir, { recursive: true });

    const ext = path.extname(file.originalname) || '.bin';
    const storedFilename = `${randomUUID()}${ext}`;
    const storagePath = path.join(uploadDir, storedFilename);
    const sha256Hash = createHash('sha256').update(file.buffer).digest('hex');

    await fs.writeFile(storagePath, file.buffer);

    const attachment = await this.prisma.attachment.create({
      data: {
        entityType: 'expenses',
        entityId: expenseId,
        originalFilename: file.originalname,
        storedFilename,
        mimeType: file.mimetype,
        fileSize: file.size,
        sha256Hash,
        storagePath,
        uploadedBy: userId,
      },
    });

    await this.prisma.expense.update({
      where: { id: expenseId },
      data: { receiptAttachmentId: attachment.id },
    });

    return attachment;
  }
}
