# Development setup

## Prerequisites

- **Node.js 24.11 or later.** The repository pins 24.14 in `.node-version`. Node runs the TypeScript sources directly.
- **pnpm 12**, through Corepack: `corepack enable`.
- **Optional: FreeLLMAPI**, running locally with a key, to talk to real models. Without it, use the mock provider.
- **Optional: Playwright's Chromium** for end-to-end tests: `pnpm exec playwright install chromium`.

## First run

```sh
pnpm install
pnpm dev
```

`pnpm dev` starts the server on <http://127.0.0.1:4545> (restarting on changes) and the Vite dev server on <http://127.0.0.1:5545>. Open the Vite address. Data goes to `.data/` in the repository, which git ignores.

### Without FreeLLMAPI

Start with the mock provider, which answers from a script and needs no network:

```sh
CLOCKWORK_ENABLE_MOCK_PROVIDER=1 pnpm dev          # macOS, Linux, Git Bash
$env:CLOCKWORK_ENABLE_MOCK_PROVIDER = '1'; pnpm dev  # Windows PowerShell
```

It appears as "Mock (development)" and becomes the default model. Its replies say plainly that no model was called. Agents can be driven with directives in the task objective; see the [test guide](../testing/test-strategy.md#driving-the-mock-provider).

### With FreeLLMAPI

1. Start FreeLLMAPI and copy its unified API key from its dashboard.
2. In Clockwork, open **Settings → Providers and models**, choose **Connect FreeLLMAPI**, keep the address `http://localhost:3001/v1` (or enter yours), and paste the key.
3. Press **Test connection**, then **Models** to see the catalogue, and choose a default model.

## Everyday commands

| Command | What it does |
| --- | --- |
| `pnpm check` | Lint, type-check and test; run before finishing any change |
| `pnpm format` | Fix formatting and import order |
| `pnpm test` | Unit and integration tests |
| `pnpm test:e2e` | End-to-end tests (builds the interface first) |
| `pnpm build` then `pnpm start` | Production-style run on port 4545 |
| `pnpm desktop` | Bundles the desktop app and runs it, without installing it. Electron's runtime downloads on first use. |
| `pnpm desktop:installer` | Bundles the desktop app and builds the Windows installer into `apps/desktop/dist/installer` |
| `pnpm desktop:smoke` | Drives the unpacked build from `pnpm desktop:installer` through its real window; give it a path to test another copy |

## Troubleshooting

| Symptom | Likely cause and fix |
| --- | --- |
| "The API key could not be saved to your operating system's credential store" | The credential store is unavailable (common on headless Linux without Secret Service). Use `CLOCKWORK_SECRET_<PROVIDER_ID>` or, for a throwaway run, `CLOCKWORK_SECRET_STORE=memory`. |
| `EADDRINUSE` on 4545 or 5545 | Another Clockwork or Vite is running. Stop it, or set `CLOCKWORK_PORT`. Vite's port is fixed in `apps/web/vite.config.ts`. |
| The interface says the server is not responding | The server stopped or is restarting; check the terminal running `pnpm dev`. |
| Requests fail with "Cross-origin requests are not allowed." | The page is open on an origin the API does not accept; open the Vite address shown by `pnpm dev`, or add the origin to `CLOCKWORK_DEV_ORIGINS`. |
| A dependency install is refused as too new | pnpm's `minimumReleaseAge` holds back releases younger than seven days; wait, or choose an older version. |
| `pnpm desktop` fails with "does not provide an export named 'BrowserWindow'" | `ELECTRON_RUN_AS_NODE` is set, which makes Electron behave as plain Node. Editors built on Electron can pass it on to the tools they start. Clear it, or use an ordinary terminal. |
| Tests fail only on one machine with path errors | Workspace tests create real folders in the temporary directory; make sure it is writable. |
