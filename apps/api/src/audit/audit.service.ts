import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

export interface AuditEntry {
  actorId: string | null;
  action:
    | 'LOGIN_SUCCESS'
    | 'LOGIN_FAILURE'
    | 'LOGOUT'
    | 'TOKEN_REFRESH'
    | 'PASSWORD_RESET_REQUESTED'
    | 'PASSWORD_RESET_COMPLETED'
    | 'ACCOUNT_ACTIVATED'
    | 'PASSWORD_CHANGED'
    | 'REQUEST_SUBMITTED'
    | 'REQUEST_APPROVED'
    | 'REQUEST_REJECTED'
    | 'AUTHORIZATION_ISSUED'
    | 'VERIFICATION_SUCCEEDED'
    | 'VERIFICATION_FAILED'
    | 'CHECK_IN'
    | 'CHECK_IN_REJECTED'
    | 'VISIT_COMPLETED'
    | 'AUTHORIZATION_REVOKED'
    | 'AUTHORIZATION_EXPIRED'
    | 'USER_CREATED'
    | 'USER_UPDATED'
    | 'USER_STATUS_CHANGED'
    | 'ROLE_CHANGED'
    | 'SETTINGS_UPDATED';
  entityType: string;
  entityId?: string | null;
  metadata?: Record<string, unknown>;
  ipAddress?: string | null;
}

const SECRET_KEYS = /password|token|secret|cookie|authorization/i;

/** Strips anything secret-looking from audit metadata before persisting. */
function sanitizeMetadata(metadata: Record<string, unknown>): string {
  const clean: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(metadata ?? {})) {
    if (SECRET_KEYS.test(key)) continue;
    clean[key] = value;
  }
  return JSON.stringify(clean);
}

/**
 * Append-only audit trail. Services write entries; only the admin viewer
 * reads them. No application workflow updates or deletes audit records.
 */
@Injectable()
export class AuditService {
  private readonly logger = new Logger(AuditService.name);

  constructor(private readonly prisma: PrismaService) {}

  async write(entry: AuditEntry): Promise<void> {
    try {
      await this.prisma.auditLog.create({
        data: {
          actorId: entry.actorId ?? null,
          action: entry.action,
          entityType: entry.entityType,
          entityId: entry.entityId ?? null,
          metadata: sanitizeMetadata(entry.metadata ?? {}),
          ipAddress: entry.ipAddress ?? null,
        },
      });
    } catch (err) {
      // Audit failure must never break the business transaction; log loudly.
      this.logger.error(`Failed to write audit entry: ${entry.action}`, err as Error);
    }
  }
}
