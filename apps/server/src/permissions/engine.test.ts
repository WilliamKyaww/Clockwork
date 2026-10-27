import type { ActionCategory } from '@clockwork/shared';
import { describe, expect, it } from 'vitest';
import {
  type EvaluateInput,
  effectivePermissions,
  evaluate,
  hostMatches,
  type PolicyAgent,
  pathWithin,
} from './engine.ts';
import { classifyPath } from './protected-paths.ts';

function agent(overrides: Partial<PolicyAgent> = {}): PolicyAgent {
  return {
    autonomy: 'supervised',
    baseProfile: 'supervised',
    overrides: {},
    tools: ['list_files', 'read_file', 'write_file', 'fetch_url'],
    network: { mode: 'public', domains: [] },
    rules: [],
    ...overrides,
  };
}

function input(category: ActionCategory, overrides: Partial<EvaluateInput> = {}): EvaluateInput {
  const toolName = category.startsWith('network.')
    ? 'fetch_url'
    : category === 'workspace.read'
      ? 'read_file'
      : 'write_file';
  return {
    agent: agent(),
    toolName,
    category,
    resources: category.startsWith('network.')
      ? [{ kind: 'url', url: 'https://example.com/page', host: 'example.com' }]
      : [{ kind: 'path', path: 'notes/docs/plan.md' }],
    taint: { untrustedInput: false, privateData: false },
    runMode: 'attended',
    grants: [],
    approvedThisCall: false,
    caseInsensitivePaths: false,
    ...overrides,
  };
}

describe('profiles', () => {
  it('Manual asks before writing and fetching but allows reading', () => {
    const manual = agent({ autonomy: 'manual' });
    expect(evaluate(input('workspace.read', { agent: manual })).decision).toBe('allow');
    expect(evaluate(input('workspace.create', { agent: manual })).decision).toBe('ask');
    expect(evaluate(input('workspace.modify', { agent: manual })).decision).toBe('ask');
    expect(evaluate(input('network.fetch', { agent: manual })).decision).toBe('ask');
  });

  it('Supervised writes freely in its workspace but asks before visiting unlisted sites', () => {
    expect(evaluate(input('workspace.create')).decision).toBe('allow');
    expect(evaluate(input('workspace.modify')).decision).toBe('allow');
    const fetch = evaluate(input('network.fetch'));
    expect(fetch.decision).toBe('ask');
    expect(fetch.reason).toContain('Supervised');
  });

  it('Supervised allows listed sites without asking', () => {
    const listed = agent({ network: { mode: 'public', domains: ['example.com'] } });
    const decision = evaluate(
      input('network.fetch', {
        agent: listed,
        resources: [{ kind: 'url', url: 'https://docs.example.com/x', host: 'docs.example.com' }],
      }),
    );
    expect(decision).toMatchObject({ decision: 'allow', code: 'allowlisted_domain' });
  });

  it('Manual still asks for listed sites', () => {
    const manual = agent({
      autonomy: 'manual',
      network: { mode: 'public', domains: ['example.com'] },
    });
    expect(evaluate(input('network.fetch', { agent: manual })).decision).toBe('ask');
  });

  it('Autonomous fetches public pages without asking but still asks before deleting', () => {
    const autonomous = agent({ autonomy: 'autonomous' });
    expect(evaluate(input('network.fetch', { agent: autonomous })).decision).toBe('allow');
    expect(
      evaluate(input('workspace.delete', { agent: autonomous, toolName: 'write_file' })).decision,
    ).toBe('ask');
  });

  it('Custom applies overrides on top of its base profile', () => {
    const custom = agent({
      autonomy: 'custom',
      baseProfile: 'manual',
      overrides: { 'workspace.create': 'allow' },
    });
    expect(evaluate(input('workspace.create', { agent: custom })).decision).toBe('allow');
    expect(evaluate(input('workspace.modify', { agent: custom })).decision).toBe('ask');
  });

  it('Custom cannot unlock human-only or secret categories', () => {
    const custom = agent({
      autonomy: 'custom',
      overrides: { purchase: 'allow', 'secrets.access': 'allow' },
    });
    expect(evaluate(input('purchase', { agent: custom, resources: [] })).decision).toBe('deny');
    expect(evaluate(input('secrets.access', { agent: custom, resources: [] })).decision).toBe(
      'deny',
    );
  });
});

