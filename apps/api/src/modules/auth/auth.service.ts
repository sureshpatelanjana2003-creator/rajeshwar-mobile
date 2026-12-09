import { ConflictException, Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { createHash, randomUUID } from 'node:crypto';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../../common/audit/audit.service';
import { hashPassword, verifyPassword } from '../../common/security/password.util';
import { LoginDto, RegisterStaffRequestDto } from './dto/auth.dto';

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
    private readonly auditService: AuditService,
  ) {}

  private hashToken(token: string): string {
    return createHash('sha256').update(token).digest('hex');
  }

  private parseUserPermissions(user: {
    userRoles: Array<{
      role: {
        code: string;
        rolePermissions: Array<{ permission: { code: string } }>;
      };
    }>;
  }) {
    const roles = user.userRoles.map((ur) => ur.role.code);
    const permSet = new Set<string>();
    for (const ur of user.userRoles) {
      for (const rp of ur.role.rolePermissions) {
        permSet.add(rp.permission.code);
      }
    }
    return { roles, permissions: Array.from(permSet) };
  }

  async login(dto: LoginDto, meta: { ipAddress?: string; userAgent?: string }) {
    const user = await this.prisma.user.findUnique({
      where: { username: dto.username.trim() },
      include: {
        userRoles: {
          include: {
            role: {
              include: {
                rolePermissions: { include: { permission: true } },
              },
            },
          },
        },
      },
    });

    if (!user || !user.isActive) {
      await this.auditService.log({
        action: 'AUTH_LOGIN_FAILED',
        entityType: 'users',
        newValues: { username: dto.username, reason: 'User not found or inactive' },
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
      });
      throw new UnauthorizedException('Invalid username or password');
    }

    const valid = await verifyPassword(dto.password, user.passwordHash);
    if (!valid) {
      await this.auditService.log({
        userId: user.id,
        action: 'AUTH_LOGIN_FAILED',
        entityType: 'users',
        entityId: user.id,
        newValues: { username: dto.username, reason: 'Invalid password' },
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
      });
      throw new UnauthorizedException('Invalid username or password');
    }

    const sessionId = randomUUID();
    const refreshTtlDays = 7;
    const expiresAt = new Date(Date.now() + refreshTtlDays * 24 * 60 * 60 * 1000);

    const accessToken = await this.jwtService.signAsync(
      { sub: user.id, sid: sessionId, username: user.username },
      {
        secret: this.configService.get<string>('JWT_ACCESS_SECRET'),
        expiresIn: this.configService.get<string>('JWT_ACCESS_TTL', '15m'),
      },
    );

    const refreshToken = await this.jwtService.signAsync(
      { sub: user.id, sid: sessionId, type: 'refresh' },
      {
        secret: this.configService.get<string>('JWT_REFRESH_SECRET'),
        expiresIn: this.configService.get<string>('JWT_REFRESH_TTL', '7d'),
      },
    );

    await this.prisma.$transaction(async (tx) => {
      await tx.session.create({
        data: {
          id: sessionId,
          userId: user.id,
          refreshTokenHash: this.hashToken(refreshToken),
          deviceInfo: dto.deviceInfo ?? meta.userAgent ?? 'Web Browser',
          ipAddress: meta.ipAddress ?? null,
          expiresAt,
        },
      });
      await tx.user.update({
        where: { id: user.id },
        data: { lastLoginAt: new Date() },
      });
      await this.auditService.log(
        {
          userId: user.id,
          action: 'AUTH_LOGIN_SUCCESS',
          entityType: 'sessions',
          entityId: sessionId,
          ipAddress: meta.ipAddress,
          userAgent: meta.userAgent,
        },
        tx,
      );
    });

    const { roles, permissions } = this.parseUserPermissions(user);
    const shop = await this.prisma.shopSetting.findFirst();

    return {
      accessToken,
      refreshToken,
      sessionId,
      user: {
        id: user.id,
        fullName: user.fullName,
        username: user.username,
        preferredLanguage: user.preferredLanguage,
        roles,
        permissions,
      },
      shop,
    };
  }

  async refresh(refreshToken: string) {
    if (!refreshToken) {
      throw new UnauthorizedException('Refresh token missing');
    }

    let payload: { sub: string; sid: string; type: string };
    try {
      payload = await this.jwtService.verifyAsync(refreshToken, {
        secret: this.configService.get<string>('JWT_REFRESH_SECRET'),
      });
    } catch {
      throw new UnauthorizedException('Invalid or expired refresh token');
    }

    const session = await this.prisma.session.findUnique({
      where: { id: payload.sid },
      include: {
        user: {
          include: {
            userRoles: {
              include: {
                role: {
                  include: {
                    rolePermissions: { include: { permission: true } },
                  },
                },
              },
            },
          },
        },
      },
    });

    if (
      !session ||
      session.revokedAt ||
      session.expiresAt < new Date() ||
      session.refreshTokenHash !== this.hashToken(refreshToken) ||
      !session.user.isActive
    ) {
      throw new UnauthorizedException('Session invalid or expired');
    }

    const newAccessToken = await this.jwtService.signAsync(
      { sub: session.user.id, sid: session.id, username: session.user.username },
      {
        secret: this.configService.get<string>('JWT_ACCESS_SECRET'),
        expiresIn: this.configService.get<string>('JWT_ACCESS_TTL', '15m'),
      },
    );

    const newRefreshToken = await this.jwtService.signAsync(
      { sub: session.user.id, sid: session.id, type: 'refresh' },
      {
        secret: this.configService.get<string>('JWT_REFRESH_SECRET'),
        expiresIn: this.configService.get<string>('JWT_REFRESH_TTL', '7d'),
      },
    );

    const newExpiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
    await this.prisma.session.update({
      where: { id: session.id },
      data: {
        refreshTokenHash: this.hashToken(newRefreshToken),
        expiresAt: newExpiresAt,
      },
    });

    const { roles, permissions } = this.parseUserPermissions(session.user);

    return {
      accessToken: newAccessToken,
      refreshToken: newRefreshToken,
      user: {
        id: session.user.id,
        fullName: session.user.fullName,
        username: session.user.username,
        preferredLanguage: session.user.preferredLanguage,
        roles,
        permissions,
      },
    };
  }

  async logout(userId: string, refreshToken?: string) {
    if (refreshToken) {
      const hash = this.hashToken(refreshToken);
      await this.prisma.session.updateMany({
        where: { userId, refreshTokenHash: hash, revokedAt: null },
        data: { revokedAt: new Date() },
      });
    } else {
      await this.prisma.session.updateMany({
        where: { userId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
    }
    await this.auditService.log({
      userId,
      action: 'AUTH_LOGOUT',
      entityType: 'users',
      entityId: userId,
    });
    return { loggedOut: true };
  }

  async getMe(userId: string) {
    const user = await this.prisma.user.findUniqueOrThrow({
      where: { id: userId },
      include: {
        userRoles: {
          include: {
            role: {
              include: {
                rolePermissions: { include: { permission: true } },
              },
            },
          },
        },
      },
    });
    const { roles, permissions } = this.parseUserPermissions(user);
    const shop = await this.prisma.shopSetting.findFirst();

    return {
      user: {
        id: user.id,
        fullName: user.fullName,
        username: user.username,
        phone: user.phone,
        email: user.email,
        preferredLanguage: user.preferredLanguage,
        roles,
        permissions,
      },
      shop,
    };
  }

  async updateLanguage(userId: string, language: 'hi' | 'en') {
    const updated = await this.prisma.user.update({
      where: { id: userId },
      data: { preferredLanguage: language },
      select: { id: true, preferredLanguage: true },
    });
    return updated;
  }

  async registerStaffRequest(
    dto: RegisterStaffRequestDto,
    meta: { ipAddress?: string; userAgent?: string },
  ) {
    const username = dto.username.trim().toLowerCase();
    const existing = await this.prisma.user.findUnique({ where: { username } });
    if (existing) {
      throw new ConflictException(`Username "${username}" is already taken`);
    }

    const passwordHash = await hashPassword(dto.password);
    const staffRole = await this.prisma.role.findUniqueOrThrow({ where: { code: 'STAFF' } });

    const created = await this.prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          fullName: dto.fullName.trim(),
          username,
          phone: dto.phone?.trim() || null,
          passwordHash,
          preferredLanguage: dto.preferredLanguage ?? 'hi',
          isActive: false, // Owner must activate from Staff & Permissions
        },
      });
      await tx.userRole.create({
        data: { userId: user.id, roleId: staffRole.id },
      });
      await this.auditService.log(
        {
          userId: user.id,
          action: 'STAFF_SELF_REGISTERED_PENDING',
          entityType: 'users',
          entityId: user.id,
          newValues: { username: user.username, fullName: user.fullName },
          ipAddress: meta.ipAddress,
          userAgent: meta.userAgent,
        },
        tx,
      );
      return user;
    });

    return {
      id: created.id,
      username: created.username,
      fullName: created.fullName,
      pendingOwnerApproval: true,
    };
  }
}
