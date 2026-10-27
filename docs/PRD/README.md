# Product and design documents

What Clockwork must do, and how it is built to do it. Each document is kept in step with the code; where the code and a document disagree, the document is wrong and should be fixed.

| Document | Contents |
| --- | --- |
| [Product requirements](product-requirements.md) | Vision, scenarios, numbered requirements (R1 to R17, N1 to N7), scope |
| [Architecture](architecture.md) | Process model, modules and their boundaries, the main flows, events, data locations |
| [Tech stack](tech-stack.md) | Languages, frameworks and tools, with versions and reasons |
| [Project structure](project-structure.md) | Where everything lives in the repository |
| [Data model](data-model.md) | Tables, relationships, conventions and migrations |
| [Provider system](provider-system.md) | Adapters, the FreeLLMAPI dialect, errors and retries, secrets, usage |
| [Agent runtime](agent-runtime.md) | Task lifecycle, the loop, budgets, cancellation, recovery |
| [Autonomy and permissions](autonomy-and-permissions.md) | Action categories, profiles, the safety floor, guards, approvals, evaluation order |
| [Memory system](memory-system.md) | Memory scopes, review, retrieval (designed; not yet built) |
| [Security and privacy](security-and-privacy.md) | What is stored, what leaves the computer, and how secrets and untrusted content are handled |
| [Testing strategy](testing-strategy.md) | What is tested and why; the practical guide is in [docs/testing](../testing/test-strategy.md) |

Related: [research](../research/README.md), [decisions](../../DECISIONS.md), [threat model](../security/threat-model.md), [checklists](../checklists/README.md), [design system](../../apps/web/DESIGN.md).
