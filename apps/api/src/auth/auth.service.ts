import {
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as argon2 from 'argon2';
import type { Request, Response } from 'express';
import { PrismaService } from '../prisma/prisma.service';
import { LoginDto } from './dto/login.dto';
import { ResetPasswordDto } from './dto/reset-password.dto';
import { generateActivationToken, hashToken } from '../common/utils/tokens';
import { getPublicAppUrl } from '../common/utils/app-url';
import { AuditService } from '../audit/audit.service';
import { MailService } from '../mail/mail.service';

export const ACCESS_COOKIE = 'medipass_at';
export const REFRESH_COOKIE = 'medipass_rt';
export const CSRF_COOKIE = 'medipass_csrf';

const ACCESS_TTL = Number(process.env.ACCESS_TOKEN_TTL ?? 900);
const REFRESH_TTL = Number(process.env.REFRESH_TOKEN_TTL ?? 604800);

const cookieBase = {
  httpOnly: true,
  sameSite: 'lax' as const,
  secure: process.env.NODE_ENV === 'production',
  path: '/',
};

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    private readonly audit: AuditService,
    private readonly mail: MailService,
  ) {}

  // ---------------------------------------------------------------- sessions

  private async signAccessToken(user: {
    id: string;
    email: string;
    role: string;
    firstName: string;
    lastName: string;
    sessionVersion: number;
  }): Promise<string> {
    return this.jwt.signAsync(
      {
        email: user.email,
        role: user.role,
        firstName: user.firstName,
        lastName: user.lastName,
        sv: user.sessionVersion,
        type: 'access',
      },
      {
        secret: process.env.JWT_ACCESS_SECRET,
        expiresIn: ACCESS_TTL,
        subject: user.id,
      },
    );
  }

  private async signRefreshToken(userId: string, sessionVersion: number): Promise<string> {
    return this.jwt.signAsync(
      { type: 'refresh', sv: sessionVersion },
      {
        secret: process.env.JWT_REFRESH_SECRET,
        expiresIn: REFRESH_TTL,
        subject: userId,
      },
    );
  }

  async login(dto: LoginDto, request: Request, response: Response) {
    const user = await this.prisma.user.findUnique({ where: { email: dto.email.toLowerCase() } });
    // Constant-ish behaviour: always verify a hash to avoid user enumeration.
    const hash = user?.passwordHash ?? '$argon2id$v=19$m=65536,t=3,p=4$AAAAAAAAAAAAAAAAAAAAAA$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA';
    const valid = await argon2.verify(hash, dto.password).catch(() => false);

    if (!user || !valid) {
      await this.audit.write({
        actorId: null,
        action: 'LOGIN_FAILURE',
        entityType: 'Auth',
        entityId: dto.email.toLowerCase(),
        ipAddress: request.ip,
        metadata: { reason: 'invalid credentials' },
      });
      throw new UnauthorizedException('Invalid email or password');
    }
    if (!user.isActive) {
      await this.audit.write({
        actorId: user.id,
        action: 'LOGIN_FAILURE',
        entityType: 'Auth',
        entityId: user.id,
        ipAddress: request.ip,
        metadata: { reason: 'account deactivated' },
      });
      throw new UnauthorizedException('Account is deactivated. Contact your administrator.');
    }

    const accessToken = await this.signAccessToken(user);
    const refreshToken = await this.signRefreshToken(user.id, user.sessionVersion);
    const csrfToken = (await import('node:crypto')).randomBytes(24).toString('base64url');

    response.cookie(ACCESS_COOKIE, accessToken, { ...cookieBase, maxAge: ACCESS_TTL * 1000 });
    response.cookie(REFRESH_COOKIE, refreshToken, {
      ...cookieBase,
      path: '/api/v1/auth',
      maxAge: REFRESH_TTL * 1000,
    });
    // Readable by the browser on purpose (double-submit CSRF pattern).
    response.cookie(CSRF_COOKIE, csrfToken, {
      httpOnly: false,
      sameSite: 'lax',
      secure: process.env.NODE_ENV === 'production',
      path: '/',
      maxAge: REFRESH_TTL * 1000,
    });

    await this.prisma.user.update({
      where: { id: user.id },
      data: { lastLoginAt: new Date() },
    });
    await this.audit.write({
      actorId: user.id,
      action: 'LOGIN_SUCCESS',
      entityType: 'Auth',
      entityId: user.id,
      ipAddress: request.ip,
    });

    return {
      user: {
        id: user.id,
        email: user.email,
        firstName: user.firstName,
        lastName: user.lastName,
        role: user.role,
        category: user.category,
        memberReference: user.memberReference,
        mustChangePassword: user.mustChangePassword,
      },
      csrfToken,
    };
  }

  async refresh(request: Request, response: Response) {
    const token = request.cookies?.[REFRESH_COOKIE];
    if (!token) throw new UnauthorizedException('No refresh token');

    let payload: { sub: string; type: string; sv?: number };
    try {
      payload = await this.jwt.verifyAsync(token, { secret: process.env.JWT_REFRESH_SECRET });
      if (payload.type !== 'refresh') throw new Error('wrong type');
    } catch {
      throw new UnauthorizedException('Invalid or expired refresh token');
    }

    const user = await this.prisma.user.findUnique({ where: { id: payload.sub } });
    if (!user || !user.isActive || (payload.sv ?? 0) !== user.sessionVersion) {
      throw new UnauthorizedException('Account unavailable');
    }

    const accessToken = await this.signAccessToken(user);
    const refreshToken = await this.signRefreshToken(user.id, user.sessionVersion);

    response.cookie(ACCESS_COOKIE, accessToken, { ...cookieBase, maxAge: ACCESS_TTL * 1000 });
    response.cookie(REFRESH_COOKIE, refreshToken, {
      ...cookieBase,
      path: '/api/v1/auth',
      maxAge: REFRESH_TTL * 1000,
    });

    return {
      user: {
        id: user.id,
        email: user.email,
        firstName: user.firstName,
        lastName: user.lastName,
        role: user.role,
        category: user.category,
        memberReference: user.memberReference,
        mustChangePassword: user.mustChangePassword,
      },
    };
  }

  async logout(userId: string | undefined, request: Request, response: Response) {
    if (userId) {
      await this.prisma.user
        .update({
          where: { id: userId },
          data: { sessionVersion: { increment: 1 } },
        })
        .catch(() => undefined);
      await this.audit.write({
        actorId: userId,
        action: 'LOGOUT',
        entityType: 'Auth',
        entityId: userId,
        ipAddress: request.ip,
      });
    }
    response.clearCookie(ACCESS_COOKIE, cookieBase);
    response.clearCookie(REFRESH_COOKIE, { ...cookieBase, path: '/api/v1/auth' });
    response.clearCookie(CSRF_COOKIE, { ...cookieBase, httpOnly: false });
    return { success: true };
  }

  // ------------------------------------------------------- password lifecycle

  /** Creates a one-time activation token for an administrator-created user. */
  async createActivationToken(user: { id: string; email: string; firstName: string }) {
    const token = generateActivationToken();
    await this.prisma.$transaction([
      this.prisma.passwordReset.updateMany({
        where: { userId: user.id, purpose: 'ACCOUNT_ACTIVATION', usedAt: null },
        data: { usedAt: new Date() },
      }),
      this.prisma.passwordReset.create({
        data: {
          userId: user.id,
          tokenHash: hashToken(token),
          purpose: 'ACCOUNT_ACTIVATION',
          expiresAt: new Date(Date.now() + 72 * 3600 * 1000),
        },
      }),
    ]);
    return token;
  }

  async forgotPassword(email: string, request: Request) {
    const user = await this.prisma.user.findUnique({ where: { email: email.toLowerCase() } });
    // Always return success to avoid user enumeration.
    if (!user || !user.isActive || !user.passwordHash) {
      return { message: 'If the account exists, a reset link has been sent.' };
    }
    const token = generateActivationToken();
    await this.prisma.passwordReset.create({
      data: {
        userId: user.id,
        tokenHash: hashToken(token),
        purpose: 'PASSWORD_RESET',
        expiresAt: new Date(Date.now() + 60 * 60 * 1000),
      },
    });
    await this.audit.write({
      actorId: user.id,
      action: 'PASSWORD_RESET_REQUESTED',
      entityType: 'User',
      entityId: user.id,
      ipAddress: request.ip,
    });
    const origin = getPublicAppUrl();
    await this.mail.sendSafe({
      to: user.email,
      subject: 'Reset your MediPass password',
      text: `Hello ${user.firstName},\n\nUse this link to reset your password (valid for 1 hour):\n${origin}/reset-password?token=${token}\n\nIf you did not request this, you can ignore this email.`,
    });
    return { message: 'If the account exists, a reset link has been sent.' };
  }

  async resetPassword(dto: ResetPasswordDto, request: Request) {
    const record = await this.prisma.passwordReset.findUnique({
      where: { tokenHash: hashToken(dto.token) },
      include: { user: true },
    });
    const invalid = new UnauthorizedException('Invalid or expired token');
    if (!record || record.usedAt || record.expiresAt < new Date()) throw invalid;

    const hash = await argon2.hash(dto.password, { type: argon2.argon2id });
    await this.prisma.$transaction([
      this.prisma.user.update({
        where: { id: record.userId },
        data: {
          passwordHash: hash,
          mustChangePassword: false,
          sessionVersion: { increment: 1 },
        },
      }),
      this.prisma.passwordReset.update({
        where: { id: record.id },
        data: { usedAt: new Date() },
      }),
    ]);

    await this.audit.write({
      actorId: record.userId,
      action: record.purpose === 'ACCOUNT_ACTIVATION' ? 'ACCOUNT_ACTIVATED' : 'PASSWORD_RESET_COMPLETED',
      entityType: 'User',
      entityId: record.userId,
      ipAddress: request.ip,
    });

    return { message: 'Password set successfully. You can now sign in.' };
  }

  async changePassword(
    userId: string,
    dto: { currentPassword: string; newPassword: string },
    request: Request,
  ) {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user?.passwordHash) throw new NotFoundException('User not found');
    const ok = await argon2.verify(user.passwordHash, dto.currentPassword);
    if (!ok) throw new UnauthorizedException('Current password is incorrect');

    if (dto.newPassword === dto.currentPassword) {
      throw new ConflictException('The new password must differ from the current password');
    }
    if (
      dto.newPassword.length < 10 ||
      !/[A-Z]/.test(dto.newPassword) ||
      !/[a-z]/.test(dto.newPassword) ||
      !/[0-9]/.test(dto.newPassword) ||
      !/[^A-Za-z0-9]/.test(dto.newPassword)
    ) {
      throw new ConflictException(
        'New password must be at least 10 characters with upper case, lower case, digits and symbols',
      );
    }

    const hash = await argon2.hash(dto.newPassword, { type: argon2.argon2id });
    await this.prisma.user.update({
      where: { id: userId },
      data: {
        passwordHash: hash,
        mustChangePassword: false,
        sessionVersion: { increment: 1 },
      },
    });
    await this.audit.write({
      actorId: userId,
      action: 'PASSWORD_CHANGED',
      entityType: 'User',
      entityId: userId,
      ipAddress: request.ip,
    });
    return { success: true };
  }

  /** Validates an activation/reset token without consuming it. */
  async checkActivation(token: string) {
    const record = await this.prisma.passwordReset.findUnique({
      where: { tokenHash: hashToken(token) },
      include: { user: { select: { email: true, firstName: true } } },
    });
    if (!record || record.usedAt || record.expiresAt < new Date()) {
      return { valid: false };
    }
    return {
      valid: true,
      purpose: record.purpose,
      email: record.user.email,
      firstName: record.user.firstName,
    };
  }
}
