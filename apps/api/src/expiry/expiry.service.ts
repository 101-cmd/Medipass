import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { NotificationsService } from '../notifications/notifications.service';

/**
 * Scheduled expiry sweep. This is a housekeeping job only — expiry is
 * ALWAYS enforced at verification time as well, so a delayed or stopped
 * job can never allow an expired authorization to be checked in.
 */
@Injectable()
export class ExpiryService {
  private readonly logger = new Logger('Expiry');

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
  ) {}

  @Cron(CronExpression.EVERY_5_MINUTES)
  async sweepExpired() {
    const now = new Date();
    const candidates = await this.prisma.authorization.findMany({
      where: { status: 'ACTIVE', expiresAt: { lt: now } },
      include: { request: true },
    });

    let expiredCount = 0;
    for (const auth of candidates) {
      // Conditional update ensures multiple API replicas never process the same expiry twice.
      const updated = await this.prisma.authorization.updateMany({
        where: { id: auth.id, status: 'ACTIVE', expiresAt: { lt: now } },
        data: { status: 'EXPIRED' },
      });
      if (updated.count !== 1) continue;

      expiredCount++;
      await this.prisma.clinicAccessRequest.updateMany({
        where: { id: auth.requestId, status: 'APPROVED' },
        data: { status: 'EXPIRED' },
      });
      await this.notifications.create({
        userId: auth.request.requesterId,
        type: 'AUTHORIZATION_EXPIRING',
        title: 'Authorization expired',
        message: `Your authorization ${auth.request.referenceNumber} expired unused and can no longer be used.`,
        link: '/requests',
      });
      await this.audit.write({
        actorId: null,
        action: 'AUTHORIZATION_EXPIRED',
        entityType: 'Authorization',
        entityId: auth.id,
        metadata: { referenceNumber: auth.request.referenceNumber },
      });
    }

    if (expiredCount > 0) {
      this.logger.log(`Marked ${expiredCount} authorization(s) EXPIRED`);
    }
  }

  /** "Nearing expiry" reminders: sent once, 6 hours before expiry. */
  @Cron(CronExpression.EVERY_HOUR)
  async remindNearingExpiry() {
    const windowStart = new Date(Date.now() + 5.5 * 3600 * 1000);
    const windowEnd = new Date(Date.now() + 7 * 3600 * 1000);
    const nearing = await this.prisma.authorization.findMany({
      where: {
        status: 'ACTIVE',
        expiresAt: { gte: windowStart, lte: windowEnd },
        checkedInAt: null,
      },
      include: { request: true },
    });
    for (const a of nearing) {
      // Only one expiring notification per authorization: heuristic — check
      // whether one was already created for this reference.
      const existing = await this.prisma.notification.count({
        where: {
          userId: a.request.requesterId,
          type: 'AUTHORIZATION_EXPIRING',
          createdAt: { gte: new Date(Date.now() - 12 * 3600 * 1000) },
          message: { contains: a.request.referenceNumber },
        },
      });
      if (existing === 0) {
        await this.notifications.create({
          userId: a.request.requesterId,
          type: 'AUTHORIZATION_EXPIRING',
          title: 'Authorization expiring soon',
          message: `Your authorization ${a.request.referenceNumber} expires at ${a.expiresAt.toISOString()}. Visit the clinic before then if you still need it.`,
          link: '/requests',
        });
      }
    }
  }
}
