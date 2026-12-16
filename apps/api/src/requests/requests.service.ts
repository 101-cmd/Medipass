import {
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { NotificationsService } from '../notifications/notifications.service';
import { generateReferenceNumber } from '../common/utils/tokens';
import { containsFilter } from '../common/utils/prisma-filters';
import { CreateRequestDto } from './dto/requests.dto';

const REQUEST_INCLUDE = {
  requester: {
    select: {
      id: true,
      firstName: true,
      lastName: true,
      email: true,
      category: true,
      memberReference: true,
      role: true,
    },
  },
  decidedBy: {
    select: { id: true, firstName: true, lastName: true },
  },
  authorization: true,
} as const;

@Injectable()
export class RequestsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
  ) {}

  /** Creates a PENDING request. Enforced server-side initial state. */
  async create(dto: CreateRequestDto, requesterId: string) {
    const requester = await this.prisma.user.findUnique({ where: { id: requesterId } });
    if (!requester) throw new NotFoundException('Requester not found');
    const request = await this.prisma.clinicAccessRequest.create({
      data: {
        referenceNumber: generateReferenceNumber(),
        requesterId,
        category: requester.category,
        purpose: dto.purpose.trim(),
        status: 'PENDING',
      },
      include: REQUEST_INCLUDE,
    });

    await this.audit.write({
      actorId: requesterId,
      action: 'REQUEST_SUBMITTED',
      entityType: 'ClinicAccessRequest',
      entityId: request.id,
      metadata: { referenceNumber: request.referenceNumber },
    });
    // Notify all active approvers about the new pending request.
    const approvers = await this.prisma.user.findMany({
      where: { role: 'APPROVER', isActive: true },
      select: { id: true },
    });
    await Promise.all(
      approvers.map((a) =>
        this.notifications.create({
          userId: a.id,
          type: 'REQUEST_SUBMITTED',
          title: 'New request awaiting review',
          message: `${request.requester.firstName} ${request.requester.lastName} submitted request ${request.referenceNumber}.`,
          link: `/approvals/${request.id}`,
        }),
      ),
    );

    return this.mapRequest(request);
  }

  /** Requester-owned list. Ownership is enforced in the where clause. */
  async listMine(userId: string, filter: { status?: string; page: number; limit: number; search?: string }) {
    const where = {
      requesterId: userId,
      ...(filter.status ? { status: filter.status as never } : {}),
      ...(filter.search
        ? {
            OR: [
              { referenceNumber: containsFilter(filter.search) },
              { purpose: containsFilter(filter.search) },
            ],
          }
        : {}),
    };
    const [items, total] = await this.prisma.$transaction([
      this.prisma.clinicAccessRequest.findMany({
        where,
        orderBy: { submittedAt: 'desc' },
        skip: (filter.page - 1) * filter.limit,
        take: filter.limit,
        include: REQUEST_INCLUDE,
      }),
      this.prisma.clinicAccessRequest.count({ where }),
    ]);
    return {
      items: items.map((r) => this.mapRequest(r)),
      total,
      page: filter.page,
      limit: filter.limit,
      pages: Math.max(1, Math.ceil(total / filter.limit)),
    };
  }

  async getForRequester(id: string, userId: string) {
    const request = await this.prisma.clinicAccessRequest.findUnique({
      where: { id },
      include: REQUEST_INCLUDE,
    });
    // Ownership check: never leak other users' requests (no insecure direct
    // object references).
    if (!request || request.requesterId !== userId) {
      throw new NotFoundException('Request not found');
    }
    return this.mapRequest(request);
  }

  async getRequesterDashboard(userId: string) {
    const [total, pending, approved, completed, recent] = await this.prisma.$transaction([
      this.prisma.clinicAccessRequest.count({ where: { requesterId: userId } }),
      this.prisma.clinicAccessRequest.count({ where: { requesterId: userId, status: 'PENDING' } }),
      this.prisma.clinicAccessRequest.count({
        where: { requesterId: userId, status: { in: ['APPROVED'] } },
      }),
      this.prisma.clinicAccessRequest.count({
        where: { requesterId: userId, status: { in: ['CHECKED_IN', 'COMPLETED'] } },
      }),
      this.prisma.clinicAccessRequest.findMany({
        where: { requesterId: userId },
        orderBy: { submittedAt: 'desc' },
        take: 5,
        include: REQUEST_INCLUDE,
      }),
    ]);
    return {
      counts: { total, pending, approved, completed },
      recent: recent.map((r) => this.mapRequest(r)),
    };
  }

  /** Admin view of all requests. */
  async listAll(filter: {
    status?: string;
    page: number;
    limit: number;
    search?: string;
    requesterId?: string;
  }) {
    const where = {
      ...(filter.status ? { status: filter.status as never } : {}),
      ...(filter.requesterId ? { requesterId: filter.requesterId } : {}),
      ...(filter.search
        ? {
            OR: [
              { referenceNumber: containsFilter(filter.search) },
              { purpose: containsFilter(filter.search) },
            ],
          }
        : {}),
    };
    const [items, total] = await this.prisma.$transaction([
      this.prisma.clinicAccessRequest.findMany({
        where,
        orderBy: { submittedAt: 'desc' },
        skip: (filter.page - 1) * filter.limit,
        take: filter.limit,
        include: REQUEST_INCLUDE,
      }),
      this.prisma.clinicAccessRequest.count({ where }),
    ]);
    return {
      items: items.map((r) => this.mapRequest(r)),
      total,
      page: filter.page,
      limit: filter.limit,
      pages: Math.max(1, Math.ceil(total / filter.limit)),
    };
  }

  async getById(id: string) {
    const request = await this.prisma.clinicAccessRequest.findUnique({
      where: { id },
      include: REQUEST_INCLUDE,
    });
    if (!request) throw new NotFoundException('Request not found');
    return request;
  }

  mapRequest(r: {
    id: string;
    referenceNumber: string;
    purpose: string;
    status: string;
    category: string;
    submittedAt: Date;
    decidedAt: Date | null;
    decisionNote: string | null;
    createdAt: Date;
    updatedAt: Date;
    requester: { id: string; firstName: string; lastName: string; email: string; category: string; memberReference: string | null };
    decidedBy?: { id: string; firstName: string; lastName: string } | null;
    authorization?: {
      id: string;
      issuedAt: Date;
      expiresAt: Date;
      checkedInAt: Date | null;
      completedAt: Date | null;
      revokedAt: Date | null;
      revocationReason: string | null;
      status: string;
    } | null;
  }) {
    return {
      id: r.id,
      referenceNumber: r.referenceNumber,
      purpose: r.purpose,
      status: r.status,
      category: r.category,
      submittedAt: r.submittedAt,
      decidedAt: r.decidedAt,
      decidedBy: r.decidedBy
        ? { id: r.decidedBy.id, name: `${r.decidedBy.firstName} ${r.decidedBy.lastName}` }
        : null,
      decisionNote: r.decisionNote,
      createdAt: r.createdAt,
      updatedAt: r.updatedAt,
      requester: {
        id: r.requester.id,
        name: `${r.requester.firstName} ${r.requester.lastName}`,
        email: r.requester.email,
        category: r.requester.category,
        memberReference: r.requester.memberReference,
      },
      authorization: r.authorization
        ? {
            id: r.authorization.id,
            status: r.authorization.status,
            issuedAt: r.authorization.issuedAt,
            expiresAt: r.authorization.expiresAt,
            checkedInAt: r.authorization.checkedInAt,
            completedAt: r.authorization.completedAt,
            revokedAt: r.authorization.revokedAt,
            revocationReason: r.authorization.revocationReason,
          }
        : null,
    };
  }
}
