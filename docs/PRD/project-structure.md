# Project structure

```
.
├── apps/
│   ├── server/                 The Clockwork server
│   │   ├── src/
│   │   │   ├── main.ts         Entry point: configuration, context, worker, HTTP
│   │   │   ├── app.ts          Fastify app: guard, parsers, routes, static files
│   │   │   ├── context.ts      Creates and wires every service (the composition root)
│   │   │   ├── api/            Routes, local API guard, error mapping, SSE endpoint
│   │   │   ├── config/         Environment parsing and defaults
│   │   │   ├── db/             Connection, migrations (db/migrations/*.sql)
│   │   │   ├── secrets/        Keyring, memory and environment secret stores
│   │   │   ├── observability/  Logger, redaction, audit log
│   │   │   ├── events/         In-process event hub with replay
│   │   │   ├── providers/      Adapters (openai-compatible/, mock/), retry, errors
│   │   │   ├── chat/           Conversations and server-side generation
│   │   │   ├── usage/          Usage records and summaries
│   │   │   ├── settings/       App settings
│   │   │   ├── agents/         Agents and their rules
│   │   │   ├── projects/       Projects and workspace folders
│   │   │   ├── tasks/          Task records, state machine, task service
│   │   │   ├── approvals/      Approval requests and decisions
│   │   │   ├── permissions/    The permission engine and protected paths
│   │   │   ├── tools/          Tool registry, definitions/, path and network guards
│   │   │   ├── runtime/        The task loop and its prompt
│   │   │   ├── worker/         Leasing, concurrency, recovery
│   │   │   └── lib/            Small helpers: errors, IDs, JSON, time
│   │   └── test/
│   │       ├── helpers/        In-memory test server, fake fetch
│   │       ├── fixtures/       Recorded FreeLLMAPI responses
│   │       ├── integration/    Behaviour through the HTTP API
│   │       └── security/       Boundaries: API guard, workspace paths, SSRF
│   └── web/                    The interface
│       ├── DESIGN.md           The design system (with .impeccable/design.json)
│       ├── .impeccable/        Design sidecar, surface brief, design sketches (screenshots are ignored)
│       └── src/
│           ├── App.tsx         Routes
│           ├── api/            HTTP client, queries and mutations, SSE hook
│           ├── layout/         Shell, rail, error pages, start redirect
│           ├── components/     Shared components, including the signage vocabulary
│           ├── features/       One folder per screen: chat, overview, tasks, approvals,
│           │                   agents, projects, usage, settings, activity
│           ├── lib/            Pure helpers with unit tests (format, tasks, diff, messages)
│           └── styles/         Tokens and base styles
├── packages/
│   └── shared/src/             API types and schemas, permission vocabulary
├── e2e/                        Playwright tests
├── scripts/                    dev.ts, e2e-server.ts, screenshot capture scripts
├── docs/                       Research, PRD, checklists, journal, security, testing, operations
├── PRODUCT.md                  Product context for the design workflow
├── DECISIONS.md                Decision register
├── STATE.md                    Where the project is now
├── FEATURES.md                 Feature status
└── AGENTS.md                   How to work on the repository (CLAUDE.md points here)
```

Local, ignored folders: `node_modules/`, `.data/` (development data), `apps/web/dist/` (built interface), `test-results/` and `playwright-report/`, and `apps/web/.impeccable/review/` (screenshots).
