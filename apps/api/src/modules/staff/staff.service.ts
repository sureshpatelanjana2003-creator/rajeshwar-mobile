import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../../common/audit/audit.service';
import { hashPassword } from '../../common/security/password.util';
import {
  CreateStaffDto,
  UpdateStaffPermissionsDto,
} from './dto/staff.dto';

@Injectable()
export class StaffService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
  ) {}

  async listPermissions() {
    return this.prisma.permission.findMany({
      orderBy: [{ module: 'asc' }, { code: 'asc' }],
    });
  }

  async listUsers() {
    const users = await this.prisma.user.findMany({
      orderBy: { createdAt: 'asc' },
      include: {
        userRoles: {
          include: {
            role: {
              include: {
                rolePermissions: {
                  include: { permission: true },
                },
              },
            },
          },
        },
      },
    });

    return users.map((u) => {
      const roles = u.userRoles.map((ur) => ur.role.code);
      const permSet = new Set<string>();
      for (const ur of u.userRoles) {
        for (const rp of ur.role.rolePermissions) {
          permSet.add(rp.permission.code);
        }
      }
      return {
        id: u.id,
        fullName: u.fullName,
        username: u.username,
        phone: u.phone,
        email: u.email,
        isActive: u.isActive,
        preferredLanguage: u.preferredLanguage,
        lastLoginAt: u.lastLoginAt,
        createdAt: u.createdAt,
        roles,
        permissions: Array.from(permSet).sort(),
      };
    });
  }

  async createStaff(dto: CreateStaffDto, ownerId: string) {
    const username = dto.username.trim().toLowerCase();
    const existing = await this.prisma.user.findUnique({ where: { username } });
    if (existing) {
      throw new ConflictException(`Username "${username}" already exists`);
    }

    const passwordHash = await hashPassword(dto.password);

    const created = await this.prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          fullName: dto.fullName.trim(),
          username,
          phone: dto.phone?.trim() || null,
          email: dto.email?.trim() || null,
          passwordHash,
          preferredLanguage: dto.preferredLanguage ?? 'hi',
          isActive: true,
        },
      });

      if (dto.permissionCodes && dto.permissionCodes.length > 0) {
        const customRoleCode = `STAFF_${user.username.toUpperCase()}`;
        const customRole = await tx.role.create({
          data: {
            code: customRoleCode,
            name: `Staff (${user.fullName})`,
            description: 'Custom per-staff module permissions',
            isSystem: false,
          },
        });

        const perms = await tx.permission.findMany({
          where: { code: { in: dto.permissionCodes } },
        });
        for (const p of perms) {
          await tx.rolePermission.create({
            data: { roleId: customRole.id, permissionId: p.id },
          });
        }

        await tx.userRole.create({
          data: { userId: user.id, roleId: customRole.id },
        });
      } else {
        const staffRole = await tx.role.findUniqueOrThrow({
          where: { code: 'STAFF' },
        });
        await tx.userRole.create({
          data: { userId: user.id, roleId: staffRole.id },
        });
      }

      await this.auditService.log(
        {
          userId: ownerId,
          action: 'STAFF_CREATED',
          entityType: 'users',
          entityId: user.id,
          newValues: {
            username: user.username,
            fullName: user.fullName,
            permissionCodes: dto.permissionCodes ?? 'DEFAULT_STAFF',
          },
        },
        tx,
      );

      return user;
    });

    const list = await this.listUsers();
    return list.find((u) => u.id === created.id);
  }

  async updatePermissions(
    userId: string,
    dto: UpdateStaffPermissionsDto,
    ownerId: string,
  ) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: { userRoles: { include: { role: true } } },
    });
    if (!user) {
      throw new NotFoundException('User not found');
    }
    if (user.userRoles.some((ur) => ur.role.code === 'OWNER')) {
      throw new BadRequestException('Cannot restrict OWNER permissions');
    }

    const perms = await this.prisma.permission.findMany({
      where: { code: { in: dto.permissionCodes } },
    });

    await this.prisma.$transaction(async (tx) => {
      const customRoleCode = `STAFF_${user.username.toUpperCase()}`;
      let customRole = await tx.role.findUnique({
        where: { code: customRoleCode },
      });

      if (!customRole) {
        customRole = await tx.role.create({
          data: {
            code: customRoleCode,
            name: `Staff (${user.fullName})`,
            description: 'Custom per-staff module permissions',
            isSystem: false,
          },
        });
      }

      // Replace user's role assignments with their dedicated custom staff role
      await tx.userRole.deleteMany({ where: { userId: user.id } });
      await tx.userRole.create({
        data: { userId: user.id, roleId: customRole.id },
      });

      await tx.rolePermission.deleteMany({ where: { roleId: customRole.id } });
      for (const p of perms) {
        await tx.rolePermission.create({
          data: { roleId: customRole.id, permissionId: p.id },
        });
      }

      await this.auditService.log(
        {
          userId: ownerId,
          action: 'STAFF_PERMISSIONS_UPDATED',
          entityType: 'users',
          entityId: user.id,
          newValues: { permissionCodes: perms.map((p) => p.code) },
        },
        tx,
      );
    });

    const list = await this.listUsers();
    return list.find((u) => u.id === userId);
  }

  async updateStatus(userId: string, isActive: boolean, ownerId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: { userRoles: { include: { role: true } } },
    });
    if (!user) {
      throw new NotFoundException('User not found');
    }
    if (user.userRoles.some((ur) => ur.role.code === 'OWNER') && !isActive) {
      throw new BadRequestException('Cannot deactivate the Shop Owner account');
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      const res = await tx.user.update({
        where: { id: userId },
        data: { isActive },
      });
      if (!isActive) {
        await tx.session.updateMany({
          where: { userId, revokedAt: null },
          data: { revokedAt: new Date() },
        });
      }
      await this.auditService.log(
        {
          userId: ownerId,
          action: isActive ? 'STAFF_ACTIVATED' : 'STAFF_DEACTIVATED',
          entityType: 'users',
          entityId: userId,
          oldValues: { isActive: user.isActive },
          newValues: { isActive },
        },
        tx,
      );
      return res;
    });

    return { id: updated.id, isActive: updated.isActive };
  }

  async resetPassword(userId: string, newPassword: string, ownerId: string) {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) {
      throw new NotFoundException('User not found');
    }
    const passwordHash = await hashPassword(newPassword);
    await this.prisma.$transaction(async (tx) => {
      await tx.user.update({ where: { id: userId }, data: { passwordHash } });
      await tx.session.updateMany({
        where: { userId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      await this.auditService.log(
        {
          userId: ownerId,
          action: 'STAFF_PASSWORD_RESET',
          entityType: 'users',
          entityId: userId,
        },
        tx,
      );
    });
    return { reset: true };
  }
}
