import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, IsString, Length, Max, MaxLength, Min } from 'class-validator';

export const REQUEST_STATUSES = [
  'PENDING',
  'APPROVED',
  'REJECTED',
  'CHECKED_IN',
  'COMPLETED',
  'EXPIRED',
  'REVOKED',
] as const;

export class CreateRequestDto {
  @ApiProperty({
    description:
      'Brief administrative reason for the visit. Do not enter sensitive medical details.',
    example: 'Routine consultation appointment',
  })
  @IsString()
  @Length(10, 300)
  purpose!: string;
}

export class RequestFilterDto {
  @ApiPropertyOptional({ enum: REQUEST_STATUSES })
  @IsOptional()
  @IsIn(REQUEST_STATUSES as unknown as string[])
  status?: string;

  @ApiPropertyOptional({ default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number = 1;

  @ApiPropertyOptional({ default: 10 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number = 10;

  @ApiPropertyOptional({ description: 'Search by reference number or purpose' })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  search?: string;
}
