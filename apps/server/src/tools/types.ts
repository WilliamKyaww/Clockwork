import type { ActionCategory, MemoryKind, NetworkPolicy } from '@clockwork/shared';
import type { z } from 'zod';
import type { Logger } from '../observability/logger.ts';
import type { Resource } from '../permissions/engine.ts';
import type { GuardedFetch } from './net-guard.ts';

/** A folder an agent's task may use, resolved from the task's project. */
export interface WorkspaceRoot {
  id: string;
  name: string;
  /** Canonical absolute path (real path at registration). */
  path: string;
  access: 'read' | 'read_write';
  trust: 'trusted' | 'untrusted';
}

export interface MemoryHit {
  id: string;
  kind: MemoryKind;
  /** For the model: "you", "project “Field notes”" or "agent “Scribe”". */
  scopeLabel: string;
  content: string;
}

/**
 * Memory access bound to one task's permitted scopes: the owner's own
 * memories, the task's project and the task's agent. Tools cannot choose a
 * scope; the binding is built from the task, never from tool arguments.
 */
export interface TaskMemory {
  /** The scopes searched, e.g. "your memories, project “Field notes” and agent “Scribe”". */
  readonly searchScope: string;
  /** Where a proposal is filed: the project, or the agent if the task has none. */
  readonly proposalScope: string;
  search(query: string, limit: number): MemoryHit[];
  /** Files a proposal for the owner's review. It is not used until approved. */
  propose(input: { kind: MemoryKind; content: string; reason: string | null }): { id: string };
}

export interface SearchResult {
  title: string;
  url: string;
  snippet: string;
}

/** The search service the owner set up, as a task's tools see it. */
export interface WebSearch {
  /** "SearXNG" or "Brave Search", for the owner and the model. */
  label: string;
  /** The address every query goes to; the engine checks it like a site. */
  endpoint: string;
  /** Throws `ToolError` with a message for the model when the service fails. */
  search(query: string, signal: AbortSignal): Promise<SearchResult[]>;
}

export interface ToolContext {
  workspaces: readonly WorkspaceRoot[];
  network: NetworkPolicy;
  memory: TaskMemory;
  /** Null when the owner has not set up web search. */
  search: WebSearch | null;
  signal: AbortSignal;
  fetch: GuardedFetch;
  logger: Logger;
}

export interface ToolPreview {
  kind: 'diff' | 'text' | 'url' | 'query';
  content: string;
  truncated: boolean;
}

/** What a tool returns after it runs. */
export interface ToolOutcome {
  /** Text returned to the model as the tool result. */
  content: string;
  /** Content came from outside (web page, untrusted workspace): wrap it and taint the task. */
  untrusted?: boolean;
  /** Content came from the user's private files or memory: taint the task. */
  privateData?: boolean;
  source?: { url: string; title: string | null };
  file?: string;
}

/**
 * A tool call that has been validated and resolved, but not yet run. The
 * permission engine decides on `category` and `resources`; the approval card
 * shows `title`, `summary`, `preview` and `sideEffects`.
 */
export interface PreparedCall {
  category: ActionCategory;
  resources: Resource[];
  title: string;
  summary: string;
  preview: ToolPreview | null;
  sideEffects: string;
  execute(): Promise<ToolOutcome>;
}

export interface ToolDefinition<Input = unknown> {
  /** Name the model calls, `^[a-z_]+$` (OpenAI function-name rules). */
  name: string;
  title: string;
  /** Instructions for the model. */
  description: string;
  inputSchema: z.ZodType<Input>;
  /** Categories this tool can act in, for the catalogue. */
  categories: readonly ActionCategory[];
  sideEffects: string;
  /** Validates the input and resolves resources. Throws `ToolError` for bad input. */
  prepare(input: Input, ctx: ToolContext): Promise<PreparedCall>;
}

/** A tool failure whose message is safe to show to the model and the user. */
export class ToolError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ToolError';
  }
}
