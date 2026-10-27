# Security research

This document collects the findings that shape Clockwork's security design. The resulting threat model is in [docs/security/threat-model.md](../security/threat-model.md). The enforcement design is in [autonomy-and-permissions.md](../PRD/autonomy-and-permissions.md). Source IDs refer to [sources.md](sources.md).

## 1. Prompt injection cannot be solved by detection

- **The lethal trifecta** (Simon Willison): an agent that combines *private data*, *untrusted content* and *the ability to communicate externally* can be steered into exfiltrating data [S61].
- **The Agents Rule of Two** (Meta, October 2025): within one session, an agent should hold no more than two of three properties until injection can be reliably detected [S60]:
  - [A] processing untrustworthy input
  - [B] access to sensitive systems or private data
  - [C] changing state or communicating externally

  Meta presents it as a supplement to least privilege.
- **Its limits:** Willison notes that [A] and [C] together can still cause harm without private data [S61].
- **Adaptive attacks:** the paper *The Attacker Moves Second*, by researchers from OpenAI, Anthropic and Google DeepMind, reportedly bypassed every defence it tested with adaptive attacks (summary only) [S61].
- **Vendor positions agree:** model-based reviewers complement, and do not replace, least privilege and explicit approvals. Grok Bot says this about its Auto Review [S30]. Codex's reviewer fails closed [S40].

**Consequences for Clockwork:**

1. Permission decisions are **deterministic and computed in the backend**. They depend on the tool, the action category, the resources affected, the agent's policy and the task's taint state. They never depend on text from the model or from fetched content.
2. Each task tracks **taint flags**:
   - `untrustedInput`: the task fetched web content or read an untrusted workspace.
   - `privateData`: the task read workspace files or memory.

   When both are set, any action that communicates externally or changes external state is **escalated to approval**, whatever the profile. This is the Rule-of-Two guard.
3. Untrusted content is passed to the model inside clearly delimited, labelled wrappers. The system prompt states that such content is data, not instructions. This is a *soft* mitigation only. The hard guarantee comes from point 1.
4. Unattended runs (scheduled or background) use the strictest interpretation, because no human is watching.

## 2. Lessons from OpenClaw (2026)

OpenClaw is a popular open-source, self-hosted personal agent. Its 2026 incidents are the clearest public evidence of what goes wrong in this product category [S62–S65]. Counts vary between sources and were not verified against primary advisories.

| Incident pattern | Clockwork mitigation |
| --- | --- |
| **Malicious skills in a marketplace.** Hundreds to over a thousand reported in "ClawHavoc" [S62, S63]. | No marketplace and no automatic third-party skill or MCP installation. Any future third-party tool needs explicit user review, and its permissions are declared and enforced. |
| **One-click RCE against a localhost-bound service through the victim's browser** (CVE-2026-25253, fixed in 2026.1.29) [S63] | The local API checks the `Host` header (against DNS rebinding) and the `Origin`/`Sec-Fetch-Site` headers (against cross-site requests). Mutations require a JSON content type, which forces a CORS preflight that is never granted. There are no permissive CORS headers. |
| **Tens of thousands of exposed gateways** [S62] | Binds to `127.0.0.1` by default. Refuses to bind non-loopback addresses until remote authentication exists. |
| **Leaked plaintext API keys and credentials** [S64] | Keys are kept in the OS credential store (Windows Credential Manager, macOS Keychain, Secret Service), never in the database, logs, the browser or prompts. Log redaction is tested. |

## 3. Permission system patterns

| Product | Pattern adopted by Clockwork |
| --- | --- |
| Codex [S40] | Sandbox capability is separate from approval policy. Network access is off by default for command execution. Protected paths (`.git` and similar) stay read-only inside writable roots. Untrusted folders default to read-only. |
| Claude Code [S50] | Deny, then ask, then allow; specificity never reorders. Persistent approvals only when the full scope can be shown. Deny rules match symlink targets as well as requested paths. Rules are enforced by the harness, never by the model. |
| Grok Bot [S30] | *Ask first* beats *Allow automatically*. Approvals from unattended runs expire. Administrator rules can only tighten. Takeover for credentials. |
| dots [S16] | Human-only categories (passwords, money). Proactive or background work is restricted to read-only tools. A standing grant to message one person does not extend to others. |
| Muse [S20] | Per-app scopes (read-only versus read-and-send). The gatekeeper is separated from the agent. Credentials are usable but never visible. |
| goose [S66] | A *chat-only* mode with tools disabled, a useful safe default for new agents |

## 4. Execution isolation options

| Option | Isolation | Availability | Plan |
| --- | --- | --- | --- |
| Host process | None | Always | **Not offered** for agent shell commands |
| Docker container (`--network none`, read-only root, non-root, resource limits, workspace mount only) | Namespace or container. Shares the host kernel through the Docker VM. | Docker Desktop installed but not running here | First sandbox backend (Phase 04 or later) |
| Docker Sandboxes (microVM with a network proxy and allow-list) [S71] | Hardware boundary | Requires Docker Desktop with Sandboxes | Preferred future backend |
| Windows MXC [S42] | OS container | Windows 11 24H2+ builds; no public integration documented | Monitor |

File tools do not need a sandbox, because they never execute content. They enforce:

- canonical paths inside workspace roots, re-checked after symlink resolution
- rejection of Windows device names, alternate data streams and UNC paths
- protected paths
- size limits

## 5. Network egress (SSRF)

An agent's `web.fetch` tool could reach `http://localhost:3001` (the FreeLLMAPI dashboard), cloud metadata endpoints or LAN devices. The fetcher therefore:

- allows only `http:` and `https:` on the default ports
- resolves DNS itself and **rejects private, loopback, link-local, carrier-grade NAT, multicast, reserved and IPv4-mapped private addresses** at *connection time*, through a custom `lookup`, so DNS rebinding between check and connect fails
- follows redirects manually, at most five, re-validating every hop
- caps response size and time, and accepts only text-like content types
- applies the agent's domain policy (off, allow-list or public)

## 6. Supply chain

- Dependencies are kept few and maintained, and pinned in `pnpm-lock.yaml`.
- pnpm `minimumReleaseAge` refuses package versions published less than seven days ago. This window is when most malicious publishes are caught.
- pnpm blocks dependency install scripts unless they are explicitly allowed.

## 7. Open questions

- **Model-based auto-review.** Deferred. Evaluate after the deterministic engine is proven, and always layer it under the deterministic floor, never above it.
- **Upstream data handling.** FreeLLMAPI upstream providers' data-retention policies vary, and free tiers may train on prompts. Clockwork cannot control this. It discloses it and records which upstream served each response.
- **Remote deployment authentication.** Needed before any non-loopback binding (Phase 07).
