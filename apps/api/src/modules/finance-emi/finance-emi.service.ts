import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import Decimal from 'decimal.js';
import {
  addMoney,
  calculateEmiSchedule,
  moneyStr,
  subMoney,
  toMoney,
} from '@msfm/shared';
import { PrismaService } from '../../prisma/prisma.service';
import { AccountingService, JournalLineInput } from '../accounting/accounting.service';
import { SequenceService } from '../../common/sequence/sequence.service';
import { AuditService } from '../../common/audit/audit.service';
import {
  CollectEmiInstallmentDto,
  CreateFinanceCompanyDto,
  PreviewEmiDto,
  SettleFinanceSaleDto,
  UpdateFinanceCompanyDto,
} from './dto/finance-emi.dto';

@Injectable()
export class FinanceEmiService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly accountingService: AccountingService,
    private readonly sequenceService: SequenceService,
    private readonly auditService: AuditService,
  ) {}

  async listFinanceCompanies() {
    return this.prisma.financeCompany.findMany({
      where: { isActive: true },
      orderBy: { name: 'asc' },
    });
  }

  async createFinanceCompany(dto: CreateFinanceCompanyDto, userId: string) {
    const existing = await this.prisma.financeCompany.findUnique({
      where: { name: dto.name.trim() },
    });
    if (existing) {
      throw new ConflictException(`Finance company "${dto.name}" already exists`);
    }

    const company = await this.prisma.financeCompany.create({
      data: {
        name: dto.name.trim(),
        contactPerson: dto.contactPerson?.trim() || null,
        phone: dto.phone?.trim() || null,
        email: dto.email?.trim() || null,
        bankAccountDetails: dto.bankAccountDetails?.trim() || null,
        commissionType: dto.commissionType,
        commissionValue: moneyStr(dto.commissionValue),
        settlementDays: dto.settlementDays,
        notes: dto.notes?.trim() || null,
      },
    });

    await this.auditService.log({
      userId,
      action: 'FINANCE_COMPANY_CREATED',
      entityType: 'finance_companies',
      entityId: company.id,
      newValues: { name: company.name },
    });

    return company;
  }

  async updateFinanceCompany(
    id: string,
    dto: UpdateFinanceCompanyDto,
    userId: string,
  ) {
    const existing = await this.prisma.financeCompany.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Finance company not found');

    const updated = await this.prisma.financeCompany.update({
      where: { id },
      data: {
        contactPerson: dto.contactPerson,
        phone: dto.phone,
        commissionType: dto.commissionType,
        commissionValue:
          dto.commissionValue !== undefined ? moneyStr(dto.commissionValue) : undefined,
        settlementDays: dto.settlementDays,
        isActive: dto.isActive,
      },
    });
    await this.auditService.log({
      userId,
      action: 'FINANCE_COMPANY_UPDATED',
      entityType: 'finance_companies',
      entityId: id,
      newValues: dto,
    });
    return updated;
  }

  previewEmi(dto: PreviewEmiDto) {
    return calculateEmiSchedule({
      principal: dto.principal,
      annualInterestRate: dto.annualInterestRate,
      tenureMonths: dto.tenureMonths,
      processingFee: dto.processingFee ?? '0',
      method: dto.method,
      firstDueDate: dto.firstDueDate,
    });
  }

  async listFinanceSales() {
    return this.prisma.financeSale.findMany({
      orderBy: { createdAt: 'desc' },
      include: {
        customer: { select: { id: true, name: true, mobile: true, customerCode: true } },
        financeCompany: true,
        sale: { select: { id: true, invoiceNo: true, saleDate: true, items: true } },
        emiPlans: {
          include: {
            installments: { orderBy: { installmentNo: 'asc' } },
          },
        },
        settlements: true,
      },
    });
  }

  async listEmiPlans(status?: 'ACTIVE' | 'COMPLETED' | 'DEFAULTED') {
    const plans = await this.prisma.emiPlan.findMany({
      where: status ? { status } : undefined,
      orderBy: { createdAt: 'desc' },
      include: {
        customer: { select: { id: true, name: true, mobile: true, customerCode: true } },
        financeSale: {
          include: {
            financeCompany: true,
            sale: { select: { invoiceNo: true, saleDate: true, items: true } },
          },
        },
        installments: { orderBy: { installmentNo: 'asc' } },
        collections: { orderBy: { createdAt: 'desc' } },
      },
    });

    const today = new Date();
    return plans.map((p) => {
      const overdueCount = p.installments.filter(
        (i) => i.status !== 'PAID' && i.dueDate < today,
      ).length;
      const totalPaid = p.installments.reduce(
        (acc, i) => addMoney(acc, i.amountPaid.toString()),
        new Decimal(0),
      );
      const totalRemaining = subMoney(p.totalPayable.toString(), totalPaid);
      return {
        ...p,
        overdueCount,
        totalPaid: moneyStr(totalPaid),
        totalRemaining: moneyStr(totalRemaining.lt(0) ? 0 : totalRemaining),
      };
    });
  }

  async getOverdueInstallments() {
    const today = new Date();
    return this.prisma.emiInstallment.findMany({
      where: {
        status: { in: ['PENDING', 'PARTIAL', 'OVERDUE'] },
        dueDate: { lt: today },
      },
      orderBy: { dueDate: 'asc' },
      include: {
        emiPlan: {
          include: {
            customer: { select: { id: true, name: true, mobile: true } },
            financeSale: { include: { sale: { select: { invoiceNo: true } } } },
          },
        },
      },
    });
  }

  async collectInstallment(
    installmentId: string,
    dto: CollectEmiInstallmentDto,
    userId: string,
  ) {
    const collectedAmt = toMoney(dto.amount);
    const lateFeeAdded = toMoney(dto.lateFee ?? '0');
    if (collectedAmt.lte(0)) {
      throw new BadRequestException('Collected amount must be positive');
    }

    if (dto.idempotencyKey) {
      const existing = await this.prisma.transaction.findUnique({
        where: { idempotencyKey: dto.idempotencyKey },
      });
      if (existing) return existing;
    }

    const collectionDate = dto.collectionDate ? new Date(dto.collectionDate) : new Date();

    return this.prisma.$transaction(async (tx) => {
      const locked = await tx.$queryRaw<
        Array<{
          id: string;
          emi_plan_id: string;
          installment_no: number;
          principal_component: string;
          interest_component: string;
          amount_due: string;
          amount_paid: string;
          late_fee: string;
          status: string;
        }>
      >`
        SELECT id, emi_plan_id, installment_no, principal_component::text, interest_component::text,
               amount_due::text, amount_paid::text, late_fee::text, status::text
        FROM emi_installments
        WHERE id = ${installmentId}::uuid
        FOR UPDATE
      `;
      const inst = locked[0];
      if (!inst) throw new NotFoundException('EMI installment not found');
      if (inst.status === 'PAID') {
        throw new BadRequestException(`Installment #${inst.installment_no} is already fully paid`);
      }

      const plan = await tx.emiPlan.findUniqueOrThrow({
        where: { id: inst.emi_plan_id },
        include: { customer: true, financeSale: true },
      });

      const account = await tx.account.findUnique({ where: { id: dto.accountId } });
      if (!account) throw new NotFoundException('Account not found');

      const totalDueWithFee = addMoney(inst.amount_due, addMoney(inst.late_fee, lateFeeAdded));
      const remainingDue = subMoney(totalDueWithFee, inst.amount_paid);

      if (collectedAmt.gt(remainingDue)) {
        throw new BadRequestException(
          `Collected amount ₹${moneyStr(collectedAmt)} exceeds remaining installment due ₹${moneyStr(remainingDue)}`,
        );
      }

      const newPaid = addMoney(inst.amount_paid, collectedAmt);
      const newStatus = newPaid.gte(totalDueWithFee) ? 'PAID' : 'PARTIAL';

      await tx.emiInstallment.update({
        where: { id: inst.id },
        data: {
          amountPaid: moneyStr(newPaid),
          lateFee: moneyStr(addMoney(inst.late_fee, lateFeeAdded)),
          status: newStatus,
          paidAt: newStatus === 'PAID' ? new Date() : null,
        },
      });

      // Split collected amount into principal reduction vs interest/fee income
      const shopEmiCoa = await this.accountingService.getCoaByCode(tx, '1120');
      const interestCoa = await this.accountingService.getCoaByCode(tx, '4030');

      const dueTotal = toMoney(inst.amount_due);
      const principalRatio = dueTotal.gt(0)
        ? new Decimal(inst.principal_component).dividedBy(dueTotal)
        : new Decimal(1);

      const nonFeeAmt = subMoney(collectedAmt, lateFeeAdded).gte(0)
        ? subMoney(collectedAmt, lateFeeAdded)
        : collectedAmt;

      let principalPortion = nonFeeAmt.times(principalRatio).toDecimalPlaces(2);
      if (principalPortion.gt(collectedAmt)) principalPortion = collectedAmt;
      const interestAndFeePortion = subMoney(collectedAmt, principalPortion);

      const jeLines: JournalLineInput[] = [
        {
          coaId: account.coaId,
          debitAmount: moneyStr(collectedAmt),
          lineDescription: `EMI #${inst.installment_no} received in ${account.name}`,
        },
      ];
      if (principalPortion.gt(0)) {
        jeLines.push({
          coaId: shopEmiCoa.id,
          creditAmount: moneyStr(principalPortion),
          lineDescription: `EMI principal recovery - ${plan.customer.name}`,
        });
      }
      if (interestAndFeePortion.gt(0)) {
        jeLines.push({
          coaId: interestCoa.id,
          creditAmount: moneyStr(interestAndFeePortion),
          lineDescription: `EMI interest / late fee income - ${plan.customer.name}`,
        });
      }

      const txnNo = await this.sequenceService.nextNumber(tx, 'TXN', collectionDate);
      const receiptNo = await this.sequenceService.nextNumber(tx, 'RCPT', collectionDate);
      const cat = await tx.transactionCategory.findUnique({ where: { code: 'EMI_COLLECTION' } });

      const je = await this.accountingService.postJournalEntry(tx, {
        entryDate: collectionDate,
        sourceType: 'EMI_COLLECTION',
        sourceId: inst.id,
        description: `EMI #${inst.installment_no} collection (${receiptNo}) - ${plan.customer.name}`,
        createdBy: userId,
        lines: jeLines,
      });

      const txn = await tx.transaction.create({
        data: {
          transactionNo: txnNo,
          txnDate: collectionDate,
          flowType: 'RECEIVED',
          subType: 'EMI_COLLECTION',
          amount: moneyStr(collectedAmt),
          paymentMethod: account.accountType,
          accountId: account.id,
          categoryId: cat?.id ?? null,
          customerId: plan.customerId,
          referenceNo: dto.referenceNo?.trim() || null,
          description: `EMI #${inst.installment_no} (${receiptNo}) - ${plan.customer.name}`,
          notes: dto.notes?.trim() || null,
          status: 'POSTED',
          idempotencyKey: dto.idempotencyKey ?? null,
          journalEntryId: je.id,
          createdBy: userId,
        },
      });

      await this.accountingService.applyAccountMovement(tx, {
        accountId: account.id,
        transactionId: txn.id,
        direction: 'IN',
        amount: collectedAmt,
        referenceNo: dto.referenceNo,
        occurredAt: collectionDate,
        createdBy: userId,
      });

      const payment = await tx.payment.create({
        data: {
          receiptNo,
          partyType: 'CUSTOMER',
          customerId: plan.customerId,
          accountId: account.id,
          paymentMethod: account.accountType,
          amount: moneyStr(collectedAmt),
          paymentDate: collectionDate,
          referenceNo: dto.referenceNo?.trim() || null,
          transactionId: txn.id,
          createdBy: userId,
        },
      });

      await tx.paymentAllocation.create({
        data: {
          paymentId: payment.id,
          targetType: 'EMI_INSTALLMENT',
          targetId: inst.id,
          allocatedAmount: moneyStr(collectedAmt),
        },
      });

      const collection = await tx.emiCollection.create({
        data: {
          emiInstallmentId: inst.id,
          emiPlanId: plan.id,
          paymentId: payment.id,
          transactionId: txn.id,
          collectedAmount: moneyStr(collectedAmt),
          collectionDate,
          paymentMethod: account.accountType,
          accountId: account.id,
          receiptNo,
          notes: dto.notes?.trim() || null,
          collectedBy: userId,
        },
      });

      // Check if all installments in plan are now PAID
      const unpaidCount = await tx.emiInstallment.count({
        where: { emiPlanId: plan.id, status: { not: 'PAID' } },
      });
      if (unpaidCount === 0) {
        await tx.emiPlan.update({
          where: { id: plan.id },
          data: { status: 'COMPLETED' },
        });
      }

      await this.auditService.log(
        {
          userId,
          action: 'EMI_INSTALLMENT_COLLECTED',
          entityType: 'emi_collections',
          entityId: collection.id,
          newValues: {
            receiptNo,
            installmentNo: inst.installment_no,
            collectedAmount: moneyStr(collectedAmt),
            installmentStatus: newStatus,
          },
        },
        tx,
      );

      return {
        collection,
        installmentStatus: newStatus,
        planCompleted: unpaidCount === 0,
      };
    });
  }

  async settleFinanceSale(dto: SettleFinanceSaleDto, userId: string) {
    const grossPrincipal = toMoney(dto.grossPrincipal);
    const deductedCharges = toMoney(dto.deductedCharges ?? '0');
    const commissionAdded = toMoney(dto.commissionAdded ?? '0');
    const netReceived = addMoney(subMoney(grossPrincipal, deductedCharges), commissionAdded);

    if (grossPrincipal.lte(0) || netReceived.lte(0)) {
      throw new BadRequestException('Gross principal and net received must be positive');
    }

    const settlementDate = dto.settlementDate ? new Date(dto.settlementDate) : new Date();

    return this.prisma.$transaction(async (tx) => {
      const fs = await tx.financeSale.findUnique({
        where: { id: dto.financeSaleId },
        include: { financeCompany: true, sale: true },
      });
      if (!fs) throw new NotFoundException('Finance sale not found');
      if (fs.fundingMode !== 'THIRD_PARTY_FINANCE' || !fs.financeCompanyId) {
        throw new BadRequestException('Only third-party finance sales require company settlement');
      }

      const remaining = subMoney(fs.financePrincipal.toString(), fs.settledAmount.toString());
      if (grossPrincipal.gt(remaining)) {
        throw new BadRequestException(
          `Gross settlement ₹${moneyStr(grossPrincipal)} exceeds pending finance receivable ₹${moneyStr(remaining)}`,
        );
      }

      const account = await tx.account.findUnique({ where: { id: dto.accountId } });
      if (!account) throw new NotFoundException('Settlement bank/account not found');

      const finRecvCoa = await this.accountingService.getCoaByCode(tx, '1110');
      const feeCoa = await this.accountingService.getCoaByCode(tx, '5200');
      const commIncomeCoa = await this.accountingService.getCoaByCode(tx, '4030');

      const jeLines: JournalLineInput[] = [
        {
          coaId: account.coaId,
          debitAmount: moneyStr(netReceived),
          lineDescription: `Settlement received from ${fs.financeCompany?.name} for ${fs.sale.invoiceNo}`,
        },
      ];
      if (deductedCharges.gt(0)) {
        jeLines.push({
          coaId: feeCoa.id,
          debitAmount: moneyStr(deductedCharges),
          lineDescription: `Finance processing/deduction charges`,
        });
      }
      jeLines.push({
        coaId: finRecvCoa.id,
        creditAmount: moneyStr(grossPrincipal),
        lineDescription: `Clear finance receivable (${fs.sale.invoiceNo})`,
      });
      if (commissionAdded.gt(0)) {
        jeLines.push({
          coaId: commIncomeCoa.id,
          creditAmount: moneyStr(commissionAdded),
          lineDescription: `Finance company commission income`,
        });
      }

      const txnNo = await this.sequenceService.nextNumber(tx, 'TXN', settlementDate);
      const cat = await tx.transactionCategory.findUnique({ where: { code: 'OTHER_INCOME' } });

      const je = await this.accountingService.postJournalEntry(tx, {
        entryDate: settlementDate,
        sourceType: 'FINANCE_SETTLEMENT',
        sourceId: fs.id,
        description: `Finance Settlement: ${fs.financeCompany?.name} (${fs.sale.invoiceNo})`,
        createdBy: userId,
        lines: jeLines,
      });

      const txn = await tx.transaction.create({
        data: {
          transactionNo: txnNo,
          txnDate: settlementDate,
          flowType: 'RECEIVED',
          subType: 'FINANCE_SETTLEMENT',
          amount: moneyStr(netReceived),
          paymentMethod: account.accountType,
          accountId: account.id,
          categoryId: cat?.id ?? null,
          referenceNo: dto.referenceNo?.trim() || null,
          description: `Finance settlement from ${fs.financeCompany?.name} (${fs.sale.invoiceNo})`,
          status: 'POSTED',
          journalEntryId: je.id,
          createdBy: userId,
        },
      });

      await this.accountingService.applyAccountMovement(tx, {
        accountId: account.id,
        transactionId: txn.id,
        direction: 'IN',
        amount: netReceived,
        referenceNo: dto.referenceNo,
        occurredAt: settlementDate,
        createdBy: userId,
      });

      const settlement = await tx.financeSettlement.create({
        data: {
          financeCompanyId: fs.financeCompanyId,
          financeSaleId: fs.id,
          settlementDate,
          grossPrincipal: moneyStr(grossPrincipal),
          deductedCharges: moneyStr(deductedCharges),
          commissionAdded: moneyStr(commissionAdded),
          netReceived: moneyStr(netReceived),
          accountId: account.id,
          referenceNo: dto.referenceNo?.trim() || null,
          transactionId: txn.id,
          createdBy: userId,
        },
      });

      const newSettled = addMoney(fs.settledAmount.toString(), grossPrincipal);
      const status = newSettled.gte(fs.financePrincipal.toString()) ? 'SETTLED' : 'PARTIAL';

      await tx.financeSale.update({
        where: { id: fs.id },
        data: {
          settledAmount: moneyStr(newSettled),
          settlementStatus: status,
        },
      });

      await this.auditService.log(
        {
          userId,
          action: 'FINANCE_SETTLEMENT_RECORDED',
          entityType: 'finance_settlements',
          entityId: settlement.id,
          newValues: {
            invoiceNo: fs.sale.invoiceNo,
            netReceived: moneyStr(netReceived),
            status,
          },
        },
        tx,
      );

      return settlement;
    });
  }
}
