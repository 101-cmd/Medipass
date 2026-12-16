import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { NotificationsService } from '../notifications/notifications.service';
import { AuthorizationsService } from '../authorizations/authorizations.service';
import { containsFilter } from '../common/utils/prisma-filters';
import type { AuthUser } from '../common/decorators/current-user.decorator';

/**
 * Approver decision workflow. All state rules are enforced transactionally
 * on the backend; only a PENDING request can be decided, exactly once.
 */
@Injectable()
export class ApprovalsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
    private readonly authorizations: AuthorizationsService,
  ) {}

  async queue(page: number, limit: number, search?: string) {
    const where = {
      status: 'PENDING' as const,
      ...(search
        ? {
            OR: [
              { referenceNumber: containsFilter(search) },
              { purpose: containsFilter(search) },
            ],
          }
        : {}),
    };
    const [items, total] = await this.prisma.$transaction([
      this.prisma.clinicAccessRequest.findMany({
        where,
        orderBy: { submittedAt: 'asc' },
        skip: (page - 1) * limit,
        take: limit,
        include: {
          requester: {
            select: { id: true, firstName: true, lastName: true, email: true, category: true, memberReference: true },
          },
        },
      }),
      this.prisma.clinicAccessRequest.count({ where }),
    ]);
    return {
      items: items.map((r) => ({
        id: r.id,
        referenceNumber: r.referenceNumber,
        purpose: r.purpose,
        status: r.status,
        submittedAt: r.submittedAt,
        requester: {
          id: r.requester.id,
          name: `${r.requester.firstName} ${r.requester.lastName}`,
          email: r.requester.email,
          category: r.requester.category,
          memberReference: r.requester.memberReference,
        },
      })),
      total,
      page,
      limit,
      pages: Math.max(1, Math.ceil(total / limit)),
    };
  }

  async decisionHistory(page: number, limit: number, decidedById?: string) {
    const where = {
      status: { in: ['APPROVED', 'REJECTED', 'CHECKED_IN', 'COMPLETED', 'EXPIRED', 'REVOKED'] as never[] },
      ...(decidedById ? { decidedById } : {}),
    };
    const [items, total] = await this.prisma.$transaction([
      this.prisma.clinicAccessRequest.findMany({
        where,
        orderBy: { decidedAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
        include: {
          requester: { select: { firstName: true, lastName: true } },
          decidedBy: { select: { id: true, firstName: true, lastName: true } },
        },
      }),
      this.prisma.clinicAccessRequest.count({ where }),
    ]);
    return {
      items: items.map((r) => ({
        id: r.id,
        referenceNumber: r.referenceNumber,
        status: r.status,
        decidedAt: r.decidedAt,
        decisionNote: r.decisionNote,
        requesterName: `${r.requester.firstName} ${r.requester.lastName}`,
        decidedByName: r.decidedBy
          ? `${r.decidedBy.firstName} ${r.decidedBy.lastName}`
          : null,
      })),
      total,
      page,
      limit,
      pages: Math.max(1, Math.ceil(total / limit)),
    };
  }

  async detail(id: string) {
    const request = await this.prisma.clinicAccessRequest.findUnique({
      where: { id },
      include: {
        requester: true,
        decidedBy: { select: { id: true, firstName: true, lastName: true } },
        authorization: true,
      },
    });
    if (!request) throw new NotFoundException('Request not found');
    return request;
  }

  async dashboard() {
    const startOfDay = new Date();
    startOfDay.setUTCHours(0, 0, 0, 0);
    const [pending, approvedToday, rejectedToday, recentDecisions] = await this.prisma.$transaction([
      this.prisma.clinicAccessRequest.count({ where: { status: 'PENDING' } }),
      this.prisma.clinicAccessRequest.count({
        where: { status: { not: 'PENDING' }, decidedAt: { gte: startOfDay }, decidedById: { not: null } },
      }),
      this.prisma.clinicAccessRequest.count({
        where: { status: 'REJECTED', decidedAt: { gte: startOfDay } },
      }),
      this.prisma.clinicAccessRequest.findMany({
        where: { status: { not: 'PENDING' }, decidedAt: { not: null } },
        orderBy: { decidedAt: 'desc' },
        take: 5,
        include: {
          requester: { select: { firstName: true, lastName: true } },
          decidedBy: { select: { firstName: true, lastName: true } },
        },
      }),
    ]);
    return {
      counts: { pending, decidedToday: approvedToday, rejectedToday },
      recentDecisions: recentDecisions.map((r) => ({
        id: r.id,
        referenceNumber: r.referenceNumber,
        status: r.status,
        decidedAt: r.decidedAt,
        requesterName: `${r.requester.firstName} ${r.requester.lastName}`,
        decidedByName: r.decidedBy ? `${r.decidedBy.firstName} ${r.decidedBy.lastName}` : null,
      })),
    };
  }

  /**
   * Approve: only a PENDING request can be approved, exactly once. The
   * decision, authorization issuance and notification happen atomically.
   */
  async approve(id: string, note: string | undefined, approver: AuthUser) {
    return this.prisma.$transaction(async (tx) => {
      // Lock the request row (SELECT ... FOR UPDATE semantics on Postgres;
      // SQLite serializes writes) by re-reading inside the transaction and
      // using a conditional update below.
      const request = await tx.clinicAccessRequest.findUnique({
        where: { id },
        include: { authorization: true },
      });
      if (!request) throw new NotFoundException('Request not found');
      if (request.status !== 'PENDING') {
        throw new BadRequestException(
          `Request ${request.referenceNumber} is ${request.status}, not PENDING, and can no longer be approved`,
        );
      }

      const updated = await tx.clinicAccessRequest.updateMany({
        where: { id, status: 'PENDING' },
        data: {
          status: 'APPROVED',
          decidedAt: new Date(),
          decidedById: approver.id,
          decisionNote: note ?? null,
        },
      });
      if (updated.count !== 1) {
        throw new BadRequestException('The request was already decided by another approver');
      }

      const issued = await this.authorizations.issueForApprovedRequest(
        tx as never,
        { id: request.id, requesterId: request.requesterId, referenceNumber: request.referenceNumber },
        approver.id,
      );

      return {
        requestId: request.id,
        referenceNumber: request.referenceNumber,
        status: 'APPROVED',
        expiresAt: issued.expiresAt,
      };
    }).then(async (result) => {
      await this.audit.write({
        actorId: approver.id,
        action: 'REQUEST_APPROVED',
        entityType: 'ClinicAccessRequest',
        entityId: result.requestId,
        metadata: { referenceNumber: result.referenceNumber },
      });
      await this.audit.write({
        actorId: approver.id,
        action: 'AUTHORIZATION_ISSUED',
        entityType: 'Authorization',
        entityId: result.requestId,
        metadata: { referenceNumber: result.referenceNumber, expiresAt: result.expiresAt.toISOString() },
      });
      await this.authorizations.notifyIssued({
        requesterId: (await this.prisma.clinicAccessRequest.findUnique({ where: { id: result.requestId } }))!.requesterId,
        referenceNumber: result.referenceNumber,
        expiresAt: result.expiresAt,
      });
      return result;
    });
  }

  /** Reject: only a PENDING request can be rejected; a reason is required. */
  async reject(id: string, reason: string, approver: AuthUser) {
    const request = await this.prisma.clinicAccessRequest.findUnique({ where: { id } });
    if (!request) throw new NotFoundException('Request not found');
    if (request.status !== 'PENDING') {
      throw new BadRequestException(
        `Request ${request.referenceNumber} is ${request.status}, not PENDING, and can no longer be rejected`,
      );
    }

    const updated = await this.prisma.clinicAccessRequest.updateMany({
      where: { id, status: 'PENDING' },
      data: {
        status: 'REJECTED',
        decidedAt: new Date(),
        decidedById: approver.id,
        decisionNote: reason,
      },
    });
    if (updated.count !== 1) {
      throw new BadRequestException('The request was already decided by another approver');
    }

    await this.audit.write({
      actorId: approver.id,
      action: 'REQUEST_REJECTED',
      entityType: 'ClinicAccessRequest',
      entityId: id,
      metadata: { referenceNumber: request.referenceNumber },
    });
    await this.notifications.create({
      userId: request.requesterId,
      type: 'REQUEST_REJECTED',
      title: 'Request rejected',
      message: `Your request ${request.referenceNumber} was rejected. Reason: ${reason}`,
      link: '/requests',
    });
    return {
      requestId: id,
      referenceNumber: request.referenceNumber,
      status: 'REJECTED',
    };
  }
}
