# Feature catalogue

Overlapping features from the five reference products, and from the categories in the brief, are consolidated into 17 capabilities. Each entry records:

- what the capability does
- where it is publicly documented
- why it matters
- its technical requirements
- Clockwork's approach
- its security implications
- its phase

Source IDs refer to [sources.md](sources.md). Phases refer to [docs/checklists](../checklists/README.md).

**Phase key:** **MVP** means Phases 01–05. **Later** means Phases 06–08. **Excluded** means deliberately out of scope for now.

---

## C1 — Conversation and chat

- **What:** multi-turn chat with a model.
  - Streamed responses, persistent history and a model picker.
  - Stopping generation and retrying.
- **Seen in:** all products. dots and Muse are reached through chat and messaging apps [S13, S20]. Grok Bot through desktop, mobile and voice [S31].
- **Why:** chat is the primary control surface, even for agents.
- **Requirements:**
  - Streaming transport.
  - Message persistence that does not depend on the browser.
  - Cancellation.
  - Markdown rendering.
- **Approach:**
  - Server-side generation streamed over SSE, with deltas persisted incrementally.
  - The browser can disconnect and reconnect without losing output.
- **Security:**
  - Rendered model output is untrusted. Render Markdown without raw HTML.
  - Show which provider and upstream model received each request.
- **Phase:** MVP (Phase 02).

## C2 — Persistent agents and agent management

- **What:** named agents with their own instructions, model, tools, autonomy profile, limits and enabled state. They can be created, duplicated, paused and deleted.
- **Seen in:** dots (a profile per dot), Grok Bot (named Bots, templates) and Muse (a single personal agent) [S13, S31, S20].
- **Why:** it allows reusable, bounded roles, such as a "research analyst" with read-only web access.
- **Requirements:**
  - Persisted configuration.
  - A versioned audit of configuration changes.
  - Each agent's effective permissions computed in the backend.
- **Approach:**
  - An `agents` table with zod-validated config.
  - The effective-permission view is computed by the same engine that enforces it.
- **Security:**
  - Agents are **not** a security boundary unless the backend enforces their scopes. Grok Bot's docs warn about exactly this for its shared computer [S30].
  - Clockwork scopes workspaces and memory per project and agent.
- **Phase:** MVP (Phase 03).

## C3 — Task execution runtime (plan, act, observe)

- **What:** the agent receives an objective and calls tools in a loop until it finishes, fails, is cancelled or needs approval.
  - It produces a completion summary or a report of what failed and what remains.
- **Seen in:** all five products. Codex and Claude Code document approval-gated tool loops [S40, S50].
- **Why:** this is the core of "agent", not "chat".
- **Requirements:**
  - Tool-call normalisation across providers.
  - Argument validation.
  - Step checkpointing.
  - Budgets for model calls, tokens and wall time.
  - Cancellation.
  - Truthful status events.
- **Approach:**
  - A database-backed task state machine.
  - Every model call and tool call is recorded as an append-only `task_event`.
  - Tool calls are persisted with their own status, so a run can resume from the last completed step.
  - This is the checkpoint and resume pattern documented by LangGraph [S72], implemented directly on SQLite.
- **Security:**
  - The permission engine checks each tool call independently of model output.
  - Retries never repeat a side-effecting tool call automatically.
- **Phase:** MVP (Phase 03).

## C4 — Background, long-running and scheduled work

- **What:**
  - Tasks continue without an open chat.
  - Schedules and recurring routines.
  - Event triggers.
  - Resumption after restart.
  - Completion and attention notifications.
- **Seen in:**
  - dots: automations (reported), and proactive research restricted to read-only tools [S13, S16].
  - Grok Bot: routines; background approvals expire after about ten minutes [S30, S31].
  - Muse: "keeps working after people close the app" [S20].
