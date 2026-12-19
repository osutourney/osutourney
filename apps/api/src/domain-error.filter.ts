import { ArgumentsHost, Catch, HttpStatus } from '@nestjs/common';
import { BaseExceptionFilter } from '@nestjs/core';
import { isDomainError, type DomainError, type DomainErrorKind } from '@osutourney/domain-kit';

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

/** Global: a `DomainError` becomes its 4xx; every other exception keeps Nest's default handling. */
@Catch()
export class DomainErrorFilter extends BaseExceptionFilter {
  override catch(error: unknown, host: ArgumentsHost) {
    if (!isDomainError(error)) return super.catch(error, host);
    const { statusCode, body } = domainErrorResponse(error);
    host.switchToHttp().getResponse().status(statusCode).json(body);
  }
}
