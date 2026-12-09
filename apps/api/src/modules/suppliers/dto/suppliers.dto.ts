import { ApiProperty } from '@nestjs/swagger';
import {
  IsArray,
  IsBoolean,
  IsDateString,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';

const MONEY_REGEX = /^\d+(\.\d{1,2})?$/;

export class CreateSupplierDto {
  @ApiProperty()
  @IsString()
  @MinLength(2)
  name!: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  contactPerson?: string;

  @ApiProperty()
  @IsString()
  @Matches(/^[0-9+\-\s]{10,15}$/)
  mobile!: string;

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
  notes?: string;
}

export class UpdateSupplierDto {
  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  name?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  contactPerson?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  mobile?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  address?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class PurchaseImeiItemDto {
  @ApiProperty()
  @IsString()
  @MinLength(2)
  brand!: string;

  @ApiProperty()
  @IsString()
  @MinLength(1)
  model!: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  variant?: string;

  @ApiProperty()
  @IsString()
  @MinLength(8)
  imei1!: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  imei2?: string;

  @ApiProperty()
  @Matches(MONEY_REGEX)
  purchasePrice!: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @Matches(MONEY_REGEX)
  sellingPrice?: string;
}

export class CreatePurchaseDto {
  @ApiProperty()
  @IsUUID()
  supplierId!: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  billNo?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsDateString()
  purchaseDate?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @Matches(MONEY_REGEX)
  paidAmount?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsUUID()
  accountId?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  notes?: string;

  @ApiProperty({ type: [PurchaseImeiItemDto] })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => PurchaseImeiItemDto)
  items!: PurchaseImeiItemDto[];
}