- **Why:** much of an agent's value is unattended work, such as monitoring, scheduled research and long jobs.
- **Requirements:**
  - Durable queue with leases.
  - Heartbeats.
  - Recovery of runs whose lease has expired.
  - A scheduler.
  - Notification channels.
  - Honest labelling of where work runs.
- **Approach:**
  - An in-process worker leases tasks from SQLite. On restart, expired leases are requeued and resumed from their checkpoint.
  - Schedules (cron expressions) create tasks.
  - In-app notifications come first, with OS notifications later.
  - The UI states that local tasks stop when the computer sleeps or the app closes.
- **Security:**
  - Unattended runs get a stricter default (Rule of Two [S60]). External or state-changing actions need approval when nobody is watching.
  - Background approvals expire.
- **Phase:** worker and resumption are MVP (Phase 03). Scheduling and notifications are Later (Phase 06).

## C5 — Autonomy profiles, permissions and approvals

- **What:**
  - Selectable autonomy profiles.
  - Action-level rules (allow, ask, deny).
  - Approval requests showing action, reason, resources, operation, side effects and risk.
  - Scoped approvals.
  - Human-only actions.
  - Emergency stop.
- **Seen in:**
  - dots: Custom Rules with four behaviours, Auto-review, human-only actions [S16].
  - Grok Bot: approval cards with *Allow once*, *Always allow* and *Deny*; *Ask first* wins [S30].
  - Muse: Sentinel [S20].
  - Codex: sandbox modes and approval policies [S40].
  - Claude Code: modes, and deny, ask, allow precedence [S50].
  - goose: Auto, Manual, Smart and Chat-only modes [S66].
- **Why:** this is the brief's core requirement. It lets the user trade convenience for control per agent and per action.
- **Requirements:**
  - A backend policy engine.
  - Persisted approvals and grants.
  - Scope enforcement.
  - Taint tracking for untrusted input.
  - Expiry.
  - An audit trail.
- **Approach:** see [autonomy-and-permissions.md](../PRD/autonomy-and-permissions.md).
  - Four profiles: Manual, Supervised, Autonomous within boundaries, and Custom.
  - Profiles are presets over action categories.
  - Order of precedence: safety floor, then deny, then ask, then grants, then profile defaults.
- **Security:**
  - Approval is not isolation. Tools independently enforce workspace and network boundaries.
- **Phase:** MVP (Phase 04).

## C6 — Tool system, skills and integrations

- **What:**
  - A registry of tools with schemas, declared side effects and permission categories.
  - Reusable skills and workflows.
  - MCP servers.
  - Connected apps such as GitHub, email and calendar.
  - User-defined tools.
- **Seen in:**
  - dots: thousands of apps via plugins (reported) [S13].
  - Grok Bot: connectors, skills, teach-a-task [S31].
  - Muse: per-app scopes [S20].
  - Codex and Claude Code: MCP and connector tools that are subject to approval [S40, S50].
- **Why:** tools make agents useful. A stable registry makes them safe to add.
- **Requirements:**
  - JSON Schema input definitions (zod, exported with `z.toJSONSchema`).
  - Declared risk.
  - Validated execution context.
  - Per-tool enablement.
  - For MCP: a client for the stateless 2026-07-28 spec [S70].
- **Approach:**
  - The MVP ships a small, verified set: workspace list, read and write, web fetch, and memory search and propose.
  - MCP client and connectors come later.
  - Skills are prompt-and-tool bundles, introduced after the runtime is stable.
- **Security:**
  - Marketplace skills are a proven attack vector. OpenClaw's ClawHub had hundreds of malicious skills [S62, S63].
  - Clockwork installs no third-party skills or MCP servers without explicit review.
  - MCP tools inherit the strictest category their annotations imply.
- **Phase:** registry and built-in tools are MVP (Phase 04). MCP, skills and connectors are Later (Phase 07).

## C7 — Filesystem, terminal and code execution

