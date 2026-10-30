# Known limitations

What does not work yet, or works with caveats, as of 30 October 2026. Each item says whether it is planned, and where.

## Not built

| Limitation | Plan |
| --- | --- |
| No shell or code execution. Docker was not running, so no sandbox could be verified ([D-009](../../DECISIONS.md#d-009-no-host-shell-sandbox-only-command-execution)). | Phase 06 |
| No event triggers: schedules run on a timetable only | Phase 06 |
| No browser automation, MCP servers or delegation between agents | Phase 07 |
| No remote access; the server is local only and has no login | Phase 07 |
| Tasks and usage history cannot be deleted from the interface | Later |
| Conversations cannot be attached to a project in the interface | Next |
| No screen for the audit log (the API has one: `GET /api/audit`) | Later |
| The desktop app is for Windows only, its installer is not signed, and it has no automatic updates | Phase 08 |

## Works, with caveats

- **Memory retrieval is by words, not meaning.** It uses full-text search with stemming, so a memory about "release dates" is not found by "shipping schedule". Semantic search is planned. Memories are used in tasks only, not yet in ordinary chat.

- **Schedules run only while Clockwork is running.** A time missed while it was stopped is run once at the next start, not once per missed time. Times are the server's local time; behaviour on the nights the clocks change has not been tested.
- **A scheduled run's pending approval holds up its schedule.** Later times are skipped until the request is decided or lapses after 24 hours.
- **Desktop notifications** appear only while Clockwork is open, in its own window or a browser tab, and only when another window has the focus. Clicking one opens the task or the approvals page; in the desktop app, whether a click also brings a minimised window forward has not been tested.
- **Closing the desktop window stops Clockwork,** so schedules do not run until it is opened again. Keep it minimised, or use `pnpm start`, if they need to run.
- **One server per data folder is enforced only by the port.** Copies on the same port cannot run together, but two copies with the same data folder and different values of `CLOCKWORK_PORT` can, and they would disturb each other's tasks.
- **The desktop window's title bar follows the system's theme,** not the theme chosen in Clockwork.
- **The desktop window does not remember its size or position** between runs.
- **The daily token limit** counts from local midnight and is checked before each model call, so one call can take an agent past it.

- **Time limits** are checked between steps. One model call is bounded by the 120-second idle timeout, not by the remaining time, so a task can overrun its limit by one call.
- **Approval scopes** are a folder prefix or a host. A task-wide approval for "files under notes/" also covers sub-folders.
- **Tool calls run one at a time**, in the order the model asked for them.
- **History fitting** drops the oldest tool results when a task's conversation outgrows the model's context window. The model can call the tool again, but it no longer sees the old result.
- **Models without tool support** are offered no tools, so an agent using one can only answer in text. Availability comes from the provider's catalogue; "unknown" capabilities are treated as supported.
- **OpenAI models are described as "unknown".** OpenAI's model list says nothing about context windows, tools or vision, so Clockwork does not claim any. Models that work only through OpenAI's newer Responses API still appear, and fail with OpenAI's message when chosen.
- **Web search returns extracts, not pages.** An agent reads a result with `fetch_url`, which is checked separately. SearXNG must have JSON enabled (`search.formats` in its `settings.yml`). An agent limited to listed sites cannot use a SearXNG instance on this computer, because the list takes public domains only; it can use Brave if `api.search.brave.com` is listed.
- **Anthropic runs on an older SDK release.** The seven-day supply-chain rule picks `@anthropic-ai/sdk` 0.135.0, which uses API version `2023-06-01`. Version 1.x (API version `2026-10-21`) becomes eligible on 28 October 2026.
- **Thinking in chat.** In tasks, Anthropic's thinking blocks are kept and sent back. In ordinary chat each reply thinks afresh, without the earlier turns' reasoning.
- **No prices.** Clockwork counts OpenAI's and Anthropic's tokens but keeps no price list, so costs show as "Not reported". Check the provider's own dashboard.
- **Router models** (such as FreeLLMAPI's `auto`) choose an upstream per request; Clockwork records which one served each reply but cannot choose it.
- **Single process.** Clockwork assumes one server per data folder. Two servers on the same database would both claim tasks.
- **Backups are manual.** Clockwork makes one when you ask, never on a timetable, and never deletes old ones.

## Not verified

- **Against a live FreeLLMAPI instance.** None was running during development. The adapter is tested against responses recorded from FreeLLMAPI's documentation and source.
- **Against OpenAI's and Anthropic's live APIs.** No key was used. The OpenAI dialect is tested against the Chat Completions format; the Anthropic adapter against its documented streaming events, through the real SDK and, end to end, over a real socket to a local stand-in.
- **On macOS and Linux.** Development and tests ran on Windows 11. Path handling includes Windows-specific rules and is written to be portable, but nothing ran on the other systems.
- **The credential store on a fresh machine,** and with the store unavailable. In that case Clockwork refuses to save keys and says so. The alternatives are an environment variable (`CLOCKWORK_SECRET_<PROVIDER_ID>`) or the in-memory store (`CLOCKWORK_SECRET_STORE=memory`), whose keys are forgotten on restart.
- **Accessibility with assistive technology.** An automated WCAG 2.2 AA audit (axe) of 20 screens in both themes passes with the end-to-end tests. Automated checks find only part of what matters; there has been no screen-reader pass.

## Security caveats

See the [security review](../security/security-review.md) §6: no encryption at rest, a theoretical write race against local malware, injection within permitted actions, and inline styles allowed by the content security policy.
