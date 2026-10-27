import type { ApiErrorBody } from '@clockwork/shared';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';

export interface SecurityOptions {
  allowedHosts: readonly string[];
  allowedOrigins: readonly string[];
}

/**
 * Methods that carry a body and must be JSON. POST is the one that matters:
 * browsers send cross-origin POSTs with form or text bodies without a CORS
 * preflight. PUT, PATCH and DELETE always need a preflight, which is never
 * granted, so bodiless DELETEs are allowed without a content type.
 */
const JSON_BODY_METHODS = new Set(['POST', 'PUT', 'PATCH']);

/**
 * Content Security Policy for the served app. Remote images are blocked so
 * model output cannot exfiltrate data through image URLs.
 */
export const CONTENT_SECURITY_POLICY = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data:",
  "font-src 'self'",
  "connect-src 'self'",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join('; ');

function reject(reply: FastifyReply, status: number, message: string): FastifyReply {
  const body: ApiErrorBody = { error: { code: 'forbidden', message } };
  return reply.status(status).send(body);
}

/**
 * Defends the local API against browser-borne attacks (see DECISIONS.md D-010
 * and the threat model, T13):
 * - `Host` must be one of ours, defeating DNS rebinding.
 * - Cross-site requests (by `Origin` or `Sec-Fetch-Site`) are refused.
 * - Mutations must be JSON, which forces a CORS preflight that is never granted.
 */
export function registerSecurityGuard(app: FastifyInstance, options: SecurityOptions): void {
  const hosts = new Set(options.allowedHosts.map((host) => host.toLowerCase()));
  const origins = new Set(options.allowedOrigins.map((origin) => origin.toLowerCase()));

  app.addHook('onRequest', async (request: FastifyRequest, reply: FastifyReply) => {
    const host = request.headers.host?.toLowerCase();
    if (!host || !hosts.has(host)) {
      return reject(
        reply,
        403,
        'This request was refused because its Host header is not recognised.',
      );
    }
    const origin = request.headers.origin?.toLowerCase();
    if (origin !== undefined && !origins.has(origin)) {
      return reject(reply, 403, 'Cross-origin requests are not allowed.');
    }
    if (request.headers['sec-fetch-site'] === 'cross-site') {
      return reject(reply, 403, 'Cross-site requests are not allowed.');
    }
    if (JSON_BODY_METHODS.has(request.method) && request.url.startsWith('/api/')) {
      const contentType = request.headers['content-type'] ?? '';
      if (!contentType.toLowerCase().startsWith('application/json')) {
        return reply.status(415).send({
          error: {
            code: 'bad_request',
            message: 'Requests that change data must be sent as application/json.',
          },
        } satisfies ApiErrorBody);
      }
    }
    return undefined;
  });

  app.addHook('onSend', async (_request, reply, payload) => {
    reply.header('x-content-type-options', 'nosniff');
    reply.header('referrer-policy', 'no-referrer');
    reply.header('x-frame-options', 'DENY');
    reply.header('cross-origin-opener-policy', 'same-origin');
    reply.header('cross-origin-resource-policy', 'same-origin');
    reply.header('content-security-policy', CONTENT_SECURITY_POLICY);
    return payload;
  });
}
