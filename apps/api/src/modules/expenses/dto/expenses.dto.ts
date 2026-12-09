import { ApiProperty } from '@nestjs/swagger';
import {
  IsDateString,
  IsIn,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MinLength,
} from 'class-validator';

const MONEY_REGEX = /^\d+(\.\d{1,2})?$/;

export class CreateExpenseDto {
  @ApiProperty({ example: 'EXP_RENT' })
  @IsString()
  categoryCode!: string;

  @ApiProperty({ example: '12000.00' })
  @Matches(MONEY_REGEX)
  amount!: string;

  @ApiProperty()
  @IsUUID()
  accountId!: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsDateString()
  expenseDate?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  vendorName?: string;

  @ApiProperty()
  @IsString()
  @MinLength(2)
  description!: string;
}

export class ApproveRejectExpenseDto {
  @ApiProperty({ enum: ['APPROVED', 'REJECTED'] })
  @IsIn(['APPROVED', 'REJECTED'])
  decision!: 'APPROVED' | 'REJECTED';
}
