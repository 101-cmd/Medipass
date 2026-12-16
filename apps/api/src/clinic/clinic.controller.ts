import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  Post,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiProperty, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { IsIn, IsInt, IsOptional, IsString, Length, Min } from 'class-validator';
import { Type } from 'class-transformer';
import { Roles } from '../common/decorators/roles.decorator';
import { CurrentUser, type AuthUser } from '../common/decorators/current-user.decorator';
import { ClinicService } from './clinic.service';

export class CheckInDto {
  @ApiProperty({ description: 'Scanned QR payload or manually entered short code' })
  @IsString()
  @Length(4, 500)
  code!: string;
}

export class VisitFilterDto {
  @IsOptional()
  @IsIn(['ACTIVE', 'TODAY', 'ALL'])
  filter?: 'ACTIVE' | 'TODAY' | 'ALL';

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number = 1;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  limit?: number = 10;
}

@ApiTags('clinic')
@ApiBearerAuth()
@Controller('clinic')
@Roles('CLINIC', 'ADMIN')
export class ClinicController {
  constructor(private readonly clinic: ClinicService) {}

  @Get('dashboard')
  @ApiOperation({ summary: 'Today check-ins and pending completion count' })
  dashboard() {
    return this.clinic.dashboard();
  }

  @Post('check-in')
  @HttpCode(200)
  @Throttle({ verify: { ttl: 60_000, limit: 30 } })
  @ApiOperation({
    summary: 'Atomically consume a valid authorization (single-use, concurrency-safe)',
  })
  checkIn(@CurrentUser() staff: AuthUser, @Body() dto: CheckInDto) {
    return this.clinic.checkIn(dto.code, staff);
  }

  @Get('visits')
  @ApiOperation({ summary: 'Active visits / today check-ins / all history' })
  visits(@Query() query: VisitFilterDto) {
    return this.clinic.listVisits(query.page ?? 1, query.limit ?? 10, query.filter);
  }

  @Post('visits/:id/complete')
  @HttpCode(200)
  @ApiOperation({ summary: 'Mark a checked-in visit as completed' })
  complete(@CurrentUser() staff: AuthUser, @Param('id') id: string) {
    return this.clinic.complete(id, staff);
  }
}
