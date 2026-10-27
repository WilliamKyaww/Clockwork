/**
 * The permission vocabulary shared by the server (which enforces it) and the
 * interface (which explains it). See docs/PRD/autonomy-and-permissions.md.
 */

export const ACTION_CATEGORIES = [
  'workspace.read',
  'workspace.create',
  'workspace.modify',
  'workspace.delete',
  'memory.read',
  'memory.write',
  'network.fetch',
  'network.search',
  'shell.exec',
  'software.install',
  'message.send',
  'content.publish',
  'purchase',
  'account.security',
  'secrets.access',
] as const;
export type ActionCategory = (typeof ACTION_CATEGORIES)[number];

export type Decision = 'allow' | 'ask' | 'deny';
export type RiskLevel = 'low' | 'medium' | 'high' | 'critical';
export type SideEffectClass = 'none' | 'local' | 'external';

export interface CategoryInfo {
  label: string;
  /** The action as a gerund for sentences, e.g. "changing existing files". */
  gerund: string;
  description: string;
  risk: RiskLevel;
  sideEffects: SideEffectClass;
  /** Never allowed for an agent; the step is handed to the user. */
  humanOnly: boolean;
  /** Never allowed in any profile. */
  alwaysDenied: boolean;
  /** Whether any built-in tool performs this action yet. */
  available: boolean;
}

export const CATEGORY_INFO: Record<ActionCategory, CategoryInfo> = {
  'workspace.read': {
    label: 'Read workspace files',
    gerund: 'reading workspace files',
    description: 'List and read files in the project’s workspace folders.',
    risk: 'low',
    sideEffects: 'none',
    humanOnly: false,
    alwaysDenied: false,
    available: true,
  },
  'workspace.create': {
    label: 'Create files',
    gerund: 'creating files',
    description: 'Create new files inside a workspace folder.',
    risk: 'medium',
    sideEffects: 'local',
    humanOnly: false,
    alwaysDenied: false,
    available: true,
  },
  'workspace.modify': {
    label: 'Change existing files',
    gerund: 'changing existing files',
    description: 'Overwrite or edit files that already exist in a workspace folder.',
    risk: 'medium',
    sideEffects: 'local',
    humanOnly: false,
    alwaysDenied: false,
    available: true,
  },
  'workspace.delete': {
    label: 'Delete files',
    gerund: 'deleting files',
    description: 'Delete files inside a workspace folder.',
    risk: 'high',
    sideEffects: 'local',
    humanOnly: false,
    alwaysDenied: false,
    available: false,
  },
  'memory.read': {
    label: 'Search memory',
    gerund: 'searching memory',
    description: 'Search memories in the scopes this task may use.',
    risk: 'low',
    sideEffects: 'none',
    humanOnly: false,
    alwaysDenied: false,
    available: true,
  },
  'memory.write': {
    label: 'Propose memories',
    gerund: 'proposing memories',
    description: 'Suggest something to remember. You review every proposal before it is used.',
    risk: 'low',
    sideEffects: 'local',
    humanOnly: false,
    alwaysDenied: false,
    available: true,
  },
  'network.fetch': {
    label: 'Visit web pages',
    gerund: 'visiting web pages',
    description: 'Fetch public web pages. Their content is treated as untrusted.',
    risk: 'medium',
    sideEffects: 'external',
    humanOnly: false,
    alwaysDenied: false,
    available: true,
  },
  'network.search': {
    label: 'Search the web',
    gerund: 'searching the web',
    description:
      'Send queries to the search service set up in Settings. The results are treated as untrusted.',
    risk: 'medium',
    sideEffects: 'external',
    humanOnly: false,
    alwaysDenied: false,
    available: true,
  },
  'shell.exec': {
    label: 'Run commands',
    gerund: 'running commands',
    description: 'Run commands inside an isolated sandbox. Never on this computer directly.',
    risk: 'high',
    sideEffects: 'local',
    humanOnly: false,
    alwaysDenied: false,
    available: false,
  },
  'software.install': {
    label: 'Install software',
    gerund: 'installing software',
    description: 'Install packages or programs.',
    risk: 'high',
    sideEffects: 'external',
    humanOnly: false,
    alwaysDenied: false,
    available: false,
  },
  'message.send': {
    label: 'Send messages',
    gerund: 'sending messages',
    description: 'Send email or messages to other people.',
    risk: 'high',
    sideEffects: 'external',
    humanOnly: false,
    alwaysDenied: false,
    available: false,
  },
  'content.publish': {
    label: 'Publish content',
    gerund: 'publishing content',
    description: 'Publish content where others can see it.',
    risk: 'high',
    sideEffects: 'external',
    humanOnly: false,
    alwaysDenied: false,
    available: false,
  },
  purchase: {
    label: 'Make purchases',
    gerund: 'making purchases',
    description: 'Spend money or move funds. Always handed to you.',
    risk: 'critical',
    sideEffects: 'external',
    humanOnly: true,
    alwaysDenied: false,
    available: false,
  },
  'account.security': {
    label: 'Change account security',
    gerund: 'changing account security',
    description: 'Change passwords, two-factor settings or account access. Always handed to you.',
    risk: 'critical',
    sideEffects: 'external',
    humanOnly: true,
    alwaysDenied: false,
    available: false,
  },
  'secrets.access': {
    label: 'Read credentials',
    gerund: 'reading credentials',
    description: 'Read API keys, passwords or secret files. Never allowed.',
    risk: 'critical',
    sideEffects: 'none',
    humanOnly: false,
    alwaysDenied: true,
    available: false,
  },
};

