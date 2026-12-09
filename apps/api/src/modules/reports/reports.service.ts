import { Injectable, NotFoundException } from '@nestjs/common';
import PDFDocument from 'pdfkit';
import * as ExcelJS from 'exceljs';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { formatINR } from '@msfm/shared';
import { PrismaService } from '../../prisma/prisma.service';
import { AccountingService } from '../accounting/accounting.service';
import { CustomersService } from '../customers/customers.service';
import { HisabService } from '../hisab/hisab.service';

const BRAND_NAVY = '#0B2A6B';
const BRAND_GOLD = '#D4AF37';

@Injectable()
export class ReportsService {
  private readonly logoBuffer: Buffer | null;

  constructor(
    private readonly prisma: PrismaService,
    private readonly accountingService: AccountingService,
    private readonly customersService: CustomersService,
    private readonly hisabService: HisabService,
  ) {
    this.logoBuffer = this.loadLogoBuffer();
  }

  private loadLogoBuffer(): Buffer | null {
    const candidates = [
      path.resolve(process.cwd(), 'assets/brand/rajeshwar-logo-transparent.png'),
      path.resolve(process.cwd(), 'apps/api/assets/brand/rajeshwar-logo-transparent.png'),
      path.resolve(__dirname, '../../../assets/brand/rajeshwar-logo-transparent.png'),
      path.resolve(__dirname, '../../../../assets/brand/rajeshwar-logo-transparent.png'),
    ];
    for (const p of candidates) {
      if (fs.existsSync(p)) {
        return fs.readFileSync(p);
      }
    }
    return null;
  }

  private buildPdfBuffer(draw: (doc: PDFKit.PDFDocument) => void): Promise<Buffer> {
    return new Promise((resolve, reject) => {
      const doc = new PDFDocument({ size: 'A4', margin: 40 });
      const chunks: Buffer[] = [];
      doc.on('data', (chunk: Buffer) => chunks.push(chunk));
      doc.on('end', () => resolve(Buffer.concat(chunks)));
      doc.on('error', reject);
      draw(doc);
      doc.end();
    });
  }

  private drawPdfBrandHeader(
    doc: PDFKit.PDFDocument,
    shop: { shopName?: string | null; address?: string | null; phone?: string | null; gstin?: string | null } | null,
    documentTitle: string,
  ) {
    const startY = 36;
    if (this.logoBuffer) {
      doc.image(this.logoBuffer, 40, startY, { fit: [120, 74] });
    }

    doc
      .fillColor(BRAND_NAVY)
      .fontSize(17)
      .text(shop?.shopName ?? 'Rajeshwar Mobile', 170, startY + 4, { align: 'right' });
    doc
      .fillColor('#334155')
      .fontSize(9.5)
      .text(shop?.address ?? '', 170, startY + 26, { align: 'right' });
    doc.text(
      `Phone: ${shop?.phone ?? ''}${shop?.gstin ? ' | GSTIN: ' + shop.gstin : ''}`,
      170,
      startY + 40,
      { align: 'right' },
    );
    doc
      .fillColor(BRAND_GOLD)
      .fontSize(8.5)
      .text('Connect • Buy • Grow', 170, startY + 54, { align: 'right' });

    const ruleY = startY + 78;
    doc.moveTo(40, ruleY).lineTo(555, ruleY).lineWidth(2).strokeColor(BRAND_NAVY).stroke();
    doc.moveTo(40, ruleY + 3).lineTo(555, ruleY + 3).lineWidth(1).strokeColor(BRAND_GOLD).stroke();

    doc.y = ruleY + 16;
    doc
      .fillColor(BRAND_NAVY)
      .fontSize(13)
      .text(documentTitle, 40, doc.y, { align: 'center' });
    doc.fillColor('#0F172A').moveDown(0.75);
  }

