import { ApiProperty } from '@nestjs/swagger';
import {
  IsBoolean,
  IsDateString,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Min,
  MinLength,
} from 'class-validator';
import { CommissionType, EmiCalculationMethod } from '@prisma/client';

const MONEY_REGEX = /^\d+(\.\d{1,2})?$/;

export class CreateFinanceCompanyDto {
  @ApiProperty()
  @IsString()
  @MinLength(2)
  name!: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  contactPerson?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  phone?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  email?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  bankAccountDetails?: string;

  @ApiProperty({ enum: CommissionType })
  @IsEnum(CommissionType)
  commissionType!: CommissionType;

  @ApiProperty({ example: '1.50' })
  @Matches(MONEY_REGEX)
  commissionValue!: string;

  @ApiProperty({ default: 3 })
  @IsInt()
  @Min(0)
  settlementDays!: number;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  notes?: string;
}

export class UpdateFinanceCompanyDto {
  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  contactPerson?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  phone?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsEnum(CommissionType)
  commissionType?: CommissionType;

  @ApiProperty({ required: false })
  @IsOptional()
  @Matches(MONEY_REGEX)
  commissionValue?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsInt()
  @Min(0)
  settlementDays?: number;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class PreviewEmiDto {
  @ApiProperty({ example: '20000.00' })
  @Matches(MONEY_REGEX)
  principal!: string;

  @ApiProperty({ example: '12.00' })
  @Matches(MONEY_REGEX)
  annualInterestRate!: string;

  @ApiProperty({ example: 6 })
  @IsInt()
  @Min(1)
  tenureMonths!: number;

  @ApiProperty({ required: false, example: '0.00' })
  @IsOptional()
  @Matches(MONEY_REGEX)
  processingFee?: string;

  @ApiProperty({ enum: EmiCalculationMethod })
  @IsEnum(EmiCalculationMethod)
  method!: EmiCalculationMethod;

  @ApiProperty({ example: '2027-01-10' })
  @IsDateString()
  firstDueDate!: string;
}

export class CollectEmiInstallmentDto {
  @ApiProperty({ example: '2240.00' })
  @Matches(MONEY_REGEX)
  amount!: string;

  @ApiProperty()
  @IsUUID()
  accountId!: string;

  @ApiProperty({ required: false, example: '0.00' })
  @IsOptional()
  @Matches(MONEY_REGEX)
  lateFee?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsDateString()
  collectionDate?: string;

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

export class SettleFinanceSaleDto {
  @ApiProperty()
  @IsUUID()
  financeSaleId!: string;

  @ApiProperty()
  @IsUUID()
  accountId!: string;

  @ApiProperty({ example: '20000.00' })
  @Matches(MONEY_REGEX)
  grossPrincipal!: string;

  @ApiProperty({ required: false, example: '300.00' })
  @IsOptional()
  @Matches(MONEY_REGEX)
  deductedCharges?: string;

  @ApiProperty({ required: false, example: '0.00' })
  @IsOptional()
  @Matches(MONEY_REGEX)
  commissionAdded?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsDateString()
  settlementDate?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  referenceNo?: string;
}