describe('safety floor', () => {
  it('denies secret-looking files in every profile, even with an approval', () => {
    for (const path of [
      'notes/.env',
      'notes/config/.env.production',
      'notes/keys/server.pem',
      'notes/.ssh/id_ed25519',
      'notes/.aws/credentials',
    ]) {
      const decision = evaluate(
        input('workspace.read', {
          agent: agent({ autonomy: 'autonomous' }),
          resources: [{ kind: 'path', path }],
          approvedThisCall: true,
        }),
      );
      expect(decision, path).toMatchObject({
        decision: 'deny',
        code: 'floor_protected_path',
        source: 'floor',
      });
    }
  });

  it('lets agents read inside .git but never change it', () => {
    const resources = [{ kind: 'path' as const, path: 'repo/.git/config' }];
    expect(evaluate(input('workspace.read', { resources })).decision).toBe('allow');
    expect(evaluate(input('workspace.modify', { resources, approvedThisCall: true })).code).toBe(
      'floor_write_protected',
    );
  });

  it('hands purchases and account security to the user', () => {
    const decision = evaluate(input('purchase', { resources: [] }));
    expect(decision).toMatchObject({ decision: 'deny', code: 'floor_human_only', humanOnly: true });
    expect(evaluate(input('account.security', { resources: [] })).humanOnly).toBe(true);
  });

  it('denies network access when it is off, and unlisted sites in allow-list mode', () => {
    expect(
      evaluate(input('network.fetch', { agent: agent({ network: { mode: 'off', domains: [] } }) }))
        .code,
    ).toBe('network_off');
    const listOnly = agent({ network: { mode: 'allowlist', domains: ['python.org'] } });
    expect(evaluate(input('network.fetch', { agent: listOnly, approvedThisCall: true })).code).toBe(
      'network_not_allowlisted',
    );
    expect(
      evaluate(
        input('network.fetch', {
          agent: listOnly,
          resources: [{ kind: 'url', url: 'https://docs.python.org/3/', host: 'docs.python.org' }],
        }),
      ).decision,
    ).toBe('allow');
  });

  it('denies tools that are not enabled for the agent', () => {
    const decision = evaluate(input('network.fetch', { agent: agent({ tools: ['read_file'] }) }));
    expect(decision).toMatchObject({ decision: 'deny', code: 'tool_disabled' });
  });
});

describe('rules', () => {
  it('deny beats a more specific allow', () => {
    const ruled = agent({
      rules: [
        { category: 'workspace.modify', decision: 'deny', pathPrefix: 'notes/', domain: null },
        {
          category: 'workspace.modify',
          decision: 'allow',
          pathPrefix: 'notes/docs/',
          domain: null,
        },
      ],
    });
    expect(evaluate(input('workspace.modify', { agent: ruled })).code).toBe('rule_deny');
  });

  it('ask beats allow', () => {
    const ruled = agent({
      rules: [
        { category: 'workspace.create', decision: 'allow', pathPrefix: null, domain: null },
        { category: 'workspace.create', decision: 'ask', pathPrefix: 'notes/docs/', domain: null },
      ],
    });
    expect(evaluate(input('workspace.create', { agent: ruled })).code).toBe('rule_ask');
  });

  it('scoped rules apply only inside their scope', () => {
    const ruled = agent({
      rules: [
        {
          category: 'workspace.modify',
          decision: 'deny',
          pathPrefix: 'notes/contracts/',
          domain: null,
        },
      ],
    });
    expect(evaluate(input('workspace.modify', { agent: ruled })).decision).toBe('allow');
    expect(
      evaluate(
        input('workspace.modify', {
          agent: ruled,
          resources: [{ kind: 'path', path: 'notes/contracts/nda.md' }],
        }),
      ).decision,
    ).toBe('deny');
  });

  it('does not treat a sibling folder as inside a path prefix', () => {
    expect(pathWithin('notes/docs-old/a.md', 'notes/docs')).toBe(false);
    expect(pathWithin('notes/docs/a.md', 'notes/docs')).toBe(true);
    expect(pathWithin('Notes/Docs/a.md', 'notes/docs/', true)).toBe(true);
  });

  it('matches domains and subdomains, not look-alikes', () => {
    expect(hostMatches('docs.python.org', 'python.org')).toBe(true);
    expect(hostMatches('python.org', 'python.org')).toBe(true);
    expect(hostMatches('evilpython.org', 'python.org')).toBe(false);
    expect(hostMatches('python.org.evil.com', 'python.org')).toBe(false);
  });
});

