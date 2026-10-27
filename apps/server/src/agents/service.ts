import {
  type ActionCategory,
  AGENT_COLOURS,
  type AgentColour,
  type AgentDetailDto,
  type AgentDto,
  type AgentLimits,
  type AgentRuleDto,
  type AutonomyProfile,
  type CreateAgentInput,
  type CreateAgentRuleInput,
  createAgentInput,
  DEFAULT_AGENT_LIMITS,
  type Decision,
  type NetworkPolicy,
  type PresetProfile,
  type UpdateAgentInput,
} from '@clockwork/shared';
import type { Database } from '../db/database.ts';
import { AppError, notFound } from '../lib/errors.ts';
import { newId } from '../lib/ids.ts';
import { parseJson } from '../lib/json.ts';
import { nowIso } from '../lib/time.ts';
import type { AuditLog } from '../observability/audit.ts';
import { effectivePermissions, type PolicyAgent } from '../permissions/engine.ts';
import type { ToolRegistry } from '../tools/registry.ts';

interface AgentRow {
  id: string;
  name: string;
  description: string;
  instructions: string;
  letter: string;
  colour: AgentColour;
  provider_id: string | null;
  model_id: string | null;
  autonomy: AutonomyProfile;
  base_profile: PresetProfile;
  overrides: string;
  tools: string;
  network: string;
  limits: string;
  enabled: number;
  created_at: string;
  updated_at: string;
}

interface RuleRow {
  id: string;
  agent_id: string;
  category: ActionCategory;
  decision: Decision;
  path_prefix: string | null;
  domain: string | null;
  source: 'user' | 'approval';
  created_at: string;
}

function toRule(row: RuleRow): AgentRuleDto {
  return {
    id: row.id,
    category: row.category,
    decision: row.decision,
    pathPrefix: row.path_prefix,
    domain: row.domain,
    source: row.source,
    createdAt: row.created_at,
  };
}

function defaultLetter(name: string): string {
  const match = /[A-Za-z0-9]/.exec(name);
  return (match?.[0] ?? 'A').toUpperCase();
}

export interface AgentServiceDeps {
  db: Database;
  audit: AuditLog;
  tools: ToolRegistry;
}

/** Agents: configuration, rules and their effective permissions. */
export class AgentService {
  private readonly deps: AgentServiceDeps;

  constructor(deps: AgentServiceDeps) {
    this.deps = deps;
  }

  private rulesFor(agentId: string): AgentRuleDto[] {
    return this.deps.db
      .all<RuleRow>('SELECT * FROM agent_rules WHERE agent_id = :agentId ORDER BY created_at', {
        agentId,
      })
      .map(toRule);
  }

  private toDto(row: AgentRow): AgentDto {
    return {
      id: row.id,
      name: row.name,
      description: row.description,
      instructions: row.instructions,
      letter: row.letter,
      colour: row.colour,
      providerId: row.provider_id,
      modelId: row.model_id,
      autonomy: row.autonomy,
      baseProfile: row.base_profile,
      overrides: parseJson<Partial<Record<ActionCategory, Decision>>>(row.overrides, {}),
      tools: parseJson<string[]>(row.tools, []),
      network: parseJson<NetworkPolicy>(row.network, { mode: 'off', domains: [] }),
      limits: { ...DEFAULT_AGENT_LIMITS, ...parseJson<Partial<AgentLimits>>(row.limits, {}) },
      enabled: row.enabled === 1,
      rules: this.rulesFor(row.id),
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    };
  }

  private requireRow(id: string): AgentRow {
    const row = this.deps.db.get<AgentRow>('SELECT * FROM agents WHERE id = :id', { id });
    if (!row) {
      throw notFound('That agent');
    }
    return row;
  }

  private validateTools(tools: readonly string[]): void {
    const known = new Set(this.deps.tools.names());
    const unknown = tools.filter((tool) => !known.has(tool));
    if (unknown.length > 0) {
      throw new AppError('validation_failed', `Unknown tool: ${unknown.join(', ')}.`);
    }
  }

