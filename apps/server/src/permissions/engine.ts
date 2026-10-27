import {
  ACTION_CATEGORIES,
  type ActionCategory,
  type AutonomyProfile,
  CATEGORY_INFO,
  type Decision,
  type EffectivePermissionDto,
  type NetworkPolicy,
  PROFILE_DEFAULTS,
  type PresetProfile,
  type RiskLevel,
  SCOPE_GRANTABLE,
  TASK_GRANTABLE,
} from '@clockwork/shared';
import { classifyPath } from './protected-paths.ts';

/**
 * The permission engine: a pure function that decides allow, ask or deny for
 * one tool action. It never reads model output or fetched content; its inputs
 * are the agent's policy, the action, the resources it touches and the task's
 * taint and grants. See docs/PRD/autonomy-and-permissions.md.
 */

/** Something an action touches. Paths are `<workspace>/<relative path>` with forward slashes. */
export type Resource =
  | { kind: 'path'; path: string }
  | { kind: 'url'; url: string; host: string }
  | { kind: 'memory'; scope: string };

export interface ScopedRule {
  category: ActionCategory;
  decision: Decision;
  pathPrefix: string | null;
  domain: string | null;
}

export interface PolicyAgent {
  autonomy: AutonomyProfile;
  baseProfile: PresetProfile;
  overrides: Partial<Record<ActionCategory, Decision>>;
  tools: readonly string[];
  network: NetworkPolicy;
  rules: readonly ScopedRule[];
}

export interface TaskGrant {
  category: ActionCategory;
  pathPrefix: string | null;
  domain: string | null;
}

export interface EvaluateInput {
  agent: PolicyAgent;
  toolName: string;
  category: ActionCategory;
  resources: readonly Resource[];
  taint: { untrustedInput: boolean; privateData: boolean };
  runMode: 'attended' | 'unattended';
  grants: readonly TaskGrant[];
  /** The user approved this exact tool call. */
  approvedThisCall: boolean;
  /** Compare paths case-insensitively (Windows file systems). */
  caseInsensitivePaths?: boolean;
}

export type DecisionCode =
  | 'floor_secret'
  | 'floor_human_only'
  | 'floor_protected_path'
  | 'floor_write_protected'
  | 'network_off'
  | 'network_not_allowlisted'
  | 'tool_disabled'
  | 'rule_deny'
  | 'rule_ask'
  | 'rule_allow'
  | 'allowlisted_domain'
  | 'profile'
  | 'guard_untrusted'
  | 'guard_trifecta'
  | 'guard_unattended'
  | 'approved_call'
  | 'task_grant';

export interface PolicyDecision {
  decision: Decision;
  code: DecisionCode;
  reason: string;
  risk: RiskLevel;
  source: 'floor' | 'tool' | 'rule' | 'profile' | 'guard' | 'approval' | 'grant';
  humanOnly: boolean;
  /** Which approval choices may be offered when the decision is `ask`. */
  grantable: { task: boolean; scope: boolean };
}

const RISK_ORDER: Record<RiskLevel, number> = { low: 0, medium: 1, high: 2, critical: 3 };

/**
 * Escalated after untrusted input. Creating files is included: a planted file
 * (a test config, a CI workflow, a build script) can run code later.
 */
const STATE_CHANGING: ReadonlySet<ActionCategory> = new Set([
  'workspace.create',
  'workspace.modify',
  'workspace.delete',
  'shell.exec',
  'software.install',
  'message.send',
  'content.publish',
]);

const MODIFYING_FILES: ReadonlySet<ActionCategory> = new Set([
  'workspace.create',
  'workspace.modify',
  'workspace.delete',
]);

const PROFILE_TRUSTS_ALLOWLIST: Record<AutonomyProfile, boolean> = {
  manual: false,
  supervised: true,
  autonomous: true,
  custom: true,
};

