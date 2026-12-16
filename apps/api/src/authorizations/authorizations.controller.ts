import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  Post,
  Query,
  Res,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiProperty, ApiTags } from '@nestjs/swagger';
import { IsIn, IsInt, IsOptional, IsString, Length, Min } from 'class-validator';
import { Type } from 'class-transformer';
import type { Response } from 'express';
import { Roles } from '../common/decorators/roles.decorator';
import { CurrentUser, type AuthUser } from '../common/decorators/current-user.decorator';
import { AuthorizationsService } from './authorizations.service';
import { renderSlipPdf } from './slip-pdf';

export class AuthListFilterDto {
  @IsOptional()
  @IsIn(['ACTIVE', 'CHECKED_IN', 'COMPLETED', 'EXPIRED', 'REVOKED'])
  status?: string;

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

export class RevokeDto {
  @ApiProperty({ description: 'Mandatory reason, shown to the requester and stored in the audit log' })
  @IsString()
  @Length(10, 500)
  reason!: string;
}

@ApiTags('authorizations')
@ApiBearerAuth()
@Controller()
export class AuthorizationsController {
  constructor(private readonly authorizations: AuthorizationsService) {}

  @Get('requests/:id/authorization')
  @ApiOperation({ summary: 'Authorization slip material (owner sees QR data)' })
  authorization(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.authorizations.getForRequest(id, user);
  }

  @Get('requests/:id/authorization/pdf')
  @ApiOperation({ summary: 'Download the authorization slip as PDF (owner)' })
  async pdf(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Res() res: Response,
  ) {
    const slip = await this.authorizations.getPdf(id, user);
    const pdf = await renderSlipPdf(slip);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="medipass-${slip.referenceNumber}.pdf"`,
    );
    res.end(pdf);
  }

  @Get('admin/authorizations')
  @Roles('ADMIN')
  @ApiOperation({ summary: 'List all authorizations (admin)' })
  list(@Query() filter: AuthListFilterDto) {
    return this.authorizations.list(filter.page ?? 1, filter.limit ?? 10, filter.status);
  }

  @Post('admin/authorizations/:id/revoke')
  @Roles('ADMIN')
  @HttpCode(200)
  @ApiOperation({ summary: 'Revoke an authorization (admin, reason required, audited)' })
  revoke(
    @CurrentUser() admin: AuthUser,
    @Param('id') id: string,
    @Body() dto: RevokeDto,
  ) {
    return this.authorizations.revoke(id, dto.reason, admin);
  }
}