  list(): AgentDto[] {
    return this.deps.db
      .all<AgentRow>('SELECT * FROM agents ORDER BY name COLLATE NOCASE')
      .map((row) => this.toDto(row));
  }

  get(id: string): AgentDto {
    return this.toDto(this.requireRow(id));
  }

  find(id: string): AgentDto | undefined {
    const row = this.deps.db.get<AgentRow>('SELECT * FROM agents WHERE id = :id', { id });
    return row ? this.toDto(row) : undefined;
  }

  detail(id: string): AgentDetailDto {
    const agent = this.get(id);
    return { ...agent, permissions: effectivePermissions(this.policyOf(agent)) };
  }

  policyOf(agent: AgentDto): PolicyAgent {
    return {
      autonomy: agent.autonomy,
      baseProfile: agent.baseProfile,
      overrides: agent.overrides,
      tools: agent.tools,
      network: agent.network,
      rules: agent.rules.map((rule) => ({
        category: rule.category,
        decision: rule.decision,
        pathPrefix: rule.pathPrefix,
        domain: rule.domain,
      })),
    };
  }

  create(raw: CreateAgentInput): AgentDto {
    const input = createAgentInput.parse(raw);
    this.validateTools(input.tools);
    const id = newId('agt');
    const now = nowIso();
    const count = this.deps.db.get<{ n: number }>('SELECT count(*) AS n FROM agents')?.n ?? 0;
    this.deps.db.run(
      `INSERT INTO agents (id, name, description, instructions, letter, colour, provider_id, model_id, autonomy,
         base_profile, overrides, tools, network, limits, enabled, created_at, updated_at)
       VALUES (:id, :name, :description, :instructions, :letter, :colour, :providerId, :modelId, :autonomy,
         :baseProfile, :overrides, :tools, :network, :limits, :enabled, :now, :now)`,
      {
        id,
        name: input.name,
        description: input.description,
        instructions: input.instructions,
        letter: (input.letter ?? defaultLetter(input.name)).toUpperCase(),
        colour: input.colour ?? (AGENT_COLOURS[count % (AGENT_COLOURS.length - 1)] as AgentColour),
        providerId: input.providerId ?? null,
        modelId: input.modelId ?? null,
        autonomy: input.autonomy,
        baseProfile: input.baseProfile,
        overrides: JSON.stringify(input.overrides),
        tools: JSON.stringify(input.tools),
        network: JSON.stringify(input.network),
        limits: JSON.stringify(input.limits),
        enabled: input.enabled ? 1 : 0,
        now,
      },
    );
    this.deps.audit.record(
      'user',
      'agent.created',
      { type: 'agent', id },
      {
        name: input.name,
        autonomy: input.autonomy,
        tools: input.tools,
        network: input.network.mode,
      },
    );
    return this.get(id);
  }

