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
import { containsFilter } from '../common/utils/prisma-filters';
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
      ...(status === 'active' ? { isActive: true } : status === 'inactive' ? { isActive: false } : {}),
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
    const origin = process.env.PUBLIC_APP_URL ?? 'http://localhost:3000';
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
    const origin = process.env.PUBLIC_APP_URL ?? 'http://localhost:3000';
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

    const updated = await this.prisma.user.update({
      where: { id },
      data: {
        ...(dto.firstName !== undefined ? { firstName: dto.firstName } : {}),
        ...(dto.lastName !== undefined ? { lastName: dto.lastName } : {}),
        ...(dto.role !== undefined ? { role: dto.role as never } : {}),
        ...(dto.category !== undefined ? { category: dto.category as never } : {}),
        ...(dto.memberReference !== undefined ? { memberReference: dto.memberReference } : {}),
        ...(dto.statusAction !== undefined ? { isActive: dto.statusAction === 'ACTIVATE' } : {}),
        ...(shouldInvalidateSessions ? { sessionVersion: { increment: 1 } } : {}),
      },
    });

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
          metadata: { isActive: dto.statusAction === 'ACTIVATE' },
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
}
