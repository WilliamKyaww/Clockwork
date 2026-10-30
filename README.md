# Clockwork

Clockwork is a personal AI agent platform that runs on your own computer. You create agents, give each one an objective, tools and a permission boundary, and follow every step they take. When an agent wants to do something its permissions do not allow on their own, it asks you first, and shows you exactly what it wants to change.

It talks to models through [FreeLLMAPI](https://github.com/tashfeenahmed/freellmapi), a local gateway that gives one key for many free model providers. It can also use OpenAI or Anthropic directly with your own key, or any OpenAI-compatible server.

> **Status:** early development. Chat, agents, projects, tasks, approvals, memory, schedules and web search work, with FreeLLMAPI, OpenAI or Anthropic. A sandboxed shell is not built yet. See [STATE.md](STATE.md) and [FEATURES.md](FEATURES.md).

## What it does

- **Chat** with any model your provider offers. Replies stream from the server and show which upstream model served them.
- **Agents** with their own instructions, model, tools and autonomy profile: Manual, Supervised, Autonomous within boundaries, or Custom.
- **Tasks** that run in the background, survive a restart, and stop at their budgets. Each one has a live run line, built only from what actually happened.
- **Approvals** with the reason, the exact change (as a diff), and choices you can scope: once, for this task, or always within a folder or site.
- **Projects** with workspace folders that agents can never leave.
- **Memory** for preferences, facts and decisions, scoped to you, a project or an agent. Agents can only propose memories; you review each one before it is used.
- **Usage** with every token count labelled by who reported it: the provider, the gateway's estimate, or Clockwork's own estimate. Cost is never invented.

## Safety model, in brief

- Clockwork listens on `127.0.0.1` only and rejects cross-site and DNS-rebinding requests.
- API keys live in your operating system's credential store. They never reach the browser, the logs, the database or a model's prompt.
- Every tool call is checked by a deterministic permission engine on the server. Prompts cannot grant permissions.
- Some things no setting can change. Agents never read credentials or secret files, and never make purchases or change account security. They never write inside `.git`, and they never reach private network addresses.
- Agents cannot run commands on your computer. A shell tool will come only with a verified sandbox.

Details: [autonomy and permissions](docs/PRD/autonomy-and-permissions.md), [threat model](docs/security/threat-model.md), [security review](docs/security/security-review.md).

## Quick start

There are two ways to run Clockwork, and they share the same data and keys.

- **The desktop app on Windows.** Run `pnpm desktop:installer`, then `apps/desktop/dist/installer/Clockwork-Setup-0.1.0.exe`. The installer is not signed, so Windows warns about it the first time: choose **More info**, then **Run anyway**.
- **The web app in one click on Windows.** Double-click `Clockwork.bat`. It installs what is missing, builds the interface, starts the server and opens your browser. Close its window to stop Clockwork.

Both need **Node 24.11 or later** and **pnpm 12** (`corepack enable`) on the computer that builds them. To work on Clockwork itself:

```sh
pnpm install
pnpm dev
```

Open <http://127.0.0.1:5545>. To try Clockwork without FreeLLMAPI, start it with the built-in mock provider:

```sh
CLOCKWORK_ENABLE_MOCK_PROVIDER=1 pnpm dev        # macOS and Linux
$env:CLOCKWORK_ENABLE_MOCK_PROVIDER=1; pnpm dev  # Windows PowerShell
```

To connect FreeLLMAPI, run it, then go to **Settings → Providers**, add FreeLLMAPI with its address (`http://localhost:3001/v1` by default) and your key, and press **Test connection**. To use OpenAI or Anthropic instead, choose it in the same form and paste an API key; requests are billed to that account.

For a production-style run that serves the built interface from one port:

```sh
pnpm build
pnpm start      # http://127.0.0.1:4545
```

More: [development setup](docs/operations/development-setup.md), [configuration](docs/operations/configuration.md), [deployment](docs/operations/deployment.md).

## Commands

| Command | What it does |
| --- | --- |
| `pnpm dev` | Server on port 4545 and the Vite dev server on 5545, data in `.data/` |
| `pnpm build` | Builds the web interface into `apps/web/dist` |
| `pnpm start` | Runs the server, serving the built interface |
| `pnpm desktop` | Builds the desktop app and runs it without installing it |
| `pnpm desktop:installer` | Builds the Windows installer into `apps/desktop/dist/installer` |
| `pnpm desktop:smoke` | Drives the built desktop app through its real window, with temporary data |
| `pnpm test` | Unit and integration tests (no credentials needed) |
| `pnpm test:e2e` | Builds, then runs the Playwright tests against a real server with the mock provider |
| `pnpm typecheck` | Type-checks every package, the scripts and the end-to-end tests |
| `pnpm lint` | Biome lint and format check |
| `pnpm check` | Lint, type-check and test |

## Repository layout

```
apps/server      Fastify API, SQLite, providers, permission engine, tools, runtime, worker
apps/web         React interface (Vite), design system in apps/web/DESIGN.md
apps/desktop     Electron window around the server and interface, Windows installer
packages/shared  Types and validation schemas shared by server and interface
docs/            Research, requirements, checklists, journal, security, testing, operations
e2e/             Playwright end-to-end tests
scripts/         Development, end-to-end and screenshot scripts
```

## Documentation

- [FEATURES.md](FEATURES.md): what exists, what is partial, what is planned
- [STATE.md](STATE.md): where the project is now and what comes next
- [DECISIONS.md](DECISIONS.md): significant decisions and their reasons
- [AGENTS.md](AGENTS.md): how to work on this repository (for people and coding agents)
- [docs/PRD](docs/PRD/README.md): requirements, architecture and designs
- [docs/research](docs/research/README.md): the research behind the design, with sources
- [docs/checklists](docs/checklists/README.md): phase checklists
- [docs/journal](docs/journal/): the work log

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md), and [CHANGELOG.md](CHANGELOG.md) for what has changed.

## Licence

Not yet chosen. The project is private for now; a licence will be added before it is published (Phase 08).
