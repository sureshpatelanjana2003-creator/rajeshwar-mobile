import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import * as fs from 'node:fs/promises';
import * as path from 'node:path';
import { promisify } from 'node:util';
import { moneyStr, toMoney } from '@msfm/shared';
import { PrismaService } from '../../prisma/prisma.service';
import { AccountingService } from '../accounting/accounting.service';
import { SequenceService } from '../../common/sequence/sequence.service';
import { AuditService } from '../../common/audit/audit.service';
import { CreateLoanDto, UpdateShopSettingsDto } from './dto/settings-backup.dto';

const execFileAsync = promisify(execFile);

@Injectable()
export class SettingsBackupService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly configService: ConfigService,
    private readonly accountingService: AccountingService,
    private readonly sequenceService: SequenceService,
    private readonly auditService: AuditService,
  ) {}

  async getShopSettings() {
    const shop = await this.prisma.shopSetting.findFirst();
    const financeRules = await this.prisma.appSetting.findUnique({
      where: { key: 'finance_rules' },
    });
    return { shop, financeRules: financeRules?.value ?? null };
  }

  async updateShopSettings(dto: UpdateShopSettingsDto, ownerId: string) {
    const existing = await this.prisma.shopSetting.findFirst();
    if (!existing) {
      throw new NotFoundException('Shop settings record not initialized');
    }

    const updated = await this.prisma.shopSetting.update({
      where: { id: existing.id },
      data: {
        shopName: dto.shopName?.trim(),
        shopNameHi: dto.shopNameHi !== undefined ? dto.shopNameHi.trim() || null : undefined,
        ownerName: dto.ownerName?.trim(),
        phone: dto.phone?.trim(),
        address: dto.address !== undefined ? dto.address.trim() || null : undefined,
        gstin: dto.gstin !== undefined ? dto.gstin.trim() || null : undefined,
        invoicePrefix: dto.invoicePrefix?.trim(),
        defaultLanguage: dto.defaultLanguage,
        financialYearStartMonth: dto.financialYearStartMonth,
        staffApprovalThreshold:
          dto.staffApprovalThreshold !== undefined
            ? moneyStr(dto.staffApprovalThreshold)
            : undefined,
      },
    });

    await this.auditService.log({
      userId: ownerId,
      action: 'SHOP_SETTINGS_UPDATED',
      entityType: 'shop_settings',
      entityId: existing.id,
      oldValues: existing,
      newValues: dto,
    });

    return updated;
  }

  async listAuditLogs(limit = 100) {
    return this.prisma.auditLog.findMany({
      orderBy: { createdAt: 'desc' },
      take: limit,
      include: {
        user: { select: { id: true, fullName: true, username: true } },
      },
    });
  }

  async listLoans() {
    return this.prisma.loan.findMany({
      orderBy: { createdAt: 'desc' },
      include: { account: { select: { id: true, name: true, accountType: true } } },
    });
  }

  async createLoan(dto: CreateLoanDto, userId: string) {
    const principal = toMoney(dto.principalAmount);
    if (principal.lte(0)) throw new BadRequestException('Principal must be positive');

    const startDate = dto.startDate ? new Date(dto.startDate) : new Date();

    return this.prisma.$transaction(async (tx) => {
      const account = await tx.account.findUnique({ where: { id: dto.accountId } });
      if (!account) throw new NotFoundException('Account not found');

      const loanCoa = await this.accountingService.getCoaByCode(tx, '2100');
      const arCoa = await this.accountingService.getCoaByCode(tx, '1100');
      const txnNo = await this.sequenceService.nextNumber(tx, 'TXN', startDate);

      // Rule 2: Loan received increases Liability (2100), NEVER Revenue
      const lines =
        dto.loanType === 'TAKEN'
          ? [
              {
                coaId: account.coaId,
                debitAmount: moneyStr(principal),
                lineDescription: `Loan received from ${dto.lenderName}`,
              },
              {
                coaId: loanCoa.id,
                creditAmount: moneyStr(principal),
                lineDescription: `Loan liability - ${dto.lenderName}`,
              },
            ]
          : [
              {
                coaId: arCoa.id,
                debitAmount: moneyStr(principal),
                lineDescription: `Loan given to ${dto.lenderName}`,
              },
              {
                coaId: account.coaId,
                creditAmount: moneyStr(principal),
                lineDescription: `Paid out from ${account.name}`,
              },
            ];

      const je = await this.accountingService.postJournalEntry(tx, {
        entryDate: startDate,
        sourceType: dto.loanType === 'TAKEN' ? 'LOAN_TAKEN' : 'LOAN_GIVEN',
        sourceId: account.id,
        description: `Loan (${dto.loanType}) - ${dto.lenderName}`,
        createdBy: userId,
        lines,
      });

      const txn = await tx.transaction.create({
        data: {
          transactionNo: txnNo,
          txnDate: startDate,
          flowType: dto.loanType === 'TAKEN' ? 'RECEIVED' : 'PAID',
          subType: dto.loanType === 'TAKEN' ? 'LOAN_RECEIVED' : 'LOAN_GIVEN',
          amount: moneyStr(principal),
          paymentMethod: account.accountType,
          accountId: account.id,
          description: `Loan ${dto.loanType.toLowerCase()} - ${dto.lenderName}`,
          notes: dto.notes?.trim() || null,
          status: 'POSTED',
          journalEntryId: je.id,
          createdBy: userId,
        },
      });

      await this.accountingService.applyAccountMovement(tx, {
        accountId: account.id,
        transactionId: txn.id,
        direction: dto.loanType === 'TAKEN' ? 'IN' : 'OUT',
        amount: principal,
        occurredAt: startDate,
        createdBy: userId,
      });

      const loan = await tx.loan.create({
        data: {
          lenderName: dto.lenderName.trim(),
          loanType: dto.loanType,
          principalAmount: moneyStr(principal),
          interestRate: moneyStr(dto.interestRate ?? '0'),
          startDate,
          dueDate: dto.dueDate ? new Date(dto.dueDate) : null,
          outstandingAmount: moneyStr(principal),
          accountId: account.id,
          status: 'ACTIVE',
          notes: dto.notes?.trim() || null,
          createdBy: userId,
        },
      });

      await this.auditService.log(
        {
          userId,
          action: 'LOAN_RECORDED',
          entityType: 'loans',
          entityId: loan.id,
          newValues: { lenderName: loan.lenderName, loanType: loan.loanType, principal: moneyStr(principal) },
        },
        tx,
      );

      return loan;
    });
  }

  private async resolvePgBinary(binName: 'pg_dump' | 'psql'): Promise<string> {
    if (process.platform === 'win32') {
      const candidate = `C:\\Program Files\\PostgreSQL\\16\\bin\\${binName}.exe`;
      try {
        await fs.access(candidate);
        return candidate;
      } catch {
        return `${binName}.exe`;
      }
    }
    return binName;
  }

  private parseDatabaseUrl() {
    const dbUrl = this.configService.get<string>('DATABASE_URL');
    if (!dbUrl) throw new BadRequestException('DATABASE_URL not configured');
    const url = new URL(dbUrl);
    return {
      host: url.hostname,
      port: url.port || '5432',
      user: decodeURIComponent(url.username),
      password: decodeURIComponent(url.password),
      database: url.pathname.replace(/^\//, ''),
    };
  }

  async listBackups() {
    const records = await this.prisma.backup.findMany({
      orderBy: { createdAt: 'desc' },
      take: 50,
      include: { creator: { select: { id: true, fullName: true, username: true } } },
    });
    return records.map((r) => ({ ...r, fileSize: Number(r.fileSize) }));
  }

  async createBackup(userId: string) {
    const backupDir = path.resolve(
      this.configService.get<string>('BACKUP_DIR', './storage/backups'),
    );
    await fs.mkdir(backupDir, { recursive: true });

    const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
    const fileName = `backup-${timestamp}.sql`;
    const filePath = path.join(backupDir, fileName);

    const pgDump = await this.resolvePgBinary('pg_dump');
    const db = this.parseDatabaseUrl();

    await execFileAsync(
      pgDump,
      [
        '-h',
        db.host,
        '-p',
        db.port,
        '-U',
        db.user,
        '--clean',
        '--if-exists',
        '-f',
        filePath,
        db.database,
      ],
      { env: { ...process.env, PGPASSWORD: db.password } },
    );

    const content = await fs.readFile(filePath);
    const checksum = createHash('sha256').update(content).digest('hex');

    const record = await this.prisma.backup.create({
      data: {
        backupType: 'MANUAL',
        fileName,
        fileSize: BigInt(content.length),
        sha256Checksum: checksum,
        status: 'COMPLETED',
        createdBy: userId,
      },
    });

    await this.auditService.log({
      userId,
      action: 'DATABASE_BACKUP_CREATED',
      entityType: 'backups',
      entityId: record.id,
      newValues: { fileName, sha256Checksum: checksum },
    });

    return { ...record, fileSize: Number(record.fileSize), filePath };
  }

  async restoreBackup(backupId: string, userId: string) {
    const backup = await this.prisma.backup.findUnique({ where: { id: backupId } });
    if (!backup) throw new NotFoundException('Backup record not found');

    const backupDir = path.resolve(
      this.configService.get<string>('BACKUP_DIR', './storage/backups'),
    );
    const filePath = path.join(backupDir, backup.fileName);

    const content = await fs.readFile(filePath);
    const checksum = createHash('sha256').update(content).digest('hex');
    if (checksum !== backup.sha256Checksum) {
      throw new BadRequestException('Backup checksum mismatch! File may be corrupted.');
    }

    const psql = await this.resolvePgBinary('psql');
    const db = this.parseDatabaseUrl();

    await execFileAsync(
      psql,
      ['-h', db.host, '-p', db.port, '-U', db.user, '-v', 'ON_ERROR_STOP=1', '-f', filePath, db.database],
      { env: { ...process.env, PGPASSWORD: db.password } },
    );

    await this.auditService.log({
      userId,
      action: 'DATABASE_BACKUP_RESTORED',
      entityType: 'backups',
      entityId: backup.id,
      newValues: { fileName: backup.fileName },
    });

    return { restored: true, fileName: backup.fileName };
  }
}
