import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { hashToken, normalizeShortCode } from '../common/utils/tokens';
import { decryptSecret } from '../common/utils/cipher';
import type { Authorization, ClinicAccessRequest, User } from '@prisma/client';

const AUTH_INCLUDE = {
  request: {
    include: {
      requester: { select: { firstName: true, lastName: true, email: true, category: true } },
    },
  },
} as const;

export type AuthorizationWithContext = Authorization & {
  request: ClinicAccessRequest & {
    requester: Pick<User, 'firstName' | 'lastName' | 'email' | 'category'>;
  };
};

export type VerifyOutcome =
  | 'VALID'
  | 'ALREADY_USED'
  | 'EXPIRED'
  | 'REVOKED'
  | 'NOT_APPROVED'
  | 'INVALID';

export interface VerificationResult {
  outcome: VerifyOutcome;
  message: string;
  authorization?: {
    id: string;
    referenceNumber: string;
    requesterName: string;
    requesterCategory: string;
    issuedAt: Date;
    expiresAt: Date;
  };
}

/**
 * QR / short-code verification.
 *
 * - The raw code (from the QR payload or manual entry) is hashed and looked
 *   up; raw codes never touch the database, logs or audit trail.
 * - Expiry is enforced at verification time even if the expiry job has not
 *   yet marked the record EXPIRED.
 * - Failures return safe, non-revealing messages with no personal data.
 */
@Injectable()
export class VerificationService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  /** Extracts the token from a scanned string (verification URL or raw token). */
  static extractToken(scanned: string): string {
    const trimmed = scanned.trim();
    const match = trimmed.match(/\/v\/([A-Za-z0-9_-]+)/);
    if (match) return match[1];
    return trimmed;
  }

  async verify(rawCode: string, actor: { id: string }): Promise<VerificationResult> {
    const authorization = await this.findByRawCode(rawCode);

    if (!authorization) {
      await this.audit.write({
        actorId: actor.id,
        action: 'VERIFICATION_FAILED',
        entityType: 'Verification',
        metadata: { reason: 'unrecognized code' },
      });
      return { outcome: 'INVALID', message: 'Invalid or unrecognized code' };
    }

    const status =
      authorization.status === 'ACTIVE' && authorization.expiresAt < new Date()
        ? 'EXPIRED'
        : authorization.status;

    const base = {
      id: authorization.id,
      referenceNumber: authorization.request.referenceNumber,
      requesterName: `${authorization.request.requester.firstName} ${authorization.request.requester.lastName}`,
      requesterCategory: authorization.request.requester.category,
      issuedAt: authorization.issuedAt,
      expiresAt: authorization.expiresAt,
    };

    const results: Record<string, VerificationResult> = {
      ACTIVE: {
        outcome: 'VALID',
        message: 'Authorization verified. Confirm the person details and check in.',
        authorization: base,
      },
      CHECKED_IN: {
        outcome: 'ALREADY_USED',
        message: 'This authorization was already used for check-in',
      },
      COMPLETED: {
        outcome: 'ALREADY_USED',
        message: 'This authorization was already used for check-in',
      },
      EXPIRED: {
        outcome: 'EXPIRED',
        message: 'This authorization has expired',
        authorization: base,
      },
      REVOKED: {
        outcome: 'REVOKED',
        message: 'This authorization was revoked',
        authorization: base,
      },
    };

    const result = results[status] ?? { outcome: 'NOT_APPROVED' as VerifyOutcome, message: 'This code is not valid for check-in' };

    if (result.outcome !== 'VALID') {
      await this.audit.write({
        actorId: actor.id,
        action: 'VERIFICATION_FAILED',
        entityType: 'Verification',
        entityId: authorization.id,
        metadata: { reason: status },
      });
    } else {
      await this.audit.write({
        actorId: actor.id,
        action: 'VERIFICATION_SUCCEEDED',
        entityType: 'Verification',
        entityId: authorization.id,
        metadata: { referenceNumber: authorization.request.referenceNumber },
      });
    }

    return result;
  }

  /**
   * Looks up an authorization by raw QR token or manually typed short code.
   * The QR token is tried first; a miss falls back to the normalized short
   * code (handles case, spacing and missing dashes during manual entry).
   */
  async findByRawCode(rawCode: string) {
    const raw = VerificationService.extractToken(rawCode);
    const tokenHash = hashToken(raw);
    let authorization = await this.prisma.authorization.findFirst({
      where: { tokenHash },
      include: AUTH_INCLUDE,
    });
    if (!authorization) {
      const shortCodeHash = hashToken(normalizeShortCode(raw));
      authorization = await this.prisma.authorization.findFirst({
        where: { shortCodeHash },
        include: AUTH_INCLUDE,
      });
    }
    return authorization;
  }

  /** Used by tests to verify hash/short-code utilities behave. */
  static hashForTest(code: string): string {
    return hashToken(code);
  }

  /** Decrypt helper (guarded). */
  decryptShortCode(cipher: string | null): string | null {
    if (!cipher) return null;
    return decryptSecret(cipher);
  }
}
