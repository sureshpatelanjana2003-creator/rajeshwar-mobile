import { ApiProperty } from '@nestjs/swagger';
import {
  IsDateString,
  IsEnum,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MinLength,
} from 'class-validator';
import { TransactionFlowType } from '@prisma/client';

const MONEY_REGEX = /^\d+(\.\d{1,2})?$/;

export class CreateHisabEntryDto {
  @ApiProperty({ enum: ['RECEIVED', 'PAID'] })
  @IsEnum(TransactionFlowType)
  flowType!: 'RECEIVED' | 'PAID';

  @ApiProperty({ example: 'OTHER_INCOME' })
  @IsString()
  categoryCode!: string;

  @ApiProperty({ example: '1500.00' })
  @Matches(MONEY_REGEX, { message: 'amount must be a positive decimal' })
  amount!: string;

  @ApiProperty()
  @IsUUID()
  accountId!: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsDateString()
  txnDate?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsUUID()
  customerId?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsUUID()
  supplierId?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  referenceNo?: string;

  @ApiProperty()
  @IsString()
  @MinLength(2)
  description!: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  notes?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  idempotencyKey?: string;
}

export class UpdateHisabMetaDto {
  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  @MinLength(2)
  description?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  notes?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  referenceNo?: string;
}

export class ReverseHisabDto {
  @ApiProperty()
  @IsString()
  @MinLength(3)
  reason!: string;
}
