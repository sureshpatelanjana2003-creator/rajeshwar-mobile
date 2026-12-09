import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { RequirePermissions, RequireRoles } from '../../common/decorators/auth.decorators';
import { AuthUser, CurrentUser } from '../../common/decorators/current-user.decorator';
import { ApproveRejectExpenseDto, CreateExpenseDto } from './dto/expenses.dto';
import { ExpensesService } from './expenses.service';

@ApiTags('Expenses')
@ApiBearerAuth()
@Controller('expenses')
export class ExpensesController {
  constructor(private readonly expensesService: ExpensesService) {}

  @RequirePermissions('expense.view')
  @Get()
  async list(
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('categoryId') categoryId?: string,
    @Query('approvalStatus') approvalStatus?: string,
  ) {
    const data = await this.expensesService.listExpenses({
      from,
      to,
      categoryId,
      approvalStatus,
    });
    return { success: true, data };
  }

  @RequirePermissions('expense.create')
  @Post()
  async create(
    @Body() dto: CreateExpenseDto,
    @CurrentUser() user: AuthUser,
  ) {
    const data = await this.expensesService.createExpense(dto, user);
    return { success: true, data };
  }

  @RequireRoles('OWNER')
  @RequirePermissions('expense.approve')
  @Post(':id/approve')
  async approve(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ApproveRejectExpenseDto,
    @CurrentUser() user: AuthUser,
  ) {
    const data = await this.expensesService.approveOrReject(
      id,
      dto.decision,
      user.id,
    );
    return { success: true, data };
  }

  @RequirePermissions('expense.create')
  @Post(':id/receipt')
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: 5 * 1024 * 1024 },
    }),
  )
  async uploadReceipt(
    @Param('id', ParseUUIDPipe) id: string,
    @UploadedFile() file: { originalname: string; mimetype: string; size: number; buffer: Buffer },
    @CurrentUser() user: AuthUser,
  ) {
    if (!file) {
      throw new BadRequestException('Receipt file is required');
    }
    const data = await this.expensesService.attachReceipt(id, file, user.id);
    return { success: true, data };
  }
}
