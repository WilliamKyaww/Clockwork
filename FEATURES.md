# Features

What Clockwork can do today, what is partly there, and what is planned. `[x]` means built and verified, `[~]` partly built, `[ ]` planned. Requirement IDs (R1 to R17) refer to the [product requirements](docs/PRD/product-requirements.md); phases refer to the [checklists](docs/checklists/README.md).

## Interface

- [x] A desktop app for Windows with an installer, and `Clockwork.bat` to run the web app in one click (Phase 08)
- [ ] Desktop app builds for macOS and Linux; a signed installer; automatic updates; a tray icon that keeps schedules running with the window closed
- [x] Application shell with the black signage rail, live counts for running tasks and waiting approvals, and a mobile drawer (R1)
- [x] Light, dark and system themes
- [x] Density: sparse (tool calls, models and usage tucked away), balanced, dense (details open)
- [x] Start screen: chat with the activity panel, or the overview
- [x] Overview: what is waiting for you, what is running, what finished, the last 24 hours of usage, the default model route
- [~] Accessibility to WCAG 2.2 AA: keyboard operation, focus, labels, contrast, reduced motion and page titles are built in, and an automated audit of every main screen in both themes passes; no screen-reader pass yet
- [x] A "Getting started" checklist on the overview, ticked from what exists
- [x] Each screen loads on first visit, so the first load carries only the shell

## Providers and chat

- [x] FreeLLMAPI, any OpenAI-compatible server, and a mock provider for development (R3)
- [x] API keys in the operating system's credential store, or an environment variable (R3)
- [x] Connection test and model catalogue with context window, availability and capabilities (R4)
- [x] Default model and a model per conversation (R4)
- [x] Model per agent and per task (R4)
- [x] Streaming replies generated on the server; stop; regenerate (R5)
- [x] The upstream model that served each reply (`X-Routed-Via`) (R5)
- [x] Conversations survive restarts; interrupted replies keep their text (R6)
- [x] OpenAI with your own key: the Chat Completions API, with models that cannot chat left out (Phase 07)
- [x] Anthropic with your own key, through Anthropic's SDK, locked to the configured key and address; signed thinking kept across a task's turns (Phase 07)

## Agents and tasks

- [x] Create, edit, duplicate, turn off and delete agents (R7)
- [x] Instructions, model, tools, internet access and limits per agent (R7)
- [x] Tasks run in the background with budgets for model calls, tokens and working time (R8)
- [x] Live run line built only from recorded events; stop, retry (R8, R13)
- [x] Completion report with summary, sources and files changed; failure report with what was left unfinished (R8)
- [x] Restart recovery that never repeats an action whose outcome is unknown (N2)
- [x] Pause and resume the queue
- [x] Schedules: every day, on chosen days or every so many hours, in local time; run now, pause, edit (U8)
- [x] Unattended runs: beyond reading, only what a folder or site rule allows goes ahead; other requests lapse after 24 hours
- [x] A daily token limit per agent, across all its tasks
- [x] Desktop notifications when a task ends or needs approval while another window has the focus (off by default)
- [ ] Event triggers, such as a file appearing in a folder (Phase 06)
- [ ] Delegation between agents (Phase 07)

## Permissions and approvals

- [x] Autonomy profiles: Manual, Supervised, Autonomous within boundaries, Custom (R10)
- [x] Every tool call checked on the server by a deterministic engine (R11)
- [x] Safety floor no setting can change: secrets, purchases, account security, `.git`, private networks
- [x] Rule-of-Two guard: changes need approval after a task reads web content
- [x] Standing rules per agent, for a folder or a site
- [x] Approvals: once, for this task, always (as a rule), deny with a note, stop the task (R12)
- [x] Approval cards with the reason, the agent's stated purpose (marked unverified), the diff or content, side effects and risk (R12)
- [x] Audit log of configuration changes, decisions and approvals (API; no screen yet)

## Tools

- [x] List, read and write files in a project's workspace folders (R9)
- [x] Fetch a web page, with an SSRF guard and same-host redirects only (R9)
- [x] Search memory and propose memories, within the task's scopes (R9)
- [x] Search the web through a SearXNG instance or Brave Search, set up by the owner; results are untrusted, and the query is checked like a visit to the service (Phase 07)
- [ ] Commands in a sandbox (Phase 06, needs a verified sandbox)
- [ ] MCP servers, browser automation (Phase 07)

## Projects and memory

- [x] Projects with instructions for agents (R14)
- [x] Workspace folders: read only or read and write, trusted or untrusted; agents never leave them (R14)
- [x] Project pages list folders, instructions and recent tasks (R14)
- [x] Conversations attached to projects, which then follow the project's instructions (R14)
- [x] Memory with user, project and agent scopes: add, edit, archive, delete, search (R15)
- [x] Agents can only propose memories; proposals wait for your review, flagged if the task had read outside content (R15)
- [x] Relevant memories in each task's instructions, with a record of which were used (R15)
- [ ] Semantic memory search with embeddings; memories in chat conversations

## Data

- [x] Backups of the database from Settings, made while Clockwork runs; API keys stay in the credential store

## Usage

- [x] Token counts per call with their provenance (R16)
- [x] Usage by provider, model, served model and agent (R16)
- [x] Usage by task (R16)
- [x] Cost shown as "not reported"; never invented (R16)

## Quality

- [x] Tests run without credentials, using the mock provider (R17)
- [x] End-to-end tests against the real server (R17)
- [x] British English throughout (N7)
