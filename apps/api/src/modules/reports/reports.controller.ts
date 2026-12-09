import { Controller, Get, Param, ParseUUIDPipe, Query, Res } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Response } from 'express';
import { RequirePermissions } from '../../common/decorators/auth.decorators';
import { ReportsService } from './reports.service';

@ApiTags('Reports & Exports')
@ApiBearerAuth()
@Controller('reports')
export class ReportsController {
  constructor(private readonly reportsService: ReportsService) {}

  @RequirePermissions('hisab.view')
  @Get('receipts/:transactionId/pdf')
  async getReceiptPdf(
    @Param('transactionId', ParseUUIDPipe) transactionId: string,
    @Res() res: Response,
  ) {
    const buffer = await this.reportsService.generateTransactionReceiptPdf(transactionId);
    res.set({
      'Content-Type': 'application/pdf',
      'Content-Disposition': `attachment; filename="receipt-${transactionId}.pdf"`,
    });
    res.send(buffer);
  }

  @RequirePermissions('sales.view')
  @Get('sales/:saleId/invoice.pdf')
  async getSaleInvoicePdf(
    @Param('saleId', ParseUUIDPipe) saleId: string,
    @Res() res: Response,
  ) {
    const buffer = await this.reportsService.generateSaleInvoicePdf(saleId);
    res.set({
      'Content-Type': 'application/pdf',
      'Content-Disposition': `attachment; filename="invoice-${saleId}.pdf"`,
    });
    res.send(buffer);
  }

  @RequirePermissions('customer.view')
  @Get('customers/:customerId/statement.pdf')
  async getCustomerStatementPdf(
    @Param('customerId', ParseUUIDPipe) customerId: string,
    @Res() res: Response,
  ) {
    const buffer = await this.reportsService.generateCustomerStatementPdf(customerId);
    res.set({
      'Content-Type': 'application/pdf',
      'Content-Disposition': `attachment; filename="statement-${customerId}.pdf"`,
    });
    res.send(buffer);
  }

  @RequirePermissions('hisab.view')
  @Get('hisab/pdf')
  async getHisabPdf(
    @Res() res: Response,
    @Query('from') from?: string,
    @Query('to') to?: string,
  ) {
    const buffer = await this.reportsService.generateHisabPdf(from, to);
    res.set({
      'Content-Type': 'application/pdf',
      'Content-Disposition': 'attachment; filename="daily-hisab.pdf"',
    });
    res.send(buffer);
  }

  @RequirePermissions('hisab.view')
  @Get('hisab/excel')
  async getHisabExcel(
    @Res() res: Response,
    @Query('from') from?: string,
    @Query('to') to?: string,
  ) {
    const buffer = await this.reportsService.generateHisabExcel(from, to);
    res.set({
      'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': 'attachment; filename="daily-hisab.xlsx"',
    });
    res.send(buffer);
  }

  @RequirePermissions('reports.export')
  @Get('financials/excel')
  async getFinancialsExcel(
    @Res() res: Response,
    @Query('from') from?: string,
    @Query('to') to?: string,
  ) {
    const buffer = await this.reportsService.generateFinancialsExcel(from, to);
    res.set({
      'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': 'attachment; filename="financial-statements.xlsx"',
    });
    res.send(buffer);
  }
}
