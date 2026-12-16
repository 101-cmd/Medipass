import { Controller, Get, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Roles } from '../common/decorators/roles.decorator';
import { PrismaService } from '../prisma/prisma.service';

@ApiTags('reports')
@ApiBearerAuth()
@Controller('admin/reports')
@Roles('ADMIN')
export class ReportsController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  @ApiOperation({ summary: 'Operational reports from live database queries (admin)' })
  async reports(@Query('days') days?: string) {
    const windowDays = Math.min(Math.max(Number(days) || 30, 7), 365);
    const since = new Date(Date.now() - windowDays * 24 * 3600 * 1000);

    const [
      totalRequests,
      pendingRequests,
      approvedRequests,
      rejectedRequests,
      checkedInVisits,
      completedVisits,
      expiredAuthorizations,
      revokedAuthorizations,
      totalUsers,
      activeUsers,
    ] = await this.prisma.$transaction([
      this.prisma.clinicAccessRequest.count(),
      this.prisma.clinicAccessRequest.count({ where: { status: 'PENDING' } }),
      this.prisma.clinicAccessRequest.count({ where: { status: { in: ['APPROVED', 'CHECKED_IN', 'COMPLETED'] } } }),
      this.prisma.clinicAccessRequest.count({ where: { status: 'REJECTED' } }),
      this.prisma.authorization.count({ where: { checkedInAt: { not: null } } }),
      this.prisma.authorization.count({ where: { status: 'COMPLETED' } }),
      this.prisma.authorization.count({ where: { status: 'EXPIRED' } }),
      this.prisma.authorization.count({ where: { status: 'REVOKED' } }),
      this.prisma.user.count(),
      this.prisma.user.count({ where: { isActive: true } }),
    ]);

    // Request trend over the last N days (10-day buckets).
    const buckets: { date: string; count: number }[] = [];
    const bucketCount = Math.min(windowDays, 10);
    const bucketSize = Math.max(1, Math.round(windowDays / bucketCount));
    for (let i = 0; i < bucketCount; i++) {
      const start = new Date(since.getTime() + i * bucketSize * 24 * 3600 * 1000);
      const end = new Date(since.getTime() + (i + 1) * bucketSize * 24 * 3600 * 1000);
      const count = await this.prisma.clinicAccessRequest.count({
        where: { submittedAt: { gte: start, lt: end } },
      });
      buckets.push({ date: start.toISOString().slice(0, 10), count });
    }

    const requestsByCategory = await this.prisma.clinicAccessRequest.groupBy({
      by: ['category'],
      _count: { _all: true },
    });

    return {
      totals: {
        requests: totalRequests,
        pending: pendingRequests,
        approved: approvedRequests,
        rejected: rejectedRequests,
        checkedInVisits,
        completedVisits,
        expiredAuthorizations,
        revokedAuthorizations,
        users: totalUsers,
        activeUsers,
      },
      trend: buckets,
      byCategory: requestsByCategory.map((c) => ({
        category: c.category,
        count: c._count._all,
      })),
      windowDays,
      generatedAt: new Date().toISOString(),
    };
  }
}
