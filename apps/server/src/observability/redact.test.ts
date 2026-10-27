import { Writable } from 'node:stream';
import { describe, expect, it } from 'vitest';
import { createLogger } from './logger.ts';
import { redactSecrets } from './redact.ts';

describe('redactSecrets', () => {
  it('removes bearer tokens and provider keys', () => {
    const text =
      'Request failed: Authorization: Bearer freellmapi-abc123def456 and key sk-ant-REALKEY1234567890 rejected';
    const result = redactSecrets(text);
    expect(result).not.toContain('abc123def456');
    expect(result).not.toContain('REALKEY1234567890');
    expect(result).toContain('[redacted]');
  });

  it('removes key=value style credentials', () => {
    expect(redactSecrets('api_key=hunter2hunter2&x=1')).toBe('api_key=[redacted]&x=1');
    expect(redactSecrets('{"password": "s3cr3t-value"}')).toBe('{"password": "[redacted]"}');
  });

  it('removes known secret values verbatim', () => {
    expect(redactSecrets('echo my-custom-secret-value', ['my-custom-secret-value'])).toBe(
      'echo [redacted]',
    );
  });

  it('leaves ordinary text alone', () => {
    expect(redactSecrets('The model returned 42 tokens.')).toBe('The model returned 42 tokens.');
  });
});

describe('createLogger', () => {
  it('redacts credential fields from log lines', async () => {
    const lines: string[] = [];
    const sink = new Writable({
      write(chunk, _encoding, callback) {
        lines.push(chunk.toString());
        callback();
      },
    });
    const logger = createLogger('info', sink);
    logger.info(
      { apiKey: 'freellmapi-should-not-appear', req: { headers: { authorization: 'Bearer x' } } },
      'saving',
    );
    logger.info({ provider: { apiKey: 'nested-should-not-appear' } }, 'nested');
    await new Promise((resolve) => setImmediate(resolve));
    const output = lines.join('\n');
    expect(output).not.toContain('should-not-appear');
    expect(output).toContain('[redacted]');
  });
});
