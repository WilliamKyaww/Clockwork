# Autonomy and permissions

This is a core product requirement. This document defines:

- the action categories
- the autonomy profiles
- the rule and grant model
- the evaluation order
- the approval interface
- the enforcement boundaries

The implementation lives in `apps/server/src/permissions/`. The tests are `apps/server/src/permissions/*.test.ts` and `apps/server/test/security/*.test.ts`.

## 1. Principles

1. **The backend decides.** The UI only displays decisions. Every tool call is evaluated in the server immediately before execution, whatever the UI showed.
2. **Approval is not isolation.** Tools enforce their own boundaries (workspace roots, protected paths, network egress rules), even when the action was approved.
3. **Deterministic, explainable decisions.** Decisions depend on the tool, the action category, the resources, the agent's policy, the task's grants and the task's taint state. They never depend on instructions in model output or fetched content. Each decision carries a human-readable reason.
4. **Precedence is predictable.** The safety floor comes first, then deny, then ask, then grants, then the profile. A narrower allow cannot override a broader deny.
5. **Persistent approvals only where enforceable.** "Approve within scope" is offered only when the scope is mechanically checkable: a workspace path prefix, or an exact domain.
6. **No unrestricted mode by default.** No profile disables the safety floor.

## 2. Action categories

Each tool action maps to exactly one category. Some tools choose the category from their input; for example, `workspace.write_file` is `workspace.create` for a new file and `workspace.modify` for an existing one.

