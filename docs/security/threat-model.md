# Threat model

**Scope:** Clockwork MVP. Single user, local server on `127.0.0.1`, SQLite storage, FreeLLMAPI provider.
**Last reviewed:** 2026-10-27, after Milestone 2. What was built and how it was checked is in the [security review](security-review.md).

## 1. Assets

| Asset | Where it lives |
| --- | --- |
| Provider API keys | OS credential store |
| Workspace files the user attaches to projects | User's filesystem |
| Conversation history, task records, memories | `clockwork.db` |
| The user's FreeLLMAPI instance and its upstream keys | Separate process; reachable on localhost |
| Other services on the user's machine and LAN | Localhost and private networks |
| The user's money and accounts | External services. No integrations in the MVP. |

## 2. Trust boundaries

1. **Browser ↔ local server.** Any website the user visits can send requests to `localhost`.
2. **Server ↔ model provider.** Prompts leave the machine. With FreeLLMAPI `auto`, the upstream provider is chosen by FreeLLMAPI.
3. **Model output ↔ tool execution.** Model output is untrusted. Every tool call crosses this boundary.
4. **External content ↔ model context.** Web pages, files and documents may contain instructions aimed at the agent.
5. **Workspace roots ↔ rest of filesystem.**

## 3. Threats and mitigations

| # | Threat | Mitigations | Status |
| --- | --- | --- | --- |
| T1 | **Malicious web content / prompt injection** steers an agent | Deterministic permission engine independent of model text; untrusted content wrapped and labelled; Rule-of-Two taint guard escalates every change (including creating files, D-015) and, with private data, further fetches to approval; denials returned as data | Built and tested |
| T2 | **Malicious documents or untrusted repositories** in a workspace | Workspaces can be marked untrusted, which sets taint on read; file tools never execute content; protected paths; no shell on host | Built and tested |
| T3 | **Arbitrary code execution** | No host shell (D-009); future sandbox with no network, a read-only root and resource limits | Enforced by absence |
| T4 | **Credential exposure** | Keyring storage; never in DB, logs, API responses or prompts; pino redaction paths; `secrets.access` always denied; secret-like files are protected paths; redaction tests. Provider SDKs cannot pick up credentials or headers from the environment (D-020). | MVP; SDK lock built and tested |
| T5 | **Filesystem escape** (path traversal, symlinks, Windows device names, alternate data streams, UNC paths) | Relative-path-only tool API; canonicalisation; real-path containment check after symlink resolution; Windows-specific rejections; deny-on-resolve; security tests | MVP |
| T6 | **Unauthorised network access / SSRF** (localhost FreeLLMAPI dashboard, metadata endpoints, LAN) | Fetcher blocks private, loopback, link-local and reserved addresses at connect time and for literal addresses; manual redirects with re-validation, followed only within the approved host; scheme and port allow-list; size and time caps; per-agent network policy | Built and tested |
| T7 | **Data exfiltration** through URLs, search queries, messages or files | Taint guard (untrusted plus private data plus egress requires approval, for fetching and searching alike); network policy, which covers the search service's address; no messaging integrations in MVP | MVP; search built and tested |
| T8 | **Excessive agent permissions** | Supervised default; per-category profiles; effective-permission view; scoped grants only; human-only categories | MVP |
| T9 | **Compromised integrations or plug-ins** (malicious skills, MCP servers) | No marketplace and no auto-install; future MCP tools need explicit review and inherit the strictest category | By omission in MVP |
| T10 | **Cross-project data leakage** | Tool context bound to the task's project workspaces; memory scope filter built server-side from task context; isolation tests | Built and tested |
| T18 | **Memory poisoning** (injected content persuades an agent to propose a standing instruction) | Proposals are inert until the owner approves them; proposals made after outside content are flagged on review; approved memories are labelled as context that cannot grant permissions; the engine never reads them (D-017) | Built and tested |
| T11 | **Unsafe automatic retries** that duplicate side effects | No automatic tool retries; interrupted calls reported, never replayed; model retries only before output starts | MVP |
| T12 | **Denial of service and runaway cost** | Per-task budgets (model calls, tokens, wall time); worker concurrency limit; result size caps; stop and pause controls | MVP |
| T13 | **Browser-borne attacks on the local API** (CSRF, DNS rebinding; compare CVE-2026-25253) | Loopback bind; `Host` allow-list; `Origin` and `Sec-Fetch-Site` checks; JSON-only mutations; no CORS; Markdown rendered without raw HTML | MVP |
| T14 | **Supply-chain compromise of dependencies** | Few dependencies; lockfile; pnpm `minimumReleaseAge`; install scripts blocked. The Anthropic SDK is first-party, adds three packages, and runs with tracing and logging off. | MVP |
| T15 | **Sensitive data sent to an unexpected provider** | No automatic cross-provider routing (D-013); router-model warning; `X-Routed-Via` recorded per response. Adding OpenAI or Anthropic shows what is sent to that company and that it bills the owner; the Anthropic client refuses any address but the configured one. | MVP |
| T16 | **Rendering attacks** (XSS from model or web content) | React escaping; Markdown renderer with HTML disabled and safe link handling; no `dangerouslySetInnerHTML` on untrusted content | MVP |
| T17 | **Local malware running as the same OS user** | Out of scope. It can read the database and keyring entries. Documented. | Accepted risk |
| T19 | **Escape from the desktop window** (a link in model output starts a program on the host, or the page reaches Node) | Sandbox and context isolation, no Node and no preload; only `http` and `https` addresses leave the app, and they open in the default browser; other schemes refused; permissions limited to notifications and writing to the clipboard; fuses turn off running as Node, `NODE_OPTIONS` and the inspector flags, and check the archive's integrity | Built and tested |

## 4. Residual risks

- **Prompt injection that stays inside permitted actions** is not prevented. For example, an agent could be persuaded to write misleading content into a new file. The mitigation is review: the timeline and file previews.
- **FreeLLMAPI upstream providers** may log or train on prompts. Clockwork discloses this but cannot control it.
- **SQLite data is not encrypted at rest.** It relies on OS account security and disk encryption. This is a planned improvement.
- **`node:sqlite` is experimental** in Node 24, so its API may change. It is isolated behind a wrapper.

## 5. Security testing

Boundary tests live in `apps/server/test/security/`; flow-level checks are in `apps/server/test/integration/tasks.test.ts`; the engine has its own unit tests. Together they cover:

- path traversal, absolute and UNC paths, Windows device names, alternate data streams, trailing dots and spaces
- symbolic links and junctions that lead outside a workspace
- SSRF to private, loopback and mixed-resolution addresses, literal addresses, non-standard ports, every redirect hop, and redirects to another host
- Host, Origin and fetch-metadata rejection; JSON-only mutations; no CORS; errors that do not leak internals
- denied and human-only categories, rule precedence, scoped grants, and the taint and unattended guards (engine unit tests)
- protected files refused even under Autonomous, with their content never reaching the task record
- a task in one project unable to reach another project's folders by name, absolute path or traversal
- a prompt-injection page whose instructions cannot cause an unapproved write
- memories confined to their project and agent; proposals unused until approved and flagged after outside content; search text unable to carry query syntax
- secret redaction in logs, and keys never returned by the API

Not yet covered: model-supplied text claiming an approval. The engine never reads model text, but there is no explicit test for it. See [test strategy](../testing/test-strategy.md).
