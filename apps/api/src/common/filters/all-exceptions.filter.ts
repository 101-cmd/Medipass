import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import type { Request, Response } from 'express';

/**
 * Consistent error envelope: { statusCode, message, error, requestId }.
 * In production, stack traces and internal details are never leaked.
 */
@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger('Exceptions');

  catch(exception: unknown, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<Request>();

    const requestId = (request.headers['x-request-id'] as string) ?? 'n/a';

    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      const body = exception.getResponse();
      const message =
        typeof body === 'string'
          ? body
          : ((body as Record<string, unknown>).message ??
             (body as Record<string, unknown>).error ??
             exception.message);
      const errorName =
        typeof body === 'object' && body !== null && 'error' in body
          ? (body as Record<string, unknown>).error
          : exception.name;
      response.status(status).json({
        statusCode: status,
        message,
        error: errorName,
        requestId,
      });
      return;
    }

    // Unexpected error: log with correlation id, respond generically.
    this.logger.error(
      `Unhandled error [${requestId}] ${request.method} ${request.url}`,
      exception instanceof Error ? exception.stack : String(exception),
    );
    response.status(HttpStatus.INTERNAL_SERVER_ERROR).json({
      statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
      message: 'An unexpected error occurred. Please try again later.',
      error: 'Internal Server Error',
      requestId,
    });
  }
}
