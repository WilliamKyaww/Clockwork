import type { ProviderKind } from '@clockwork/shared';
import { AnthropicAdapter } from './anthropic/adapter.ts';
import { MockAdapter } from './mock/mock-adapter.ts';
import { OpenAICompatibleAdapter } from './openai-compatible/adapter.ts';
import type { ProviderAdapter } from './types.ts';

export interface AdapterOptions {
  mockChunkDelayMs?: number;
}

/** Creates the adapter implementation for each provider kind. */
export function createAdapters(
  options: AdapterOptions = {},
): Record<ProviderKind, ProviderAdapter> {
  return {
    freellmapi: new OpenAICompatibleAdapter('freellmapi'),
    openai: new OpenAICompatibleAdapter('openai'),
    anthropic: new AnthropicAdapter(),
    'openai-compatible': new OpenAICompatibleAdapter('generic'),
    mock: new MockAdapter(
      options.mockChunkDelayMs === undefined ? {} : { chunkDelayMs: options.mockChunkDelayMs },
    ),
  };
}
