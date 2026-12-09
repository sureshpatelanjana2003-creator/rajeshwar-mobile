import { ApiProperty } from '@nestjs/swagger';
import {
  IsDateString,
  IsEnum,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  Min,
  MinLength,
} from 'class-validator';
import { LoanType } from '@prisma/client';

const MONEY_REGEX = /^\d+(\.\d{1,2})?$/;

export class UpdateShopSettingsDto {
  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  @MinLength(2)
  shopName?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  shopNameHi?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  ownerName?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  phone?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  address?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  gstin?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  invoicePrefix?: string;

  @ApiProperty({ enum: ['hi', 'en'], required: false })
  @IsOptional()
  @IsIn(['hi', 'en'])
  defaultLanguage?: 'hi' | 'en';

  @ApiProperty({ required: false })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(12)
  financialYearStartMonth?: number;

  @ApiProperty({ required: false })
  @IsOptional()
  @Matches(MONEY_REGEX)
  staffApprovalThreshold?: string;
}

export class CreateLoanDto {
  @ApiProperty()
  @IsString()
  @MinLength(2)
  lenderName!: string;

  @ApiProperty({ enum: LoanType })
  @IsEnum(LoanType)
  loanType!: LoanType;

  @ApiProperty()
  @Matches(MONEY_REGEX)
  principalAmount!: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @Matches(MONEY_REGEX)
  interestRate?: string;

  @ApiProperty()
  @IsUUID()
  accountId!: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsDateString()
  startDate?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsDateString()
  dueDate?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  notes?: string;
}
