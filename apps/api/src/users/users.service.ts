import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { AuthService } from '../auth/auth.service';
import { MailService } from '../mail/mail.service';
import { NotificationsService } from '../notifications/notifications.service';
import { containsFilter } from '../common/utils/prisma-filters';
import { getPublicAppUrl } from '../common/utils/app-url';
import type { AuthUser } from '../common/decorators/current-user.decorator';

export function toPublicUser(user: Record<string, unknown>) {
  return {
    id: user.id,
    firstName: user.firstName,
    lastName: user.lastName,
    email: user.email,
    role: user.role,
    category: user.category,
    memberReference: user.memberReference,
    isActive: user.isActive,
    accountStatus: user.accountStatus,
    mustChangePassword: user.mustChangePassword,
    hasPassword: Boolean(user.passwordHash),
    lastLoginAt: user.lastLoginAt,
    createdAt: user.createdAt,
  };
}

@Injectable()
export class UsersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly mail: MailService,
    private readonly auth: AuthService,
    private readonly notifications: NotificationsService,
  ) {}

  async getProfile(userId: string) {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new NotFoundException('User not found');
    return toPublicUser(user);
  }

  async updateProfile(
    userId: string,
    dto: { firstName?: string; lastName?: string },
    actor: AuthUser,
  ) {
    const user = await this.prisma.user.update({
      where: { id: userId },
      data: {
        ...(dto.firstName !== undefined ? { firstName: dto.firstName } : {}),
        ...(dto.lastName !== undefined ? { lastName: dto.lastName } : {}),
      },
    });
    await this.audit.write({
      actorId: actor.id,
      action: 'USER_UPDATED',
      entityType: 'User',
      entityId: userId,
      metadata: { fields: Object.keys(dto) },
    });
    return toPublicUser(user);
  }

  // ------------------------------------------------------------- admin area

  async listUsers(page: number, limit: number, search?: string, role?: string, status?: string) {
    const where = {
      ...(search
        ? {
            OR: [
              { email: containsFilter(search) },
              { firstName: containsFilter(search) },
              { lastName: containsFilter(search) },
              ...(search.match(/^[A-Za-z0-9-]{3,30}$/) ? [{ memberReference: search }] : []),
            ],
          }
        : {}),
      ...(role ? { role: role as never } : {}),
      ...(status === 'pending'
        ? { accountStatus: 'PENDING_APPROVAL' as never }
        : status === 'active'
          ? { isActive: true, accountStatus: 'ACTIVE' as never }
          : status === 'inactive'
            ? { accountStatus: 'DEACTIVATED' as never }
            : {}),
    };
    const [items, total] = await this.prisma.$transaction([
      this.prisma.user.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.user.count({ where }),
    ]);
    return {
      items: items.map(toPublicUser),
      total,
      page,
      limit,
      pages: Math.max(1, Math.ceil(total / limit)),
    };
  }

  async getUser(id: string) {
    const user = await this.prisma.user.findUnique({ where: { id } });
    if (!user) throw new NotFoundException('User not found');
    return toPublicUser(user);
  }

  async createUser(dto: {
    firstName: string;
    lastName: string;
    email: string;
    role: string;
    category: string;
    memberReference?: string;
  }, actor: AuthUser) {
    const email = dto.email.toLowerCase();
    const existing = await this.prisma.user.findUnique({ where: { email } });
    if (existing) throw new ConflictException('A user with this email already exists');
    if (dto.memberReference) {
      const refTaken = await this.prisma.user.findUnique({
        where: { memberReference: dto.memberReference },
      });
      if (refTaken) throw new ConflictException('This member reference is already in use');
    }

    const user = await this.prisma.user.create({
      data: {
        firstName: dto.firstName,
        lastName: dto.lastName,
        email,
        role: dto.role as never,
        category: dto.category as never,
        memberReference: dto.memberReference,
        // No password yet: the account is activated via an emailed link.
        isActive: true,
      },
    });

    const token = await this.auth.createActivationToken(user);
    const origin = getPublicAppUrl();
    const activationUrl = `${origin}/activate-account?token=${token}`;

    const mailResult = await this.mail.sendSafe({
      to: user.email,
      subject: 'Set up your MediPass account',
      text:
        `Hello ${user.firstName},\n\n` +
        `An account was created for you. Use this link to set your password (valid for 72 hours):\n` +
        `${activationUrl}\n\n` +
        `If you were not expecting this email, you can ignore it.`,
    });

    await this.audit.write({
      actorId: actor.id,
      action: 'USER_CREATED',
      entityType: 'User',
      entityId: user.id,
      metadata: { role: dto.role, category: dto.category },
    });

    return { user: toPublicUser(user), activationUrl, emailDelivered: mailResult.delivered };
  }

  async resendActivation(id: string, actor: AuthUser) {
    const user = await this.prisma.user.findUnique({ where: { id } });
    if (!user) throw new NotFoundException('User not found');
    if (!user.isActive) {
      throw new BadRequestException('Cannot send an activation link for a deactivated account');
    }
    if (user.passwordHash) {
      throw new BadRequestException(
        'This account is already activated. The user can use Forgot Password to reset their password.',
      );
    }

    const token = await this.auth.createActivationToken(user);
    const origin = getPublicAppUrl();
    const activationUrl = `${origin}/activate-account?token=${token}`;

    const mailResult = await this.mail.sendSafe({
      to: user.email,
      subject: 'Set up your MediPass account',
      text:
        `Hello ${user.firstName},\n\n` +
        `Here is your new MediPass activation link (valid for 72 hours):\n` +
        `${activationUrl}\n\n` +
        `If you were not expecting this email, you can ignore it.`,
    });

    await this.audit.write({
      actorId: actor.id,
      action: 'USER_UPDATED',
      entityType: 'User',
      entityId: user.id,
      metadata: { action: 'RESEND_ACTIVATION', emailDelivered: mailResult.delivered },
    });

    return { user: toPublicUser(user), activationUrl, emailDelivered: mailResult.delivered };
  }

  async updateUser(
    id: string,
    dto: {
      firstName?: string;
      lastName?: string;
      role?: string;
      category?: string;
      statusAction?: 'ACTIVATE' | 'DEACTIVATE';
      memberReference?: string;
    },
    actor: AuthUser,
  ) {
    const user = await this.prisma.user.findUnique({ where: { id } });
    if (!user) throw new NotFoundException('User not found');
    if (id === actor.id && dto.statusAction === 'DEACTIVATE') {
      throw new BadRequestException('You cannot deactivate your own account');
    }
    if (id === actor.id && dto.role && dto.role !== user.role) {
      throw new BadRequestException('You cannot change your own role');
    }
    if (user.role === 'ADMIN' && dto.statusAction === 'DEACTIVATE') {
      const activeAdmins = await this.prisma.user.count({ where: { role: 'ADMIN', isActive: true } });
      if (activeAdmins <= 1) {
        throw new BadRequestException('At least one active administrator must remain');
      }
    }

    if (dto.memberReference && dto.memberReference !== user.memberReference) {
      const refTaken = await this.prisma.user.findUnique({
        where: { memberReference: dto.memberReference },
      });
      if (refTaken) throw new ConflictException('This member reference is already in use');
    }

    const shouldInvalidateSessions =
      dto.statusAction === 'DEACTIVATE' ||
      (dto.role !== undefined && dto.role !== user.role);

    const nextAccountStatus =
      dto.statusAction === 'ACTIVATE'
        ? 'ACTIVE'
        : dto.statusAction === 'DEACTIVATE'
          ? 'DEACTIVATED'
          : undefined;

    const approvingPending =
      user.accountStatus === 'PENDING_APPROVAL' && dto.statusAction === 'ACTIVATE';

    const updated = await this.prisma.$transaction(async (tx) => {
      const saved = await tx.user.update({
        where: { id },
        data: {
          ...(dto.firstName !== undefined ? { firstName: dto.firstName } : {}),
          ...(dto.lastName !== undefined ? { lastName: dto.lastName } : {}),
          ...(dto.role !== undefined ? { role: dto.role as never } : {}),
          ...(dto.category !== undefined ? { category: dto.category as never } : {}),
          ...(dto.memberReference !== undefined ? { memberReference: dto.memberReference } : {}),
          ...(dto.statusAction !== undefined ? { isActive: dto.statusAction === 'ACTIVATE' } : {}),
          ...(nextAccountStatus !== undefined ? { accountStatus: nextAccountStatus as never } : {}),
          ...(shouldInvalidateSessions ? { sessionVersion: { increment: 1 } } : {}),
        },
      });
      if (approvingPending) {
        await this.ensureClaimedAllowlistEntry(tx, saved, actor.id);
      }
      return saved;
    });

    if (approvingPending) {
      await this.notifyAccountApproved(updated);
    }

    for (const [field, value] of Object.entries(dto)) {
      if (field === 'role' && value !== user.role) {
        await this.audit.write({
          actorId: actor.id,
          action: 'ROLE_CHANGED',
          entityType: 'User',
          entityId: id,
          metadata: { from: user.role, to: value },
        });
      }
      if (field === 'statusAction') {
        await this.audit.write({
          actorId: actor.id,
          action: 'USER_STATUS_CHANGED',
          entityType: 'User',
          entityId: id,
          metadata: {
            isActive: dto.statusAction === 'ACTIVATE',
            accountStatus: nextAccountStatus,
            approvedPending: approvingPending || undefined,
          },
        });
      }
    }
    await this.audit.write({
      actorId: actor.id,
      action: 'USER_UPDATED',
      entityType: 'User',
      entityId: id,
      metadata: { fields: Object.keys(dto) },
    });

    return toPublicUser(updated);
  }

  private async ensureClaimedAllowlistEntry(
    tx: Pick<PrismaService, 'allowedEmail'>,
    user: { id: string; email: string; role: string; category: string; memberReference: string | null },
    actorId: string,
  ) {
    const existing = await tx.allowedEmail.findUnique({ where: { email: user.email } });
    if (existing) {
      await tx.allowedEmail.update({
        where: { id: existing.id },
        data: {
          role: user.role as never,
          category: user.category as never,
          claimedAt: existing.claimedAt ?? new Date(),
          claimedByUserId: existing.claimedByUserId ?? user.id,
        },
      });
    } else {
      await tx.allowedEmail.create({
        data: {
          email: user.email,
          role: user.role as never,
          category: user.category as never,
          memberReference: user.memberReference,
          addedById: actorId,
          claimedAt: new Date(),
          claimedByUserId: user.id,
        },
      });
    }
  }

  private async notifyAccountApproved(user: {
    id: string;
    email: string;
    firstName: string;
  }) {
    await this.notifications.create({
      userId: user.id,
      type: 'SYSTEM',
      title: 'Account approved',
      message: 'Your MediPass account has been approved by an administrator. You can now submit clinic access requests.',
      link: '/dashboard',
    });
    const origin = getPublicAppUrl();
    await this.mail.sendSafe({
      to: user.email,
      subject: 'Your MediPass account is approved',
      text:
        `Hello ${user.firstName},\n\n` +
        `An administrator approved your MediPass account. You can now sign in at:\n` +
        `${origin}/sign-in`,
    });
  }

  async rejectPendingUser(id: string, actor: AuthUser) {
    const user = await this.prisma.user.findUnique({ where: { id } });
    if (!user) throw new NotFoundException('User not found');
    if (user.accountStatus !== 'PENDING_APPROVAL') {
      throw new BadRequestException('Only pending registrations can be rejected');
    }
    await this.prisma.user.delete({ where: { id } });
    await this.audit.write({
      actorId: actor.id,
      action: 'USER_STATUS_CHANGED',
      entityType: 'User',
      entityId: id,
      metadata: { action: 'REJECTED_REGISTRATION', email: user.email },
    });
    return { success: true };
  }

  // ------------------------------------------------------- allowlist (admin)

  async listAllowlist(page: number, limit: number, search?: string, status?: string) {
    const where = {
      ...(search ? { email: containsFilter(search.trim().toLowerCase()) } : {}),
      ...(status === 'pending'
        ? { claimedAt: null }
        : status === 'claimed'
          ? { claimedAt: { not: null } }
          : {}),
    };
    const [items, total] = await this.prisma.$transaction([
      this.prisma.allowedEmail.findMany({
        where,
        orderBy: [{ claimedAt: 'asc' }, { createdAt: 'desc' }],
        skip: (page - 1) * limit,
        take: limit,
        include: {
          addedBy: { select: { firstName: true, lastName: true } },
          claimedByUser: { select: { id: true, firstName: true, lastName: true } },
        },
      }),
      this.prisma.allowedEmail.count({ where }),
    ]);
    return {
      items: items.map((item) => ({
        id: item.id,
        email: item.email,
        role: item.role,
        category: item.category,
        memberReference: item.memberReference,
        claimedAt: item.claimedAt,
        createdAt: item.createdAt,
        addedBy: item.addedBy ? `${item.addedBy.firstName} ${item.addedBy.lastName}` : null,
        claimedByUser: item.claimedByUser
          ? { id: item.claimedByUser.id, name: `${item.claimedByUser.firstName} ${item.claimedByUser.lastName}` }
          : null,
      })),
      total,
      page,
      limit,
      pages: Math.max(1, Math.ceil(total / limit)),
    };
  }

  async addAllowedEmails(
    dto: { emails: string[]; role?: string; category?: string; memberReference?: string },
    actor: AuthUser,
  ) {
    const uniqueEmails = Array.from(
      new Set(dto.emails.map((e) => e.trim().toLowerCase()).filter(Boolean)),
    );
    const role = (dto.role ?? 'REQUESTER') as never;
    const category = (dto.category ?? 'OTHER') as never;
    const memberRef =
      uniqueEmails.length === 1 && dto.memberReference?.trim()
        ? dto.memberReference.trim()
        : undefined;

    const added: string[] = [];
    const approvedPending: string[] = [];
    const skipped: { email: string; reason: string }[] = [];

    for (const email of uniqueEmails) {
      const existingAllow = await this.prisma.allowedEmail.findUnique({ where: { email } });
      if (existingAllow) {
        skipped.push({ email, reason: 'Already on authorized list' });
        continue;
      }

      const existingUser = await this.prisma.user.findUnique({ where: { email } });
      if (existingUser && existingUser.accountStatus !== 'PENDING_APPROVAL') {
        skipped.push({ email, reason: 'Account already exists' });
        continue;
      }

      if (existingUser && existingUser.accountStatus === 'PENDING_APPROVAL') {
        const activated = await this.prisma.$transaction(async (tx) => {
          const updatedUser = await tx.user.update({
            where: { id: existingUser.id },
            data: {
              role,
              ...(dto.category ? { category } : {}),
              ...(memberRef ? { memberReference: memberRef } : {}),
              isActive: true,
              accountStatus: 'ACTIVE',
            },
          });
          await tx.allowedEmail.create({
            data: {
              email,
              role,
              category: (dto.category ?? existingUser.category) as never,
              memberReference: memberRef ?? existingUser.memberReference,
              addedById: actor.id,
              claimedAt: new Date(),
              claimedByUserId: updatedUser.id,
            },
          });
          return updatedUser;
        });
        await this.notifyAccountApproved(activated);
        await this.audit.write({
          actorId: actor.id,
          action: 'USER_STATUS_CHANGED',
          entityType: 'User',
          entityId: activated.id,
          metadata: { action: 'APPROVED_VIA_ALLOWLIST', email, role },
        });
        approvedPending.push(email);
        continue;
      }

      await this.prisma.allowedEmail.create({
        data: {
          email,
          role,
          category,
          memberReference: memberRef,
          addedById: actor.id,
        },
      });
      await this.audit.write({
        actorId: actor.id,
        action: 'USER_UPDATED',
        entityType: 'AllowedEmail',
        entityId: email,
        metadata: { action: 'ALLOWLIST_ADDED', role, category },
      });
      added.push(email);
    }

    return { added, approvedPending, skipped };
  }

  async removeAllowedEmail(id: string, actor: AuthUser) {
    const entry = await this.prisma.allowedEmail.findUnique({ where: { id } });
    if (!entry) throw new NotFoundException('Authorized email entry not found');
    if (entry.claimedAt) {
      throw new BadRequestException(
        'This email has already registered. Manage or deactivate the user account instead.',
      );
    }
    await this.prisma.allowedEmail.delete({ where: { id } });
    await this.audit.write({
      actorId: actor.id,
      action: 'USER_UPDATED',
      entityType: 'AllowedEmail',
      entityId: entry.email,
      metadata: { action: 'ALLOWLIST_REMOVED' },
    });
    return { success: true };
  }
}
