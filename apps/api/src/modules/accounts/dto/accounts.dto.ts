import { ApiProperty } from '@nestjs/swagger';
import {
  IsBoolean,
  IsDateString,
  IsEnum,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MinLength,
} from 'class-validator';
import { AccountType } from '@prisma/client';

const MONEY_REGEX = /^\d+(\.\d{1,2})?$/;

export class CreateAccountDto {
  @ApiProperty({ example: 'HDFC Shop Current Account' })
  @IsString()
  @MinLength(2)
  name!: string;

  @ApiProperty({ enum: AccountType })
  @IsEnum(AccountType)
  accountType!: AccountType;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  bankName?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  accountNumberMasked?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  ifsc?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  upiId?: string;

  @ApiProperty({ required: false, example: '0.00' })
  @IsOptional()
  @Matches(MONEY_REGEX, { message: 'openingBalance must be a valid decimal amount' })
  openingBalance?: string;
}

export class TransferFundsDto {
  @ApiProperty()
  @IsUUID()
  fromAccountId!: string;

  @ApiProperty()
  @IsUUID()
  toAccountId!: string;

  @ApiProperty({ example: '10000.00' })
  @Matches(MONEY_REGEX, { message: 'amount must be a positive decimal' })
  amount!: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsDateString()
  txnDate?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  referenceNo?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  notes?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  idempotencyKey?: string;
}

export class DailyClosingDto {
  @ApiProperty({ example: '2026-12-09' })
  @IsDateString()
  closingDate!: string;

  @ApiProperty({ example: '25000.00' })
  @Matches(MONEY_REGEX)
  actualCountedCash!: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  notes?: string;
}

export class BankReconciliationDto {
  @ApiProperty()
  @IsUUID()
  accountId!: string;

  @ApiProperty()
  @IsDateString()
  statementFrom!: string;

  @ApiProperty()
  @IsDateString()
  statementTo!: string;

  @ApiProperty()
  @Matches(/^-?\d+(\.\d{1,2})?$/)
  statementClosingBalance!: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  notes?: string;
}

export class ToggleAccountStatusDto {
  @ApiProperty()
  @IsBoolean()
  isActive!: boolean;
}