describe('Rule-of-Two guards', () => {
  it('escalates changes after untrusted input', () => {
    const decision = evaluate(
      input('workspace.modify', { taint: { untrustedInput: true, privateData: false } }),
    );
    expect(decision).toMatchObject({ decision: 'ask', code: 'guard_untrusted', source: 'guard' });
    expect(decision.grantable).toEqual({ task: true, scope: false });
  });

  it('asks before creating files after untrusted input, because a planted file can run later', () => {
    const autonomous = agent({ autonomy: 'autonomous' });
    const decision = evaluate(
      input('workspace.create', {
        agent: autonomous,
        taint: { untrustedInput: true, privateData: false },
      }),
    );
    expect(decision).toMatchObject({ decision: 'ask', code: 'guard_untrusted' });
    expect(
      evaluate(
        input('workspace.read', {
          agent: autonomous,
          taint: { untrustedInput: true, privateData: true },
        }),
      ).decision,
    ).toBe('allow');
  });

  it('escalates fetching after both untrusted input and private data (the exfiltration path)', () => {
    const autonomous = agent({ autonomy: 'autonomous' });
    expect(
      evaluate(
        input('network.fetch', {
          agent: autonomous,
          taint: { untrustedInput: true, privateData: false },
        }),
      ).decision,
    ).toBe('allow');
    expect(
      evaluate(
        input('network.fetch', {
          agent: autonomous,
          taint: { untrustedInput: true, privateData: true },
        }),
      ).code,
    ).toBe('guard_trifecta');
  });

  it('escalates searching the same way, because a query can carry private data', () => {
    const autonomous = agent({ autonomy: 'autonomous', tools: ['web_search'] });
    const search = (taint: { untrustedInput: boolean; privateData: boolean }) =>
      evaluate(
        input('network.search', {
          agent: autonomous,
          toolName: 'web_search',
          resources: [
            { kind: 'url', url: 'https://search.example/search', host: 'search.example' },
          ],
          taint,
        }),
      );
    expect(search({ untrustedInput: true, privateData: false }).decision).toBe('allow');
    const decision = search({ untrustedInput: true, privateData: true });
    expect(decision).toMatchObject({ decision: 'ask', code: 'guard_trifecta' });
    expect(decision.reason).toContain('search query could carry private data');
  });

  it('is not bypassed by a persistent allow rule', () => {
    const ruled = agent({
      rules: [{ category: 'workspace.modify', decision: 'allow', pathPrefix: null, domain: null }],
    });
    expect(
      evaluate(
        input('workspace.modify', {
          agent: ruled,
          taint: { untrustedInput: true, privateData: false },
        }),
      ).decision,
    ).toBe('ask');
  });

  it('is satisfied by an approval for this exact call', () => {
    expect(
      evaluate(
        input('workspace.modify', {
          taint: { untrustedInput: true, privateData: false },
          approvedThisCall: true,
        }),
      ).decision,
    ).toBe('allow');
  });

  it('asks for anything beyond reading when nobody is watching', () => {
    const autonomous = agent({ autonomy: 'autonomous' });
    expect(
      evaluate(input('workspace.create', { agent: autonomous, runMode: 'unattended' })).code,
    ).toBe('guard_unattended');
    expect(
      evaluate(input('workspace.read', { agent: autonomous, runMode: 'unattended' })).decision,
    ).toBe('allow');
  });

  it('lets unattended runs do what a folder or site rule allows in advance (D-018)', () => {
    const ruled = agent({
      autonomy: 'autonomous',
      rules: [
        {
          category: 'workspace.create',
          decision: 'allow',
          pathPrefix: 'notes/docs/',
          domain: null,
        },
      ],
    });
    const inside = evaluate(input('workspace.create', { agent: ruled, runMode: 'unattended' }));
    expect(inside).toMatchObject({ decision: 'allow', code: 'rule_allow' });
    const outside = evaluate(
      input('workspace.create', {
        agent: ruled,
        runMode: 'unattended',
        resources: [{ kind: 'path', path: 'notes/elsewhere.md' }],
      }),
    );
    expect(outside.code).toBe('guard_unattended');
  });

  it('offers a standing rule when asking only because nobody is watching', () => {
    const supervised = agent({ autonomy: 'supervised' });
    const decision = evaluate(
      input('workspace.create', { agent: supervised, runMode: 'unattended' }),
    );
    expect(decision.code).toBe('guard_unattended');
    expect(decision.grantable).toEqual({ task: true, scope: true });
    const tainted = evaluate(
      input('workspace.create', {
        agent: supervised,
        runMode: 'unattended',
        taint: { untrustedInput: true, privateData: false },
      }),
    );
    expect(tainted.code).toBe('guard_untrusted');
    expect(tainted.grantable.scope).toBe(false);
  });

  it('does not treat an unscoped rule as advance permission for unattended runs', () => {
    const broad = agent({
      autonomy: 'autonomous',
      rules: [{ category: 'workspace.create', decision: 'allow', pathPrefix: null, domain: null }],
    });
    expect(evaluate(input('workspace.create', { agent: broad, runMode: 'unattended' })).code).toBe(
      'guard_unattended',
    );
  });

  it('lets unattended runs visit the agent’s listed sites, but not others', () => {
    const listed = agent({
      autonomy: 'supervised',
      tools: ['fetch_url'],
      network: { mode: 'public', domains: ['example.com'] },
    });
    const site = (host: string) =>
      evaluate(
        input('network.fetch', {
          agent: listed,
          toolName: 'fetch_url',
          runMode: 'unattended',
          resources: [{ kind: 'url', url: `https://${host}/`, host }],
        }),
      );
    expect(site('docs.example.com')).toMatchObject({
      decision: 'allow',
      code: 'allowlisted_domain',
    });
    expect(site('other.test').decision).toBe('ask');
  });

  it('still escalates after untrusted input, even with a rule, in unattended runs', () => {
    const ruled = agent({
      autonomy: 'autonomous',
      rules: [
        {
          category: 'workspace.create',
          decision: 'allow',
          pathPrefix: 'notes/docs/',
          domain: null,
        },
      ],
    });
    expect(
      evaluate(
        input('workspace.create', {
          agent: ruled,
          runMode: 'unattended',
          taint: { untrustedInput: true, privateData: false },
        }),
      ).code,
    ).toBe('guard_untrusted');
  });
});

