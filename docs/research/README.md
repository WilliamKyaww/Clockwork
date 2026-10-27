# Research dossier

**Status:** Phase 00 research is complete. The decision gate was passed on 2026-10-26.

## Scope

The research covered:

- **Products named in the brief:** OpenAI dots, Meta Muse, xAI Grok Bot, and the approval and permission patterns of OpenAI Codex and Claude Code.
- **Model provider:** FreeLLMAPI, Clockwork's primary provider.
- **Prior art:** open-source agents (OpenClaw, goose), agent security research, and architecture references (MCP, durable execution, sandboxing, memory).

## Method

- Primary sources were preferred: official docs, announcements, repositories and source code.
- Where official pages blocked automated access (OpenAI), reputable press and a documented community summary were used. Those claims are marked *reported*.
- Every source has an evidence level (*Read*, *Summary* or *Blocked*) in [sources.md](sources.md).
- No product was used hands-on.

## Documents

| Document | Contents |
| --- | --- |
| [product-comparison.md](product-comparison.md) | Product profiles, comparison matrix, takeaways |
| [feature-catalogue.md](feature-catalogue.md) | Consolidated capability taxonomy C1–C17, with phase assignments and category J limitations |
| [architecture-research.md](architecture-research.md) | Baseline constraints, technology evaluation, verified FreeLLMAPI integration facts |
| [security-research.md](security-research.md) | Prompt injection, OpenClaw lessons, permission patterns, isolation and SSRF |
| [sources.md](sources.md) | All sources, with access dates and evidence levels |

## Key findings

1. **Always-on agents are the new category.** dots, Muse and Grok Bot all run persistent agents on cloud computers, with background work, approvals and activity views.
2. **Permission design has converged.**
   - The products separate what is technically possible from when to ask.
   - Rule precedence is deny or *ask first*, before allow.
   - Credentials and payments are human-only.
   - Unattended work is restricted.
3. **Model-based review is a supplement.** Vendors themselves say it does not replace least privilege [S30, S40]. Adaptive prompt injection beats detection [S61].
4. **The local agent attack surface is real.** OpenClaw's 2026 incidents (malicious skills, exposed gateways, browser-to-localhost RCE) show what to avoid [S62–S65].
5. **FreeLLMAPI is a self-hosted, OpenAI-compatible proxy with internal fallback.**
   - Its capabilities vary per model and are partly undocumented.
   - Its usage may be estimated.
   - It reports the serving upstream in `X-Routed-Via`.
   - Clockwork must make all of this visible, not hide it.

## Decision gate outcome

- **MVP scope:** the 17 priorities in the brief, delivered across Phases 01–05. See [product-requirements.md](../PRD/product-requirements.md).
- **Architecture:** a local-first TypeScript monorepo.
  - Fastify server with SQLite (`node:sqlite`).
  - React SPA.
  - Database-backed task runtime.
  - Deterministic permission engine.
  - See [architecture.md](../PRD/architecture.md) and [DECISIONS.md](../../DECISIONS.md).
- **Deferred:**
  - browser automation
  - MCP
  - web search providers
  - sandboxed shell, until a sandbox can be verified
  - scheduling
  - remote deployment
  - direct OpenAI and Anthropic providers
  - multi-agent delegation
- **Unresolved items, each with a safe, reversible default:**
  - *Live FreeLLMAPI verification.* Fixture tests are used until a running instance is available.
  - *Missing reference screenshots.* The autonomy design is based on the Codex and Claude Code documentation.
