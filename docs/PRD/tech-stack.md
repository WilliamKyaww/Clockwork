# Tech stack

Versions are the ranges in the `package.json` files; `pnpm-lock.yaml` records the exact ones. pnpm refuses any release younger than seven days (`minimumReleaseAge` in `pnpm-workspace.yaml`), a guard against compromised new versions.

## Runtime and language

| Choice | Version | Why |
| --- | --- | --- |
| Node.js | 24.11 or later (developed on 24.14) | Runs TypeScript directly by stripping types, so there is no build step for the server. `node:sqlite` is built in. |
| TypeScript | 7.0 | Type-checking only (`tsc --noEmit`). Code uses only erasable syntax, with `.ts` import extensions. |
| pnpm | 12 | Workspaces, a strict dependency layout, and the release-age guard |

See [D-002](../../DECISIONS.md#d-002-typescript-end-to-end-in-a-pnpm-monorepo).

## Server (`apps/server`)

| Library | Version | Used for |
| --- | --- | --- |
| Fastify | 5.12 | HTTP API, request hooks for the local API guard ([D-004](../../DECISIONS.md#d-004-fastify-with-json-and-sse)) |
| @fastify/static | 10 | Serving the built interface |
| `node:sqlite` | built in | The database, through plain SQL repositories ([D-003](../../DECISIONS.md#d-003-sqlite-through-nodesqlite-plain-sql-repositories)) |
| zod | 4.6 | Validation of configuration, requests and tool arguments; JSON Schema for tools |
| pino | 10 | Structured logs with redaction |
| @napi-rs/keyring | 2.1 | The operating system's credential store ([D-006](../../DECISIONS.md#d-006-secrets-in-the-os-credential-store)) |
| eventsource-parser | 4 | Parsing provider SSE streams |
| diff | 9 | Unified diffs for approval previews |

No agent framework is used: the provider abstraction, runtime and permission engine are Clockwork's own, small enough to read in full ([D-005](../../DECISIONS.md#d-005-custom-thin-provider-abstraction)).

## Interface (`apps/web`)

| Library | Version | Used for |
| --- | --- | --- |
| React | 19.3 | Interface |
| Vite | 8.3 | Development server and build |
| React Router | 8.5 | Routing |
| TanStack Query | 5.100 | Server state, caching, live updates from SSE |
| Radix primitives (`radix-ui`) | 1.8 | Accessible dialogs, selects, radio groups |
| lucide-react | 1.50 | Icons (one family, one stroke) |
| react-markdown and remark-gfm | 10.1 and 4 | Rendering model output without raw HTML |
| Archivo and Fragment Mono (`@fontsource`) | 5.3 | Self-hosted fonts; the content security policy blocks remote ones |

Styling is CSS Modules on CSS custom-property tokens ([D-011](../../DECISIONS.md#d-011-frontend-stack-and-design-system)); the system is documented in [DESIGN.md](../../apps/web/DESIGN.md).

## Shared (`packages/shared`)

Types and zod schemas for the API, plus the permission vocabulary (categories, profiles, defaults). It depends only on zod.

## Tooling

| Tool | Version | Used for |
| --- | --- | --- |
| Biome | 2.5 | Lint and format (replaces ESLint and Prettier; typescript-eslint does not support TypeScript 7) ([D-012](../../DECISIONS.md#d-012-tooling-typescript-7-biome-vitest-playwright)) |
| Vitest | 5 | Unit and integration tests, one project per package |
| Playwright | 1.64 | End-to-end tests and design-review screenshots |
