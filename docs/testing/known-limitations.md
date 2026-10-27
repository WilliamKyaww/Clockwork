# Known limitations

What does not work yet, or works with caveats, as of 27 October 2026. Each item says whether it is planned, and where.

## Not built

| Limitation | Plan |
| --- | --- |
| No shell or code execution. Docker was not running, so no sandbox could be verified ([D-009](../../DECISIONS.md#d-009-no-host-shell-sandbox-only-command-execution)). | Phase 06 |
| No schedules, triggers or unattended runs | Phase 06 |
| No web search; agents can only fetch pages they are given or find | Phase 07 |
| No browser automation, MCP servers or delegation between agents | Phase 07 |
| No direct OpenAI or Anthropic provider (any OpenAI-compatible server works) | Phase 07 |
| No remote access; the server is local only and has no login | Phase 07 |
| Tasks and usage history cannot be deleted from the interface | Later |
| No backups from the interface; copy the database while Clockwork is stopped | Phase 08 |
| Conversations cannot be attached to a project in the interface | Next |
| No screen for the audit log (the API has one: `GET /api/audit`) | Later |

## Works, with caveats

- **Memory retrieval is by words, not meaning.** It uses full-text search with stemming, so a memory about "release dates" is not found by "shipping schedule". Semantic search is planned. Memories are used in tasks only, not yet in ordinary chat.

- **Time limits** are checked between steps. One model call is bounded by the 120-second idle timeout, not by the remaining time, so a task can overrun its limit by one call.
- **Approval scopes** are a folder prefix or a host. A task-wide approval for "files under notes/" also covers sub-folders.
- **Tool calls run one at a time**, in the order the model asked for them.
- **History fitting** drops the oldest tool results when a task's conversation outgrows the model's context window. The model can call the tool again, but it no longer sees the old result.
- **Models without tool support** are offered no tools, so an agent using one can only answer in text. Availability comes from the provider's catalogue; "unknown" capabilities are treated as supported.
- **Router models** (such as FreeLLMAPI's `auto`) choose an upstream per request; Clockwork records which one served each reply but cannot choose it.
- **Single process.** Clockwork assumes one server per data folder. Two servers on the same database would both claim tasks.
- **The web bundle** is a single file of about 870 kB (about 260 kB compressed); fine locally, and worth splitting before wider release.

## Not verified

- **Against a live FreeLLMAPI instance.** None was running during development. The adapter is tested against responses recorded from FreeLLMAPI's documentation and source.
- **On macOS and Linux.** Development and tests ran on Windows 11. Path handling includes Windows-specific rules and is written to be portable, but nothing ran on the other systems.
- **The credential store on a fresh machine,** and with the store unavailable. In that case Clockwork refuses to save keys and says so. The alternatives are an environment variable (`CLOCKWORK_SECRET_<PROVIDER_ID>`) or the in-memory store (`CLOCKWORK_SECRET_STORE=memory`), whose keys are forgotten on restart.
- **Accessibility with assistive technology.** Keyboard operation, focus, labels, contrast and page titles are built in and spot-checked; there was no screen-reader pass and no automated audit.

## Security caveats

See the [security review](../security/security-review.md) §5: no encryption at rest, a theoretical write race against local malware, injection within permitted actions, and inline styles allowed by the content security policy.
