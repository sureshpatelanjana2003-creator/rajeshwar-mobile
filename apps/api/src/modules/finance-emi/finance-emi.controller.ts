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
  CollectEmiInstallmentDto,
  CreateFinanceCompanyDto,
  PreviewEmiDto,
  SettleFinanceSaleDto,
  UpdateFinanceCompanyDto,
} from './dto/finance-emi.dto';
import { FinanceEmiService } from './finance-emi.service';

@ApiTags('Finance Companies & EMI')
@ApiBearerAuth()
@Controller('finance')
export class FinanceEmiController {
  constructor(private readonly financeEmiService: FinanceEmiService) {}

  @RequirePermissions('emi.view')
  @Get('companies')
  async listCompanies() {
    const data = await this.financeEmiService.listFinanceCompanies();
    return { success: true, data };
  }

  @RequirePermissions('finance_company.manage')
  @Post('companies')
  async createCompany(
    @Body() dto: CreateFinanceCompanyDto,
    @CurrentUser() user: AuthUser,
  ) {
    const data = await this.financeEmiService.createFinanceCompany(dto, user.id);
    return { success: true, data };
  }

  @RequirePermissions('finance_company.manage')
  @Patch('companies/:id')
  async updateCompany(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateFinanceCompanyDto,
    @CurrentUser() user: AuthUser,
  ) {
    const data = await this.financeEmiService.updateFinanceCompany(id, dto, user.id);
    return { success: true, data };
  }

  @RequirePermissions('emi.view')
  @Post('emi/preview')
  previewEmi(@Body() dto: PreviewEmiDto) {
    const data = this.financeEmiService.previewEmi(dto);
    return { success: true, data };
  }

  @RequirePermissions('emi.view')
  @Get('sales')
  async listFinanceSales() {
    const data = await this.financeEmiService.listFinanceSales();
    return { success: true, data };
  }

  @RequirePermissions('emi.view')
  @Get('emi/plans')
  async listEmiPlans(@Query('status') status?: 'ACTIVE' | 'COMPLETED' | 'DEFAULTED') {
    const data = await this.financeEmiService.listEmiPlans(status);
    return { success: true, data };
  }

  @RequirePermissions('emi.view')
  @Get('emi/overdue')
  async getOverdueInstallments() {
    const data = await this.financeEmiService.getOverdueInstallments();
    return { success: true, data };
  }

  @RequirePermissions('emi.collect')
  @Post('emi/installments/:installmentId/collect')
  async collectInstallment(
    @Param('installmentId', ParseUUIDPipe) installmentId: string,
    @Body() dto: CollectEmiInstallmentDto,
    @CurrentUser() user: AuthUser,
  ) {
    const data = await this.financeEmiService.collectInstallment(
      installmentId,
      dto,
      user.id,
    );
    return { success: true, data };
  }

  @RequirePermissions('finance_company.manage')
  @Post('settlements')
  async settleFinanceSale(
    @Body() dto: SettleFinanceSaleDto,
    @CurrentUser() user: AuthUser,
  ) {
    const data = await this.financeEmiService.settleFinanceSale(dto, user.id);
    return { success: true, data };
  }
}
