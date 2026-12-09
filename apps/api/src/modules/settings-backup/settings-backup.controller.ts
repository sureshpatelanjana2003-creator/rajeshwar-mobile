import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { RequirePermissions, RequireRoles } from '../../common/decorators/auth.decorators';
import { AuthUser, CurrentUser } from '../../common/decorators/current-user.decorator';
import { CreateLoanDto, UpdateShopSettingsDto } from './dto/settings-backup.dto';
import { SettingsBackupService } from './settings-backup.service';

@ApiTags('Settings, Loans & Backups')
@ApiBearerAuth()
@Controller()
export class SettingsBackupController {
  constructor(private readonly service: SettingsBackupService) {}

  @Get('settings/shop')
  async getShopSettings() {
    const data = await this.service.getShopSettings();
    return { success: true, data };
  }

  @RequireRoles('OWNER')
  @RequirePermissions('settings.manage')
  @Patch('settings/shop')
  async updateShopSettings(
    @Body() dto: UpdateShopSettingsDto,
    @CurrentUser() user: AuthUser,
  ) {
    const data = await this.service.updateShopSettings(dto, user.id);
    return { success: true, data };
  }

  @RequireRoles('OWNER')
  @RequirePermissions('audit.view')
  @Get('settings/audit-logs')
  async listAuditLogs() {
    const data = await this.service.listAuditLogs();
    return { success: true, data };
  }

  @RequirePermissions('accounting.view')
  @Get('loans')
  async listLoans() {
    const data = await this.service.listLoans();
    return { success: true, data };
  }

  @RequireRoles('OWNER')
  @RequirePermissions('hisab.create')
  @Post('loans')
  async createLoan(
    @Body() dto: CreateLoanDto,
    @CurrentUser() user: AuthUser,
  ) {
    const data = await this.service.createLoan(dto, user.id);
    return { success: true, data };
  }

  @RequireRoles('OWNER')
  @RequirePermissions('backup.manage')
  @Get('backups')
  async listBackups() {
    const data = await this.service.listBackups();
    return { success: true, data };
  }

  @RequireRoles('OWNER')
  @RequirePermissions('backup.manage')
  @Post('backups')
  async createBackup(@CurrentUser() user: AuthUser) {
    const data = await this.service.createBackup(user.id);
    return { success: true, data };
  }

  @RequireRoles('OWNER')
  @RequirePermissions('backup.manage')
  @Post('backups/:id/restore')
  async restoreBackup(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthUser,
  ) {
    const data = await this.service.restoreBackup(id, user.id);
    return { success: true, data };
  }
}
