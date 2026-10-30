# Configuration

Clockwork is configured with environment variables, read once at start-up and validated. An invalid value stops it from starting, with a message saying which one. Everything else (providers, keys, models, agents, appearance) is set in the interface and stored in the database or the credential store.

## Environment variables

| Variable | Default | Meaning |
| --- | --- | --- |
| `CLOCKWORK_HOST` | `127.0.0.1` | Address to listen on. Only loopback addresses are accepted (`127.0.0.1`, `::1`, `localhost`); anything else is refused until remote authentication exists. |
| `CLOCKWORK_PORT` | `4545` | Port for the API and the built interface |
| `CLOCKWORK_DATA_DIR` | See below | Where the database lives |
| `CLOCKWORK_SECRET_STORE` | `keyring` | `keyring` for the operating system's credential store; `memory` keeps keys in memory only (forgotten on restart), for tests and throwaway runs |
| `CLOCKWORK_SECRET_<PROVIDER_ID>` | unset | A provider's API key from the environment instead of the credential store, for headless runs. `<PROVIDER_ID>` is the provider's ID in upper case with other characters as `_`, for example `CLOCKWORK_SECRET_PRV_Q3J8X0BLK2ZCA9FP`. List IDs with `curl http://127.0.0.1:4545/api/providers`. |
| `CLOCKWORK_SECRET_SEARCH_BRAVE` | unset | Brave Search's API key from the environment instead of the credential store, for headless runs |
| `CLOCKWORK_ENABLE_MOCK_PROVIDER` | off | `1` or `true` adds the offline mock provider and makes it the default if none is set. For development and tests only. |
| `CLOCKWORK_LOG_LEVEL` | `info` | `fatal`, `error`, `warn`, `info`, `debug`, `trace` or `silent`. Request logs appear only at `debug` and `trace`. Logs never contain prompts, replies, file contents or keys. |
| `CLOCKWORK_WEB_DIST` | `apps/web/dist` if built | Folder of built interface files to serve |
| `ANTHROPIC_API_KEY`, `ANTHROPIC_AUTH_TOKEN`, `ANTHROPIC_BASE_URL`, `ANTHROPIC_CUSTOM_HEADERS` | ignored | Clockwork does not read these. An Anthropic provider uses only the key and address set for it in Settings, even though Anthropic's SDK would otherwise pick them up. |
| `CLOCKWORK_DEV_ORIGINS` | unset (`pnpm dev` sets the Vite origins) | Comma-separated extra browser origins the API accepts, such as the Vite dev server. Loopback origins only. |
| `CLOCKWORK_NO_BROWSER` | unset | Set to anything to stop `Clockwork.bat` opening the browser, for example when it starts at log-on. |

The desktop app reads the same variables, with two exceptions: it always listens on `127.0.0.1` and always serves its own copy of the interface.

## Where data lives

| Item | Location |
| --- | --- |
| Database | `<data folder>/clockwork.db` |
| Data folder | `CLOCKWORK_DATA_DIR` if set; otherwise `%LOCALAPPDATA%\Clockwork` on Windows, `~/Library/Application Support/Clockwork` on macOS, `$XDG_DATA_HOME/clockwork` (or `~/.local/share/clockwork`) on Linux. `pnpm dev` uses `.data/` in the repository. |
| API keys | The credential store: service `Clockwork`, account `provider:<id>` |
| Logs | Standard output; for the desktop app, `%APPDATA%\Clockwork\logs\server.log` |
| The desktop window's own settings | `%APPDATA%\Clockwork` (Chromium's profile; no keys) |

## Settings in the interface

| Where | What |
| --- | --- |
| Settings → Providers and models | Providers, keys, connection tests, model catalogues, the default model |
| Settings → Appearance | Theme (system, light, dark), density (sparse, balanced, dense), start screen (chat or overview) |
| Settings → Data and privacy | Where data and keys are stored, the credential store's status, what leaves the computer |
| Agents | Each agent's model, profile, tools, internet access, limits and rules |
| Projects | Workspace folders: read only or read and write, trusted or untrusted |
| Tasks → Pause the queue | Stops new tasks starting; running ones finish |
