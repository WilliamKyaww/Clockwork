import { redactSecrets } from '../observability/redact.ts';

export type ProviderErrorCode =
  | 'auth'
  | 'not_found'
  | 'bad_request'
  | 'capability'
  | 'rate_limited'
  | 'quota_exceeded'
  | 'upstream'
  | 'network'
  | 'timeout'
  | 'stream_interrupted'
  | 'cancelled'
  | 'protocol'
  /** The model declined to continue (Anthropic's `refusal` stop reason). */
  | 'refused'
  /** The reply hit its length limit part-way through, so its actions could not be trusted. */
  | 'truncated'
  | 'unknown';

const RETRYABLE: ReadonlySet<ProviderErrorCode> = new Set([
  'rate_limited',
  'upstream',
  'network',
  'timeout',
]);

/** The longest `Retry-After` Clockwork will wait for before giving up. */
export const MAX_RETRY_AFTER_MS = 30_000;

export interface ProviderErrorOptions {
  status?: number;
  retryAfterMs?: number;
  requestId?: string | null;
  providerMessage?: string;
  cause?: unknown;
}

/** A provider failure with a user-facing message and a retry classification. */
export class ProviderError extends Error {
  readonly code: ProviderErrorCode;
  readonly status: number | null;
  readonly retryAfterMs: number | null;
  readonly requestId: string | null;
  /** The provider's own message, redacted and truncated, for diagnostics. */
  readonly providerMessage: string | null;

  constructor(code: ProviderErrorCode, message: string, options: ProviderErrorOptions = {}) {
    super(message, options.cause === undefined ? undefined : { cause: options.cause });
    this.name = 'ProviderError';
    this.code = code;
    this.status = options.status ?? null;
    this.retryAfterMs = options.retryAfterMs ?? null;
    this.requestId = options.requestId ?? null;
    this.providerMessage = options.providerMessage
      ? redactSecrets(options.providerMessage).slice(0, 500)
      : null;
  }

  get retryable(): boolean {
    if (!RETRYABLE.has(this.code)) {
      return false;
    }
    return this.retryAfterMs === null || this.retryAfterMs <= MAX_RETRY_AFTER_MS;
  }
}

export function parseRetryAfter(value: string | null): number | null {
  if (!value) {
    return null;
  }
  const seconds = Number(value);
  if (Number.isFinite(seconds) && seconds >= 0) {
    return Math.round(seconds * 1000);
  }
  const date = Date.parse(value);
  return Number.isNaN(date) ? null : Math.max(0, date - Date.now());
}

interface ErrorBody {
  error?: { message?: unknown; type?: unknown; code?: unknown } | string;
  message?: unknown;
  execution_id?: unknown;
}

function describeHost(baseUrl: string): string {
  try {
    return new URL(baseUrl).host;
  } catch {
    return baseUrl;
  }
}

/** Builds a `ProviderError` from a non-2xx HTTP response. */
export async function providerErrorFromResponse(
  response: Response,
  context: { providerName: string; model?: string },
): Promise<ProviderError> {
  let body: ErrorBody | null = null;
  let rawText = '';
  try {
    rawText = await response.text();
    body = JSON.parse(rawText) as ErrorBody;
  } catch {
    body = null;
  }
  const errorObject = typeof body?.error === 'object' ? body.error : undefined;
  const providerMessage =
    (typeof errorObject?.message === 'string' && errorObject.message) ||
    (typeof body?.error === 'string' && body.error) ||
    (typeof body?.message === 'string' && body.message) ||
    rawText.slice(0, 300);
  const code = typeof errorObject?.code === 'string' ? errorObject.code : '';
  const requestId =
    response.headers.get('x-request-id') ??
    (typeof body?.execution_id === 'string' ? body.execution_id : null);
  const retryAfterMs = parseRetryAfter(response.headers.get('retry-after'));
  const options = {
    status: response.status,
    requestId,
    providerMessage,
    ...(retryAfterMs === null ? {} : { retryAfterMs }),
  };
  const name = context.providerName;

  switch (response.status) {
    case 401:
    case 403:
      return new ProviderError(
        'auth',
        `${name} rejected the API key. Check the key in Settings → Providers.`,
        options,
      );
    case 404:
      return new ProviderError(
        'not_found',
        context.model
          ? `${name} does not have a model called “${context.model}”. Refresh the model list and choose another.`
          : `${name} could not find the requested resource. Check the base URL.`,
        options,
      );
    case 413:
      return new ProviderError(
        'bad_request',
        `The request is too large for ${name}. Shorten the conversation or message.`,
        options,
      );
    case 422:
      if (code === 'no_tools_model') {
        return new ProviderError(
          'capability',
          `None of the models enabled in ${name} can use tools.`,
          options,
        );
      }
      if (code === 'no_vision_model') {
        return new ProviderError(
          'capability',
          `None of the models enabled in ${name} can read images.`,
          options,
        );
      }
      return new ProviderError(
        'bad_request',
        `${name} could not process the request: ${providerMessage}`,
        options,
      );
    case 429:
      if (
        code === 'quota_exceeded' ||
        code === 'insufficient_quota' ||
        (retryAfterMs !== null && retryAfterMs > MAX_RETRY_AFTER_MS)
      ) {
        return new ProviderError(
          'quota_exceeded',
          `${name} has run out of quota for now. Try again later or choose another model.`,
          options,
        );
      }
      return new ProviderError(
        'rate_limited',
        `${name} is rate-limiting requests. Try again shortly.`,
        options,
      );
    case 500:
    case 502:
    case 503:
    case 504:
      return new ProviderError(
        'upstream',
        `${name} could not get a response from an upstream model (HTTP ${response.status}).`,
        options,
      );
    default:
      if (response.status >= 400 && response.status < 500) {
        return new ProviderError(
          'bad_request',
          `${name} rejected the request: ${providerMessage}`,
          options,
        );
      }
      return new ProviderError(
        'unknown',
        `${name} returned an unexpected status (HTTP ${response.status}).`,
        options,
      );
  }
}

/** Builds a `ProviderError` from an exception thrown by `fetch` or a stream read. */
export function providerErrorFromException(
  error: unknown,
  context: {
    providerName: string;
    baseUrl: string;
    timedOut: boolean;
    cancelled: boolean;
    hint?: string;
  },
): ProviderError {
  if (error instanceof ProviderError) {
    return error;
  }
  if (context.cancelled) {
    return new ProviderError('cancelled', 'Stopped.', { cause: error });
  }
  if (context.timedOut) {
    return new ProviderError(
      'timeout',
      `${context.providerName} stopped responding. The request timed out.`,
      { cause: error },
    );
  }
  const cause = (error as { cause?: { code?: string } } | null)?.cause;
  const systemCode = cause?.code ?? (error as { code?: string } | null)?.code;
  const where = describeHost(context.baseUrl);
  const reason =
    systemCode === 'ECONNREFUSED'
      ? 'the connection was refused'
      : systemCode === 'ENOTFOUND' || systemCode === 'EAI_AGAIN'
        ? 'the host name could not be resolved'
        : systemCode === 'ECONNRESET'
          ? 'the connection was reset'
          : 'the network request failed';
  const hint = context.hint ? ` ${context.hint}` : '';
  return new ProviderError(
    'network',
    `Could not reach ${context.providerName} at ${where}: ${reason}.${hint}`,
    {
      cause: error,
      ...(systemCode ? { providerMessage: systemCode } : {}),
    },
  );
}
