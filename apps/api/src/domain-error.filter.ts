import { ArgumentsHost, Catch, HttpException, HttpStatus } from '@nestjs/common';
import { BaseExceptionFilter } from '@nestjs/core';
import { isDomainError, type DomainError, type DomainErrorKind } from '@osutourney/domain-kit';
import { createLogger } from '@osutourney/observability';

const STATUS_BY_KIND: Record<DomainErrorKind, HttpStatus> = {
  not_found: HttpStatus.NOT_FOUND,
  forbidden: HttpStatus.FORBIDDEN,
  invalid: HttpStatus.BAD_REQUEST,
  conflict: HttpStatus.CONFLICT,
  unauthorized: HttpStatus.UNAUTHORIZED,
  upstream: HttpStatus.BAD_GATEWAY,
};

const NAME_BY_STATUS: Record<number, string> = {
  [HttpStatus.NOT_FOUND]: 'Not Found',
  [HttpStatus.FORBIDDEN]: 'Forbidden',
  [HttpStatus.BAD_REQUEST]: 'Bad Request',
  [HttpStatus.CONFLICT]: 'Conflict',
  [HttpStatus.UNAUTHORIZED]: 'Unauthorized',
  [HttpStatus.BAD_GATEWAY]: 'Bad Gateway',
};

/** Same JSON shape as Nest's HttpException so existing clients keep parsing errors. */
export function domainErrorResponse(error: DomainError) {
  const statusCode = STATUS_BY_KIND[error.domainKind];
  return {
    statusCode,
    body: { statusCode, message: error.message, error: NAME_BY_STATUS[statusCode], ...(error.code ? { code: error.code } : {}) },
  };
}

type ValidationIssue = { path: PropertyKey[]; message: string };

/** By shape, not `instanceof`: workspace packages can load another copy (or version) of zod. */
function validationIssues(error: unknown): ValidationIssue[] | null {
  if (!error || typeof error !== 'object') return null;
  const { name, issues } = error as { name?: unknown; issues?: unknown };
  return (name === 'ZodError' || name === '$ZodError') && Array.isArray(issues) ? issues as ValidationIssue[] : null;
}

/** Input that fails its schema: 400 naming the fields, or null when `error` is something else. */
export function validationErrorResponse(error: unknown) {
  const issues = validationIssues(error);
  if (!issues) return null;
  const message = issues
    .map((issue) => [issue.path.map(String).join('.'), issue.message].filter(Boolean).join(': '))
    .join('; ');
  const statusCode = HttpStatus.BAD_REQUEST;
  return { statusCode, body: { statusCode, message: message || 'Invalid input', error: 'Bad Request', code: 'INVALID_INPUT' } };
}

const logger = createLogger('api');

/**
 * Global: a `DomainError` becomes its 4xx and input that fails its schema a 400; every other
 * exception keeps Nest's default handling. Nest's own logger is off, so unexpected errors
 * (500) are logged here.
 */
@Catch()
export class DomainErrorFilter extends BaseExceptionFilter {
  override catch(error: unknown, host: ArgumentsHost) {
    const http = host.switchToHttp();
    const request = http.getRequest<{ method?: string; path?: string }>();
    const known = isDomainError(error) ? domainErrorResponse(error) : validationErrorResponse(error);
    if (!known) {
      if (!(error instanceof HttpException)) {
        logger.error('http.unhandled', {
          method: request.method,
          path: request.path,
          error: error instanceof Error ? error.message : String(error),
          stack: error instanceof Error ? error.stack : undefined,
        });
      }
      return super.catch(error, host);
    }
    // The schema may also have been applied to data of ours: keep a trace of it.
    if (!isDomainError(error)) {
      logger.warn('http.invalid_input', { method: request.method, path: request.path, detail: known.body.message });
    }
    http.getResponse().status(known.statusCode).json(known.body);
  }
}
