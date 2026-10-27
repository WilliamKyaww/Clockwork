import { z } from 'zod';
import {
  ACTION_CATEGORIES,
  type ActionCategory,
  AUTONOMY_PROFILES,
  type AutonomyProfile,
  type Decision,
  type EffectivePermissionDto,
  type NetworkPolicy,
  type PresetProfile,
} from './permissions.ts';

/** Enamel line colours for an agent's route disc. */
export const AGENT_COLOURS = [
  'blue',
  'green',
  'orange',
  'purple',
  'teal',
  'brown',
  'crimson',
  'grey',
] as const;
export type AgentColour = (typeof AGENT_COLOURS)[number];

export interface AgentLimits {
  maxModelCalls: number;
  maxTotalTokens: number;
  maxWallTimeMinutes: number;
  /** Tokens this agent may use per day across all its tasks; null for no daily limit. */
  maxTokensPerDay: number | null;
}

export const DEFAULT_AGENT_LIMITS: AgentLimits = {
  maxModelCalls: 12,
  maxTotalTokens: 200_000,
  maxWallTimeMinutes: 15,
  maxTokensPerDay: null,
};

export interface AgentRuleDto {
  id: string;
  category: ActionCategory;
  decision: Decision;
  pathPrefix: string | null;
  domain: string | null;
  source: 'user' | 'approval';
  createdAt: string;
}

export interface AgentDto {
  id: string;
  name: string;
  description: string;
  instructions: string;
  /** One letter shown on the agent's route disc. */
  letter: string;
  colour: AgentColour;
  providerId: string | null;
  modelId: string | null;
  autonomy: AutonomyProfile;
  /** For `custom`, the preset the overrides start from. */
  baseProfile: PresetProfile;
  overrides: Partial<Record<ActionCategory, Decision>>;
  tools: string[];
  network: NetworkPolicy;
  limits: AgentLimits;
  enabled: boolean;
  rules: AgentRuleDto[];
  createdAt: string;
  updatedAt: string;
}

export interface AgentDetailDto extends AgentDto {
  permissions: EffectivePermissionDto[];
}

const domainSchema = z
  .string()
  .trim()
  .toLowerCase()
  .regex(
    /^(?=.{1,253}$)([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/,
    'Enter a domain such as docs.python.org',
  );

const networkSchema = z.object({
  mode: z.enum(['off', 'allowlist', 'public']),
  domains: z.array(domainSchema).max(100).default([]),
});

const limitsSchema = z.object({
  maxModelCalls: z.number().int().min(1).max(100),
  maxTotalTokens: z.number().int().min(1000).max(5_000_000),
  maxWallTimeMinutes: z.number().int().min(1).max(240),
  maxTokensPerDay: z.number().int().min(1000).max(100_000_000).nullable().default(null),
});

const overridesSchema = z.partialRecord(
  z.enum(ACTION_CATEGORIES),
  z.enum(['allow', 'ask', 'deny']),
);

const agentFields = {
  name: z.string().trim().min(1, 'Give the agent a name').max(60),
  description: z.string().trim().max(300).default(''),
  instructions: z.string().trim().max(20_000).default(''),
  letter: z
    .string()
    .trim()
    .regex(/^[A-Za-z0-9]$/, 'Use one letter or digit')
    .optional(),
  colour: z.enum(AGENT_COLOURS).optional(),
  providerId: z.string().min(1).max(100).nullable().optional(),
  modelId: z.string().min(1).max(200).nullable().optional(),
  autonomy: z.enum(AUTONOMY_PROFILES).default('supervised'),
  baseProfile: z.enum(['manual', 'supervised', 'autonomous']).default('supervised'),
  overrides: overridesSchema.default({}),
  tools: z.array(z.string().min(1).max(64)).max(50).default([]),
  network: networkSchema.default({ mode: 'off', domains: [] }),
  limits: limitsSchema.default(DEFAULT_AGENT_LIMITS),
  enabled: z.boolean().default(true),
};

export const createAgentInput = z.object(agentFields);
export type CreateAgentInput = z.input<typeof createAgentInput>;

export const updateAgentInput = z.object({
  name: agentFields.name.optional(),
  description: z.string().trim().max(300).optional(),
  instructions: z.string().trim().max(20_000).optional(),
  letter: agentFields.letter,
  colour: agentFields.colour,
  providerId: agentFields.providerId,
  modelId: agentFields.modelId,
  autonomy: z.enum(AUTONOMY_PROFILES).optional(),
  baseProfile: z.enum(['manual', 'supervised', 'autonomous']).optional(),
  overrides: overridesSchema.optional(),
  tools: z.array(z.string().min(1).max(64)).max(50).optional(),
  network: networkSchema.optional(),
  limits: limitsSchema.optional(),
  enabled: z.boolean().optional(),
});
export type UpdateAgentInput = z.input<typeof updateAgentInput>;

export const createAgentRuleInput = z
  .object({
    category: z.enum(ACTION_CATEGORIES),
    decision: z.enum(['allow', 'ask', 'deny']),
    pathPrefix: z.string().trim().min(1).max(500).nullable().optional(),
    domain: domainSchema.nullable().optional(),
  })
  .refine(
    (rule) => !(rule.pathPrefix && rule.domain),
    'A rule can be scoped by a path or a domain, not both',
  );
export type CreateAgentRuleInput = z.input<typeof createAgentRuleInput>;

export interface ToolInfoDto {
  name: string;
  title: string;
  description: string;
  categories: ActionCategory[];
  sideEffects: string;
}
