import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { RequirePermissions } from '../../common/decorators/auth.decorators';
import { AuthUser, CurrentUser } from '../../common/decorators/current-user.decorator';
import { CreateSaleDto } from './dto/sales.dto';
import { SalesService } from './sales.service';

@ApiTags('Mobile Sales')
@ApiBearerAuth()
@Controller('sales')
export class SalesController {
  constructor(private readonly salesService: SalesService) {}

  @RequirePermissions('sales.view')
  @Get()
  async list(
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('saleType') saleType?: string,
    @Query('paymentStatus') paymentStatus?: string,
    @Query('search') search?: string,
  ) {
    const data = await this.salesService.listSales({
      from,
      to,
      saleType,
      paymentStatus,
      search,
    });
    return { success: true, data };
  }

  @RequirePermissions('sales.view')
  @Get(':id')
  async getById(@Param('id', ParseUUIDPipe) id: string) {
    const data = await this.salesService.getSaleById(id);
    return { success: true, data };
  }

  @RequirePermissions('sales.create')
  @Post()
  async create(
    @Body() dto: CreateSaleDto,
    @CurrentUser() user: AuthUser,
  ) {
    const data = await this.salesService.createSale(dto, user.id);
    return { success: true, data };
  }
}
