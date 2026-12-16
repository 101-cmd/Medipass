import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { NotificationsService } from '../notifications/notifications.service';
import { VerificationService } from '../verification/verification.service';
import type { AuthUser } from '../common/decorators/current-user.decorator';

/**
 * Clinic check-in workflow.
 *
 * Single-use enforcement: check-in is a conditional UPDATE
 * (status = ACTIVE AND checkedInAt IS NULL) inside a transaction. Two
 * concurrent attempts cannot both succeed — the second update affects
 * zero rows and is rejected. Works identically on SQLite (serialized
 * writes) and PostgreSQL (row-level locks).
 */
@Injectable()
export class ClinicService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
    private readonly verification: VerificationService,
  ) {}

  async checkIn(rawCode: string, staff: AuthUser) {
    const authorization = await this.verification.findByRawCode(rawCode);
    if (!authorization) {
      await this.audit.write({
        actorId: staff.id,
        action: 'CHECK_IN_REJECTED',
        entityType: 'Verification',
        metadata: { reason: 'unrecognized code' },
      });
      throw new NotFoundException('Invalid or unrecognized code');
    }

    const now = new Date();

    // Re-verify all business rules before consuming the authorization.
    if (authorization.status === 'REVOKED') {
      throw new BadRequestException('This authorization was revoked');
    }
    if (authorization.status === 'CHECKED_IN' || authorization.status === 'COMPLETED') {
      throw new BadRequestException('This authorization was already used for check-in');
    }
    if (authorization.expiresAt < now) {
      throw new BadRequestException('This authorization has expired');
    }
    if (authorization.status !== 'ACTIVE') {
      throw new BadRequestException('This authorization is not valid for check-in');
    }

    const result = await this.prisma.$transaction(async (tx) => {
      // Atomic single-use consumption: only succeeds if still ACTIVE and
      // unchecked-in at the moment of the UPDATE.
      const consumed = await tx.authorization.updateMany({
        where: { id: authorization.id, status: 'ACTIVE', checkedInAt: null },
        data: { status: 'CHECKED_IN', checkedInAt: now, checkedInById: staff.id },
      });
      if (consumed.count !== 1) {
        throw new BadRequestException(
          'This authorization was already used for check-in',
        );
      }
      await tx.clinicAccessRequest.update({
        where: { id: authorization.requestId },
        data: { status: 'CHECKED_IN' },
      });
      return true;
    });

    if (!result) throw new Error('unreachable');

    await this.audit.write({
      actorId: staff.id,
      action: 'CHECK_IN',
      entityType: 'Authorization',
      entityId: authorization.id,
      metadata: { referenceNumber: authorization.request.referenceNumber },
    });
    await this.notifications.create({
      userId: authorization.request.requesterId,
      type: 'VISIT_CHECKED_IN',
      title: 'Checked in at the clinic',
      message: `Your authorization ${authorization.request.referenceNumber} was checked in. Thank you.`,
      link: '/requests',
    });

    return {
      authorizationId: authorization.id,
      referenceNumber: authorization.request.referenceNumber,
      requesterName: `${authorization.request.requester.firstName} ${authorization.request.requester.lastName}`,
      requesterCategory: authorization.request.requester.category,
      checkedInAt: now,
      status: 'CHECKED_IN',
    };
  }

  async complete(authorizationId: string, staff: AuthUser) {
    const authorization = await this.prisma.authorization.findUnique({
      where: { id: authorizationId },
      include: { request: true },
    });
    if (!authorization) throw new NotFoundException('Visit not found');

    if (authorization.status !== 'CHECKED_IN') {
      throw new BadRequestException('Only a checked-in visit can be marked as completed');
    }

    const now = new Date();
    await this.prisma.$transaction(async (tx) => {
      const consumed = await tx.authorization.updateMany({
        where: { id: authorizationId, status: 'CHECKED_IN' },
        data: { status: 'COMPLETED', completedAt: now, completedById: staff.id },
      });
      if (consumed.count !== 1) {
        throw new BadRequestException('The visit was already completed');
      }
      await tx.clinicAccessRequest.update({
        where: { id: authorization.requestId },
        data: { status: 'COMPLETED' },
      });
      return true;
    });

    await this.audit.write({
      actorId: staff.id,
      action: 'VISIT_COMPLETED',
      entityType: 'Authorization',
      entityId: authorizationId,
      metadata: { referenceNumber: authorization.request.referenceNumber },
    });
    await this.notifications.create({
      userId: authorization.request.requesterId,
      type: 'VISIT_COMPLETED',
      title: 'Visit completed',
      message: `Your clinic visit for ${authorization.request.referenceNumber} was recorded as completed.`,
      link: '/requests',
    });

    return { success: true };
  }

  async dashboard() {
    const startOfDay = new Date();
    startOfDay.setUTCHours(0, 0, 0, 0);
    const [checkedInToday, pendingCompletion, recentCheckIns] = await this.prisma.$transaction([
      this.prisma.authorization.count({
        where: { checkedInAt: { gte: startOfDay } },
      }),
      this.prisma.authorization.count({ where: { status: 'CHECKED_IN' } }),
      this.prisma.authorization.findMany({
        where: { status: 'CHECKED_IN' },
        orderBy: { checkedInAt: 'desc' },
        take: 5,
        include: {
          request: {
            include: { requester: { select: { firstName: true, lastName: true, category: true } } },
          },
        },
      }),
    ]);
    return {
      counts: { checkedInToday, pendingCompletion },
      activeVisits: recentCheckIns.map((a) => ({
        authorizationId: a.id,
        referenceNumber: a.request.referenceNumber,
        requesterName: `${a.request.requester.firstName} ${a.request.requester.lastName}`,
        requesterCategory: a.request.requester.category,
        checkedInAt: a.checkedInAt,
        expiresAt: a.expiresAt,
      })),
    };
  }

  async listVisits(page: number, limit: number, filter?: 'ACTIVE' | 'TODAY' | 'ALL') {
    const startOfDay = new Date();
    startOfDay.setUTCHours(0, 0, 0, 0);
    const where =
      filter === 'ACTIVE'
        ? { status: 'CHECKED_IN' as const }
        : filter === 'TODAY'
          ? { checkedInAt: { gte: startOfDay } }
          : { checkedInAt: { not: null } };
    const [items, total] = await this.prisma.$transaction([
      this.prisma.authorization.findMany({
        where,
        orderBy: { checkedInAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
        include: {
          request: {
            include: { requester: { select: { firstName: true, lastName: true, category: true } } },
          },
          checkedInBy: { select: { firstName: true, lastName: true } },
        },
      }),
      this.prisma.authorization.count({ where }),
    ]);
    return {
      items: items.map((a) => ({
        authorizationId: a.id,
        referenceNumber: a.request.referenceNumber,
        requesterName: `${a.request.requester.firstName} ${a.request.requester.lastName}`,
        requesterCategory: a.request.requester.category,
        status: a.status,
        checkedInAt: a.checkedInAt,
        completedAt: a.completedAt,
        checkedInBy: a.checkedInBy ? `${a.checkedInBy.firstName} ${a.checkedInBy.lastName}` : null,
        expiresAt: a.expiresAt,
      })),
      total,
      page,
      limit,
      pages: Math.max(1, Math.ceil(total / limit)),
    };
  }

  async history(page: number, limit: number) {
    return this.listVisits(page, limit, 'ALL');
  }
}
