import { ApiProperty } from '@nestjs/swagger';
import {
  IsBoolean,
  IsDateString,
  IsIn,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MinLength,
} from 'class-validator';

const MONEY_REGEX = /^\d+(\.\d{1,2})?$/;

export class CreateCustomerDto {
  @ApiProperty()
  @IsString()
  @MinLength(2)
  name!: string;

  @ApiProperty({ example: '9876543210' })
  @IsString()
  @Matches(/^[0-9+\-\s]{10,15}$/, { message: 'Valid mobile number required' })
  mobile!: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  altMobile?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  address?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @Matches(MONEY_REGEX)
  creditLimit?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  notes?: string;
}

export class UpdateCustomerDto {
  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  @MinLength(2)
  name?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  altMobile?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  address?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @Matches(MONEY_REGEX)
  creditLimit?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  notes?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class RecordUdhaarCreditDto {
  @ApiProperty({ example: '30000.00' })
  @Matches(MONEY_REGEX)
  totalAmount!: string;

  @ApiProperty({ required: false, example: '10000.00' })
  @IsOptional()
  @Matches(MONEY_REGEX)
  initialPaidAmount?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsUUID()
  accountId?: string;

  @ApiProperty({ enum: ['CREDIT_SALE', 'CASH_GIVEN'], default: 'CREDIT_SALE' })
  @IsOptional()
  @IsIn(['CREDIT_SALE', 'CASH_GIVEN'])
  udhaarType?: 'CREDIT_SALE' | 'CASH_GIVEN';

  @ApiProperty({ required: false })
  @IsOptional()
  @IsDateString()
  entryDate?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsDateString()
  dueDate?: string;

  @ApiProperty()
  @IsString()
  @MinLength(2)
  description!: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  notes?: string;
}

export class CollectCustomerPaymentDto {
  @ApiProperty({ example: '5000.00' })
  @Matches(MONEY_REGEX)
  amount!: string;

  @ApiProperty()
  @IsUUID()
  accountId!: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsUUID()
  saleId?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsBoolean()
  isAdvance?: boolean;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsDateString()
  paymentDate?: string;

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
