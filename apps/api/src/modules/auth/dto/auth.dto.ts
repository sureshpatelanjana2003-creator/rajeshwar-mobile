import { ApiProperty } from '@nestjs/swagger';
import { IsIn, IsOptional, IsString, MinLength } from 'class-validator';

export class LoginDto {
  @ApiProperty({ example: 'owner' })
  @IsString()
  @MinLength(2)
  username!: string;

  @ApiProperty({ example: 'Owner@12345' })
  @IsString()
  @MinLength(6)
  password!: string;

  @ApiProperty({ required: false, example: 'Android / Chrome' })
  @IsOptional()
  @IsString()
  deviceInfo?: string;
}

export class RefreshTokenDto {
  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  refreshToken?: string;
}

export class UpdateLanguageDto {
  @ApiProperty({ enum: ['hi', 'en'] })
  @IsIn(['hi', 'en'])
  language!: 'hi' | 'en';
}

export class RegisterStaffRequestDto {
  @ApiProperty()
  @IsString()
  @MinLength(2)
  fullName!: string;

  @ApiProperty()
  @IsString()
  @MinLength(3)
  username!: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  phone?: string;

  @ApiProperty()
  @IsString()
  @MinLength(6)
  password!: string;

  @ApiProperty({ enum: ['hi', 'en'], required: false })
  @IsOptional()
  @IsIn(['hi', 'en'])
  preferredLanguage?: 'hi' | 'en';
}
