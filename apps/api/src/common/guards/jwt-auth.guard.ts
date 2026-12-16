import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import type { Request } from 'express';
import { IS_PUBLIC_KEY } from '../../auth/public.decorator';
import { PrismaService } from '../../prisma/prisma.service';

/**
 * Global authentication guard.
 *
 * - Accepts a bearer token (API clients, Swagger) or the HttpOnly session
 *   cookie set at login (browser clients).
 * - Verifies the user is still active and matches the current sessionVersion
 *   so logouts, deactivations, role changes, and password resets take effect
 *   immediately.
 * - For cookie-authenticated state-changing requests, a CSRF double-submit
 *   header is required.
 */
@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly jwt: JwtService,
    private readonly reflector: Reflector,
    private readonly prisma: PrismaService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;

    const request = context.switchToHttp().getRequest<Request>();

    let token: string | undefined;
    const header = request.headers.authorization;
    if (header?.startsWith('Bearer ')) {
      token = header.slice(7);
    } else if (request.cookies?.['medipass_at']) {
      token = request.cookies['medipass_at'] as string;
    }

    if (!token) throw new UnauthorizedException('Authentication required');

    try {
      const payload = await this.jwt.verifyAsync<{
        sub: string;
        type: string;
        sv?: number;
      }>(token, {
        secret: process.env.JWT_ACCESS_SECRET,
      });
      if (payload.type !== 'access') throw new Error('wrong token type');
      const user = await this.prisma.user.findUnique({
        where: { id: payload.sub },
        select: {
          id: true,
          email: true,
          role: true,
          firstName: true,
          lastName: true,
          isActive: true,
          sessionVersion: true,
          mustChangePassword: true,
        },
      });
      if (!user || !user.isActive || (payload.sv ?? 0) !== user.sessionVersion) {
        throw new Error('session revoked or account unavailable');
      }
      request.user = {
        id: user.id,
        email: user.email,
        role: user.role,
        firstName: user.firstName,
        lastName: user.lastName,
        mustChangePassword: user.mustChangePassword,
      };
    } catch {
      throw new UnauthorizedException('Invalid or expired session');
    }

    // CSRF: double-submit cookie check for cookie-authenticated mutations.
    if (request.cookies?.['medipass_at'] && !header?.startsWith('Bearer ')) {
      const method = request.method.toUpperCase();
      const mutating = ['POST', 'PATCH', 'PUT', 'DELETE'].includes(method);
      const isLoginRefresh = request.path.endsWith('/auth/refresh');
      if (mutating && !isLoginRefresh) {
        const csrfCookie = request.cookies?.['medipass_csrf'];
        const csrfHeader = request.headers['x-csrf-token'];
        if (!csrfCookie || csrfCookie !== csrfHeader) {
          throw new UnauthorizedException('CSRF validation failed');
        }
      }
    }

    return true;
  }
}
