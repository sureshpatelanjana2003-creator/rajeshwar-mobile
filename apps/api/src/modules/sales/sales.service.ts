import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import Decimal from 'decimal.js';
import {
  addMoney,
  calculateEmiSchedule,
  moneyStr,
  mulMoney,
  subMoney,
  sumMoney,
  toMoney,
} from '@msfm/shared';
import { PrismaService } from '../../prisma/prisma.service';
import { AccountingService, JournalLineInput } from '../accounting/accounting.service';
import { CustomersService } from '../customers/customers.service';
import { SequenceService } from '../../common/sequence/sequence.service';
import { AuditService } from '../../common/audit/audit.service';
import { CreateSaleDto } from './dto/sales.dto';

@Injectable()
export class SalesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly accountingService: AccountingService,
    private readonly customersService: CustomersService,
    private readonly sequenceService: SequenceService,
    private readonly auditService: AuditService,
  ) {}

  async listSales(filters: {
    from?: string;
    to?: string;
    saleType?: string;
    paymentStatus?: string;
    search?: string;
  }) {
    const where: Prisma.SaleWhereInput = {};
    if (filters.from || filters.to) {
      where.saleDate = {};
      if (filters.from) where.saleDate.gte = new Date(filters.from);
      if (filters.to) where.saleDate.lte = new Date(filters.to);
    }
    if (filters.saleType) where.saleType = filters.saleType as Prisma.EnumSaleTypeFilter;
    if (filters.paymentStatus) {
      where.paymentStatus = filters.paymentStatus as Prisma.EnumPaymentStatusFilter;
    }
    if (filters.search?.trim()) {
      const q = filters.search.trim();
      where.OR = [
        { invoiceNo: { contains: q, mode: 'insensitive' } },
        { customer: { name: { contains: q, mode: 'insensitive' } } },
        { customer: { mobile: { contains: q } } },
        { items: { some: { imeiSnapshot: { contains: q } } } },
      ];
    }

    const sales = await this.prisma.sale.findMany({
      where,
      orderBy: [{ saleDate: 'desc' }, { createdAt: 'desc' }],
      take: 200,
      include: {
        customer: { select: { id: true, name: true, mobile: true, customerCode: true } },
        items: true,
        financeSale: { include: { financeCompany: true } },
      },
    });

    const totalRevenue = sumMoney(sales.map((s) => s.totalAmount.toString()));
    const totalProfit = sumMoney(sales.map((s) => s.grossProfit.toString()));

    return {
      items: sales,
      summary: {
        count: sales.length,
        totalRevenue: moneyStr(totalRevenue),
        totalGrossProfit: moneyStr(totalProfit),
      },
    };
  }

  async getSaleById(id: string) {
    const sale = await this.prisma.sale.findUnique({
      where: { id },
      include: {
        customer: true,
        items: true,
        payments: { include: { account: true, payment: true } },
        financeSale: {
          include: {
            financeCompany: true,
            emiPlans: { include: { installments: { orderBy: { installmentNo: 'asc' } } } },
          },
        },
        creator: { select: { id: true, fullName: true, username: true } },
      },
    });
    if (!sale) throw new NotFoundException('Sale invoice not found');
    return sale;
  }

  async createSale(dto: CreateSaleDto, userId: string) {
    if (!dto.items?.length) {
      throw new BadRequestException('At least one mobile item is required');
    }

    const saleDate = dto.saleDate ? new Date(dto.saleDate) : new Date();
    const discount = toMoney(dto.discountAmount ?? '0');

    return this.prisma.$transaction(async (tx) => {
      const customer = await tx.customer.findUnique({ where: { id: dto.customerId } });
      if (!customer) throw new NotFoundException('Customer not found');

      // Validate items & IMEIs
      let subtotal = new Decimal(0);
      let totalCost = new Decimal(0);
      let inventoryCostToReduce = new Decimal(0);

      const preparedItems: Array<{
        productId: string | null;
        productImeiId: string | null;
        brand: string;
        model: string;
        imeiSnapshot: string | null;
        quantity: number;
        purchasePrice: Decimal;
        sellingPrice: Decimal;
        lineTotal: Decimal;
        lineProfit: Decimal;
      }> = [];

      for (const item of dto.items) {
        const qty = item.quantity ?? 1;
        let purchasePrice = toMoney(item.purchasePrice);
        const sellingPrice = toMoney(item.sellingPrice);
        let productId: string | null = null;
        let productImeiId: string | null = null;
        let imeiSnapshot = item.imei?.trim() || null;

        if (item.productImeiId) {
          const lockedImeis = await tx.$queryRaw<
            Array<{
              id: string;
              product_id: string;
              imei_1: string;
              purchase_price: string;
              status: string;
            }>
          >`
            SELECT id, product_id, imei_1, purchase_price::text, status::text
            FROM product_imei
            WHERE id = ${item.productImeiId}::uuid
            FOR UPDATE
          `;
          const imeiRec = lockedImeis[0];
          if (!imeiRec) throw new NotFoundException('Selected IMEI record not found');
          if (imeiRec.status !== 'IN_STOCK') {
            throw new BadRequestException(`IMEI ${imeiRec.imei_1} is already ${imeiRec.status}`);
          }
          productImeiId = imeiRec.id;
          productId = imeiRec.product_id;
          imeiSnapshot = imeiRec.imei_1;
          purchasePrice = toMoney(imeiRec.purchase_price);
          inventoryCostToReduce = addMoney(inventoryCostToReduce, purchasePrice);
        }

        const lineTotal = mulMoney(sellingPrice, qty);
        const lineCost = mulMoney(purchasePrice, qty);
        const lineProfit = subMoney(lineTotal, lineCost);

        subtotal = addMoney(subtotal, lineTotal);
        totalCost = addMoney(totalCost, lineCost);

        preparedItems.push({
          productId,
          productImeiId,
          brand: item.brand.trim(),
          model: item.model.trim(),
          imeiSnapshot,
          quantity: qty,
          purchasePrice,
          sellingPrice,
          lineTotal,
          lineProfit,
        });
      }

      if (discount.gt(subtotal)) {
        throw new BadRequestException('Discount cannot exceed subtotal');
      }

      const totalAmount = subMoney(subtotal, discount);
      const grossProfit = subMoney(totalAmount, totalCost);

      // Determine payment split
      let paidNow = new Decimal(0);
      let creditDue = new Decimal(0);
      let financePrincipal = new Decimal(0);

      if (dto.saleType === 'FINANCE') {
        if (!dto.financeConfig) {
          throw new BadRequestException('financeConfig is required for FINANCE sales');
        }
        paidNow = toMoney(dto.financeConfig.downPayment);
        if (paidNow.gt(totalAmount)) {
          throw new BadRequestException('Down payment cannot exceed total selling price');
        }
        financePrincipal = subMoney(totalAmount, paidNow);
        if (financePrincipal.lte(0)) {
          throw new BadRequestException('Financed principal must be greater than zero');
        }
      } else if (dto.saleType === 'CREDIT') {
        paidNow = toMoney(dto.paidAmount ?? '0');
        if (paidNow.gt(totalAmount)) {
          throw new BadRequestException('Paid amount cannot exceed total selling price');
        }
        creditDue = subMoney(totalAmount, paidNow);
      } else if (dto.saleType === 'MIXED') {
        paidNow = toMoney(dto.paidAmount ?? '0');
        if (paidNow.gt(totalAmount)) {
          throw new BadRequestException('Paid amount cannot exceed total selling price');
        }
        creditDue = subMoney(totalAmount, paidNow);
      } else {
        // CASH, UPI, BANK
        paidNow = dto.paidAmount !== undefined ? toMoney(dto.paidAmount) : totalAmount;
        if (paidNow.gt(totalAmount)) {
          throw new BadRequestException('Paid amount cannot exceed total selling price');
        }
        creditDue = subMoney(totalAmount, paidNow);
      }

      let account: { id: string; coaId: string; accountType: 'CASH' | 'UPI' | 'BANK'; name: string } | null = null;
      if (paidNow.gt(0)) {
        if (!dto.accountId) {
          throw new BadRequestException('Payment accountId is required when paidNow > 0');
        }
        account = await tx.account.findUnique({ where: { id: dto.accountId } });
        if (!account) throw new NotFoundException('Payment account not found');
      }

      // Build balanced Double-Entry Journal Lines
      const salesCoa = await this.accountingService.getCoaByCode(tx, '4010');
      const arCoa = await this.accountingService.getCoaByCode(tx, '1100');
      const finCoa = await this.accountingService.getCoaByCode(tx, '1110');
      const shopEmiCoa = await this.accountingService.getCoaByCode(tx, '1120');
      const cogsCoa = await this.accountingService.getCoaByCode(tx, '5010');
      const invCoa = await this.accountingService.getCoaByCode(tx, '1200');

      const invoiceNo = await this.sequenceService.nextNumber(tx, 'INV', saleDate);

      const jeLines: JournalLineInput[] = [];
      if (paidNow.gt(0) && account) {
        jeLines.push({
          coaId: account.coaId,
          debitAmount: moneyStr(paidNow),
          lineDescription: `Cash/UPI/Bank received on ${invoiceNo}`,
        });
      }
      if (creditDue.gt(0)) {
        jeLines.push({
          coaId: arCoa.id,
          debitAmount: moneyStr(creditDue),
          lineDescription: `Customer udhaar on ${invoiceNo} (${customer.name})`,
        });
      }
      if (financePrincipal.gt(0) && dto.financeConfig) {
        const recvCoa =
          dto.financeConfig.fundingMode === 'THIRD_PARTY_FINANCE' ? finCoa : shopEmiCoa;
        jeLines.push({
          coaId: recvCoa.id,
          debitAmount: moneyStr(financePrincipal),
          lineDescription: `Finance principal on ${invoiceNo} (${dto.financeConfig.fundingMode})`,
        });
      }
      jeLines.push({
        coaId: salesCoa.id,
        creditAmount: moneyStr(totalAmount),
        lineDescription: `Mobile sale revenue ${invoiceNo}`,
      });

      // Inventory COGS entry if IMEI items came from stock
      if (inventoryCostToReduce.gt(0)) {
        jeLines.push({
          coaId: cogsCoa.id,
          debitAmount: moneyStr(inventoryCostToReduce),
          lineDescription: `COGS for ${invoiceNo}`,
        });
        jeLines.push({
          coaId: invCoa.id,
          creditAmount: moneyStr(inventoryCostToReduce),
          lineDescription: `Inventory reduction for ${invoiceNo}`,
        });
      }

      const je = await this.accountingService.postJournalEntry(tx, {
        entryDate: saleDate,
        sourceType: 'MOBILE_SALE',
        sourceId: customer.id,
        description: `Mobile Sale ${invoiceNo} - ${customer.name}`,
        createdBy: userId,
        lines: jeLines,
      });

      const saleBalanceDue = dto.saleType === 'FINANCE' ? new Decimal(0) : creditDue;
      const paymentStatus =
        dto.saleType === 'FINANCE'
          ? 'PAID'
          : saleBalanceDue.eq(0)
            ? 'PAID'
            : paidNow.gt(0)
              ? 'PARTIAL'
              : 'UNPAID';

      const sale = await tx.sale.create({
        data: {
          invoiceNo,
          saleDate,
          customerId: customer.id,
          saleType: dto.saleType,
          subtotal: moneyStr(subtotal),
          discountAmount: moneyStr(discount),
          taxAmount: '0.00',
          totalAmount: moneyStr(totalAmount),
          paidAmount: moneyStr(paidNow),
          balanceDue: moneyStr(saleBalanceDue),
          totalCost: moneyStr(totalCost),
          grossProfit: moneyStr(grossProfit),
          paymentStatus,
          notes: dto.notes?.trim() || null,
          journalEntryId: je.id,
          createdBy: userId,
        },
      });

      for (const item of preparedItems) {
        await tx.saleItem.create({
          data: {
            saleId: sale.id,
            productId: item.productId,
            productImeiId: item.productImeiId,
            brand: item.brand,
            model: item.model,
            imeiSnapshot: item.imeiSnapshot,
            quantity: item.quantity,
            purchasePrice: moneyStr(item.purchasePrice),
            sellingPrice: moneyStr(item.sellingPrice),
            lineTotal: moneyStr(item.lineTotal),
            lineProfit: moneyStr(item.lineProfit),
          },
        });
        if (item.productImeiId) {
          await tx.productImei.update({
            where: { id: item.productImeiId },
            data: { status: 'SOLD', sellingPrice: moneyStr(item.sellingPrice) },
          });
        }
      }

      // Record immediate payment / down payment in treasury & transaction register
      if (paidNow.gt(0) && account) {
        const txnNo = await this.sequenceService.nextNumber(tx, 'TXN', saleDate);
        const receiptNo = await this.sequenceService.nextNumber(tx, 'RCPT', saleDate);
        const cat = await tx.transactionCategory.findUnique({
          where: { code: 'DIRECT_SALE_RECEIPT' },
        });

        const txn = await tx.transaction.create({
          data: {
            transactionNo: txnNo,
            txnDate: saleDate,
            flowType: 'RECEIVED',
            subType: dto.saleType === 'FINANCE' ? 'FINANCE_DOWN_PAYMENT' : 'SALE_RECEIPT',
            amount: moneyStr(paidNow),
            paymentMethod: account.accountType,
            accountId: account.id,
            categoryId: cat?.id ?? null,
            customerId: customer.id,
            description: `${dto.saleType === 'FINANCE' ? 'Down payment' : 'Sale payment'} for ${invoiceNo}`,
            status: 'POSTED',
            journalEntryId: je.id,
            createdBy: userId,
          },
        });

        await this.accountingService.applyAccountMovement(tx, {
          accountId: account.id,
          transactionId: txn.id,
          direction: 'IN',
          amount: paidNow,
          occurredAt: saleDate,
          createdBy: userId,
        });

        const payment = await tx.payment.create({
          data: {
            receiptNo,
            partyType: 'CUSTOMER',
            customerId: customer.id,
            accountId: account.id,
            paymentMethod: account.accountType,
            amount: moneyStr(paidNow),
            paymentDate: saleDate,
            transactionId: txn.id,
            createdBy: userId,
          },
        });

        await tx.salePayment.create({
          data: {
            saleId: sale.id,
            paymentId: payment.id,
            accountId: account.id,
            paymentMethod: account.accountType,
            amount: moneyStr(paidNow),
          },
        });

        // Customer ledger tracks total sale vs immediate payment when credit/udhaar is involved
        if (creditDue.gt(0)) {
          await this.customersService.appendCustomerLedger(tx, {
            customerId: customer.id,
            entryDate: saleDate,
            entryType: 'SALE_CREDIT',
            referenceType: 'SALE',
            referenceId: sale.id,
            debitAmount: totalAmount,
            dueDate: dto.udhaarDueDate ? new Date(dto.udhaarDueDate) : null,
            notes: `Mobile Sale ${invoiceNo}`,
            createdBy: userId,
          });
          await this.customersService.appendCustomerLedger(tx, {
            customerId: customer.id,
            entryDate: saleDate,
            entryType: 'PAYMENT',
            referenceType: 'PAYMENT',
            referenceId: payment.id,
            creditAmount: paidNow,
            notes: `Paid on ${invoiceNo} (${receiptNo})`,
            createdBy: userId,
          });
        }
      } else if (creditDue.gt(0)) {
        // Pure credit sale (₹0 paid initially)
        await this.customersService.appendCustomerLedger(tx, {
          customerId: customer.id,
          entryDate: saleDate,
          entryType: 'SALE_CREDIT',
          referenceType: 'SALE',
          referenceId: sale.id,
          debitAmount: creditDue,
          dueDate: dto.udhaarDueDate ? new Date(dto.udhaarDueDate) : null,
          notes: `Credit Mobile Sale ${invoiceNo}`,
          createdBy: userId,
        });
      }

      // Create Finance Sale + optional EMI Plan
      if (dto.saleType === 'FINANCE' && dto.financeConfig) {
        const fc = dto.financeConfig;
        let financeCompany = null;
        if (fc.fundingMode === 'THIRD_PARTY_FINANCE') {
          if (!fc.financeCompanyId) {
            throw new BadRequestException('financeCompanyId is required for THIRD_PARTY_FINANCE');
          }
          financeCompany = await tx.financeCompany.findUnique({
            where: { id: fc.financeCompanyId },
          });
          if (!financeCompany) throw new NotFoundException('Finance company not found');
        }

        const commissionAmt = financeCompany
          ? financeCompany.commissionType === 'PERCENTAGE'
            ? financePrincipal
                .times(financeCompany.commissionValue.toString())
                .dividedBy(100)
                .toDecimalPlaces(2)
            : financeCompany.commissionType === 'FIXED'
              ? toMoney(financeCompany.commissionValue.toString())
              : new Decimal(0)
          : new Decimal(0);

        const tenure = fc.tenureMonths ?? 6;
        const firstDue =
          fc.firstDueDate ??
          new Date(saleDate.getTime() + 30 * 86400000).toISOString().slice(0, 10);
        const schedule = calculateEmiSchedule({
          principal: financePrincipal,
          annualInterestRate: fc.annualInterestRate ?? '0',
          tenureMonths: tenure,
          processingFee: fc.processingFee ?? '0',
          method: fc.calculationMethod ?? 'FLAT_RATE',
          firstDueDate: firstDue,
        });

        const financeSale = await tx.financeSale.create({
          data: {
            saleId: sale.id,
            customerId: customer.id,
            financeCompanyId: financeCompany?.id ?? null,
            fundingMode: fc.fundingMode,
            financeRefNo: fc.financeRefNo?.trim() || null,
            totalSellingPrice: moneyStr(totalAmount),
            downPayment: moneyStr(paidNow),
            financePrincipal: moneyStr(financePrincipal),
            processingFee: moneyStr(fc.processingFee ?? '0'),
            interestAmount: schedule.totalInterest,
            commissionAmount: moneyStr(commissionAmt),
            settlementStatus: fc.fundingMode === 'SHOP_EMI' ? 'SETTLED' : 'PENDING',
            settledAmount: fc.fundingMode === 'SHOP_EMI' ? moneyStr(financePrincipal) : '0.00',
          },
        });

        // Create EMI Plan & Installment Schedule
        const emiPlan = await tx.emiPlan.create({
          data: {
            financeSaleId: financeSale.id,
            customerId: customer.id,
            calculationMethod: fc.calculationMethod ?? 'FLAT_RATE',
            principalAmount: moneyStr(financePrincipal),
            annualInterestRate: schedule.annualInterestRate,
            processingFee: schedule.processingFee,
            tenureMonths: tenure,
            emiAmount: schedule.emiAmount,
            totalPayable: schedule.totalPayable,
            firstDueDate: new Date(schedule.firstDueDate),
            lastDueDate: new Date(schedule.lastDueDate),
            status: 'ACTIVE',
            createdBy: userId,
          },
        });

        for (const inst of schedule.installments) {
          await tx.emiInstallment.create({
            data: {
              emiPlanId: emiPlan.id,
              installmentNo: inst.installmentNo,
              dueDate: new Date(inst.dueDate),
              principalComponent: inst.principalComponent,
              interestComponent: inst.interestComponent,
              amountDue: inst.amountDue,
              amountPaid: '0.00',
              status: 'PENDING',
            },
          });
        }
      }

      await this.auditService.log(
        {
          userId,
          action: 'MOBILE_SALE_CREATED',
          entityType: 'sales',
          entityId: sale.id,
          newValues: {
            invoiceNo,
            saleType: dto.saleType,
            totalAmount: moneyStr(totalAmount),
            grossProfit: moneyStr(grossProfit),
          },
        },
        tx,
      );

      return tx.sale.findUniqueOrThrow({
        where: { id: sale.id },
        include: {
          customer: true,
          items: true,
          financeSale: { include: { emiPlans: { include: { installments: true } } } },
        },
      });
    });
  }
}
