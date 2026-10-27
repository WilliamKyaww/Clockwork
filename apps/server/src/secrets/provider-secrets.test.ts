import { describe, expect, it } from 'vitest';
import { maskSecret, ProviderSecrets, providerSecretEnvName } from './provider-secrets.ts';
import { MemorySecretStore } from './secret-store.ts';

describe('maskSecret', () => {
  it('keeps a short prefix and the last four characters only', () => {
    expect(maskSecret('freellmapi-abcdef123456a1b2')).toBe('freellmapi-…a1b2');
    expect(maskSecret('sk-proj-1234567890abcd')).toBe('sk-…abcd');
    expect(maskSecret('short')).toBe('••••');
  });

  it('never contains the middle of the secret', () => {
    const secret = 'freellmapi-SUPERSECRETMIDDLE-zz99';
    expect(maskSecret(secret)).not.toContain('SUPERSECRET');
  });
});

describe('ProviderSecrets', () => {
  it('stores, resolves and deletes keys', () => {
    const secrets = new ProviderSecrets(new MemorySecretStore(), {});
    expect(secrets.status('prv_1').configured).toBe(false);
    secrets.set('prv_1', '  freellmapi-key-123456  ');
    expect(secrets.resolve('prv_1')).toEqual({ value: 'freellmapi-key-123456', source: 'memory' });
    expect(secrets.status('prv_1')).toEqual({
      configured: true,
      hint: 'freellmapi-…3456',
      source: 'memory',
    });
    secrets.delete('prv_1');
    expect(secrets.resolve('prv_1')).toBeNull();
  });

  it('prefers the environment overlay', () => {
    const env = { [providerSecretEnvName('prv_abc')]: 'freellmapi-from-env-9999' };
    const secrets = new ProviderSecrets(new MemorySecretStore(), env);
    secrets.set('prv_abc', 'freellmapi-stored-0000');
    expect(secrets.resolve('prv_abc')).toEqual({
      value: 'freellmapi-from-env-9999',
      source: 'environment',
    });
  });

  it('derives a portable environment variable name', () => {
    expect(providerSecretEnvName('prv_a-B1')).toBe('CLOCKWORK_SECRET_PRV_A_B1');
  });
});