| Category | Meaning | Side effects | Risk | Availability |
| --- | --- | --- | --- | --- |
| `workspace.read` | List or read files inside the project's workspace roots | None | Low | MVP |
| `workspace.create` | Create a new file inside a workspace root | Local | Medium | MVP |
| `workspace.modify` | Overwrite or edit an existing file inside a workspace root | Local | Medium | MVP |
| `workspace.delete` | Delete a file inside a workspace root | Local, destructive | High | Planned |
| `memory.read` | Search memory in the permitted scopes | None | Low | MVP |
| `memory.write` | Propose a memory item. It stays inactive until the user approves it. | Local, pending only | Low | MVP |
| `network.fetch` | Fetch a public web page | Reads external content (untrusted); the URL can carry data out | Medium | MVP |
| `network.search` | Query the search service the owner set up (SearXNG or Brave) | Reads external content (untrusted); the query can carry data out | Medium | Built ([D-023](../../DECISIONS.md#d-023-web-search-goes-through-one-service-the-owner-chooses-checked-like-a-site)) |
| `shell.exec` | Run a command in an isolated sandbox | Local, in the sandbox | High | Planned (needs a verified sandbox) |
| `software.install` | Install packages or software | Local and external | High | Planned |
| `message.send` | Send email or messages to other people | External | High | Planned (integrations) |
| `content.publish` | Publish content publicly | External | High | Planned |
| `purchase` | Purchases or financial transactions | External, financial | Critical | **Human-only** |
| `account.security` | Change passwords, 2FA or account security settings | External | Critical | **Human-only** |
| `secrets.access` | Read credentials, API keys or secret files | — | Critical | **Always denied** |

## 3. Autonomy profiles

A profile is a preset that gives each category a default decision. Agents choose a profile. **Custom** starts from any preset and overrides individual categories. Overrides cannot weaken the safety floor.

| Category | Manual | Supervised | Autonomous within boundaries |
| --- | --- | --- | --- |
| `workspace.read` | Allow ¹ | Allow | Allow |
| `memory.read` | Allow ¹ | Allow | Allow |
| `memory.write` (proposal) | Ask | Allow | Allow |
| `workspace.create` | Ask | Allow | Allow |
| `workspace.modify` | Ask | Allow | Allow |
| `workspace.delete` | Ask | Ask | Ask |
| `network.fetch` | Ask | Allow only for allow-listed domains; ask for others | Allow, under the network policy |
| `network.search` | Ask | Allow | Allow |
| `shell.exec` | Ask | Ask | Allow in a sandbox, under command rules |
| `software.install` | Ask | Ask | Ask |
| `message.send`, `content.publish` | Ask | Ask | Ask |
| `purchase`, `account.security` | Human-only | Human-only | Human-only |
| `secrets.access` | Deny | Deny | Deny |

¹ Attaching a workspace or memory scope to a project is the user's explicit authorisation for read-only internal operations. Setting Manual's *Ask before reading* option changes these reads to Ask.

**Recommended defaults:**

- A new agent starts on **Supervised**.
- An agent that the user creates only for chat can choose *No tools*. This is the safest option.

### Summary copy shown in the UI

- **Manual:** "Asks before every action that changes anything or reaches the internet."
- **Supervised:** "Works freely inside its workspace. Asks before deleting, running commands, or visiting sites you haven't approved."
- **Autonomous within boundaries:** "Works without asking inside the limits you set. Still asks before destructive or outward-facing actions."
- **Custom:** "You choose allow, ask or deny for each kind of action."

## 4. Network policy

Each agent has a network policy:

```ts
network: {
  mode: 'off' | 'allowlist' | 'public';
  domains: string[];
}
```

| Mode | Effect |
| --- | --- |
| `off` | Network tools are not offered to the model, and calls are denied. |
| `allowlist` | Only the listed domains (and their subdomains) can be fetched. |
| `public` | Any public host. Private, loopback, link-local and similar addresses are **always** refused by the fetcher, in every mode. |

## 5. Rules and grants

### Agent rules

Rules are persistent and configured per agent:

```ts
{ category, decision: 'allow' | 'ask' | 'deny', scope?: { pathPrefix?: string; domain?: string } }
```

Examples:

- `deny workspace.modify pathPrefix "contracts/"`
- `allow network.fetch domain "docs.python.org"`

Among the rules that match a call, deny beats ask, and ask beats allow.

### Grants from approvals

| Choice | Scope | Stored as |
| --- | --- | --- |
| Approve once | This tool call only, identified by `tool_call_id` | The approval record |
| Approve for this task | Same category and same scope until the task ends, for example "files under `docs/`" or "domain `example.com`" | A `permission_grants` row with `task_id` |
| Approve within scope | A persistent agent rule `allow` with a path-prefix or domain scope | A row in `agent_rules` |

*Approve within scope* is offered only for `workspace.create`, `workspace.modify`, `network.fetch` and `network.search` (scoped to the search service's address). It is never offered for:

- delete, shell, install, send, publish or human-only categories
- escalations caused by the taint guard (§6)

It is offered when the unattended guard asks, because a rule scoped to a folder or site is exactly the advance permission that guard looks for (D-018).

## 6. Safety floor and guards

The floor is not configurable.

1. **Always denied:**
   - `secrets.access`
   - reading or writing protected paths (`permissions/protected-paths.ts`):
     - `.env` and `.env.*`
     - key and keystore files: `*.pem`, `*.key`, `*.p12`, `*.pfx`, `*.kdbx`, `*.keystore`, `*.jks`, `*.ppk`
     - private keys `id_rsa`, `id_dsa`, `id_ecdsa`, `id_ed25519` (public `.pub` keys are not secret)
     - anything inside `.ssh/`, `.aws/`, `.gnupg/`, `.azure/`, `.kube/` or `.docker/`
     - `.npmrc`, `.pypirc`, `.netrc`, `.git-credentials`, `credentials`, `credentials.json`, and `secret(s).json`, `.yaml`, `.yml` or `.toml`
   - writing inside `.git/` or `.clockwork/`
2. **Human-only:** `purchase` and `account.security` are denied, with a message telling the agent to hand the step to the user.
3. **Outside workspace roots:** every file access outside the project's workspace roots is denied. The tools enforce this as well.
4. **Rule-of-Two guard (taint).** Each task tracks two flags:
   - `untrustedInput`: set after `network.fetch`, `network.search`, or reading from a workspace marked untrusted
   - `privateData`: set after `workspace.read` or `memory.read`

   The guard escalates an allowed action to **ask** in two cases:
   - *Untrusted input is set:* for `workspace.create`, `workspace.modify`, `workspace.delete`, `shell.exec`, `software.install`, `message.send` and `content.publish`
   - *Untrusted input and private data are both set:* additionally for `network.fetch` and `network.search`, because the address or the query is an exfiltration channel

   `workspace.create` is escalated as well. A new file cannot overwrite existing work, but a planted file can run code later: a `conftest.py`, a CI workflow, an editor task or a build script (see D-015).
5. **Unattended guard.** Scheduled runs have nobody present (D-018). In them, an action above low risk is escalated to ask unless one of these covers it:
   - an agent allow rule scoped to a folder (`pathPrefix`) or a site (`domain`); an unscoped allow rule does not count
   - a site on the agent's internet list (`allowlisted_domain`)

   The taint guard (4) is checked first and still applies. A request from an unattended run lapses after 24 hours (`UNATTENDED_APPROVAL_HOURS`) and is then treated as denied: the tool call is recorded as denied, the agent is told that nobody approved it, and the task continues.

## 7. Evaluation order

```
evaluate(call):
  1. floor deny?                          → DENY  (reason: floor rule)
  2. tool not enabled for agent?          → DENY  (reason: tool disabled)
  3. matching agent rules: any deny?      → DENY  (reason: rule)
  4. decision := matching ask/allow rule, else profile default for category
  5. guards escalate an ALLOW?            → decision := ASK (reason: guard)
  6. decision is ASK and either
       an approval exists for this exact call, or
       a task grant matches category and scope
                                          → ALLOW (reason: approval or grant)
  7. return decision with reason, risk and the matched rule or grant
```

The engine is a pure function (`permissions/engine.ts`). Its inputs are:

- the agent's policy
- the task's grants and taint
- the call's category and resources
- the run mode (attended or unattended)

Its output is `{ decision, reason, risk, source }`. The runtime records every decision as a `permission.decision` task event and in the audit log.

## 8. Approval requests

An approval card shows:

1. **The proposed action**, for example "Modify file `docs/report.md`".
2. **Why approval is needed**, from the policy, for example "Supervised profile: this site is not on the agent's allow-list". It also states any taint escalation in plain language.
3. **The agent's stated purpose.** This is the optional `purpose` argument, which every tool accepts, labelled "Stated by the agent (unverified)".
4. **The resources affected:** paths or URLs.
5. **The exact operation:** arguments, and for file writes the new content with a diff against the current content.
6. **Expected side effects**, from the tool definition.
7. **The risk level**, from the category.
8. **The choices:** Approve once, Approve for this task, Approve within scope (only when eligible), Deny, and Cancel task.
9. **For an unattended run,** when the request lapses if nobody decides.

A denial is returned to the model as a structured tool result: `{ "denied": true, "reason": "…" }`. The agent can then adapt or stop.

## 9. Emergency stop

- Every running task has **Stop**. It aborts the in-flight model request and prevents any further tool calls.
- Settings has **Pause all agents**. It stops the worker from claiming tasks, and running tasks stop at their next step boundary.

## 10. Effective-permissions view

The agent page shows the result of evaluating each category with the agent's policy: allow, ask, deny or human-only. It also shows the network mode and domains, the workspace roots (through the project), and the enabled tools. This view is computed by the same engine that enforces the policy, so it cannot drift from the real behaviour.
