import { Entry } from '@napi-rs/keyring';

/**
 * Stores secrets such as provider API keys. Implementations must never log
 * secret values. Accounts are opaque strings such as `provider:prv_123`.
 */
export interface SecretStore {
  readonly kind: 'keyring' | 'memory';
  /** Whether the store can be used on this machine, with a reason if not. */
  check(): { available: boolean; message: string | null };
  get(account: string): string | null;
  set(account: string, value: string): void;
  delete(account: string): void;
}

const KEYRING_SERVICE = 'Clockwork';

/** OS credential store: Windows Credential Manager, macOS Keychain or Secret Service. */
export class KeyringSecretStore implements SecretStore {
  readonly kind = 'keyring' as const;
  private readonly service: string;

  constructor(service: string = KEYRING_SERVICE) {
    this.service = service;
  }

  check(): { available: boolean; message: string | null } {
    try {
      new Entry(this.service, 'availability-check').getPassword();
      return { available: true, message: null };
    } catch (error) {
      return {
        available: false,
        message: `The operating system credential store is unavailable: ${(error as Error).message}`,
      };
    }
  }

  get(account: string): string | null {
    return new Entry(this.service, account).getPassword() ?? null;
  }

  set(account: string, value: string): void {
    new Entry(this.service, account).setPassword(value);
  }

  delete(account: string): void {
    try {
      new Entry(this.service, account).deletePassword();
    } catch {
      // Deleting a missing credential is not an error.
    }
  }
}

/** In-memory store for tests and `CLOCKWORK_SECRET_STORE=memory`. Not persisted. */
export class MemorySecretStore implements SecretStore {
  readonly kind = 'memory' as const;
  private readonly values = new Map<string, string>();

  check(): { available: boolean; message: string | null } {
    return { available: true, message: 'Secrets are kept in memory and forgotten on restart.' };
  }

  get(account: string): string | null {
    return this.values.get(account) ?? null;
  }

  set(account: string, value: string): void {
    this.values.set(account, value);
  }

  delete(account: string): void {
    this.values.delete(account);
  }
}
