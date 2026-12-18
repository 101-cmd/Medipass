import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsEmail,
  IsIn,
  IsOptional,
  IsString,
  Length,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';

export const MEMBER_CATEGORIES = ['STUDENT', 'CONTRACT_STAFF', 'EMPLOYEE', 'OTHER'] as const;
export const ROLES = ['REQUESTER', 'APPROVER', 'CLINIC', 'ADMIN'] as const;

export class UpdateProfileDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(50)
  firstName?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(50)
  lastName?: string;
}

export class ChangePasswordDto {
  @ApiProperty()
  @IsString()
  @MinLength(1)
  currentPassword!: string;

  @ApiProperty()
  @IsString()
  @MinLength(10)
  @MaxLength(200)
  @Matches(/[A-Z]/, { message: 'Password must contain an upper case letter' })
  @Matches(/[a-z]/, { message: 'Password must contain a lower case letter' })
  @Matches(/[0-9]/, { message: 'Password must contain a digit' })
  @Matches(/[^A-Za-z0-9]/, { message: 'Password must contain a symbol' })
  newPassword!: string;
}

export class AdminCreateUserDto {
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

  @ApiProperty({ enum: ROLES })
  @IsIn(ROLES as unknown as string[])
  role!: string;

  @ApiProperty({ enum: MEMBER_CATEGORIES })
  @IsIn(MEMBER_CATEGORIES as unknown as string[])
  category!: string;

  @ApiPropertyOptional({ description: 'Organizational identifier (optional)' })
  @IsOptional()
  @IsString()
  @Length(3, 30)
  memberReference?: string;
}

export class AdminUpdateUserDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(50)
  firstName?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(50)
  lastName?: string;

  @ApiPropertyOptional({ enum: ROLES })
  @IsOptional()
  @IsIn(ROLES as unknown as string[])
  role?: string;

  @ApiPropertyOptional({ enum: MEMBER_CATEGORIES })
  @IsOptional()
  @IsIn(MEMBER_CATEGORIES as unknown as string[])
  category?: string;

  @ApiPropertyOptional({ description: 'Activate, deactivate or suspend the account' })
  @IsOptional()
  @IsIn(['ACTIVATE', 'DEACTIVATE'])
  statusAction?: 'ACTIVATE' | 'DEACTIVATE';

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @Length(3, 30)
  memberReference?: string;
}

export class AddAllowedEmailsDto {
  @ApiProperty({ type: [String], description: 'One or more email addresses to authorize' })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(200)
  @IsEmail({}, { each: true })
  emails!: string[];

  @ApiPropertyOptional({ enum: ROLES, default: 'REQUESTER' })
  @IsOptional()
  @IsIn(ROLES as unknown as string[])
  role?: string;

  @ApiPropertyOptional({ enum: MEMBER_CATEGORIES, default: 'OTHER' })
  @IsOptional()
  @IsIn(MEMBER_CATEGORIES as unknown as string[])
  category?: string;

  @ApiPropertyOptional({ description: 'Member reference (applied when adding a single email)' })
  @IsOptional()
  @IsString()
  @Length(3, 30)
  memberReference?: string;
}
