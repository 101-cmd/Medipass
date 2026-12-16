import { Body, Controller, Get, Param, ParseIntPipe, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiProperty, ApiTags } from '@nestjs/swagger';
import { IsOptional, IsString, Length } from 'class-validator';
import { Roles } from '../common/decorators/roles.decorator';
import { CurrentUser, type AuthUser } from '../common/decorators/current-user.decorator';
import { ApprovalsService } from './approvals.service';
import { RequestsService } from '../requests/requests.service';

export class ApproveDto {
  @ApiProperty({ required: false, description: 'Optional decision note shown to the requester' })
  @IsOptional()
  @IsString()
  @Length(0, 500)
  note?: string;
}

export class RejectDto {
  @ApiProperty({ description: 'Mandatory rejection reason shown to the requester' })
  @IsString()
  @Length(10, 500)
  reason!: string;
}

@ApiTags('approvals')
@ApiBearerAuth()
@Controller('approvals')
@Roles('APPROVER', 'ADMIN')
export class ApprovalsController {
  constructor(
    private readonly approvals: ApprovalsService,
    private readonly requests: RequestsService,
  ) {}

  @Get()
  @ApiOperation({ summary: 'Approval queue (pending requests)' })
  queue(
    @Query('page', new ParseIntPipe({ optional: true })) page = 1,
    @Query('limit', new ParseIntPipe({ optional: true })) limit = 10,
    @Query('search') search?: string,
  ) {
    return this.approvals.queue(page, limit, search);
  }

  @Get('history')
  @ApiOperation({ summary: 'Decision history' })
  history(
    @Query('page', new ParseIntPipe({ optional: true })) page = 1,
    @Query('limit', new ParseIntPipe({ optional: true })) limit = 10,
  ) {
    return this.approvals.decisionHistory(page, limit);
  }

  @Get('dashboard')
  @ApiOperation({ summary: 'Approver dashboard summary' })
  dashboard() {
    return this.approvals.dashboard();
  }

  @Get(':id')
  @ApiOperation({ summary: 'Request review detail for the approver' })
  async detail(@Param('id') id: string) {
    const request = await this.approvals.detail(id);
    return this.requests.mapRequest({
      ...request,
      requester: request.requester,
      authorization: null,
    });
  }

  @Post(':id/approve')
  @ApiOperation({ summary: 'Approve a pending request (creates the QR authorization)' })
  approve(
    @CurrentUser() approver: AuthUser,
    @Param('id') id: string,
    @Body() dto: ApproveDto,
  ) {
    return this.approvals.approve(id, dto.note, approver);
  }

  @Post(':id/reject')
  @ApiOperation({ summary: 'Reject a pending request (reason required)' })
  reject(
    @CurrentUser() approver: AuthUser,
    @Param('id') id: string,
    @Body() dto: RejectDto,
  ) {
    return this.approvals.reject(id, dto.reason, approver);
  }
}
