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
  CollectCustomerPaymentDto,
  CreateCustomerDto,
  RecordUdhaarCreditDto,
  UpdateCustomerDto,
} from './dto/customers.dto';
import { CustomersService } from './customers.service';

@ApiTags('Customers & Udhaar')
@ApiBearerAuth()
@Controller('customers')
export class CustomersController {
  constructor(private readonly customersService: CustomersService) {}

  @RequirePermissions('customer.view')
  @Get()
  async list(
    @Query('search') search?: string,
    @Query('onlyWithDue') onlyWithDue?: string,
  ) {
    const data = await this.customersService.listCustomers(
      search,
      onlyWithDue === 'true',
    );
    return { success: true, data };
  }

  @RequirePermissions('customer.view')
  @Get('overdue')
  async getOverdue() {
    const data = await this.customersService.getOverdueCustomers();
    return { success: true, data };
  }

  @RequirePermissions('customer.create')
  @Post()
  async create(
    @Body() dto: CreateCustomerDto,
    @CurrentUser() user: AuthUser,
  ) {
    const data = await this.customersService.createCustomer(dto, user.id);
    return { success: true, data };
  }

  @RequirePermissions('customer.view')
  @Get(':id')
  async getOne(@Param('id', ParseUUIDPipe) id: string) {
    const data = await this.customersService.getCustomerDetails(id);
    return { success: true, data };
  }

  @RequirePermissions('customer.create')
  @Patch(':id')
  async update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateCustomerDto,
    @CurrentUser() user: AuthUser,
  ) {
    const data = await this.customersService.updateCustomer(id, dto, user.id);
    return { success: true, data };
  }

  @RequirePermissions('udhaar.manage')
  @Post(':id/udhaar')
  async recordUdhaar(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: RecordUdhaarCreditDto,
    @CurrentUser() user: AuthUser,
  ) {
    const data = await this.customersService.recordUdhaarCredit(id, dto, user.id);
    return { success: true, data };
  }

  @RequirePermissions('udhaar.manage')
  @Post(':id/payments')
  async collectPayment(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CollectCustomerPaymentDto,
    @CurrentUser() user: AuthUser,
  ) {
    const data = await this.customersService.collectPayment(id, dto, user.id);
    return { success: true, data };
  }
}
