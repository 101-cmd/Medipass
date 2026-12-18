import { ApiProperty } from '@nestjs/swagger';
import {
  IsString,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';

export const PASSWORD_RULES =
  'Password must be exactly 6 characters for regular users (at least 10 characters for administrators) and contain upper case, lower case, digits and symbols.';

export class ResetPasswordDto {
  @ApiProperty({ description: 'One-time activation/reset token' })
  @IsString()
  @MinLength(16)
  @MaxLength(200)
  token!: string;

  @ApiProperty({ description: PASSWORD_RULES })
  @IsString()
  @MinLength(6)
  @MaxLength(200)
  @Matches(/[A-Z]/, { message: 'Password must contain an upper case letter' })
  @Matches(/[a-z]/, { message: 'Password must contain a lower case letter' })
  @Matches(/[0-9]/, { message: 'Password must contain a digit' })
  @Matches(/[^A-Za-z0-9]/, { message: 'Password must contain a symbol' })
  password!: string;
}
