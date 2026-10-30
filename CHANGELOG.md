# Changelog

All notable changes to Clockwork. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions will follow [Semantic Versioning](https://semver.org/spec/v2.0.0.html) once there is a release.

## [Unreleased]

Nothing has been released yet. Everything below is in version 0.1.0, which is still in development. [STATE.md](STATE.md) says what has been verified, and [docs/testing/known-limitations.md](docs/testing/known-limitations.md) what has not.

### Added

- **Providers:** FreeLLMAPI, OpenAI and Anthropic, each with the owner's own key, plus any OpenAI-compatible server and a mock provider for development. Keys are kept in the operating system's credential store, and each goes only to its own provider.
- **Chat:** streaming replies generated on the server, stop and regenerate, and the route each reply took.
- **Agents:** instructions, a model, tools, internet access and limits. There are four autonomy profiles: Manual, Supervised, Autonomous within boundaries, and Custom.
- **Tasks:** background runs with budgets for calls, tokens and working time, a live run line built from recorded events, stop and retry, and recovery after a restart that never repeats an action whose outcome is unknown.
- **Permissions:** a deterministic engine checks every action against a safety floor, rules, the profile and guards. Approvals can be once, for the task, or always as a rule; a request can also be denied with a note, or the task stopped.
- **Tools:** list, read and write files in a project's folders; fetch web pages; search the web through SearXNG or Brave Search; search and propose memories.
- **Projects** with workspace folders, read only or read and write, trusted or untrusted.
- **Memory** for the owner, a project or an agent. Agents may only propose memories, and the owner reviews every proposal.
- **Schedules:** an agent's task on a timetable, in local time. Unattended runs need advance permission, and their requests lapse after 24 hours.
- **Usage:** token counts per call, with their source; no invented costs.
- **Settings:** theme, density, start screen, desktop notifications, web search, and backups of the database.
- **Interface:** the "Transit Standards" design system, in light and dark themes and three densities, with a layout for phones. An automated WCAG 2.2 AA audit of every main screen, in both themes, runs with the end-to-end tests.
- **First run:** a guide to connecting a provider, and a "Getting started" checklist on the overview.
- **Desktop app:** an Electron window around the same server and interface, with a Windows installer. It shares its data and keys with the web app.
- **One click:** `Clockwork.bat` installs what is missing, builds the interface, starts the server and opens the browser.

### Changed

- **Notifications** now depend on whether another window has the focus, not on whether the page is hidden. A minimised desktop window, or a browser window behind another, counts as visible, so notifications would not have appeared.

### Fixed

- **Starting a second copy** on the same data folder no longer disturbs the first. It used to mark the first copy's running tasks as interrupted before failing on the port.
