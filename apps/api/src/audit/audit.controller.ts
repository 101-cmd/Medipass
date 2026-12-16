import { Controller, Get, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Roles } from '../common/decorators/roles.decorator';
import { PrismaService } from '../prisma/prisma.service';
import { paginate } from '../common/dto/pagination.dto';
import { IsIn, IsOptional, IsString } from 'class-validator';
import { Type } from 'class-transformer';
import { IsInt } from 'class-validator';

const AUDIT_ACTIONS = [
  'LOGIN_SUCCESS', 'LOGIN_FAILURE', 'LOGOUT', 'TOKEN_REFRESH',
  'PASSWORD_RESET_REQUESTED', 'PASSWORD_RESET_COMPLETED', 'ACCOUNT_ACTIVATED',
  'PASSWORD_CHANGED', 'REQUEST_SUBMITTED', 'REQUEST_APPROVED', 'REQUEST_REJECTED',
  'AUTHORIZATION_ISSUED', 'VERIFICATION_SUCCEEDED', 'VERIFICATION_FAILED',
  'CHECK_IN', 'CHECK_IN_REJECTED', 'VISIT_COMPLETED', 'AUTHORIZATION_REVOKED',
  'AUTHORIZATION_EXPIRED', 'USER_CREATED', 'USER_UPDATED', 'USER_STATUS_CHANGED',
  'ROLE_CHANGED', 'SETTINGS_UPDATED',
] as const;

export class AuditLogFilterDto {
  @IsOptional() @Type(() => Number) @IsInt() page?: number = 1;
  @IsOptional() @Type(() => Number) @IsInt() limit?: number = 20;
  @IsOptional() @IsIn(AUDIT_ACTIONS as unknown as string[]) action?: string;
  @IsOptional() @IsString() entityType?: string;
  @IsOptional() @Type(() => Number) @IsInt() days?: number;
}

@ApiTags('audit')
@ApiBearerAuth()
@Controller('admin/audit-logs')
@Roles('ADMIN')
export class AuditController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  @ApiOperation({ summary: 'Browse the append-only audit trail (admin)' })
  async list(@Query() query: AuditLogFilterDto) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const where = {
      ...(query.action ? { action: query.action as never } : {}),
      ...(query.entityType ? { entityType: query.entityType } : {}),
      ...(query.days
        ? { createdAt: { gte: new Date(Date.now() - query.days * 24 * 3600 * 1000) } }
        : {}),
    };
    const [items, total] = await this.prisma.$transaction([
      this.prisma.auditLog.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
        include: {
          actor: { select: { firstName: true, lastName: true, email: true, role: true } },
        },
      }),
      this.prisma.auditLog.count({ where }),
    ]);
    return paginate(
      items.map((item) => ({
        ...item,
        metadata: JSON.parse(item.metadata),
      })),
      total,
      page,
      limit,
    );
  }

  @Get('actions')
  @ApiOperation({ summary: 'Distinct audit actions for the filter dropdown' })
  actions() {
    return { actions: AUDIT_ACTIONS };
  }
}
