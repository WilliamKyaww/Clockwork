import { z } from 'zod';
import type { ProviderSecretStatus } from './providers.ts';

/**
 * Services an agent's web searches can go through, configured by the owner:
 * a SearXNG instance (often the owner's own) or Brave's Search API.
 */
export const SEARCH_KINDS = ['searxng', 'brave'] as const;
export type SearchKind = (typeof SEARCH_KINDS)[number];

export const SEARCH_KIND_LABELS: Record<SearchKind, string> = {
  searxng: 'SearXNG',
  brave: 'Brave Search',
};

/** Brave's web search endpoint, from its API documentation. */
export const BRAVE_SEARCH_ENDPOINT = 'https://api.search.brave.com/res/v1/web/search';

export interface SearchCheckDto {
  ok: boolean;
  message: string;
  latencyMs: number | null;
  resultCount: number | null;
}

export interface SearchSettingsDto {
  /** Null when web search is off. */
  kind: SearchKind | null;
  /** The SearXNG instance's address; null for Brave. */
  baseUrl: string | null;
  /** Brave's subscription key: whether one is saved, never the key itself. */
  secret: ProviderSecretStatus;
  lastCheck: (SearchCheckDto & { checkedAt: string }) | null;
}

const urlSchema = z
  .string()
  .trim()
  .min(1, 'Enter the address of your SearXNG instance')
  .max(2048)
  .refine((value) => {
    try {
      const url = new URL(value);
      return url.protocol === 'http:' || url.protocol === 'https:';
    } catch {
      return false;
    }
  }, 'Enter a full http:// or https:// URL');

export const updateSearchInput = z.object({
  kind: z.enum(SEARCH_KINDS).nullable(),
  baseUrl: urlSchema.nullable().optional(),
  /** A new key replaces the saved one; `null` removes it. */
  apiKey: z.string().trim().min(1, 'Enter the API key').max(4096).nullable().optional(),
});
export type UpdateSearchInput = z.infer<typeof updateSearchInput>;
