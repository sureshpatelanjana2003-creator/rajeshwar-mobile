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
  CreatePurchaseDto,
  CreateSupplierDto,
  UpdateSupplierDto,
} from './dto/suppliers.dto';
import { SuppliersService } from './suppliers.service';

@ApiTags('Suppliers & Inventory')
@ApiBearerAuth()
@Controller('suppliers')
export class SuppliersController {
  constructor(private readonly suppliersService: SuppliersService) {}

  @RequirePermissions('supplier.manage')
  @Get()
  async list(@Query('search') search?: string) {
    const data = await this.suppliersService.listSuppliers(search);
    return { success: true, data };
  }

  @RequirePermissions('sales.view')
  @Get('inventory/imei')
  async listInventory(@Query('status') status?: 'IN_STOCK' | 'SOLD' | 'RETURNED') {
    const data = await this.suppliersService.listInventoryImei(status);
    return { success: true, data };
  }

  @RequirePermissions('supplier.manage')
  @Post()
  async create(
    @Body() dto: CreateSupplierDto,
    @CurrentUser() user: AuthUser,
  ) {
    const data = await this.suppliersService.createSupplier(dto, user.id);
    return { success: true, data };
  }

  @RequirePermissions('supplier.manage')
  @Get(':id')
  async getOne(@Param('id', ParseUUIDPipe) id: string) {
    const data = await this.suppliersService.getSupplierDetails(id);
    return { success: true, data };
  }

  @RequirePermissions('supplier.manage')
  @Patch(':id')
  async update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateSupplierDto,
    @CurrentUser() user: AuthUser,
  ) {
    const data = await this.suppliersService.updateSupplier(id, dto, user.id);
    return { success: true, data };
  }

  @RequirePermissions('purchase.manage')
  @Post('purchases')
  async createPurchase(
    @Body() dto: CreatePurchaseDto,
    @CurrentUser() user: AuthUser,
  ) {
    const data = await this.suppliersService.createPurchase(dto, user.id);
    return { success: true, data };
  }
}