- **What:**
  - Read and write files in approved workspaces.
  - Run commands and tests.
  - Install software.
- **Seen in:**
  - Codex: `workspace-write` sandbox and protected paths [S40].
  - Claude Code: working directories and protected paths [S50].
  - Grok Bot: cloud computer files (and a terminal per secondary sources) [S31, S33].
- **Why:** essential for coding and document work.
- **Requirements:**
  - Path canonicalisation (symlinks, Windows device names, alternate data streams, UNC paths).
  - Protected paths.
  - Size limits.
  - A sandbox for commands: a container or microVM with no network by default and resource limits.
- **Approach:**
  - File tools resolve relative paths against workspace roots and re-check the real path.
  - Shell execution is **only** via a sandbox backend (Docker container). It is disabled when no sandbox is available.
  - There is no host shell in the MVP.
- **Security:**
  - Arbitrary code execution is the highest-risk capability.
  - Docker Sandboxes (microVM) are a stronger future option [S71].
  - Windows MXC is noted but not a public integration surface [S42].
- **Phase:** file tools are MVP (Phase 04). Sandboxed shell is Phase 04 if a sandbox can be verified, otherwise Phase 07.

## C8 — Browser and computer use

- **What:**
  - Drive a browser.
  - Operate a remote or local desktop.
  - Screenshot-based interaction.
  - Human takeover for credentials and CAPTCHAs.
  - Recovery from unexpected interface states.
- **Seen in:**
  - dots: cloud browser, opt-in local access [S13, S16].
  - Muse: browser and macOS app control [S20, S23].
  - Grok Bot: cloud browser, takeover, local execution settings [S30].
- **Why:** reaches sites with no API.
- **Requirements:**
  - Playwright.
  - Isolated browser profiles.
  - Screenshot streaming.
  - A takeover UI.
  - Network policy.
- **Approach:** a Playwright-driven, isolated browser profile per task, with read-only browsing first.
- **Security:**
  - Web content is the main prompt-injection vector.
  - Logged-in sessions combine private data with exposure to untrusted content. This is the lethal trifecta [S61].
  - Takeover is mandatory for credentials.
- **Phase:** Later (Phase 07). Desktop automation is Excluded.

## C9 — Memory and personalisation

- **What:**
  - User preferences.
  - Project memory.
  - Durable decisions.
  - Relevance-based retrieval.
  - Review, edit and delete controls.
- **Seen in:**
  - dots: learns preferences (reported) [S13].
  - Muse: remembers and forgets on request [S20].
  - Grok Bot: memory per Bot [S31].
  - Letta: memory blocks and archival memory [S73].
- **Why:** continuity across sessions without re-explaining context.
- **Requirements:**
  - Scoped storage (user, project, agent).
  - Provenance.
  - Review state.
  - Full-text or semantic retrieval.
  - Deletion that actually deletes.
- **Approach:**
  - Explicit memory items stored in SQLite with FTS5 retrieval.
  - Agents can only *propose* memories. Proposals stay inactive until the user approves them.
  - Only the top-k relevant items within allowed scopes are injected.
  - Embeddings via FreeLLMAPI `/v1/embeddings` [S2] come later.
- **Security:**
  - Memory poisoning by injected content. Proposals require review.
  - Cross-project leakage. Scopes are enforced in queries.
  - Sensitive data retention. Clockwork offers a delete control and does not log memory content.
- **Phase:** MVP (Phase 05).

## C10 — Projects, knowledge and documents

- **What:**
  - Projects that group objectives, instructions, files, conversations, tasks, research and decisions.
  - Document indexing.
- **Seen in:**
  - dots: ChatGPT Space Pages and files [S13].
  - Grok Bot: shared files on the cloud computer [S31].
- **Why:** keeps context separated and relevant.
- **Requirements:**
  - Project scoping on every query.
  - Workspace roots per project.
  - Indexing of documents.
