import { z } from 'zod';

/** Who a memory is for: you everywhere, one project, or one agent. */
export const MEMORY_SCOPES = ['user', 'project', 'agent'] as const;
export type MemoryScope = (typeof MEMORY_SCOPES)[number];

export const MEMORY_KINDS = ['preference', 'fact', 'decision', 'note'] as const;
export type MemoryKind = (typeof MEMORY_KINDS)[number];

/** Only `active` memories are ever used. Agent proposals start as `pending_review`. */
export const MEMORY_STATUSES = ['active', 'pending_review', 'archived'] as const;
export type MemoryStatus = (typeof MEMORY_STATUSES)[number];

export const MEMORY_KIND_LABELS: Record<MemoryKind, string> = {
  preference: 'Preference',
  fact: 'Fact',
  decision: 'Decision',
  note: 'Note',
};

export const MAX_MEMORY_LENGTH = 2000;

export interface MemoryDto {
  id: string;
  scope: MemoryScope;
  /** The project or agent ID; null for `user` scope. */
  scopeId: string | null;
  /** The project's or agent's name, for display; null for `user` scope or if it no longer exists. */
  scopeName: string | null;
  kind: MemoryKind;
  content: string;
  /** Why an agent proposed it (its own words, unverified). */
  reason: string | null;
  source: 'user' | 'agent';
  status: MemoryStatus;
  originTaskId: string | null;
  originTaskTitle: string | null;
  originAgentName: string | null;
  /** The proposing task had read outside content when it proposed this. */
  originUntrusted: boolean;
  createdAt: string;
  updatedAt: string;
  lastUsedAt: string | null;
}

export const createMemoryInput = z
  .object({
    scope: z.enum(MEMORY_SCOPES).default('user'),
    scopeId: z.string().min(1).max(100).nullable().optional(),
    kind: z.enum(MEMORY_KINDS).default('note'),
    content: z.string().trim().min(1, 'Write what to remember').max(MAX_MEMORY_LENGTH),
  })
  .refine((input) => (input.scope === 'user') === !input.scopeId, {
    message: 'Project and agent memories need a project or agent; your own memories do not',
    path: ['scopeId'],
  });
export type CreateMemoryInput = z.input<typeof createMemoryInput>;

export const updateMemoryInput = z.object({
  kind: z.enum(MEMORY_KINDS).optional(),
  content: z.string().trim().min(1).max(MAX_MEMORY_LENGTH).optional(),
  status: z.enum(MEMORY_STATUSES).optional(),
});
export type UpdateMemoryInput = z.input<typeof updateMemoryInput>;
