# Phase 00: Research and product definition

**Status:** Done, 26 October 2026.

- [x] Inspect the environment: operating system, Node, package managers, Docker, Rust, existing tools (recorded in [D-001](../../DECISIONS.md#d-001-local-first-web-application-with-a-deferred-desktop-shell))
- [x] Research comparable products (OpenAI Dots, Meta Muse, xAI Grok Bot, Codex approvals, Claude Code permission modes, open-source agents): [product comparison](../research/product-comparison.md)
- [x] Catalogue the features of the category and assign them to phases: [feature catalogue](../research/feature-catalogue.md)
- [x] Research architecture options: runtime, storage, streaming, providers, sandboxes: [architecture research](../research/architecture-research.md)
- [x] Research security risks: prompt injection, SSRF, local API attacks, secrets: [security research](../research/security-research.md)
- [x] Record every source with a working link, and cite only those: [sources](../research/sources.md)
- [x] Verify FreeLLMAPI's API from its own documentation and source (`X-Routed-Via`, estimated usage, `/v1/models` fields, stream errors): [provider system](../PRD/provider-system.md)
- [x] Write the product requirements with numbered requirements: [product requirements](../PRD/product-requirements.md)
- [x] Write the architecture: [architecture](../PRD/architecture.md)
- [x] Design autonomy profiles and permissions: [autonomy and permissions](../PRD/autonomy-and-permissions.md)
- [x] Design the runtime and the memory system: [agent runtime](../PRD/agent-runtime.md), [memory system](../PRD/memory-system.md)
- [x] Write the threat model: [threat model](../security/threat-model.md)
- [x] Record the significant decisions: [DECISIONS.md](../../DECISIONS.md), D-001 to D-014
- [x] Ask the owner the questions that change the design (name, users, start screen, density, what to avoid, visual direction) and record the answers in [PRODUCT.md](../../PRODUCT.md)