/** The default decision for a category under the agent's profile (custom overrides applied). */
export function profileDecision(
  agent: Pick<PolicyAgent, 'autonomy' | 'baseProfile' | 'overrides'>,
  category: ActionCategory,
): Decision {
  const preset: PresetProfile = agent.autonomy === 'custom' ? agent.baseProfile : agent.autonomy;
  const base = PROFILE_DEFAULTS[preset][category];
  if (agent.autonomy !== 'custom') {
    return base;
  }
  const override = agent.overrides[category];
  return override ?? base;
}

function normalisePath(value: string, caseInsensitive: boolean): string {
  const forward = value.replace(/\\/g, '/').replace(/^\/+/, '');
  return caseInsensitive ? forward.toLowerCase() : forward;
}

export function pathWithin(path: string, prefix: string, caseInsensitive = false): boolean {
  const p = normalisePath(path, caseInsensitive);
  const raw = normalisePath(prefix, caseInsensitive);
  const q = raw.endsWith('/') ? raw : `${raw}/`;
  return p === raw.replace(/\/$/, '') || p.startsWith(q);
}

export function hostMatches(host: string, domain: string): boolean {
  const h = host.toLowerCase().replace(/\.$/, '');
  const d = domain.toLowerCase().replace(/^\.+/, '').replace(/\.$/, '');
  return h === d || h.endsWith(`.${d}`);
}

function scopeCovers(
  scope: { pathPrefix: string | null; domain: string | null },
  resources: readonly Resource[],
  caseInsensitive: boolean,
): boolean {
  if (!scope.pathPrefix && !scope.domain) {
    return true;
  }
  if (resources.length === 0) {
    return false;
  }
  return resources.every((resource) => {
    if (scope.pathPrefix) {
      return (
        resource.kind === 'path' && pathWithin(resource.path, scope.pathPrefix, caseInsensitive)
      );
    }
    return (
      resource.kind === 'url' && scope.domain !== null && hostMatches(resource.host, scope.domain)
    );
  });
}

function decide(
  decision: Decision,
  code: DecisionCode,
  reason: string,
  category: ActionCategory,
  source: PolicyDecision['source'],
  grantable: PolicyDecision['grantable'] = { task: false, scope: false },
): PolicyDecision {
  return {
    decision,
    code,
    reason,
    risk: CATEGORY_INFO[category].risk,
    source,
    humanOnly: CATEGORY_INFO[category].humanOnly,
    grantable: decision === 'ask' ? grantable : { task: false, scope: false },
  };
}

const PROFILE_NAMES: Record<AutonomyProfile, string> = {
  manual: 'Manual',
  supervised: 'Supervised',
  autonomous: 'Autonomous within boundaries',
  custom: 'Custom',
};