- **Approach:**
  - Projects own workspaces (filesystem roots), conversations, tasks and project memory.
  - An agent's tool context is bound to the task's project.
- **Security:** an agent working on project A cannot read project B's workspaces or memory. This is enforced by the backend and covered by isolation tests.
- **Phase:** MVP (Phase 05). Document indexing is Later.

## C11 — Research and information retrieval

- **What:**
  - Web search and fetch.
  - Source tracking and citations.
  - Multi-source synthesis.
  - Structured reports.
  - Duplicate detection.
  - Scheduled monitoring.
- **Seen in:** dots (proactive research) [S13] and Grok Bot ("preserve source links and an action log") [S30].
- **Why:** a primary use case in the brief.
- **Requirements:**
  - A search provider.
  - A safe fetcher (SSRF protection, size and time limits).
  - Content extraction.
  - A source registry.
  - A report generator that never fabricates citations.
- **Approach:**
  - `web.fetch` with SSRF protection ships in the MVP.
  - Web search needs a configured provider (SearXNG or a keyed API). FreeLLMAPI exposes no client search endpoint [S8].
  - Citations are tracked as structured `sources` attached to task output.
- **Security:** fetched content is untrusted. It is wrapped and labelled, and sets the task's taint flag.
- **Phase:** fetch is MVP (Phase 04). Search, reports and monitoring are Later (Phase 07).

## C12 — Model providers, routing and cost

- **What:**
  - Multiple providers and models.
  - Capability metadata.
  - Manual and default selection.
  - Per-agent and per-task overrides.
  - Fallback.
  - Usage and cost tracking.
- **Seen in:**
  - Codex and Claude Code: configurable models [S40, S50].
  - dots, Muse and Grok Bot: fixed or platform-chosen models (reported) [S13, S20, S33].
  - FreeLLMAPI: its own routing and fallback across upstream providers [S2, S4].
- **Why:** the brief requires FreeLLMAPI first, with OpenAI and Anthropic keys later.
- **Requirements:**
  - Normalised request and stream types.
  - Explicit "unknown" capabilities.
  - Error taxonomy.
  - Retry policy.
  - Usage source labels (provider-reported, provider-estimated, locally estimated).
- **Approach:**
  - A provider registry with an OpenAI-compatible adapter that has a FreeLLMAPI dialect, plus a mock provider.
  - No silent cross-provider fallback. FreeLLMAPI's internal fallback is surfaced via `X-Routed-Via` and `X-Fallback-*` [S6].
- **Security:**
  - API keys live in the OS credential store and never reach the browser.
  - The `auto` router may send data to any upstream provider enabled in FreeLLMAPI. The UI warns about this.
- **Phase:** MVP (Phase 02).

## C13 — Security foundations

- **What:**
  - Sandboxing.
  - Network policy.
  - Filesystem restrictions.
  - Secret management.
  - Prompt-injection defence.
  - Protection of the local API.
- **Seen in:**
  - Codex: OS sandboxes [S40].
  - Muse: Secure VM and Sentinel [S20].
  - OpenClaw incidents (negative examples): exposed gateways, one-click RCE via the browser against a localhost service (CVE-2026-25253), leaked credentials [S62–S65].
- **Why:** agents combine untrusted input with powerful tools.
- **Approach:** see [security-research.md](security-research.md) and the [threat model](../security/threat-model.md).
- **Phase:** continuous, from Phase 01.

## C14 — Observability, usage and audit

- **What:**
  - Activity timelines.
  - Logs.
  - Audit trail of configuration and permission decisions.
  - Token and cost tracking.
  - Budgets.
- **Seen in:** dots Activity View [S16], Muse audit trail [S20], and Codex reviewer statuses [S40].
- **Approach:**
  - Append-only `task_events` and `audit_log`.
  - `usage_records` per model call, with source labels.
  - A pino logger with redaction.
  - A usage page by provider, model, agent and task.
