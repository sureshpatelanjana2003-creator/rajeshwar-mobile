import { ApiProperty } from '@nestjs/swagger';
import {
  IsArray,
  IsDateString,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';
import { EmiCalculationMethod, FundingMode, SaleType } from '@prisma/client';

const MONEY_REGEX = /^\d+(\.\d{1,2})?$/;

export class SaleItemDto {
  @ApiProperty({ required: false })
  @IsOptional()
  @IsUUID()
  productImeiId?: string;

  @ApiProperty({ example: 'Samsung' })
  @IsString()
  @MinLength(1)
  brand!: string;

  @ApiProperty({ example: 'Galaxy A55 5G' })
  @IsString()
  @MinLength(1)
  model!: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  imei?: string;

  @ApiProperty({ example: '24000.00' })
  @Matches(MONEY_REGEX)
  purchasePrice!: string;

  @ApiProperty({ example: '28500.00' })
  @Matches(MONEY_REGEX)
  sellingPrice!: string;

  @ApiProperty({ default: 1 })
  @IsOptional()
  @IsInt()
  @Min(1)
  quantity?: number;
}

export class SaleFinanceConfigDto {
  @ApiProperty({ enum: FundingMode })
  @IsEnum(FundingMode)
  fundingMode!: FundingMode;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsUUID()
  financeCompanyId?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  financeRefNo?: string;

  @ApiProperty({ example: '5000.00' })
  @Matches(MONEY_REGEX)
  downPayment!: string;

  @ApiProperty({ required: false, example: '0.00' })
  @IsOptional()
  @Matches(MONEY_REGEX)
  processingFee?: string;

  @ApiProperty({ enum: EmiCalculationMethod, required: false })
  @IsOptional()
  @IsEnum(EmiCalculationMethod)
  calculationMethod?: EmiCalculationMethod;

  @ApiProperty({ required: false, example: '12.00' })
  @IsOptional()
  @Matches(MONEY_REGEX)
  annualInterestRate?: string;

  @ApiProperty({ required: false, example: 6 })
  @IsOptional()
  @IsInt()
  @Min(1)
  tenureMonths?: number;

  @ApiProperty({ required: false, example: '2027-01-10' })
  @IsOptional()
  @IsDateString()
  firstDueDate?: string;
}

export class CreateSaleDto {
  @ApiProperty()
  @IsUUID()
  customerId!: string;

  @ApiProperty({ enum: SaleType })
  @IsEnum(SaleType)
  saleType!: SaleType;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsDateString()
  saleDate?: string;

  @ApiProperty({ required: false, example: '0.00' })
  @IsOptional()
  @Matches(MONEY_REGEX)
  discountAmount?: string;

  @ApiProperty({ required: false, example: '0.00' })
  @IsOptional()
  @Matches(MONEY_REGEX)
  paidAmount?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsUUID()
  accountId?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsDateString()
  udhaarDueDate?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  notes?: string;

  @ApiProperty({ type: [SaleItemDto] })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => SaleItemDto)
  items!: SaleItemDto[];

  @ApiProperty({ required: false, type: SaleFinanceConfigDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => SaleFinanceConfigDto)
  financeConfig?: SaleFinanceConfigDto;
}
