/**
 * Error codes returned by the Clockwork API. Every error response has the
 * shape `{ error: { code, message, details? } }`.
 */
export const API_ERROR_CODES = [
  'bad_request',
  'validation_failed',
  'not_found',
  'conflict',
  'forbidden',
  'provider_not_configured',
  'provider_error',
  'secret_store_unavailable',
  'internal_error',
] as const;

export type ApiErrorCode = (typeof API_ERROR_CODES)[number];

export interface ApiErrorBody {
  error: {
    code: ApiErrorCode;
    message: string;
    details?: unknown;
  };
}
