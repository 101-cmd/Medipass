import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { NotificationsService } from '../notifications/notifications.service';
import { MailService } from '../mail/mail.service';
import { SettingsService } from '../settings/settings.service';
import {
  generateShortCode,
  generateVerificationToken,
  hashToken,
} from '../common/utils/tokens';
import { decryptSecret, encryptSecret } from '../common/utils/cipher';
import type { AuthUser } from '../common/decorators/current-user.decorator';

/**
 * Authorization lifecycle service.
 *
 * Security rules:
 * - QR verification tokens are 256-bit cryptographically secure random values.
 * - Verification happens against SHA-256 hashes only.
 * - Raw tokens are additionally stored AES-256-GCM encrypted so the owner
 *   can re-open the slip; a database leak alone never yields usable tokens.
 * - Tokens are never written to logs or audit records.
 */
@Injectable()
export class AuthorizationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
    private readonly mail: MailService,
    private readonly settings: SettingsService,
  ) {}

  /**
   * Issues the authorization for an approved request, inside the caller's
   * transaction. `decidedById` receives the audit trail entry.
   */
  async issueForApprovedRequest(
    tx: Pick<PrismaService, 'authorization'>,
    request: { id: string; requesterId: string; referenceNumber: string },
    _decidedById: string,
  ) {
    const settings = await this.settings.getPublic();
    const expiresAt = new Date(Date.now() + settings.defaultValidityHours * 3600 * 1000);

    const token = generateVerificationToken();
    const shortCode = generateShortCode();

    const authorization = await tx.authorization.create({
      data: {
        requestId: request.id,
        tokenHash: hashToken(token),
        shortCodeHash: hashToken(shortCode),
        tokenCipher: encryptSecret(token),
        shortCodeCipher: encryptSecret(shortCode),
        expiresAt,
        status: 'ACTIVE',
      },
    });

    return { authorization, token, shortCode, expiresAt };
  }

  /** Effective authorization status, enforcing real-time expiry. */
  effectiveStatus(authorization: {
    status: string;
    expiresAt: Date;
    checkedInAt: Date | null;
  }): string {
    if (authorization.status === 'ACTIVE' && authorization.expiresAt < new Date()) {
      return 'EXPIRED';
    }
    return authorization.status;
  }

  /**
   * Slip material for the request owner. The QR payload embeds only an
   * opaque verification URL — never personal data or the raw token as text.
   */
  async getForRequest(requestId: string, user: AuthUser) {
    const request = await this.prisma.clinicAccessRequest.findUnique({
      where: { id: requestId },
      include: { requester: true, authorization: true },
    });
    if (!request || !request.authorization) {
      throw new NotFoundException('No authorization exists for this request');
    }
    const isOwner = request.requesterId === user.id;
    if (!isOwner && user.role !== 'ADMIN') throw new NotFoundException('Request not found');

    const authorization = request.authorization;
    const status = this.effectiveStatus(authorization);
    const settings = await this.settings.getPublic();

    let qrPayload: string | null = null;
    let shortCode: string | null = null;
    if (isOwner && status === 'ACTIVE' && authorization.tokenCipher) {
      const token = decryptSecret(authorization.tokenCipher);
      if (token) {
        const origin = process.env.PUBLIC_APP_URL ?? 'http://localhost:3000';
        qrPayload = `${origin}/v/${token}`;
      }
      shortCode = authorization.shortCodeCipher ? decryptSecret(authorization.shortCodeCipher) : null;
    }

    return {
      referenceNumber: request.referenceNumber,
      organizationName: settings.organizationName,
      requesterName: `${request.requester.firstName} ${request.requester.lastName}`,
      requesterCategory: request.category,
      issuedAt: authorization.issuedAt,
      expiresAt: authorization.expiresAt,
      status,
      qrPayload,
      shortCode,
    };
  }

  async getPdf(requestId: string, user: AuthUser) {
    const slip = await this.getForRequest(requestId, user);
    if (!slip.qrPayload || !slip.shortCode) {
      throw new NotFoundException('The slip can only be produced while the authorization is active');
    }
    return { ...slip, qrPayload: slip.qrPayload, shortCode: slip.shortCode };
  }

  async notifyIssued(request: {
    requesterId: string;
    referenceNumber: string;
    expiresAt: Date;
  }) {
    await this.notifications.create({
      userId: request.requesterId,
      type: 'REQUEST_APPROVED',
      title: 'Request approved',
      message: `Your request ${request.referenceNumber} was approved. Your authorization is valid until ${request.expiresAt.toISOString()}.`,
      link: '/requests',
    });
    const user = await this.prisma.user.findUnique({ where: { id: request.requesterId } });
    if (user) {
      const origin = process.env.PUBLIC_APP_URL ?? 'http://localhost:3000';
      await this.mail.sendSafe({
        to: user.email,
        subject: `MediPass authorization approved (${request.referenceNumber})`,
        text:
          `Hello ${user.firstName},\n\n` +
          `Your clinic access request ${request.referenceNumber} was approved.\n` +
          `Open your authorization slip to display the QR code: ${origin}/requests\n\n` +
          `The authorization expires at ${request.expiresAt.toISOString()}.`,
      });
    }
  }

  /** Admin revocation with mandatory reason (audited, requester notified). */
  async revoke(authorizationId: string, reason: string, admin: AuthUser) {
    const authorization = await this.prisma.authorization.findUnique({
      where: { id: authorizationId },
      include: { request: true },
    });
    if (!authorization) throw new NotFoundException('Authorization not found');
    if (authorization.status !== 'ACTIVE' && authorization.status !== 'CHECKED_IN') {
      throw new NotFoundException('Authorization cannot be revoked in its current state');
    }
    await this.prisma.$transaction([
      this.prisma.authorization.update({
        where: { id: authorizationId },
        data: {
          status: 'REVOKED',
          revokedAt: new Date(),
          revokedById: admin.id,
          revocationReason: reason,
        },
      }),
      this.prisma.clinicAccessRequest.update({
        where: { id: authorization.requestId },
        data: { status: 'REVOKED' },
      }),
    ]);
    await this.audit.write({
      actorId: admin.id,
      action: 'AUTHORIZATION_REVOKED',
      entityType: 'Authorization',
      entityId: authorizationId,
      metadata: { reason, referenceNumber: authorization.request.referenceNumber },
    });
    await this.notifications.create({
      userId: authorization.request.requesterId,
      type: 'AUTHORIZATION_REVOKED',
      title: 'Authorization revoked',
      message: `Authorization for request ${authorization.request.referenceNumber} was revoked. Reason: ${reason}`,
      link: '/requests',
    });
    return { success: true };
  }

  /** Admin list of authorizations. */
  async list(page: number, limit: number, status?: string) {
    const where = status ? { status: status as never } : {};
    const [items, total] = await this.prisma.$transaction([
      this.prisma.authorization.findMany({
        where,
        orderBy: { issuedAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
        include: {
          request: {
            include: {
              requester: { select: { firstName: true, lastName: true, email: true, category: true } },
            },
          },
          checkedInBy: { select: { firstName: true, lastName: true } },
        },
      }),
      this.prisma.authorization.count({ where }),
    ]);
    return {
      items: items.map((a) => ({
        id: a.id,
        status: this.effectiveStatus(a),
        issuedAt: a.issuedAt,
        expiresAt: a.expiresAt,
        checkedInAt: a.checkedInAt,
        completedAt: a.completedAt,
        revokedAt: a.revokedAt,
        revocationReason: a.revocationReason,
        checkedInBy: a.checkedInBy ? `${a.checkedInBy.firstName} ${a.checkedInBy.lastName}` : null,
        request: {
          id: a.request.id,
          referenceNumber: a.request.referenceNumber,
          requesterName: `${a.request.requester.firstName} ${a.request.requester.lastName}`,
          requesterEmail: a.request.requester.email,
          requesterCategory: a.request.requester.category,
        },
      })),
      total,
      page,
      limit,
      pages: Math.max(1, Math.ceil(total / limit)),
    };
  }
}
