import { MEMORY_KINDS } from '@clockwork/shared';
import { z } from 'zod';
import type { ToolDefinition } from '../types.ts';

function quote(text: string, max: number): string {
  const flat = text.replace(/\s+/g, ' ').trim();
  return flat.length > max ? `${flat.slice(0, max - 1)}…` : flat;
}

// ── search_memory ─────────────────────────────────────────────────────────

const searchInput = z.object({
  query: z
    .string()
    .trim()
    .min(1)
    .max(300)
    .describe('Words to look for, such as "writing style" or "release dates".'),
  purpose: z
    .string()
    .trim()
    .max(300)
    .optional()
    .describe('One sentence on why you need this. Shown to the user.'),
});

export const searchMemoryTool: ToolDefinition<z.infer<typeof searchInput>> = {
  name: 'search_memory',
  title: 'Search memory',
  description:
    'Search what the owner has asked Clockwork to remember: their preferences, facts and decisions, for you and for this project. Returns the matching memories with their scope.',
  inputSchema: searchInput,
  categories: ['memory.read'],
  sideEffects: 'None. Only reads memories you have approved.',
  async prepare(input, ctx) {
    return {
      category: 'memory.read',
      resources: [{ kind: 'memory', scope: ctx.memory.searchScope }],
      title: `Search memory for “${quote(input.query, 60)}”`,
      summary: `Search ${ctx.memory.searchScope} for “${quote(input.query, 120)}”`,
      preview: null,
      sideEffects: this.sideEffects,
      async execute() {
        const hits = ctx.memory.search(input.query, 8);
        if (hits.length === 0) {
          return { content: `No memories match “${input.query}”.`, privateData: true };
        }
        const lines = hits.map((hit) => `- [${hit.kind}, ${hit.scopeLabel}] ${hit.content}`);
        return {
          content: `Memories matching “${input.query}”:\n${lines.join('\n')}`,
          privateData: true,
        };
      },
    };
  },
};

// ── propose_memory ────────────────────────────────────────────────────────

const proposeInput = z.object({
  content: z
    .string()
    .trim()
    .min(1)
    .max(1000)
    .describe(
      'What to remember, in one or two sentences that will make sense on their own in a later task.',
    ),
  kind: z
    .enum(MEMORY_KINDS)
    .default('note')
    .describe('preference (how the owner likes things done), fact, decision or note'),
  purpose: z
    .string()
    .trim()
    .max(300)
    .optional()
    .describe('Why this is worth remembering. Shown to the owner when they review it.'),
});

export const proposeMemoryTool: ToolDefinition<z.infer<typeof proposeInput>> = {
  name: 'propose_memory',
  title: 'Propose a memory',
  description:
    'Suggest something worth remembering for future tasks, such as a preference the owner stated or a decision that was made. The owner reviews every proposal; nothing is remembered until they approve it.',
  inputSchema: proposeInput,
  categories: ['memory.write'],
  sideEffects: 'Files a proposal for you to review. Nothing is remembered until you approve it.',
  async prepare(input, ctx) {
    return {
      category: 'memory.write',
      resources: [{ kind: 'memory', scope: ctx.memory.proposalScope }],
      title: `Propose a memory for ${ctx.memory.proposalScope}`,
      summary: `Propose a ${input.kind}: “${quote(input.content, 120)}”`,
      preview: { kind: 'text', content: input.content, truncated: false },
      sideEffects: this.sideEffects,
      async execute() {
        const { id } = ctx.memory.propose({
          kind: input.kind,
          content: input.content,
          reason: input.purpose ?? null,
        });
        return {
          content: `Proposed memory ${id} for ${ctx.memory.proposalScope}. It will be used only after the owner approves it.`,
        };
      },
    };
  },
};
