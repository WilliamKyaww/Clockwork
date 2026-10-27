import type { ApiErrorCode } from '@clockwork/shared';

const STATUS_BY_CODE: Record<ApiErrorCode, number> = {
  bad_request: 400,
  validation_failed: 400,
  not_found: 404,
  conflict: 409,
  forbidden: 403,
  provider_not_configured: 409,
  provider_error: 502,
  secret_store_unavailable: 503,
  internal_error: 500,
};

/**
 * An error that is safe to show to the user. The message must be written for
 * people, in British English, and must never contain secrets.
 */
export class AppError extends Error {
  readonly code: ApiErrorCode;
  readonly status: number;
  readonly details: unknown;

  constructor(code: ApiErrorCode, message: string, details?: unknown) {
    super(message);
    this.name = 'AppError';
    this.code = code;
    this.status = STATUS_BY_CODE[code];
    this.details = details;
  }
}

export function notFound(what: string): AppError {
  return new AppError('not_found', `${what} was not found.`);
}
