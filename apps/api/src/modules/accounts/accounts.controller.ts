import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { RequirePermissions } from '../../common/decorators/auth.decorators';
import { AuthUser, CurrentUser } from '../../common/decorators/current-user.decorator';
import {
  BankReconciliationDto,
  CreateAccountDto,
  DailyClosingDto,
  ToggleAccountStatusDto,
  TransferFundsDto,
} from './dto/accounts.dto';
import { AccountsService } from './accounts.service';

@ApiTags('Cash, UPI & Bank Accounts')
@ApiBearerAuth()
@Controller('accounts')
export class AccountsController {
  constructor(private readonly accountsService: AccountsService) {}

  @RequirePermissions('account.view')
  @Get()
  async listAccounts(@Query('includeInactive') includeInactive?: string) {
    const data = await this.accountsService.listAccounts(includeInactive === 'true');
    return { success: true, data };
  }

  @RequirePermissions('account.view')
  @Get('summary')
  async getSummary() {
    const data = await this.accountsService.getSummaryBalances();
    return { success: true, data };
  }

  @RequirePermissions('settings.manage')
  @Post()
  async createAccount(
    @Body() dto: CreateAccountDto,
    @CurrentUser() user: AuthUser,
  ) {
    const data = await this.accountsService.createAccount(dto, user.id);
    return { success: true, data };
  }

  @RequirePermissions('account.transfer')
  @Post('transfer')
  async transferFunds(
    @Body() dto: TransferFundsDto,
    @CurrentUser() user: AuthUser,
  ) {
    const data = await this.accountsService.transferFunds(dto, user.id);
    return { success: true, data };
  }

  @RequirePermissions('account.view')
  @Get(':id/statement')
  async getStatement(
    @Param('id', ParseUUIDPipe) id: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
  ) {
    const data = await this.accountsService.getAccountStatement(id, from, to);
    return { success: true, data };
  }

  @RequirePermissions('account.closing')
  @Post('daily-closing')
  async createDailyClosing(
    @Body() dto: DailyClosingDto,
    @CurrentUser() user: AuthUser,
  ) {
    const data = await this.accountsService.createDailyClosing(dto, user.id);
    return { success: true, data };
  }

  @RequirePermissions('account.view')
  @Get('daily-closings')
  async listDailyClosings() {
    const data = await this.accountsService.listDailyClosings();
    return { success: true, data };
  }

  @RequirePermissions('account.closing')
  @Post('reconciliations')
  async createReconciliation(
    @Body() dto: BankReconciliationDto,
    @CurrentUser() user: AuthUser,
  ) {
    const data = await this.accountsService.createReconciliation(dto, user.id);
    return { success: true, data };
  }

  @RequirePermissions('account.view')
  @Get('reconciliations')
  async listReconciliations() {
    const data = await this.accountsService.listReconciliations();
    return { success: true, data };
  }

  @RequirePermissions('settings.manage')
  @Patch(':id/status')
  async toggleStatus(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ToggleAccountStatusDto,
    @CurrentUser() user: AuthUser,
  ) {
    const data = await this.accountsService.toggleStatus(id, dto.isActive, user.id);
    return { success: true, data };
  }
}
