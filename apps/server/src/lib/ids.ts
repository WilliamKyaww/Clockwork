import { randomBytes } from 'node:crypto';

/**
 * Generates a prefixed random identifier such as `msg_q3J8x0bLk2ZcA9fP`.
 * Prefixes make identifiers self-describing in logs and URLs.
 */
export function newId(prefix: string): string {
  return `${prefix}_${randomBytes(12).toString('base64url')}`;
}
