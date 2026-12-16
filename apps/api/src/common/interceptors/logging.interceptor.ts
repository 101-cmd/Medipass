import {
  CallHandler,
  ExecutionContext,
  Injectable,
  Logger,
  NestInterceptor,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { Observable } from 'rxjs';
import { tap } from 'rxjs/operators';
import type { Request, Response } from 'express';

/**
 * Request correlation IDs + secret-free structured request logging.
 */
@Injectable()
export class LoggingInterceptor implements NestInterceptor {
  private readonly logger = new Logger('HTTP');

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const request = context.switchToHttp().getRequest<Request>();
    const response = context.switchToHttp().getResponse<Response>();
    const requestId = (request.headers['x-request-id'] as string) ?? randomUUID();

    const start = Date.now();
    // Never log URLs that may contain tokens (verification, reset).
    const safePath = request.path.replace(
      /(verify|reset|activate)[^?]*$/,
      '$1:[redacted]',
    );

    response.setHeader('X-Request-Id', requestId);

    return next.handle().pipe(
      tap({
        next: () => {
          if (request.path.startsWith('/api/v1/health')) return;
          this.logger.log(
            `${request.method} ${safePath} ${response.statusCode} ${Date.now() - start}ms rid=${requestId}`,
          );
        },
        error: (err) => {
          this.logger.warn(
            `${request.method} ${safePath} rid=${requestId} failed: ${err?.message ?? 'unknown'}`,
          );
        },
      }),
    );
  }
}
