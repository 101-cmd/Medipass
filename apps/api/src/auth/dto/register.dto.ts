import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsEmail,
  IsIn,
  IsOptional,
  IsString,
  Length,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';
import { MEMBER_CATEGORIES } from '../../users/dto/users.dto';
import { PASSWORD_RULES } from './reset-password.dto';

export class RegisterDto {
  @ApiProperty()
  @IsString()
  @MinLength(1)
  @MaxLength(50)
  firstName!: string;

  @ApiProperty()
  @IsString()
  @MinLength(1)
  @MaxLength(50)
  lastName!: string;

  @ApiProperty()
  @IsEmail()
  email!: string;

  @ApiPropertyOptional({ enum: MEMBER_CATEGORIES })
  @IsOptional()
  @IsIn(MEMBER_CATEGORIES as unknown as string[])
  category?: string;

  @ApiPropertyOptional({ description: 'Organizational identifier (optional)' })
  @IsOptional()
  @IsString()
  @Length(3, 30)
  memberReference?: string;

  @ApiProperty({ description: PASSWORD_RULES })
  @IsString()
  @MinLength(10)
  @MaxLength(200)
  @Matches(/[A-Z]/, { message: 'Password must contain an upper case letter' })
  @Matches(/[a-z]/, { message: 'Password must contain a lower case letter' })
  @Matches(/[0-9]/, { message: 'Password must contain a digit' })
  @Matches(/[^A-Za-z0-9]/, { message: 'Password must contain a symbol' })
  password!: string;

  @ApiPropertyOptional({ description: 'Optional 12-character administrator registration passcode' })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  adminPasscode?: string;
}
