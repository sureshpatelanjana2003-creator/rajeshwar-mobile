import { Controller, Get, Param, ParseUUIDPipe, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { RequirePermissions } from '../../common/decorators/auth.decorators';
import { AccountingService } from './accounting.service';

@ApiTags('Accounting & Ledger')
@ApiBearerAuth()
@Controller('accounting')
export class AccountingController {
  constructor(private readonly accountingService: AccountingService) {}

  @RequirePermissions('accounting.view')
  @Get('coa')
  async getCoa() {
    const data = await this.accountingService.getChartOfAccounts();
    return { success: true, data };
  }

  @RequirePermissions('accounting.view')
  @Get('journal-entries')
  async getJournalEntries(
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('sourceType') sourceType?: string,
  ) {
    const data = await this.accountingService.getJournalEntries({
      from,
      to,
      sourceType,
    });
    return { success: true, data };
  }

  @RequirePermissions('accounting.view')
  @Get('ledger/:coaId')
  async getGeneralLedger(
    @Param('coaId', ParseUUIDPipe) coaId: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
  ) {
    const data = await this.accountingService.getGeneralLedger(coaId, from, to);
    return { success: true, data };
  }

  @RequirePermissions('accounting.view')
  @Get('trial-balance')
  async getTrialBalance(@Query('asOf') asOf?: string) {
    const data = await this.accountingService.getTrialBalance(asOf);
    return { success: true, data };
  }

  @RequirePermissions('accounting.view')
  @Get('profit-and-loss')
  async getProfitAndLoss(
    @Query('from') from?: string,
    @Query('to') to?: string,
  ) {
    const data = await this.accountingService.getProfitAndLoss(from, to);
    return { success: true, data };
  }

  @RequirePermissions('accounting.view')
  @Get('balance-sheet')
  async getBalanceSheet(@Query('asOf') asOf?: string) {
    const data = await this.accountingService.getBalanceSheet(asOf);
    return { success: true, data };
  }
}
