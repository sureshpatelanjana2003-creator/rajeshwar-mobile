import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { addMoney, moneyStr, subMoney, sumMoney, toMoney } from '@msfm/shared';
import { PrismaService } from '../../prisma/prisma.service';
import { AccountingService, JournalLineInput } from '../accounting/accounting.service';
import { SequenceService } from '../../common/sequence/sequence.service';
import { AuditService } from '../../common/audit/audit.service';
import { CreatePurchaseDto, CreateSupplierDto, UpdateSupplierDto } from './dto/suppliers.dto';

@Injectable()
export class SuppliersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly accountingService: AccountingService,
    private readonly sequenceService: SequenceService,
    private readonly auditService: AuditService,
  ) {}

  async listSuppliers(search?: string) {
    const suppliers = await this.prisma.supplier.findMany({
      where: {
        isActive: true,
        ...(search?.trim()
          ? {
              OR: [
                { name: { contains: search.trim(), mode: 'insensitive' } },
                { mobile: { contains: search.trim() } },
              ],
            }
          : {}),
      },
      orderBy: { name: 'asc' },
    });

    const latestBalances = await this.prisma.$queryRaw<
      Array<{ supplier_id: string; running_balance: string }>
    >`
      SELECT DISTINCT ON (supplier_id) supplier_id, running_balance::text
      FROM supplier_ledger
      ORDER BY supplier_id, entry_date DESC, created_at DESC
    `;
    const balMap = new Map(latestBalances.map((b) => [b.supplier_id, moneyStr(b.running_balance)]));

    return suppliers.map((s) => ({
      ...s,
      payableBalance: balMap.get(s.id) ?? '0.00',
    }));
  }

  async createSupplier(dto: CreateSupplierDto, userId: string) {
    return this.prisma.$transaction(async (tx) => {
      const supplierCode = await this.sequenceService.nextNumber(tx, 'SUP');
      const supplier = await tx.supplier.create({
        data: {
          supplierCode,
          name: dto.name.trim(),
          contactPerson: dto.contactPerson?.trim() || null,
          mobile: dto.mobile.trim(),
          address: dto.address?.trim() || null,
          gstin: dto.gstin?.trim() || null,
          notes: dto.notes?.trim() || null,
          createdBy: userId,
        },
      });

      const apCoa = await this.accountingService.getCoaByCode(tx, '2010');
      await tx.ledgerAccount.create({
        data: {
          coaId: apCoa.id,
          name: `${supplier.name} (${supplierCode})`,
          referenceType: 'SUPPLIER',
          referenceId: supplier.id,
        },
      });

      await this.auditService.log(
        {
          userId,
          action: 'SUPPLIER_CREATED',
          entityType: 'suppliers',
          entityId: supplier.id,
          newValues: { supplierCode, name: supplier.name },
        },
        tx,
      );

      return { ...supplier, payableBalance: '0.00' };
    });
  }

  async updateSupplier(id: string, dto: UpdateSupplierDto, userId: string) {
    const existing = await this.prisma.supplier.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Supplier not found');

    const updated = await this.prisma.supplier.update({
      where: { id },
      data: {
        name: dto.name?.trim(),
        contactPerson: dto.contactPerson !== undefined ? dto.contactPerson.trim() || null : undefined,
        mobile: dto.mobile?.trim(),
        address: dto.address !== undefined ? dto.address.trim() || null : undefined,
        isActive: dto.isActive,
      },
    });
    await this.auditService.log({
      userId,
      action: 'SUPPLIER_UPDATED',
      entityType: 'suppliers',
      entityId: id,
      newValues: dto,
    });
    return updated;
  }

  async getSupplierDetails(id: string) {
    const supplier = await this.prisma.supplier.findUnique({ where: { id } });
    if (!supplier) throw new NotFoundException('Supplier not found');

    const [ledger, purchases, payments] = await Promise.all([
      this.prisma.supplierLedger.findMany({
        where: { supplierId: id },
        orderBy: [{ entryDate: 'asc' }, { createdAt: 'asc' }],
      }),
      this.prisma.purchase.findMany({
        where: { supplierId: id },
        orderBy: { purchaseDate: 'desc' },
        include: { items: { include: { product: true, imeis: true } } },
      }),
      this.prisma.payment.findMany({
        where: { supplierId: id },
        orderBy: { paymentDate: 'desc' },
      }),
    ]);

    const payableBalance = ledger.length
      ? moneyStr(ledger[ledger.length - 1].runningBalance.toString())
      : '0.00';

    return { supplier, payableBalance, ledger, purchases, payments };
  }

  async createPurchase(dto: CreatePurchaseDto, userId: string) {
    if (!dto.items?.length) {
      throw new BadRequestException('At least one mobile item is required');
    }

    const totalAmount = sumMoney(dto.items.map((i) => i.purchasePrice));
    const paidAmount = toMoney(dto.paidAmount ?? '0');
    if (paidAmount.lt(0) || paidAmount.gt(totalAmount)) {
      throw new BadRequestException('Paid amount must be between 0 and total purchase amount');
    }
    const balanceDue = subMoney(totalAmount, paidAmount);
    const purchaseDate = dto.purchaseDate ? new Date(dto.purchaseDate) : new Date();

    return this.prisma.$transaction(async (tx) => {
      const supplier = await tx.supplier.findUnique({ where: { id: dto.supplierId } });
      if (!supplier) throw new NotFoundException('Supplier not found');

      let account: { id: string; coaId: string; accountType: 'CASH' | 'UPI' | 'BANK'; name: string } | null = null;
      if (paidAmount.gt(0)) {
        if (!dto.accountId) {
          throw new BadRequestException('Payment account is required when paidAmount > 0');
        }
        account = await tx.account.findUnique({ where: { id: dto.accountId } });
        if (!account) throw new NotFoundException('Payment account not found');
      }

      const billNo = dto.billNo?.trim() || (await this.sequenceService.nextNumber(tx, 'PUR', purchaseDate));
      const invCoa = await this.accountingService.getCoaByCode(tx, '1200');
      const apCoa = await this.accountingService.getCoaByCode(tx, '2010');

      const jeLines: JournalLineInput[] = [
        {
          coaId: invCoa.id,
          debitAmount: moneyStr(totalAmount),
          lineDescription: `Mobile stock purchase ${billNo} (${supplier.name})`,
        },
      ];
      if (paidAmount.gt(0) && account) {
        jeLines.push({
          coaId: account.coaId,
          creditAmount: moneyStr(paidAmount),
          lineDescription: `Paid to ${supplier.name} from ${account.name}`,
        });
      }
      if (balanceDue.gt(0)) {
        jeLines.push({
          coaId: apCoa.id,
          creditAmount: moneyStr(balanceDue),
          lineDescription: `Payable to ${supplier.name}`,
        });
      }

      const je = await this.accountingService.postJournalEntry(tx, {
        entryDate: purchaseDate,
        sourceType: 'PURCHASE',
        sourceId: supplier.id,
        description: `Stock purchase ${billNo} from ${supplier.name}`,
        createdBy: userId,
        lines: jeLines,
      });

      const purchase = await tx.purchase.create({
        data: {
          billNo,
          purchaseDate,
          supplierId: supplier.id,
          totalAmount: moneyStr(totalAmount),
          paidAmount: moneyStr(paidAmount),
          balanceDue: moneyStr(balanceDue),
          paymentStatus: balanceDue.eq(0) ? 'PAID' : paidAmount.gt(0) ? 'PARTIAL' : 'UNPAID',
          notes: dto.notes?.trim() || null,
          journalEntryId: je.id,
          createdBy: userId,
        },
      });

      for (const item of dto.items) {
        const dupImei = await tx.productImei.findUnique({ where: { imei1: item.imei1.trim() } });
        if (dupImei) {
          throw new ConflictException(`IMEI ${item.imei1} is already registered in inventory`);
        }

        const sku = `${item.brand.trim().toUpperCase()}-${item.model.trim().toUpperCase().replace(/\s+/g, '-')}`;
        let product = await tx.product.findUnique({ where: { sku } });
        if (!product) {
          product = await tx.product.create({
            data: {
              sku,
              brand: item.brand.trim(),
              model: item.model.trim(),
              variant: item.variant?.trim() || null,
              category: 'MOBILE',
              defaultPurchasePrice: moneyStr(item.purchasePrice),
              defaultSellingPrice: moneyStr(item.sellingPrice ?? item.purchasePrice),
              trackImei: true,
            },
          });
        }

        const pItem = await tx.purchaseItem.create({
          data: {
            purchaseId: purchase.id,
            productId: product.id,
            quantity: 1,
            unitCost: moneyStr(item.purchasePrice),
            lineTotal: moneyStr(item.purchasePrice),
          },
        });

        await tx.productImei.create({
          data: {
            productId: product.id,
            purchaseItemId: pItem.id,
            imei1: item.imei1.trim(),
            imei2: item.imei2?.trim() || null,
            purchasePrice: moneyStr(item.purchasePrice),
            sellingPrice: moneyStr(item.sellingPrice ?? item.purchasePrice),
            status: 'IN_STOCK',
          },
        });
      }

      // Supplier ledger credit for purchase
      await tx.$executeRaw`SELECT id FROM suppliers WHERE id = ${supplier.id}::uuid FOR UPDATE`;
      const latest = await tx.supplierLedger.findFirst({
        where: { supplierId: supplier.id },
        orderBy: [{ entryDate: 'desc' }, { createdAt: 'desc' }],
      });
      let running = latest ? toMoney(latest.runningBalance.toString()) : toMoney('0');
      running = addMoney(running, totalAmount);

      await tx.supplierLedger.create({
        data: {
          supplierId: supplier.id,
          entryDate: purchaseDate,
          entryType: 'PURCHASE_CREDIT',
          referenceType: 'PURCHASE',
          referenceId: purchase.id,
          debitAmount: '0.00',
          creditAmount: moneyStr(totalAmount),
          runningBalance: moneyStr(running),
          notes: `Bill ${billNo}`,
          createdBy: userId,
        },
      });

      if (paidAmount.gt(0) && account) {
        const txnNo = await this.sequenceService.nextNumber(tx, 'TXN', purchaseDate);
        const receiptNo = await this.sequenceService.nextNumber(tx, 'RCPT', purchaseDate);
        const cat = await tx.transactionCategory.findUnique({ where: { code: 'SUPPLIER_PAYMENT' } });

        const txn = await tx.transaction.create({
          data: {
            transactionNo: txnNo,
            txnDate: purchaseDate,
            flowType: 'PAID',
            subType: 'SUPPLIER_PAYMENT',
            amount: moneyStr(paidAmount),
            paymentMethod: account.accountType,
            accountId: account.id,
            categoryId: cat?.id ?? null,
            supplierId: supplier.id,
            description: `Purchase payment for ${billNo}`,
            status: 'POSTED',
            journalEntryId: je.id,
            createdBy: userId,
          },
        });

        await this.accountingService.applyAccountMovement(tx, {
          accountId: account.id,
          transactionId: txn.id,
          direction: 'OUT',
          amount: paidAmount,
          occurredAt: purchaseDate,
          createdBy: userId,
        });

        const payment = await tx.payment.create({
          data: {
            receiptNo,
            partyType: 'SUPPLIER',
            supplierId: supplier.id,
            accountId: account.id,
            paymentMethod: account.accountType,
            amount: moneyStr(paidAmount),
            paymentDate: purchaseDate,
            transactionId: txn.id,
            createdBy: userId,
          },
        });

        await tx.paymentAllocation.create({
          data: {
            paymentId: payment.id,
            targetType: 'PURCHASE',
            targetId: purchase.id,
            allocatedAmount: moneyStr(paidAmount),
          },
        });

        running = subMoney(running, paidAmount);
        await tx.supplierLedger.create({
          data: {
            supplierId: supplier.id,
            entryDate: purchaseDate,
            entryType: 'PAYMENT',
            referenceType: 'PAYMENT',
            referenceId: payment.id,
            debitAmount: moneyStr(paidAmount),
            creditAmount: '0.00',
            runningBalance: moneyStr(running),
            notes: `Paid for ${billNo} (${receiptNo})`,
            createdBy: userId,
          },
        });
      }

      return tx.purchase.findUniqueOrThrow({
        where: { id: purchase.id },
        include: { items: { include: { imeis: true } } },
      });
    });
  }

  async listInventoryImei(status?: 'IN_STOCK' | 'SOLD' | 'RETURNED') {
    return this.prisma.productImei.findMany({
      where: status ? { status } : undefined,
      orderBy: { createdAt: 'desc' },
      include: { product: true },
    });
  }
}