  private styleExcelBrandHeader(
    wb: ExcelJS.Workbook,
    sheet: ExcelJS.Worksheet,
    title: string,
    shopName: string,
    columnCount: number,
  ) {
    // Insert 4 top header rows for logo & brand title
    sheet.spliceRows(1, 0, [], [], [], []);
    sheet.getRow(1).height = 24;
    sheet.getRow(2).height = 22;
    sheet.getRow(3).height = 20;
    sheet.getRow(4).height = 8;

    const endColLetter = String.fromCharCode(64 + Math.max(columnCount, 4));
    sheet.mergeCells(`C1:${endColLetter}1`);
    sheet.mergeCells(`C2:${endColLetter}2`);
    sheet.mergeCells(`C3:${endColLetter}3`);

    const c1 = sheet.getCell('C1');
    c1.value = `${shopName} — Official Financial Report`;
    c1.font = { bold: true, size: 14, color: { argb: 'FF0B2A6B' } };
    c1.alignment = { vertical: 'middle', horizontal: 'left' };

    const c2 = sheet.getCell('C2');
    c2.value = title;
    c2.font = { bold: true, size: 11, color: { argb: 'FFB8860B' } };
    c2.alignment = { vertical: 'middle', horizontal: 'left' };

    const c3 = sheet.getCell('C3');
    c3.value = 'Rajeshwar Mobile • Connect • Buy • Grow';
    c3.font = { italic: true, size: 9, color: { argb: 'FF475569' } };

    if (this.logoBuffer) {
      const imgId = wb.addImage({
        buffer: this.logoBuffer as never,
        extension: 'png',
      });
      sheet.addImage(imgId, {
        tl: { col: 0, row: 0 },
        ext: { width: 105, height: 70 },
      });
    }

    // Style the table header row (row 5) in Navy Blue & Gold
    const headerRow = sheet.getRow(5);
    headerRow.height = 22;
    headerRow.eachCell((cell) => {
      cell.fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: { argb: 'FF0B2A6B' },
      };
      cell.font = { bold: true, color: { argb: 'FFF2C94C' }, size: 10 };
      cell.alignment = { vertical: 'middle' };
    });
  }

  async generateTransactionReceiptPdf(transactionId: string): Promise<Buffer> {
    const txn = await this.prisma.transaction.findUnique({
      where: { id: transactionId },
      include: {
        account: true,
        category: true,
        customer: true,
        supplier: true,
        creator: { select: { fullName: true } },
      },
    });
    if (!txn) throw new NotFoundException('Transaction not found');
    const shop = await this.prisma.shopSetting.findFirst();

    return this.buildPdfBuffer((doc) => {
      this.drawPdfBrandHeader(doc, shop, 'OFFICIAL PAYMENT / TRANSACTION RECEIPT');

      doc.fontSize(11);
      doc.text(`Transaction No: ${txn.transactionNo}`);
      doc.text(`Date: ${txn.txnDate.toISOString().slice(0, 10)}`);
      doc.text(`Type: ${txn.flowType} (${txn.category?.nameEn ?? txn.subType})`);
      doc.text(`Payment Method: ${txn.paymentMethod} (${txn.account.name})`);
      if (txn.customer) doc.text(`Customer: ${txn.customer.name} (${txn.customer.mobile})`);
      if (txn.supplier) doc.text(`Supplier: ${txn.supplier.name}`);
      if (txn.referenceNo) doc.text(`Reference No: ${txn.referenceNo}`);
      doc.moveDown(0.5);
      doc
        .fillColor(BRAND_NAVY)
        .fontSize(14)
        .text(`Amount: Rs. ${formatINR(txn.amount.toString(), false)}`);
      doc.fillColor('#0F172A').fontSize(11).moveDown(0.5);
      doc.text(`Description: ${txn.description}`);
      if (txn.notes) doc.text(`Notes: ${txn.notes}`);
      doc.moveDown();
      doc.fontSize(9).fillColor('#475569').text(`Recorded by: ${txn.creator.fullName} | Status: ${txn.status}`);
    });
  }

  async generateSaleInvoicePdf(saleId: string): Promise<Buffer> {
    const sale = await this.prisma.sale.findUnique({
      where: { id: saleId },
      include: {
        customer: true,
        items: true,
        financeSale: { include: { financeCompany: true } },
      },
    });
    if (!sale) throw new NotFoundException('Sale not found');
    const shop = await this.prisma.shopSetting.findFirst();

    return this.buildPdfBuffer((doc) => {
      this.drawPdfBrandHeader(doc, shop, 'TAX / RETAIL SALES INVOICE');

      doc.fontSize(10);
      doc.text(`Invoice No: ${sale.invoiceNo}    Date: ${sale.saleDate.toISOString().slice(0, 10)}`);
      doc.text(`Customer: ${sale.customer.name} (${sale.customer.mobile})`);
      if (sale.customer.address) doc.text(`Address: ${sale.customer.address}`);
      doc.text(`Sale Type: ${sale.saleType} | Payment Status: ${sale.paymentStatus}`);
      doc.moveDown();

      doc.fontSize(11).fillColor(BRAND_NAVY).text('Items:', { underline: true });
      doc.fontSize(10).fillColor('#0F172A');
      sale.items.forEach((item, idx) => {
        doc.text(
          `${idx + 1}. ${item.brand} ${item.model}${item.imeiSnapshot ? ' | IMEI: ' + item.imeiSnapshot : ''} x${item.quantity} = Rs. ${formatINR(item.lineTotal.toString(), false)}`,
        );
      });
      doc.moveDown();
      doc.text(`Subtotal: Rs. ${formatINR(sale.subtotal.toString(), false)}`);
      doc.text(`Discount: Rs. ${formatINR(sale.discountAmount.toString(), false)}`);
      doc.fontSize(12).fillColor(BRAND_NAVY).text(`Total Amount: Rs. ${formatINR(sale.totalAmount.toString(), false)}`);
      doc.fontSize(10).fillColor('#0F172A');
      doc.text(`Paid Amount: Rs. ${formatINR(sale.paidAmount.toString(), false)}`);
      doc.text(`Balance Due: Rs. ${formatINR(sale.balanceDue.toString(), false)}`);

      if (sale.financeSale) {
        doc.moveDown(0.5);
        doc.text(
          `Finance Mode: ${sale.financeSale.fundingMode}${sale.financeSale.financeCompany ? ' (' + sale.financeSale.financeCompany.name + ')' : ''} | Principal: Rs. ${formatINR(sale.financeSale.financePrincipal.toString(), false)}`,
        );
      }
    });
  }

  async generateCustomerStatementPdf(customerId: string): Promise<Buffer> {
    const details = await this.customersService.getCustomerDetails(customerId);
    const shop = await this.prisma.shopSetting.findFirst();

    return this.buildPdfBuffer((doc) => {
      this.drawPdfBrandHeader(doc, shop, 'CUSTOMER ACCOUNT STATEMENT (UDHAAR LEDGER)');
      doc.fontSize(10);
      doc.text(`Customer: ${details.customer.name} (${details.customer.customerCode})`);
      doc.text(`Mobile: ${details.customer.mobile}`);
      doc.fillColor(BRAND_NAVY).text(`Current Outstanding Balance: Rs. ${formatINR(details.outstandingBalance, false)}`);
      doc.fillColor('#0F172A').moveDown();

      doc.fontSize(10).text('Date       | Type        | Debit (Rs.)  | Credit (Rs.) | Balance (Rs.) | Notes');
      doc.text('----------------------------------------------------------------------------------------');
      for (const row of details.ledger) {
        const d = row.entryDate.toISOString().slice(0, 10);
        doc.text(
          `${d} | ${row.entryType.padEnd(11)} | ${formatINR(row.debitAmount.toString(), false).padStart(12)} | ${formatINR(row.creditAmount.toString(), false).padStart(12)} | ${formatINR(row.runningBalance.toString(), false).padStart(13)} | ${row.notes ?? ''}`,
        );
      }
    });
  }

  async generateHisabPdf(from?: string, to?: string): Promise<Buffer> {
    const hisab = await this.hisabService.listEntries({ from, to, limit: 500 });
    const shop = await this.prisma.shopSetting.findFirst();

    return this.buildPdfBuffer((doc) => {
      this.drawPdfBrandHeader(doc, shop, `DAILY HISAB-KITAB REGISTER (${from ?? 'All'} to ${to ?? 'All'})`);
      doc.fontSize(10);
      doc.text(
        `Total Received: Rs. ${formatINR(hisab.summary.totalReceived, false)} | Total Paid: Rs. ${formatINR(hisab.summary.totalPaid, false)} | Net Movement: Rs. ${formatINR(hisab.summary.netMovement, false)}`,
      );
      doc.moveDown();

      for (const item of hisab.items) {
        const d = item.txnDate.toISOString().slice(0, 10);
        doc.text(
          `${d} | ${item.transactionNo} | ${item.flowType.padEnd(8)} | ${item.paymentMethod.padEnd(4)} | Rs. ${formatINR(item.amount.toString(), false).padStart(11)} | ${item.description}`,
        );
      }
    });
  }

  async generateHisabExcel(from?: string, to?: string): Promise<Buffer> {
    const hisab = await this.hisabService.listEntries({ from, to, limit: 1000 });
    const shop = await this.prisma.shopSetting.findFirst();
    const wb = new ExcelJS.Workbook();
    wb.creator = shop?.shopName ?? 'Rajeshwar Mobile';
    const sheet = wb.addWorksheet('Daily Hisab-Kitab');

    sheet.columns = [
      { header: 'Txn No', key: 'transactionNo', width: 20 },
      { header: 'Date', key: 'date', width: 14 },
      { header: 'Flow', key: 'flowType', width: 12 },
      { header: 'Category', key: 'category', width: 24 },
      { header: 'Method', key: 'paymentMethod', width: 10 },
      { header: 'Account', key: 'account', width: 22 },
      { header: 'Amount (INR)', key: 'amount', width: 16 },
      { header: 'Description', key: 'description', width: 35 },
      { header: 'Status', key: 'status', width: 12 },
    ];

    for (const row of hisab.items) {
      sheet.addRow({
        transactionNo: row.transactionNo,
        date: row.txnDate.toISOString().slice(0, 10),
        flowType: row.flowType,
        category: row.category?.nameEn ?? row.subType,
        paymentMethod: row.paymentMethod,
        account: row.account.name,
        amount: Number(row.amount.toString()),
        description: row.description,
        status: row.status,
      });
    }

    this.styleExcelBrandHeader(
      wb,
      sheet,
      `Daily Hisab-Kitab Register (${from ?? 'All'} to ${to ?? 'All'})`,
      shop?.shopName ?? 'Rajeshwar Mobile',
      9,
    );

    const buf = await wb.xlsx.writeBuffer();
    return Buffer.from(buf);
  }

  async generateFinancialsExcel(from?: string, to?: string): Promise<Buffer> {
    const [pnl, bs, tb, shop] = await Promise.all([
      this.accountingService.getProfitAndLoss(from, to),
      this.accountingService.getBalanceSheet(to),
      this.accountingService.getTrialBalance(to),
      this.prisma.shopSetting.findFirst(),
    ]);

    const shopName = shop?.shopName ?? 'Rajeshwar Mobile';
    const wb = new ExcelJS.Workbook();
    wb.creator = shopName;

    const pnlSheet = wb.addWorksheet('Profit & Loss');
    pnlSheet.columns = [
      { width: 18 },
      { width: 14 },
      { width: 36 },
      { width: 18 },
    ];
    pnlSheet.addRow(['Section', 'Code', 'Account', 'Amount (INR)']);
    for (const i of pnl.incomeItems) pnlSheet.addRow(['Income', i.code, i.nameEn, Number(i.amount)]);
    for (const c of pnl.cogsItems) pnlSheet.addRow(['COGS', c.code, c.nameEn, Number(c.amount)]);
    for (const e of pnl.expenseItems) pnlSheet.addRow(['Expense', e.code, e.nameEn, Number(e.amount)]);
    pnlSheet.addRow(['Summary', '', 'Gross Profit', Number(pnl.grossProfit)]);
    pnlSheet.addRow(['Summary', '', 'Net Profit', Number(pnl.netProfit)]);
    this.styleExcelBrandHeader(wb, pnlSheet, 'Profit & Loss Statement', shopName, 4);

    const bsSheet = wb.addWorksheet('Balance Sheet');
    bsSheet.columns = [
      { width: 18 },
      { width: 14 },
      { width: 36 },
      { width: 18 },
    ];
    bsSheet.addRow(['Class', 'Code', 'Account', 'Amount (INR)']);
    for (const a of bs.assets) bsSheet.addRow(['Asset', a.code, a.nameEn, Number(a.amount)]);
    for (const l of bs.liabilities) bsSheet.addRow(['Liability', l.code, l.nameEn, Number(l.amount)]);
    for (const q of bs.equity) bsSheet.addRow(['Equity', q.code, q.nameEn, Number(q.amount)]);
    bsSheet.addRow(['Equity', '', 'Current Period Profit', Number(bs.currentPeriodProfit)]);
    this.styleExcelBrandHeader(wb, bsSheet, 'Balance Sheet', shopName, 4);

    const tbSheet = wb.addWorksheet('Trial Balance');
    tbSheet.columns = [
      { width: 14 },
      { width: 36 },
      { width: 18 },
      { width: 18 },
    ];
    tbSheet.addRow(['Code', 'Account', 'Debit Balance', 'Credit Balance']);
    for (const r of tb.rows) {
      tbSheet.addRow([r.code, r.nameEn, Number(r.debitBalance), Number(r.creditBalance)]);
    }
    this.styleExcelBrandHeader(wb, tbSheet, 'Trial Balance', shopName, 4);

    const buf = await wb.xlsx.writeBuffer();
    return Buffer.from(buf);
  }
}