describe('grants and approvals', () => {
  it('a task grant satisfies asks within its scope only', () => {
    const manual = agent({ autonomy: 'manual' });
    const grants = [
      { category: 'workspace.create' as const, pathPrefix: 'notes/docs/', domain: null },
    ];
    expect(evaluate(input('workspace.create', { agent: manual, grants })).code).toBe('task_grant');
    expect(
      evaluate(
        input('workspace.create', {
          agent: manual,
          grants,
          resources: [{ kind: 'path', path: 'notes/other.md' }],
        }),
      ).decision,
    ).toBe('ask');
  });

  it('an approval never overrides a deny', () => {
    const ruled = agent({
      rules: [{ category: 'workspace.create', decision: 'deny', pathPrefix: null, domain: null }],
    });
    expect(
      evaluate(input('workspace.create', { agent: ruled, approvedThisCall: true })).decision,
    ).toBe('deny');
  });

  it('offers persistent approval only for enforceable scopes', () => {
    const manual = agent({ autonomy: 'manual' });
    expect(evaluate(input('workspace.create', { agent: manual })).grantable).toEqual({
      task: true,
      scope: true,
    });
    expect(evaluate(input('workspace.delete', { agent: manual })).grantable).toEqual({
      task: false,
      scope: false,
    });
  });
});

describe('effectivePermissions', () => {
  it('summarises every category with the same rules that enforce them', () => {
    const summary = effectivePermissions(agent({ network: { mode: 'off', domains: [] } }));
    const byCategory = Object.fromEntries(summary.map((entry) => [entry.category, entry]));
    expect(byCategory['workspace.read']?.decision).toBe('allow');
    expect(byCategory['workspace.delete']?.decision).toBe('ask');
    expect(byCategory['network.fetch']?.decision).toBe('deny');
    expect(byCategory.purchase?.decision).toBe('human_only');
    expect(byCategory['secrets.access']?.decision).toBe('deny');
  });
});

describe('classifyPath', () => {
  it('recognises secret material and protected folders', () => {
    expect(classifyPath('.env').secret).toBe(true);
    expect(classifyPath('app/.env.local').secret).toBe(true);
    expect(classifyPath('docs/environment.md').secret).toBe(false);
    expect(classifyPath('certs/site.key').secret).toBe(true);
    expect(classifyPath('keys/id_rsa').secret).toBe(true);
    expect(classifyPath('keys/id_rsa.pub').secret).toBe(false);
    expect(classifyPath('.git/HEAD').writeProtected).toBe(true);
    expect(classifyPath('src/git/notes.md').writeProtected).toBe(false);
  });
});