export const AUTONOMY_PROFILES = ['manual', 'supervised', 'autonomous', 'custom'] as const;
export type AutonomyProfile = (typeof AUTONOMY_PROFILES)[number];
export type PresetProfile = Exclude<AutonomyProfile, 'custom'>;

export const PROFILE_INFO: Record<AutonomyProfile, { label: string; summary: string }> = {
  manual: {
    label: 'Manual',
    summary: 'Asks before every action that changes anything or reaches the internet.',
  },
  supervised: {
    label: 'Supervised',
    summary:
      'Works freely inside its workspace. Asks before deleting, running commands or visiting sites you have not approved.',
  },
  autonomous: {
    label: 'Autonomous within boundaries',
    summary:
      'Works without asking inside the limits you set. Still asks before destructive or outward-facing actions.',
  },
  custom: {
    label: 'Custom',
    summary: 'You choose allow, ask or deny for each kind of action.',
  },
};

/** Default decision per category for each preset profile. The safety floor still applies on top. */
export const PROFILE_DEFAULTS: Record<PresetProfile, Record<ActionCategory, Decision>> = {
  manual: {
    'workspace.read': 'allow',
    'workspace.create': 'ask',
    'workspace.modify': 'ask',
    'workspace.delete': 'ask',
    'memory.read': 'allow',
    'memory.write': 'ask',
    'network.fetch': 'ask',
    'network.search': 'ask',
    'shell.exec': 'ask',
    'software.install': 'ask',
    'message.send': 'ask',
    'content.publish': 'ask',
    purchase: 'deny',
    'account.security': 'deny',
    'secrets.access': 'deny',
  },
  supervised: {
    'workspace.read': 'allow',
    'workspace.create': 'allow',
    'workspace.modify': 'allow',
    'workspace.delete': 'ask',
    'memory.read': 'allow',
    'memory.write': 'allow',
    'network.fetch': 'ask',
    'network.search': 'allow',
    'shell.exec': 'ask',
    'software.install': 'ask',
    'message.send': 'ask',
    'content.publish': 'ask',
    purchase: 'deny',
    'account.security': 'deny',
    'secrets.access': 'deny',
  },
  autonomous: {
    'workspace.read': 'allow',
    'workspace.create': 'allow',
    'workspace.modify': 'allow',
    'workspace.delete': 'ask',
    'memory.read': 'allow',
    'memory.write': 'allow',
    'network.fetch': 'allow',
    'network.search': 'allow',
    'shell.exec': 'allow',
    'software.install': 'ask',
    'message.send': 'ask',
    'content.publish': 'ask',
    purchase: 'deny',
    'account.security': 'deny',
    'secrets.access': 'deny',
  },
};

/** Categories where "approve within scope" can be enforced mechanically (path prefix or exact domain). */
export const SCOPE_GRANTABLE: ReadonlySet<ActionCategory> = new Set([
  'workspace.create',
  'workspace.modify',
  'network.fetch',
  // Scoped to the search service's host, which every query goes to.
  'network.search',
]);

/** Categories where "approve for this task" is offered. */
export const TASK_GRANTABLE: ReadonlySet<ActionCategory> = new Set([
  'workspace.read',
  'workspace.create',
  'workspace.modify',
  'network.fetch',
  'network.search',
  'memory.read',
  'memory.write',
]);

export interface NetworkPolicy {
  /** `off`: no network tools; `allowlist`: listed domains only; `public`: any public host. */
  mode: 'off' | 'allowlist' | 'public';
  /** Domains (and their subdomains) the agent may visit without asking, where its profile allows. */
  domains: string[];
}

export type EffectiveDecision = Decision | 'human_only';

export interface EffectivePermissionDto {
  category: ActionCategory;
  label: string;
  description: string;
  risk: RiskLevel;
  decision: EffectiveDecision;
  reason: string;
  available: boolean;
}
