import type {
  ModelAvailability,
  ModelCapabilities,
  ModelKind,
  ProviderKind,
  UsageSource,
} from '@clockwork/shared';

/** A provider connection as the adapters see it. The API key is resolved per call. */
export interface ProviderConnection {
  id: string;
  kind: ProviderKind;
  name: string;
  baseUrl: string;
}

export interface ProviderContext {
  connection: ProviderConnection;
  apiKey: string | null;
  fetch: typeof globalThis.fetch;
}

export interface ModelInfo {
  id: string;
  name: string;
  kind: ModelKind;
  ownedBy: string | null;
  contextWindow: number | null;
  availability: ModelAvailability;
  availabilityReason: string | null;
  capabilities: ModelCapabilities;
}

export interface ToolCall {
  id: string;
  name: string;
  /** Raw JSON arguments exactly as the model produced them; validated by the tool layer. */
  argumentsJson: string;
}

/**
 * Provider-specific parts of an assistant turn that must go back unchanged on
 * later requests, such as Anthropic's signed thinking blocks. Only the adapter
 * for `kind` reads `data`; everything else stores it as it came.
 */
export interface ProviderState {
  kind: ProviderKind;
  data: unknown;
}

export type ChatMessage =
  | { role: 'system'; content: string }
  | { role: 'user'; content: string }
  | {
      role: 'assistant';
      content: string | null;
      toolCalls?: ToolCall[];
      providerState?: ProviderState;
    }
  | { role: 'tool'; toolCallId: string; content: string };

export interface ToolDefinitionForModel {
  name: string;
  description: string;
  /** JSON Schema for the arguments object. */
  parameters: Record<string, unknown>;
}

export interface ChatRequest {
  model: string;
  messages: ChatMessage[];
  tools?: ToolDefinitionForModel[];
  /** `required` is refused by Anthropic's current models, which accept only `auto` and `none`. */
  toolChoice?: 'auto' | 'none' | 'required';
  temperature?: number;
  maxOutputTokens?: number;
  /** Aborts the request (user stop). */
  signal?: AbortSignal;
  /** Abort when no bytes arrive for this long. */
  idleTimeoutMs?: number;
  /** Correlation identifier sent as `x-request-id`. */
  requestId?: string;
  /** Session affinity key sent as `x-session-id` (FreeLLMAPI keeps a session on one model). */
  sessionId?: string;
}

export interface ResponseMeta {
  requestId: string | null;
  /** Upstream `platform/model` that served the request (FreeLLMAPI `X-Routed-Via`). */
  routedVia: string | null;
  fallbackAttempts: number | null;
  cacheStatus: string | null;
}

export interface UsageReport {
  inputTokens: number | null;
  outputTokens: number | null;
  totalTokens: number | null;
  source: UsageSource;
}

export type FinishReason = 'stop' | 'length' | 'tool_calls' | 'content_filter' | 'unknown';

export type ChatStreamEvent =
  | { type: 'response'; meta: ResponseMeta }
  | { type: 'text'; text: string }
  | { type: 'tool_call'; call: ToolCall }
  | { type: 'usage'; usage: UsageReport }
  | { type: 'finish'; reason: FinishReason }
  /** State to store with the assistant turn and pass back on the next request. */
  | { type: 'provider_state'; state: ProviderState };

export interface ConnectionCheck {
  ok: boolean;
  message: string;
  latencyMs: number | null;
  modelCount: number | null;
  readyModelCount: number | null;
}

export interface ProviderAdapter {
  listModels(ctx: ProviderContext, signal?: AbortSignal): Promise<ModelInfo[]>;
  streamChat(ctx: ProviderContext, request: ChatRequest): AsyncIterable<ChatStreamEvent>;
  testConnection(ctx: ProviderContext): Promise<ConnectionCheck>;
}
