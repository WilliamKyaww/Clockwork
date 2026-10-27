import type { ApiErrorBody } from '@clockwork/shared';
import type { FastifyError, FastifyInstance } from 'fastify';
import { ZodError } from 'zod';
import { AppError } from '../lib/errors.ts';

/**
 * Maps every error to the `{ error: { code, message } }` shape. Unknown errors
 * never leak details. With `serveSpa`, unknown non-API GET routes return the
 * web app's index.html so client-side routes such as /chat/abc load.
 */
export function registerErrorHandling(
  app: FastifyInstance,
  options: { serveSpa: boolean } = { serveSpa: false },
): void {
  app.setErrorHandler((error: FastifyError | Error, request, reply) => {
    if (error instanceof AppError) {
      const body: ApiErrorBody = {
        error: {
          code: error.code,
          message: error.message,
          ...(error.details === undefined ? {} : { details: error.details }),
        },
      };
      return reply.status(error.status).send(body);
    }
    if (error instanceof ZodError) {
      const body: ApiErrorBody = {
        error: {
          code: 'validation_failed',
          message: error.issues[0]?.message ?? 'The request was not valid.',
          details: error.issues.map((issue) => ({
            path: issue.path.join('.'),
            message: issue.message,
          })),
        },
      };
      return reply.status(400).send(body);
    }
    const statusCode = (error as FastifyError).statusCode;
    if (statusCode !== undefined && statusCode >= 400 && statusCode < 500) {
      const body: ApiErrorBody = { error: { code: 'bad_request', message: error.message } };
      return reply.status(statusCode).send(body);
    }
    request.log.error({ err: error }, 'unhandled error');
    const body: ApiErrorBody = {
      error: {
        code: 'internal_error',
        message: 'Something went wrong on the server. The details are in the server log.',
      },
    };
    return reply.status(500).send(body);
  });

  app.setNotFoundHandler((request, reply) => {
    const pathname = request.url.split('?')[0] ?? '';
    // Only client-side routes (no file extension) fall back to the app shell;
    // a missing script or stylesheet must be a real 404, not HTML.
    const looksLikeFile = /\.[A-Za-z0-9]+$/.test(pathname);
    if (
      options.serveSpa &&
      request.method === 'GET' &&
      !pathname.startsWith('/api/') &&
      !looksLikeFile
    ) {
      return reply.type('text/html').sendFile('index.html');
    }
    const body: ApiErrorBody = {
      error: {
        code: 'not_found',
        message: `No route for ${request.method} ${request.url.split('?')[0]}.`,
      },
    };
    return reply.status(404).send(body);
  });
}