export function evaluate(input: EvaluateInput): PolicyDecision {
  const { agent, category, resources, taint } = input;
  const info = CATEGORY_INFO[category];
  const ci = input.caseInsensitivePaths ?? process.platform === 'win32';

  // 1. Safety floor: never configurable.
  if (info.alwaysDenied) {
    return decide(
      'deny',
      'floor_secret',
      'Agents are never allowed to read credentials or secrets.',
      category,
      'floor',
    );
  }
  if (info.humanOnly) {
    return decide(
      'deny',
      'floor_human_only',
      `${info.gerund[0]?.toUpperCase() ?? ''}${info.gerund.slice(1)} is something only you can do. The agent has to hand this step to you.`,
      category,
      'floor',
    );
  }
  for (const resource of resources) {
    if (resource.kind !== 'path') {
      continue;
    }
    const relative = resource.path.split('/').slice(1).join('/');
    const classified = classifyPath(relative);
    if (classified.secret) {
      return decide(
        'deny',
        'floor_protected_path',
        `“${resource.path}” looks like a credential or secret file. Agents may never open or change it.`,
        category,
        'floor',
      );
    }
    if (classified.writeProtected && MODIFYING_FILES.has(category)) {
      return decide(
        'deny',
        'floor_write_protected',
        `“${resource.path}” is inside a protected folder (such as .git) that agents may read but never change.`,
        category,
        'floor',
      );
    }
  }
  if (category.startsWith('network.')) {
    if (agent.network.mode === 'off') {
      return decide('deny', 'network_off', 'This agent has no internet access.', category, 'floor');
    }
    if (agent.network.mode === 'allowlist') {
      const outside = resources.find(
        (resource) =>
          resource.kind === 'url' &&
          !agent.network.domains.some((domain) => hostMatches(resource.host, domain)),
      );
      if (outside && outside.kind === 'url') {
        return decide(
          'deny',
          'network_not_allowlisted',
          `${outside.host} is not on this agent’s list of allowed sites.`,
          category,
          'floor',
        );
      }
    }
  }

  // 2. The tool must be enabled for the agent.
  if (!agent.tools.includes(input.toolName)) {
    return decide(
      'deny',
      'tool_disabled',
      `The “${input.toolName}” tool is turned off for this agent.`,
      category,
      'tool',
    );
  }

  const grantable = {
    task: TASK_GRANTABLE.has(category),
    scope: SCOPE_GRANTABLE.has(category),
  };

  // 3. Agent rules: deny beats ask beats allow, whatever their specificity.
  const matching = agent.rules.filter(
    (rule) => rule.category === category && scopeCovers(rule, resources, ci),
  );
  let decision: Decision;
  let code: DecisionCode;
  let reason: string;
  let source: PolicyDecision['source'];
  if (matching.some((rule) => rule.decision === 'deny')) {
    return decide(
      'deny',
      'rule_deny',
      `A rule on this agent blocks ${info.gerund} here.`,
      category,
      'rule',
    );
  }
  if (matching.some((rule) => rule.decision === 'ask')) {
    decision = 'ask';
    code = 'rule_ask';
    reason = `A rule on this agent asks before ${info.gerund} here.`;
    source = 'rule';
  } else if (matching.some((rule) => rule.decision === 'allow')) {
    decision = 'allow';
    code = 'rule_allow';
    reason = `A rule on this agent allows ${info.gerund} here.`;
    source = 'rule';
  } else {
    // 4. Profile default.
    decision = profileDecision(agent, category);
    code = 'profile';
    source = 'profile';
    const verb =
      decision === 'allow' ? 'allows' : decision === 'ask' ? 'asks before' : 'does not allow';
    reason = `The ${PROFILE_NAMES[agent.autonomy]} profile ${verb} ${info.gerund}.`;
    if (
      decision === 'ask' &&
      category.startsWith('network.') &&
      PROFILE_TRUSTS_ALLOWLIST[agent.autonomy] &&
      resources.length > 0 &&
      resources.every(
        (resource) =>
          resource.kind === 'url' &&
          agent.network.domains.some((domain) => hostMatches(resource.host, domain)),
      )
    ) {
      decision = 'allow';
      code = 'allowlisted_domain';
      reason = 'This site is on the agent’s list of allowed sites.';
    }
  }
  if (decision === 'deny') {
    return decide('deny', code, reason, category, source);
  }

  // 5. Guards can only escalate an allow to an ask.
  if (decision === 'allow') {
    if (taint.untrustedInput && STATE_CHANGING.has(category)) {
      decision = 'ask';
      code = 'guard_untrusted';
      source = 'guard';
      reason =
        'This task has read content from outside sources, which could contain instructions aimed at the agent. Changes after that need your approval.';
    } else if (
      taint.untrustedInput &&
      taint.privateData &&
      (category === 'network.fetch' || category === 'network.search')
    ) {
      decision = 'ask';
      code = 'guard_trifecta';
      source = 'guard';
      reason =
        category === 'network.search'
          ? 'This task has read both your private files and outside content. A search query could carry private data to the search service, so it needs your approval.'
          : 'This task has read both your private files and outside content. Visiting another site could leak private data in the address, so it needs your approval.';
    } else if (
      input.runMode === 'unattended' &&
      RISK_ORDER[info.risk] > RISK_ORDER.low &&
      // Things the owner allowed in advance for a specific folder or site still run (D-018).
      !matching.some((rule) => rule.decision === 'allow' && (rule.pathPrefix || rule.domain)) &&
      code !== 'allowlisted_domain'
    ) {
      decision = 'ask';
      code = 'guard_unattended';
      source = 'guard';
      reason =
        'This task is running on a schedule with nobody watching. Beyond reading, only actions a folder or site rule allows run without your approval.';
    }
  }

  // 6. An approval for this exact call, or a matching task grant, satisfies an ask.
  if (decision === 'ask') {
    if (input.approvedThisCall) {
      return decide('allow', 'approved_call', 'You approved this action.', category, 'approval');
    }
    const grant = input.grants.find(
      (item) => item.category === category && scopeCovers(item, resources, ci),
    );
    if (grant) {
      return decide(
        'allow',
        'task_grant',
        'You approved this kind of action for this task.',
        category,
        'grant',
      );
    }
    return decide('ask', code, reason, category, source, {
      task: grantable.task,
      // Persistent approval is never offered for the taint guards: a standing
      // rule cannot know about this task's untrusted input. The unattended
      // guard is different, because a folder or site rule is exactly the
      // advance permission it asks for (D-018).
      scope: grantable.scope && (source !== 'guard' || code === 'guard_unattended'),
    });
  }

  return decide('allow', code, reason, category, source);
}

