import { z } from 'zod';

/** Provider implementations Clockwork can talk to. */
export const PROVIDER_KINDS = ['freellmapi', 'openai-compatible', 'mock'] as const;
export type ProviderKind = (typeof PROVIDER_KINDS)[number];

export const PROVIDER_KIND_LABELS: Record<ProviderKind, string> = {
  freellmapi: 'FreeLLMAPI',
  'openai-compatible': 'OpenAI-compatible server',
  mock: 'Mock (development)',
};

/**
 * Whether a model supports a feature. `unknown` is a first-class answer and
 * must never be treated as `supported`.
 */
export type Capability = 'supported' | 'unsupported' | 'unknown';

export type ModelAvailability = 'ready' | 'needs_key' | 'exhausted' | 'unavailable' | 'unknown';

/** `router` models (FreeLLMAPI `auto`, `auto:*`, `fusion`) choose an upstream per request. */
export type ModelKind = 'model' | 'router';

export interface ModelCapabilities {
  streaming: Capability;
  tools: Capability;
  vision: Capability;
  json: Capability;
}

export interface ModelDto {
  providerId: string;
  id: string;
  name: string;
  kind: ModelKind;
  ownedBy: string | null;
  contextWindow: number | null;
  availability: ModelAvailability;
  availabilityReason: string | null;
  capabilities: ModelCapabilities;
  refreshedAt: string;
}

export type SecretSource = 'keyring' | 'environment' | 'memory';

export interface ProviderSecretStatus {
  configured: boolean;
  /** Masked hint such as `freellmapi-…a1b2`. Never the secret itself. */
  hint: string | null;
  source: SecretSource | null;
}

export type ProviderHealthState = 'unknown' | 'ok' | 'error';

export interface ProviderHealth {
  state: ProviderHealthState;
  checkedAt: string | null;
  message: string | null;
  modelCount: number | null;
  readyModelCount: number | null;
  latencyMs: number | null;
}

export interface ProviderDto {
  id: string;
  kind: ProviderKind;
  name: string;
  baseUrl: string;
  enabled: boolean;
  defaultModel: string | null;
  secret: ProviderSecretStatus;
  health: ProviderHealth;
  createdAt: string;
  updatedAt: string;
}

const baseUrlSchema = z
  .string()
  .trim()
  .min(1, 'Enter the base URL')
  .max(2048)
  .refine((value) => {
    try {
      const url = new URL(value);
      return url.protocol === 'http:' || url.protocol === 'https:';
    } catch {
      return false;
    }
  }, 'Enter a full http:// or https:// URL');

const apiKeySchema = z.string().trim().min(1, 'Enter the API key').max(4096);

export const createProviderInput = z.object({
  kind: z.enum(PROVIDER_KINDS),
  name: z.string().trim().min(1).max(80),
  baseUrl: baseUrlSchema,
  apiKey: apiKeySchema.optional(),
  defaultModel: z.string().trim().min(1).max(200).nullable().optional(),
});
export type CreateProviderInput = z.infer<typeof createProviderInput>;

export const updateProviderInput = z.object({
  name: z.string().trim().min(1).max(80).optional(),
  baseUrl: baseUrlSchema.optional(),
  enabled: z.boolean().optional(),
  defaultModel: z.string().trim().min(1).max(200).nullable().optional(),
  /** A new key replaces the stored one; `null` removes it. */
  apiKey: apiKeySchema.nullable().optional(),
});
export type UpdateProviderInput = z.infer<typeof updateProviderInput>;

export interface ConnectionCheckDto {
  ok: boolean;
  message: string;
  latencyMs: number | null;
  modelCount: number | null;
  readyModelCount: number | null;
}

/** The FreeLLMAPI default endpoint, from its documentation. */
export const FREELLMAPI_DEFAULT_BASE_URL = 'http://localhost:3001/v1';
