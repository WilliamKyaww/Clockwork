# Phase checklists

Clockwork is built in phases. Each phase has a checklist; an item is ticked only when it is built **and** verified (by tests, or by the inspection named in the item).

| Mark | Meaning |
| --- | --- |
| `[x]` | Done and verified |
| `[~]` | Partly done. The item says what is missing. |
| `[ ]` | Not started |

| Phase | Scope | Status |
| --- | --- | --- |
| [00](phase-00-research.md) | Research, product definition, decisions | Done |
| [01](phase-01-foundation.md) | Repository, tooling, server foundation, security baseline, interface direction | Done |
| [02](phase-02-providers-chat.md) | FreeLLMAPI and providers, streaming chat, usage | Done |
| [03](phase-03-agents-runtime.md) | Agents, the task runtime, the worker and recovery | Done |
| [04](phase-04-permissions-tools.md) | Permission engine, approvals, file and web tools | Done (no shell tool: no verified sandbox) |
| [05](phase-05-memory-projects.md) | Projects and workspaces, memory | Done |
| [06](phase-06-background.md) | Schedules, unattended runs, notifications, sandboxed commands | In progress: event triggers and the sandbox remain |
| [07](phase-07-integrations.md) | MCP, search, browser automation, delegation, remote access | In progress: direct OpenAI and Anthropic providers, and web search, done |
| [08](phase-08-release.md) | Packaging, onboarding, accessibility and security audits, open-source release | In progress: onboarding, backups, code splitting and the automated audit done |

The MVP is phases 01 to 05 ([product requirements](../PRD/product-requirements.md) §3). [STATE.md](../../STATE.md) summarises where the project is now.