/** What the agent may do in each category, computed by the same rules that enforce it. */
export function effectivePermissions(agent: PolicyAgent): EffectivePermissionDto[] {
  return ACTION_CATEGORIES.map((category) => {
    const info = CATEGORY_INFO[category];
    const base = {
      category,
      label: info.label,
      description: info.description,
      risk: info.risk,
      available: info.available,
    };
    if (info.humanOnly) {
      return { ...base, decision: 'human_only' as const, reason: 'Always handed to you.' };
    }
    if (info.alwaysDenied) {
      return { ...base, decision: 'deny' as const, reason: 'Never allowed.' };
    }
    if (category.startsWith('network.') && agent.network.mode === 'off') {
      return {
        ...base,
        decision: 'deny' as const,
        reason: 'Internet access is off for this agent.',
      };
    }
    const unscopedRules = agent.rules.filter(
      (rule) => rule.category === category && !rule.pathPrefix && !rule.domain,
    );
    const scopedCount = agent.rules.filter(
      (rule) => rule.category === category && (rule.pathPrefix || rule.domain),
    ).length;
    let decision: Decision;
    let reason: string;
    if (unscopedRules.some((rule) => rule.decision === 'deny')) {
      decision = 'deny';
      reason = 'Blocked by a rule.';
    } else if (unscopedRules.some((rule) => rule.decision === 'ask')) {
      decision = 'ask';
      reason = 'A rule asks first.';
    } else if (unscopedRules.some((rule) => rule.decision === 'allow')) {
      decision = 'allow';
      reason = 'Allowed by a rule.';
    } else {
      decision = profileDecision(agent, category);
      reason = `${PROFILE_NAMES[agent.autonomy]} profile.`;
      if (category === 'network.fetch' && agent.network.mode === 'allowlist') {
        reason += ' Listed sites only.';
      } else if (
        decision === 'ask' &&
        category === 'network.fetch' &&
        agent.network.domains.length > 0 &&
        PROFILE_TRUSTS_ALLOWLIST[agent.autonomy]
      ) {
        reason += ' Listed sites are allowed without asking.';
      }
    }
    if (scopedCount > 0) {
      reason += ` ${scopedCount} scoped ${scopedCount === 1 ? 'rule' : 'rules'} also apply.`;
    }
    return { ...base, decision, reason };
  });
}
