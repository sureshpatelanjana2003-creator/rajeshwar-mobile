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
import {
  CreateStaffDto,
  ResetStaffPasswordDto,
  UpdateStaffPermissionsDto,
  UpdateStaffStatusDto,
} from './dto/staff.dto';
import { StaffService } from './staff.service';

@ApiTags('Staff & RBAC')
@ApiBearerAuth()
@Controller('staff')
export class StaffController {
  constructor(private readonly staffService: StaffService) {}

  @RequirePermissions('staff.manage')
  @Get('permissions')
  async listPermissions() {
    const data = await this.staffService.listPermissions();
    return { success: true, data };
  }

  @RequirePermissions('staff.manage')
  @Get()
  async listUsers() {
    const data = await this.staffService.listUsers();
    return { success: true, data };
  }

  @RequireRoles('OWNER')
  @RequirePermissions('staff.manage')
  @Post()
  async createStaff(
    @Body() dto: CreateStaffDto,
    @CurrentUser() user: AuthUser,
  ) {
    const data = await this.staffService.createStaff(dto, user.id);
    return { success: true, data };
  }

  @RequireRoles('OWNER')
  @RequirePermissions('staff.manage')
  @Patch(':id/permissions')
  async updatePermissions(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateStaffPermissionsDto,
    @CurrentUser() user: AuthUser,
  ) {
    const data = await this.staffService.updatePermissions(id, dto, user.id);
    return { success: true, data };
  }

  @RequireRoles('OWNER')
  @RequirePermissions('staff.manage')
  @Patch(':id/status')
  async updateStatus(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateStaffStatusDto,
    @CurrentUser() user: AuthUser,
  ) {
    const data = await this.staffService.updateStatus(id, dto.isActive, user.id);
    return { success: true, data };
  }

  @RequireRoles('OWNER')
  @RequirePermissions('staff.manage')
  @Patch(':id/password')
  async resetPassword(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ResetStaffPasswordDto,
    @CurrentUser() user: AuthUser,
  ) {
    const data = await this.staffService.resetPassword(id, dto.newPassword, user.id);
    return { success: true, data };
  }
}
