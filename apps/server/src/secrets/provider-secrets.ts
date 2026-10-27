import type { ProviderSecretStatus } from '@clockwork/shared';
import type { SecretStore } from './secret-store.ts';

/** Environment variable that overrides the stored key for a provider. */
export function providerSecretEnvName(providerId: string): string {
  return `CLOCKWORK_SECRET_${providerId.toUpperCase().replace(/[^A-Z0-9]/g, '_')}`;
}

/** A masked hint such as `freellmapi-…a1b2`, safe to show in the UI. */
export function maskSecret(secret: string): string {
  const trimmed = secret.trim();
  if (trimmed.length <= 8) {
    return '••••';
  }
  const prefixMatch = /^([a-z]+[-_])/i.exec(trimmed);
  const prefix = prefixMatch?.[1] && prefixMatch[1].length <= 12 ? prefixMatch[1] : '';
  return `${prefix}…${trimmed.slice(-4)}`;
}

/**
 * Resolves provider API keys from the environment (read-only overlay) or the
 * secret store. Keys are fetched per call and never cached.
 */
export class ProviderSecrets {
  private readonly store: SecretStore;
  private readonly env: NodeJS.ProcessEnv;

  constructor(store: SecretStore, env: NodeJS.ProcessEnv = process.env) {
    this.store = store;
    this.env = env;
  }

  private account(providerId: string): string {
    return `provider:${providerId}`;
  }

  resolve(
    providerId: string,
  ): { value: string; source: 'environment' | 'keyring' | 'memory' } | null {
    const fromEnv = this.env[providerSecretEnvName(providerId)]?.trim();
    if (fromEnv) {
      return { value: fromEnv, source: 'environment' };
    }
    const stored = this.store.get(this.account(providerId));
    return stored ? { value: stored, source: this.store.kind } : null;
  }

  status(providerId: string): ProviderSecretStatus {
    try {
      const resolved = this.resolve(providerId);
      return resolved
        ? { configured: true, hint: maskSecret(resolved.value), source: resolved.source }
        : { configured: false, hint: null, source: null };
    } catch {
      return { configured: false, hint: null, source: null };
    }
  }

  set(providerId: string, value: string): void {
    this.store.set(this.account(providerId), value.trim());
  }

  delete(providerId: string): void {
    this.store.delete(this.account(providerId));
  }
}
