# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

- **Primary, now (confirmed):** the project's owner. A single technical user who runs Clockwork on their own machine, mostly on a desktop or laptop in long working sessions. A phone is used only occasionally, for example to check on a task or answer an approval. That scenario is later work.
- **Future (confirmed intent):** Clockwork will be released as open source, and the owner will create content about it. Less technical people may then run their own copy with their own FreeLLMAPI keys. They will need plain language, guided set-up and safe defaults. The expert flow must not slow down to serve them.

## Product Purpose

Clockwork is a personal AI agent platform. The user creates persistent agents and gives each one an objective, tools and a permission boundary. They then watch the agents work and review the results. Uses include:

- research and monitoring
- analysing documents
- maintaining project knowledge
- writing and reviewing code
- producing reports
- scheduled work (later)

Success means:

- the user trusts what the agents did
- the user stays in control of what agents may do
- every step, every provider call and every token is accounted for honestly

## Positioning

- Clockwork runs **on the user's own machine** and binds only to `127.0.0.1`.
- It reaches models through **FreeLLMAPI**, a self-hosted gateway that pools free model tiers, and keeps a provider abstraction for direct providers later.
- Permissions are **enforced in the backend** for every tool call. The interface only shows the decisions.
- Statuses, timelines and usage come from **recorded events**. Clockwork never fabricates progress, citations or costs, and it always says which upstream model received a request.

## Operating Context

- A desktop app on Windows, or a desktop browser tab, both on `http://127.0.0.1:4545`. During development the tab runs on the Vite dev server.
- FreeLLMAPI runs alongside, by default at `http://localhost:3001/v1`, with the user's unified key.
- Agents work in workspace folders that the user attaches to projects.
- Tasks run only while the local Clockwork server is running. Work pauses when the computer sleeps or the server stops, and resumes afterwards.

## Capabilities and Constraints

- **Capabilities:** the confirmed scope and status of each capability is tracked in [FEATURES.md](FEATURES.md) and [docs/PRD](docs/PRD/README.md).
- **Language:** all interface copy and documentation is in British English.
- **Hard constraints:**
  - The server binds to loopback only.
  - No unrestricted host shell.
  - No automatic switching between providers.
  - The mock provider exists only in development mode.
  - API keys live in the OS credential store and never reach the browser.
- **Terminology:**

  | Term | Meaning |
  | --- | --- |
  | Agent | A persistent, configured worker |
  | Task | A unit of agent work |
  | Approval | A request for the user to allow or deny an action |
  | Autonomy profile | Manual, Supervised, Autonomous within boundaries, or Custom |
  | Project | A container for related work |
  | Workspace | A folder attached to a project |
  | Memory | Stored preferences, facts, decisions and notes |
  | Provider | A connection to a model service |
  | Model | A specific model offered by a provider |
  | Router model | FreeLLMAPI `auto`, which chooses an upstream model per request |
  | Usage | Token counts, either reported by the provider or estimated |
- **Undecided:**
  - the licence for the open-source release
  - remote or hosted deployment
  - a mobile experience

## Brand Commitments

- **Name:** Clockwork (confirmed).
- **Assets:** there is no logo or brand asset yet.
- **Other brands:** Clockwork must not reproduce the branding, logos or proprietary assets of OpenAI, Meta, xAI, Anthropic or FreeLLMAPI.
- **Voice** (derived from the brief, not separately confirmed): plain, precise and calm, without hype. It explains what happened and what to do next.

## Evidence on Hand

- There are no users, testimonials, benchmarks or published content yet. Do not fabricate any.
- FreeLLMAPI behaviour is verified from its documentation and source only. A live instance has not yet been tested; see `docs/testing/known-limitations.md`.

## Product Principles

1. **Control before autonomy.** The default should be safe. Freedom should be explicit, scoped and reversible.
2. **Truth over theatre.** Show only what actually happened, label estimates as estimates, and say plainly what failed and what is unfinished.
3. **Local and private by default.** Make it obvious where data is stored and which provider receives it.
4. **Useful with one agent and one provider.** Complexity such as multi-agent work and integrations must earn its place.
5. **Legible to newcomers, fast for the expert.** Guided set-up and plain language, without slowing down daily work.

## Accessibility & Inclusion

WCAG 2.2 AA:

- keyboard operation and visible focus
- sufficient contrast
- accessible names
- support for reduced motion
- accessible dialogs and approval interactions
- errors identified in text, not by colour alone
