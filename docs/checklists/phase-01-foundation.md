# Phase 01: Foundation

**Status:** Done.

## Repository and tooling

- [x] pnpm workspace with `apps/server`, `apps/web` and `packages/shared`
- [x] Node 24 with native TypeScript (type stripping, `.ts` imports); TypeScript 7 for type-checking only
- [x] Biome for lint and format; the whole repository passes `pnpm lint`
- [x] Vitest projects for server, web and shared; Playwright for end-to-end tests
- [x] Supply-chain guard: `minimumReleaseAge` of seven days in `pnpm-workspace.yaml`
- [x] `.gitignore` keeps data, databases, `.env` files, test output and design-review screenshots out of version control
- [x] `pnpm check` runs lint, type-check and tests

## Server foundation

- [x] Configuration from environment variables, validated; refuses non-loopback hosts (`config/config.ts`, tested)
- [x] SQLite through `node:sqlite` with ordered SQL migrations and STRICT tables (`db/`, tested)
- [x] Structured logging with secret redaction (`observability/`, tested)
- [x] Append-only audit log (`observability/audit.ts`), recording configuration changes, permission decisions and approvals
- [x] Server-sent events with replay and resync (`events/`, tested over real HTTP)
- [x] Graceful shutdown: running work is stopped and recorded as interrupted

## Security baseline

- [x] Binds `127.0.0.1` only
- [x] `Host` allow-list against DNS rebinding; `Origin` and `Sec-Fetch-Site` checks against cross-site requests; JSON required on every mutation; no CORS (`api/security.ts`, tested)
- [x] Content security policy: scripts, fonts and connections from the app's own origin only; inline styles allowed (computed line colours); images from the app or `data:`; the app cannot be framed. Assets are never inlined as `data:` fonts, which the policy would block.
- [x] Secrets in the operating system's credential store, or an environment variable; never in the database, logs or browser (`secrets/`, tested)

## Interface foundation

- [x] Product context recorded in [PRODUCT.md](../../PRODUCT.md); visual direction "Transit Standards" chosen by the owner on the decision page
- [x] Application shell: the black signage rail, navigation, mobile drawer
- [x] Light and dark themes, plus "system"; density setting (sparse, balanced, dense); start screen setting (chat or overview)
- [x] Design system recorded in `apps/web/DESIGN.md` and its sidecar
- [x] Design detector clean; finish review passed ("ship") after fixes
- [~] WCAG 2.2 AA: keyboard operation, focus rings, labels, reduced motion, contrast and page titles are built in and spot-checked in the browser. No automated accessibility audit (axe) or screen-reader pass yet (Phase 08).
