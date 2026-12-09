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
import { TransactionFlowType } from '@prisma/client';
import { RequirePermissions } from '../../common/decorators/auth.decorators';
import { AuthUser, CurrentUser } from '../../common/decorators/current-user.decorator';
import {
  CreateHisabEntryDto,
  ReverseHisabDto,
  UpdateHisabMetaDto,
} from './dto/hisab.dto';
import { HisabService } from './hisab.service';

@ApiTags('Daily Hisab-Kitab')
@ApiBearerAuth()
@Controller('hisab')
export class HisabController {
  constructor(private readonly hisabService: HisabService) {}

  @RequirePermissions('hisab.view')
  @Get('categories')
  async listCategories() {
    const data = await this.hisabService.listCategories();
    return { success: true, data };
  }

  @RequirePermissions('hisab.view')
  @Get()
  async listEntries(
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('flowType') flowType?: TransactionFlowType,
    @Query('paymentMethod') paymentMethod?: 'CASH' | 'UPI' | 'BANK',
    @Query('categoryId') categoryId?: string,
    @Query('search') search?: string,
  ) {
    const data = await this.hisabService.listEntries({
      from,
      to,
      flowType,
      paymentMethod,
      categoryId,
      search,
    });
    return { success: true, data };
  }

  @RequirePermissions('hisab.view')
  @Get(':id')
  async getById(@Param('id', ParseUUIDPipe) id: string) {
    const data = await this.hisabService.getById(id);
    return { success: true, data };
  }

  @RequirePermissions('hisab.create')
  @Post()
  async createEntry(
    @Body() dto: CreateHisabEntryDto,
    @CurrentUser() user: AuthUser,
  ) {
    const data = await this.hisabService.createEntry(dto, user.id);
    return { success: true, data };
  }

  @RequirePermissions('hisab.edit')
  @Patch(':id')
  async updateMeta(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateHisabMetaDto,
    @CurrentUser() user: AuthUser,
  ) {
    const data = await this.hisabService.updateMeta(id, dto, user.id);
    return { success: true, data };
  }

  @RequirePermissions('hisab.reverse')
  @Post(':id/reverse')
  async reverseEntry(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ReverseHisabDto,
    @CurrentUser() user: AuthUser,
  ) {
    const data = await this.hisabService.reverseEntry(id, dto.reason, user.id);
    return { success: true, data };
  }
}
