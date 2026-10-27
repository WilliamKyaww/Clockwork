# Phase 07: Integrations and reach

**Status:** In progress. Each item needs its own permission category and threat-model review before it is built.

- [ ] MCP client for local servers, with each server's tools mapped to permission categories
- [x] Web search through a configured provider (`network.search`): SearXNG or Brave Search, set up in Settings, checked like a site, with results treated as untrusted ([D-023](../../DECISIONS.md#d-023-web-search-goes-through-one-service-the-owner-chooses-checked-like-a-site)). Threat-model review: T7, and security review §5 (F10, F11). Tested against the documented formats and, end to end, against a local SearXNG stand-in.
- [ ] Browser automation with an isolated profile per task
- [ ] Delegation between specialist agents (U10), with the parent task's boundaries as the ceiling
- [x] Direct OpenAI and Anthropic providers alongside FreeLLMAPI. OpenAI is a dialect of the OpenAI-compatible adapter; Anthropic uses its official SDK, locked to the configured key and address ([D-020](../../DECISIONS.md#d-020-anthropic-through-its-official-sdk-locked-to-the-configured-key-and-address)), with thinking blocks kept per [D-021](../../DECISIONS.md#d-021-thinking-blocks-go-back-only-while-the-history-before-them-is-unchanged). Threat-model review: T4, T14 and T15, and security review §5. Tested against documented formats and a local stand-in, not the live APIs.
- [ ] Remote access: authentication, TLS and a hosted worker before any non-loopback binding
- [ ] Skills or plugins, reviewed and permission-scoped (no marketplace in scope)
