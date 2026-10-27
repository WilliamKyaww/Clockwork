import { type DestinationStream, type Logger, pino } from 'pino';
import { LOG_REDACT_PATHS } from './redact.ts';

export type { Logger };

/**
 * Creates the application logger. Diagnostic logs never include message
 * content, prompts or secrets; credential-bearing fields are redacted.
 */
export function createLogger(level: string, destination?: DestinationStream): Logger {
  return pino(
    {
      level,
      redact: { paths: LOG_REDACT_PATHS, censor: '[redacted]' },
      serializers: {
        req: (req: { method?: string; url?: string; id?: string }) => ({
          method: req.method,
          // Strip query strings: they are not needed for diagnostics.
          url: req.url?.split('?')[0],
          id: req.id,
        }),
      },
    },
    destination,
  );
}