  update(id: string, input: UpdateAgentInput): AgentDto {
    const current = this.get(id);
    if (input.tools) {
      this.validateTools(input.tools);
    }
    const next = {
      name: input.name ?? current.name,
      description: input.description ?? current.description,
      instructions: input.instructions ?? current.instructions,
      letter: (input.letter ?? current.letter).toUpperCase(),
      colour: input.colour ?? current.colour,
      providerId: input.providerId === undefined ? current.providerId : input.providerId,
      modelId: input.modelId === undefined ? current.modelId : input.modelId,
      autonomy: input.autonomy ?? current.autonomy,
      baseProfile: input.baseProfile ?? current.baseProfile,
      overrides: input.overrides ?? current.overrides,
      tools: input.tools ?? current.tools,
      network: input.network
        ? { mode: input.network.mode, domains: input.network.domains ?? [] }
        : current.network,
      limits: input.limits ?? current.limits,
      enabled: input.enabled ?? current.enabled,
    };
    this.deps.db.run(
      `UPDATE agents SET name = :name, description = :description, instructions = :instructions, letter = :letter,
         colour = :colour, provider_id = :providerId, model_id = :modelId, autonomy = :autonomy,
         base_profile = :baseProfile, overrides = :overrides, tools = :tools, network = :network, limits = :limits,
         enabled = :enabled, updated_at = :now
       WHERE id = :id`,
      {
        id,
        name: next.name,
        description: next.description,
        instructions: next.instructions,
        letter: next.letter,
        colour: next.colour,
        providerId: next.providerId,
        modelId: next.modelId,
        autonomy: next.autonomy,
        baseProfile: next.baseProfile,
        overrides: JSON.stringify(next.overrides),
        tools: JSON.stringify(next.tools),
        network: JSON.stringify(next.network),
        limits: JSON.stringify(next.limits),
        enabled: next.enabled ? 1 : 0,
        now: nowIso(),
      },
    );
    const permissionFields = [
      'autonomy',
      'baseProfile',
      'overrides',
      'tools',
      'network',
      'limits',
      'enabled',
    ];
    this.deps.audit.record(
      'user',
      'agent.updated',
      { type: 'agent', id },
      {
        fields: Object.keys(input),
        ...(Object.keys(input).some((key) => permissionFields.includes(key))
          ? { autonomy: next.autonomy, tools: next.tools, network: next.network.mode }
          : {}),
      },
    );
    return this.get(id);
  }

  duplicate(id: string): AgentDto {
    const source = this.get(id);
    const copy = this.create({
      name: `${source.name} (copy)`.slice(0, 60),
      description: source.description,
      instructions: source.instructions,
      letter: source.letter,
      colour: source.colour,
      providerId: source.providerId,
      modelId: source.modelId,
      autonomy: source.autonomy,
      baseProfile: source.baseProfile,
      overrides: source.overrides,
      tools: source.tools,
      network: source.network,
      limits: source.limits,
      enabled: false,
    });
    for (const rule of source.rules) {
      this.addRule(
        copy.id,
        {
          category: rule.category,
          decision: rule.decision,
          pathPrefix: rule.pathPrefix,
          domain: rule.domain,
        },
        'user',
      );
    }
    return this.get(copy.id);
  }

  delete(id: string): void {
    this.requireRow(id);
    this.deps.db.run('DELETE FROM agents WHERE id = :id', { id });
    this.deps.audit.record('user', 'agent.deleted', { type: 'agent', id });
  }

  addRule(
    agentId: string,
    input: CreateAgentRuleInput,
    source: 'user' | 'approval' = 'user',
  ): AgentRuleDto {
    this.requireRow(agentId);
    const id = newId('rul');
    const pathPrefix = input.pathPrefix?.replace(/\\/g, '/').replace(/^\/+/, '') ?? null;
    this.deps.db.run(
      `INSERT INTO agent_rules (id, agent_id, category, decision, path_prefix, domain, source, created_at)
       VALUES (:id, :agentId, :category, :decision, :pathPrefix, :domain, :source, :now)`,
      {
        id,
        agentId,
        category: input.category,
        decision: input.decision,
        pathPrefix,
        domain: input.domain ?? null,
        source,
        now: nowIso(),
      },
    );
    this.deps.audit.record(
      source === 'user' ? 'user' : 'user:approval',
      'agent.rule_added',
      { type: 'agent', id: agentId },
      {
        ruleId: id,
        category: input.category,
        decision: input.decision,
        pathPrefix,
        domain: input.domain ?? null,
      },
    );
    const rule = this.rulesFor(agentId).find((item) => item.id === id);
    if (!rule) {
      throw new Error('Rule insert failed');
    }
    return rule;
  }

  removeRule(agentId: string, ruleId: string): void {
    const removed = this.deps.db.run(
      'DELETE FROM agent_rules WHERE id = :id AND agent_id = :agentId',
      {
        id: ruleId,
        agentId,
      },
    ).changes;
    if (removed === 0) {
      throw notFound('That rule');
    }
    this.deps.audit.record(
      'user',
      'agent.rule_removed',
      { type: 'agent', id: agentId },
      { ruleId },
    );
  }
}