- **Security:** logs never contain credentials. Prompt content is not written to diagnostic logs by default.
- **Phase:** MVP (Phases 02–04).

## C15 — Interface and experience

- **What:**
  - Navigation across chat, agents, projects, tasks, approvals, tools, providers, memory, usage, settings and logs.
  - Execution timelines.
  - Approval cards.
  - Notifications.
  - Responsive layouts.
  - Accessibility (WCAG 2.2 AA).
  - Light and dark themes.
- **Seen in:**
  - Grok Bot: approval cards, desktop and mobile apps [S30, S31].
  - dots: Activity View, task lists [S16].
  - Muse: chat and messaging surfaces [S20].
- **Approach:** a coherent shell built on Radix primitives, Lucide icons and a token-based design system. See [docs/PRD/product-requirements.md](../PRD/product-requirements.md).
- **Phase:** MVP (Phase 01 onwards).

## C16 — Deployment, devices and data

- **What:**
  - Local and cloud execution.
  - Multi-device access.
  - Offline behaviour.
  - Backup and recovery.
- **Seen in:**
  - dots, Muse and Grok Bot: cloud execution with multi-device apps [S13, S20, S31].
  - FreeLLMAPI: local-first and self-hosted [S1].
- **Approach:**
  - Local-first.
    - A single Node process serves the API and UI on `127.0.0.1`, with data in a SQLite file.
    - Backup uses SQLite's online backup API.
  - A remote server deployment needs authentication and TLS. It is documented as future work.
- **Security:**
  - Binding beyond loopback is refused until authentication exists.
  - The OpenClaw exposed-gateway incidents are the cautionary example [S62, S65].
- **Phase:** local is MVP. Remote and multi-device are Later (Phase 07).

## C17 — Delegation and multi-agent coordination

- **What:**
  - Agents hand work to other agents.
  - Specialist agents.
  - Shared workspaces.
- **Seen in:** Grok Bot handoffs via its shared computer [S31], dots specialist agents (reported) [S13], and ChatGPT Space [S13].
- **Why:** useful for complex work, but adds failure modes and cost.
- **Approach:** deferred. A "sub-task" relation in the task model (`parent_task_id`) keeps the door open.
- **Phase:** Later (Phase 07). Explicitly not in the MVP, per the brief.

---

## Limitations and opportunities (category J)

### Common failure modes observed or documented

- **Prompt injection through web pages, documents and email.** Adaptive attacks beat published defences [S61]. Clockwork relies on deterministic permission checks, not detection.
- **Over-broad standing approvals,** such as "Always allow" rules. Clockwork scopes persistent grants narrowly.
- **Runaway loops and cost.** Clockwork enforces budgets for model calls, tokens and wall time.
- **Unreliable tool calling on smaller or free models.** FreeLLMAPI rescues plain-text tool calls [S4], but quality still varies. Clockwork validates arguments and returns structured errors to the model.
- **Supply-chain compromise of skills and plugins** [S62, S63].
- **Local services exposed to the browser** (CVE-2026-25253) [S63].
- **Free-tier volatility.** No SLA, variable latency, and degraded quality late in the day [S1].

### Operational costs

- **FreeLLMAPI** pools free tiers [S1]. Clockwork does not fabricate a monetary cost: tokens are tracked and cost shows as "not reported".
- **Direct paid providers** (later) will use a configurable price table, labelled *estimated*.

### Implement first

These are the MVP:

- secure provider set-up
- streaming chat with persistence
- agents
- the task runtime
- a small tool set
- autonomy profiles and the permission engine
- approvals
- the timeline
- projects
- reviewed memory
- usage tracking

### Inappropriate for the initial release

- Unrestricted host shell.
- Payments and purchasing.
- Email sending.
- Desktop automation.
- Third-party skill marketplaces.
- Multi-agent swarms.
- Remote multi-user deployment.
- Automatic cross-provider routing.
