import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import Decimal from 'decimal.js';
import { addMoney, moneyStr, subMoney, sumMoney, toMoney } from '@msfm/shared';
import { PrismaService } from '../../prisma/prisma.service';
import { AccountingService, JournalLineInput } from '../accounting/accounting.service';
import { SequenceService } from '../../common/sequence/sequence.service';
import { AuditService } from '../../common/audit/audit.service';
import {
  CollectCustomerPaymentDto,
  CreateCustomerDto,
  RecordUdhaarCreditDto,
  UpdateCustomerDto,
} from './dto/customers.dto';

@Injectable()
export class CustomersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly accountingService: AccountingService,
    private readonly sequenceService: SequenceService,
    private readonly auditService: AuditService,
  ) {}

  async getCurrentBalance(
    tx: Prisma.TransactionClient,
    customerId: string,
  ): Promise<Decimal> {
    const latest = await tx.customerLedger.findFirst({
      where: { customerId },
      orderBy: [{ entryDate: 'desc' }, { createdAt: 'desc' }],
    });
    return latest ? toMoney(latest.runningBalance.toString()) : new Decimal(0);
  }

  async appendCustomerLedger(
    tx: Prisma.TransactionClient,
    params: {
      customerId: string;
      entryDate: Date;
      entryType: 'SALE_CREDIT' | 'PAYMENT' | 'ADVANCE' | 'REFUND' | 'ADJUSTMENT' | 'REVERSAL';
      referenceType: string;
      referenceId: string;
      debitAmount?: Decimal.Value;
      creditAmount?: Decimal.Value;
      dueDate?: Date | null;
      notes?: string | null;
      createdBy: string;
    },
  ) {
    // Lock customer row to serialize concurrent ledger balance updates
    await tx.$executeRaw`SELECT id FROM customers WHERE id = ${params.customerId}::uuid FOR UPDATE`;

    const current = await this.getCurrentBalance(tx, params.customerId);
    const dr = toMoney(params.debitAmount ?? 0);
    const cr = toMoney(params.creditAmount ?? 0);
    const nextBalance = subMoney(addMoney(current, dr), cr);

    return tx.customerLedger.create({
      data: {
        customerId: params.customerId,
        entryDate: params.entryDate,
        entryType: params.entryType,
        referenceType: params.referenceType,
        referenceId: params.referenceId,
        debitAmount: moneyStr(dr),
        creditAmount: moneyStr(cr),
        runningBalance: moneyStr(nextBalance),
        dueDate: params.dueDate ?? null,
        notes: params.notes ?? null,
        createdBy: params.createdBy,
      },
    });
  }

  async listCustomers(search?: string, onlyWithDue = false) {
    const where: Prisma.CustomerWhereInput = { isActive: true };
    if (search?.trim()) {
      const q = search.trim();
      where.OR = [
        { name: { contains: q, mode: 'insensitive' } },
        { mobile: { contains: q } },
        { customerCode: { contains: q, mode: 'insensitive' } },
      ];
    }

    const customers = await this.prisma.customer.findMany({
      where,
      orderBy: { createdAt: 'desc' },
    });

    const latestBalances = await this.prisma.$queryRaw<
      Array<{ customer_id: string; running_balance: string }>
    >`
      SELECT DISTINCT ON (customer_id) customer_id, running_balance::text
      FROM customer_ledger
      ORDER BY customer_id, entry_date DESC, created_at DESC
    `;

    const balMap = new Map(
      latestBalances.map((b) => [b.customer_id, moneyStr(b.running_balance)]),
    );

    const enriched = customers.map((c) => ({
      ...c,
      outstandingBalance: balMap.get(c.id) ?? '0.00',
    }));

    if (onlyWithDue) {
      return enriched.filter((c) => toMoney(c.outstandingBalance).gt(0));
    }
    return enriched;
  }

  async createCustomer(dto: CreateCustomerDto, userId: string) {
    const mobile = dto.mobile.trim();
    const existing = await this.prisma.customer.findUnique({ where: { mobile } });
    if (existing) {
      throw new ConflictException(`Customer with mobile ${mobile} already exists`);
    }

    return this.prisma.$transaction(async (tx) => {
      const customerCode = await this.sequenceService.nextNumber(tx, 'CUST');
      const customer = await tx.customer.create({
        data: {
          customerCode,
          name: dto.name.trim(),
          mobile,
          altMobile: dto.altMobile?.trim() || null,
          address: dto.address?.trim() || null,
          creditLimit: moneyStr(dto.creditLimit ?? '0'),
          notes: dto.notes?.trim() || null,
          createdBy: userId,
        },
      });

      const arCoa = await this.accountingService.getCoaByCode(tx, '1100');
      await tx.ledgerAccount.create({
        data: {
          coaId: arCoa.id,
          name: `${customer.name} (${customer.customerCode})`,
          referenceType: 'CUSTOMER',
          referenceId: customer.id,
        },
      });

      await this.auditService.log(
        {
          userId,
          action: 'CUSTOMER_CREATED',
          entityType: 'customers',
          entityId: customer.id,
          newValues: { customerCode, name: customer.name, mobile },
        },
        tx,
      );

      return { ...customer, outstandingBalance: '0.00' };
    });
  }

  async updateCustomer(id: string, dto: UpdateCustomerDto, userId: string) {
    const existing = await this.prisma.customer.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Customer not found');

    const updated = await this.prisma.customer.update({
      where: { id },
      data: {
        name: dto.name?.trim(),
        altMobile: dto.altMobile !== undefined ? dto.altMobile.trim() || null : undefined,
        address: dto.address !== undefined ? dto.address.trim() || null : undefined,
        creditLimit: dto.creditLimit !== undefined ? moneyStr(dto.creditLimit) : undefined,
        notes: dto.notes !== undefined ? dto.notes.trim() || null : undefined,
        isActive: dto.isActive,
      },
    });

    await this.auditService.log({
      userId,
      action: 'CUSTOMER_UPDATED',
      entityType: 'customers',
      entityId: id,
      oldValues: { name: existing.name, isActive: existing.isActive },
      newValues: dto,
    });

    return updated;
  }

  async getCustomerDetails(id: string) {
    const customer = await this.prisma.customer.findUnique({ where: { id } });
    if (!customer) throw new NotFoundException('Customer not found');

    const [ledger, sales, payments, emiPlans] = await Promise.all([
      this.prisma.customerLedger.findMany({
        where: { customerId: id },
        orderBy: [{ entryDate: 'asc' }, { createdAt: 'asc' }],
      }),
      this.prisma.sale.findMany({
        where: { customerId: id },
        orderBy: { saleDate: 'desc' },
        include: { items: true },
      }),
      this.prisma.payment.findMany({
        where: { customerId: id },
        orderBy: { paymentDate: 'desc' },
        include: { account: { select: { name: true, accountType: true } } },
      }),
      this.prisma.emiPlan.findMany({
        where: { customerId: id },
        include: { installments: { orderBy: { installmentNo: 'asc' } } },
      }),
    ]);

    const currentBalance = ledger.length
      ? moneyStr(ledger[ledger.length - 1].runningBalance.toString())
      : '0.00';

    const today = new Date();
    const overdueEntries = ledger.filter(
      (l) => l.dueDate && l.dueDate < today && toMoney(currentBalance).gt(0),
    );

    return {
      customer,
      outstandingBalance: currentBalance,
      hasOverdue: overdueEntries.length > 0,
      ledger,
      sales,
      payments,
      emiPlans,
    };
  }

  /**
   * Direct Udhaar Credit / Credit Sale Entry from Customer Udhaar screen.
   * Supports e.g. Total ₹30,000 with initial payment ₹10,000 => ₹20,000 remaining udhaar.
   */
  async recordUdhaarCredit(
    customerId: string,
    dto: RecordUdhaarCreditDto,
    userId: string,
  ) {
    const customer = await this.prisma.customer.findUnique({ where: { id: customerId } });
    if (!customer) throw new NotFoundException('Customer not found');

    const total = toMoney(dto.totalAmount);
    const initialPaid = toMoney(dto.initialPaidAmount ?? '0');
    if (total.lte(0)) throw new BadRequestException('Total amount must be greater than zero');
    if (initialPaid.lt(0) || initialPaid.gt(total)) {
      throw new BadRequestException('Initial paid amount must be between 0 and total amount');
    }

    const creditPortion = subMoney(total, initialPaid);
    const entryDate = dto.entryDate ? new Date(dto.entryDate) : new Date();
    const dueDate = dto.dueDate ? new Date(dto.dueDate) : null;
    const udhaarType = dto.udhaarType ?? 'CREDIT_SALE';

    return this.prisma.$transaction(async (tx) => {
      const arCoa = await this.accountingService.getCoaByCode(tx, '1100');
      const salesCoa = await this.accountingService.getCoaByCode(tx, '4010');
      const customerLedgerAcc = await tx.ledgerAccount.findFirst({
        where: { referenceType: 'CUSTOMER', referenceId: customerId },
      });

      let account: { id: string; coaId: string; accountType: 'CASH' | 'UPI' | 'BANK'; name: string } | null = null;
      if (initialPaid.gt(0) || udhaarType === 'CASH_GIVEN') {
        if (!dto.accountId) {
          throw new BadRequestException('Account ID is required when money moves immediately');
        }
        account = await tx.account.findUnique({ where: { id: dto.accountId } });
        if (!account) throw new NotFoundException('Selected account not found');
      }

      if (udhaarType === 'CREDIT_SALE') {
        const invoiceNo = await this.sequenceService.nextNumber(tx, 'INV', entryDate);
        const jeLines: JournalLineInput[] = [];
        if (initialPaid.gt(0) && account) {
          jeLines.push({
            coaId: account.coaId,
            debitAmount: moneyStr(initialPaid),
            lineDescription: `Down/partial payment from ${customer.name}`,
          });
        }
        if (creditPortion.gt(0)) {
          jeLines.push({
            coaId: arCoa.id,
            ledgerAccountId: customerLedgerAcc?.id ?? null,
            debitAmount: moneyStr(creditPortion),
            lineDescription: `Udhaar receivable - ${customer.name}`,
          });
        }
        jeLines.push({
          coaId: salesCoa.id,
          creditAmount: moneyStr(total),
          lineDescription: dto.description,
        });

        const saleIdPlaceholder = customer.id;
        const je = await this.accountingService.postJournalEntry(tx, {
          entryDate,
          sourceType: 'UDHAAR_CREDIT_SALE',
          sourceId: saleIdPlaceholder,
          description: `${dto.description} (${customer.name})`,
          createdBy: userId,
          lines: jeLines,
        });

        const sale = await tx.sale.create({
          data: {
            invoiceNo,
            saleDate: entryDate,
            customerId,
            saleType: initialPaid.eq(0) ? 'CREDIT' : initialPaid.eq(total) ? account!.accountType : 'MIXED',
            subtotal: moneyStr(total),
            totalAmount: moneyStr(total),
            paidAmount: moneyStr(initialPaid),
            balanceDue: moneyStr(creditPortion),
            totalCost: '0.00',
            grossProfit: moneyStr(total),
            paymentStatus: creditPortion.eq(0) ? 'PAID' : initialPaid.gt(0) ? 'PARTIAL' : 'UNPAID',
            notes: dto.notes?.trim() || dto.description,
            journalEntryId: je.id,
            createdBy: userId,
          },
        });

        // Ledger entry 1: Full credit sale debit
        await this.appendCustomerLedger(tx, {
          customerId,
          entryDate,
          entryType: 'SALE_CREDIT',
          referenceType: 'SALE',
          referenceId: sale.id,
          debitAmount: total,
          dueDate,
          notes: `${invoiceNo}: ${dto.description}`,
          createdBy: userId,
        });

        // Ledger entry 2: Initial payment if > 0
        if (initialPaid.gt(0) && account) {
          const receiptNo = await this.sequenceService.nextNumber(tx, 'RCPT', entryDate);
          const txnNo = await this.sequenceService.nextNumber(tx, 'TXN', entryDate);
          const cat = await tx.transactionCategory.findUnique({
            where: { code: 'DIRECT_SALE_RECEIPT' },
          });

          const txn = await tx.transaction.create({
            data: {
              transactionNo: txnNo,
              txnDate: entryDate,
              flowType: 'RECEIVED',
              subType: 'SALE_PARTIAL_PAYMENT',
              amount: moneyStr(initialPaid),
              paymentMethod: account.accountType,
              accountId: account.id,
              categoryId: cat?.id ?? null,
              customerId,
              description: `Initial payment for ${invoiceNo} (${customer.name})`,
              status: 'POSTED',
              journalEntryId: je.id,
              createdBy: userId,
            },
          });

          await this.accountingService.applyAccountMovement(tx, {
            accountId: account.id,
            transactionId: txn.id,
            direction: 'IN',
            amount: initialPaid,
            occurredAt: entryDate,
            createdBy: userId,
          });

          const payment = await tx.payment.create({
            data: {
              receiptNo,
              partyType: 'CUSTOMER',
              customerId,
              accountId: account.id,
              paymentMethod: account.accountType,
              amount: moneyStr(initialPaid),
              unallocatedAmount: '0.00',
              paymentDate: entryDate,
              transactionId: txn.id,
              createdBy: userId,
            },
          });

          await tx.paymentAllocation.create({
            data: {
              paymentId: payment.id,
              targetType: 'SALE',
              targetId: sale.id,
              allocatedAmount: moneyStr(initialPaid),
            },
          });

          await tx.salePayment.create({
            data: {
              saleId: sale.id,
              paymentId: payment.id,
              accountId: account.id,
              paymentMethod: account.accountType,
              amount: moneyStr(initialPaid),
            },
          });

          await this.appendCustomerLedger(tx, {
            customerId,
            entryDate,
            entryType: 'PAYMENT',
            referenceType: 'PAYMENT',
            referenceId: payment.id,
            creditAmount: initialPaid,
            notes: `Initial payment (${receiptNo}) for ${invoiceNo}`,
            createdBy: userId,
          });
        }

        const remainingBalance = await this.getCurrentBalance(tx, customerId);
        await this.auditService.log(
          {
            userId,
            action: 'CUSTOMER_UDHAAR_CREATED',
            entityType: 'sales',
            entityId: sale.id,
            newValues: {
              customerId,
              total: moneyStr(total),
              initialPaid: moneyStr(initialPaid),
              remainingBalance: moneyStr(remainingBalance),
            },
          },
          tx,
        );

        return {
          sale,
          remainingBalance: moneyStr(remainingBalance),
        };
      } else {
        // CASH_GIVEN udhaar (lending cash/UPI/bank to customer)
        const txnNo = await this.sequenceService.nextNumber(tx, 'TXN', entryDate);
        const je = await this.accountingService.postJournalEntry(tx, {
          entryDate,
          sourceType: 'CUSTOMER_CASH_UDHAAR',
          sourceId: customer.id,
          description: `Cash/transfer udhaar given to ${customer.name}: ${dto.description}`,
          createdBy: userId,
          lines: [
            {
              coaId: arCoa.id,
              ledgerAccountId: customerLedgerAcc?.id ?? null,
              debitAmount: moneyStr(total),
              lineDescription: `Udhaar receivable - ${customer.name}`,
            },
            {
              coaId: account!.coaId,
              creditAmount: moneyStr(total),
              lineDescription: `Paid out from ${account!.name}`,
            },
          ],
        });

        const txn = await tx.transaction.create({
          data: {
            transactionNo: txnNo,
            txnDate: entryDate,
            flowType: 'PAID',
            subType: 'CUSTOMER_UDHAAR_GIVEN',
            amount: moneyStr(total),
            paymentMethod: account!.accountType,
            accountId: account!.id,
            customerId,
            description: dto.description,
            notes: dto.notes?.trim() || null,
            status: 'POSTED',
            journalEntryId: je.id,
            createdBy: userId,
          },
        });

        await this.accountingService.applyAccountMovement(tx, {
          accountId: account!.id,
          transactionId: txn.id,
          direction: 'OUT',
          amount: total,
          occurredAt: entryDate,
          createdBy: userId,
        });

        const ledgerEntry = await this.appendCustomerLedger(tx, {
          customerId,
          entryDate,
          entryType: 'SALE_CREDIT',
          referenceType: 'TRANSACTION',
          referenceId: txn.id,
          debitAmount: total,
          dueDate,
          notes: `${txnNo}: ${dto.description}`,
          createdBy: userId,
        });

        return {
          transaction: txn,
          ledgerEntry,
          remainingBalance: moneyStr(ledgerEntry.runningBalance.toString()),
        };
      }
    });
  }

  /**
   * Collects customer udhaar repayment, partial payment, or advance payment.
   * Reduces Customer Receivables (1100); NEVER creates new Sales Revenue.
   */
  async collectPayment(
    customerId: string,
    dto: CollectCustomerPaymentDto,
    userId: string,
  ) {
    const customer = await this.prisma.customer.findUnique({ where: { id: customerId } });
    if (!customer) throw new NotFoundException('Customer not found');

    const amt = toMoney(dto.amount);
    if (amt.lte(0)) throw new BadRequestException('Payment amount must be positive');

    if (dto.idempotencyKey) {
      const existingTxn = await this.prisma.transaction.findUnique({
        where: { idempotencyKey: dto.idempotencyKey },
      });
      if (existingTxn) {
        const currentBal = await this.getCurrentBalance(this.prisma, customerId);
        return { transaction: existingTxn, remainingBalance: moneyStr(currentBal) };
      }
    }

    const paymentDate = dto.paymentDate ? new Date(dto.paymentDate) : new Date();

    return this.prisma.$transaction(async (tx) => {
      const account = await tx.account.findUnique({ where: { id: dto.accountId } });
      if (!account) throw new NotFoundException('Account not found');

      const arCoa = await this.accountingService.getCoaByCode(tx, '1100');
      const advanceCoa = await this.accountingService.getCoaByCode(tx, '2020');
      const customerLedgerAcc = await tx.ledgerAccount.findFirst({
        where: { referenceType: 'CUSTOMER', referenceId: customerId },
      });

      const currentBalance = await this.getCurrentBalance(tx, customerId);
      const isAdvance = Boolean(dto.isAdvance) || currentBalance.lte(0);

      // Split into receivable repayment vs customer advance if paying more than owed
      let receivableReduction = new Decimal(0);
      let advanceAddition = new Decimal(0);

      if (isAdvance && currentBalance.lte(0)) {
        advanceAddition = amt;
      } else if (amt.lte(currentBalance)) {
        receivableReduction = amt;
      } else {
        receivableReduction = currentBalance.gt(0) ? currentBalance : new Decimal(0);
        advanceAddition = subMoney(amt, receivableReduction);
      }

      const jeLines: JournalLineInput[] = [
        {
          coaId: account.coaId,
          debitAmount: moneyStr(amt),
          lineDescription: `Received in ${account.name} from ${customer.name}`,
        },
      ];
      if (receivableReduction.gt(0)) {
        jeLines.push({
          coaId: arCoa.id,
          creditAmount: moneyStr(receivableReduction),
          lineDescription: `Udhaar repayment - ${customer.name}`,
        });
      }
      if (advanceAddition.gt(0)) {
        jeLines.push({
          coaId: advanceCoa.id,
          creditAmount: moneyStr(advanceAddition),
          lineDescription: `Customer advance deposit - ${customer.name}`,
        });
      }

      const txnNo = await this.sequenceService.nextNumber(tx, 'TXN', paymentDate);
      const receiptNo = await this.sequenceService.nextNumber(tx, 'RCPT', paymentDate);

      const category = await tx.transactionCategory.findUnique({
        where: { code: advanceAddition.gt(0) && receivableReduction.eq(0) ? 'ADVANCE_RECEIVED' : 'UDHAAR_COLLECTION' },
      });

      const je = await this.accountingService.postJournalEntry(tx, {
        entryDate: paymentDate,
        sourceType: 'CUSTOMER_PAYMENT',
        sourceId: customerId,
        description: `Payment ${receiptNo} from ${customer.name}`,
        createdBy: userId,
        lines: jeLines,
      });

      const txn = await tx.transaction.create({
        data: {
          transactionNo: txnNo,
          txnDate: paymentDate,
          flowType: 'RECEIVED',
          subType: receivableReduction.gt(0) ? 'UDHAAR_COLLECTION' : 'ADVANCE_RECEIVED',
          amount: moneyStr(amt),
          paymentMethod: account.accountType,
          accountId: account.id,
          categoryId: category?.id ?? null,
          customerId,
          referenceNo: dto.referenceNo?.trim() || null,
          description: `Customer collection (${receiptNo}) - ${customer.name}`,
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
        amount: amt,
        referenceNo: dto.referenceNo,
        occurredAt: paymentDate,
        createdBy: userId,
      });

      const payment = await tx.payment.create({
        data: {
          receiptNo,
          partyType: 'CUSTOMER',
          customerId,
          accountId: account.id,
          paymentMethod: account.accountType,
          amount: moneyStr(amt),
          unallocatedAmount: moneyStr(advanceAddition),
          isAdvance: advanceAddition.gt(0),
          paymentDate,
          referenceNo: dto.referenceNo?.trim() || null,
          notes: dto.notes?.trim() || null,
          transactionId: txn.id,
          createdBy: userId,
        },
      });

      // Allocate payment to specific sale or FIFO oldest unpaid sales
      let remainingToAllocate = amt;
      const candidateSales = dto.saleId
        ? await tx.sale.findMany({ where: { id: dto.saleId, customerId } })
        : await tx.sale.findMany({
            where: { customerId, paymentStatus: { in: ['UNPAID', 'PARTIAL'] }, status: 'POSTED' },
            orderBy: [{ saleDate: 'asc' }, { createdAt: 'asc' }],
          });

      for (const sale of candidateSales) {
        if (remainingToAllocate.lte(0)) break;
        const due = toMoney(sale.balanceDue.toString());
        if (due.lte(0)) continue;

        const alloc = remainingToAllocate.lte(due) ? remainingToAllocate : due;
        const newPaid = addMoney(sale.paidAmount.toString(), alloc);
        const newDue = subMoney(due, alloc);

        await tx.sale.update({
          where: { id: sale.id },
          data: {
            paidAmount: moneyStr(newPaid),
            balanceDue: moneyStr(newDue),
            paymentStatus: newDue.eq(0) ? 'PAID' : 'PARTIAL',
          },
        });

        await tx.paymentAllocation.create({
          data: {
            paymentId: payment.id,
            targetType: 'SALE',
            targetId: sale.id,
            allocatedAmount: moneyStr(alloc),
          },
        });

        await tx.salePayment.create({
          data: {
            saleId: sale.id,
            paymentId: payment.id,
            accountId: account.id,
            paymentMethod: account.accountType,
            amount: moneyStr(alloc),
          },
        });

        remainingToAllocate = subMoney(remainingToAllocate, alloc);
      }

      if (customerLedgerAcc && receivableReduction.gt(0)) {
        await tx.ledgerAccount.update({
          where: { id: customerLedgerAcc.id },
          data: {
            currentCreditBalance: { increment: Number(moneyStr(receivableReduction)) },
          },
        });
      }

      const ledgerEntry = await this.appendCustomerLedger(tx, {
        customerId,
        entryDate: paymentDate,
        entryType: isAdvance && currentBalance.lte(0) ? 'ADVANCE' : 'PAYMENT',
        referenceType: 'PAYMENT',
        referenceId: payment.id,
        creditAmount: amt,
        notes: `${receiptNo}${dto.notes ? ' - ' + dto.notes : ''}`,
        createdBy: userId,
      });

      await this.auditService.log(
        {
          userId,
          action: 'CUSTOMER_PAYMENT_COLLECTED',
          entityType: 'payments',
          entityId: payment.id,
          newValues: {
            customerId,
            receiptNo,
            amount: moneyStr(amt),
            remainingBalance: moneyStr(ledgerEntry.runningBalance.toString()),
          },
        },
        tx,
      );

      return {
        payment,
        transaction: txn,
        ledgerEntry,
        remainingBalance: moneyStr(ledgerEntry.runningBalance.toString()),
      };
    });
  }

  async getOverdueCustomers() {
    const today = new Date();
    const overdueLedger = await this.prisma.customerLedger.findMany({
      where: {
        dueDate: { lt: today },
      },
      include: { customer: true },
      orderBy: { dueDate: 'asc' },
    });

    const customers = await this.listCustomers(undefined, true);
    const balMap = new Map(customers.map((c) => [c.id, c]));

    const resultMap = new Map<string, Record<string, unknown>>();
    for (const entry of overdueLedger) {
      const cust = balMap.get(entry.customerId);
      if (!cust) continue;
      if (!resultMap.has(entry.customerId)) {
        resultMap.set(entry.customerId, {
          customerId: entry.customerId,
          customerCode: cust.customerCode,
          name: cust.name,
          mobile: cust.mobile,
          outstandingBalance: cust.outstandingBalance,
          earliestDueDate: entry.dueDate,
        });
      }
    }

    return Array.from(resultMap.values());
  }
}
