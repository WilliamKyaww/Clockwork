# Phase 08: Release readiness

**Status:** In progress. The owner plans to open-source Clockwork and make it usable by less technical people with their own FreeLLMAPI keys.

- [~] Packaging: a single command or installer; consider a desktop shell around the same interface ([D-024](../../DECISIONS.md#d-024-the-desktop-app-is-an-electron-window-around-the-same-server)). The Windows desktop app and installer are done and tested through install, use and uninstall, and `Clockwork.bat` runs the web app in one click. Code signing, automatic updates, and macOS and Linux builds remain.
- [x] First-run onboarding for people who have never run FreeLLMAPI: what it is, how to get a key, how to test the connection. The setup prompt explains FreeLLMAPI and offers OpenAI or Anthropic; the overview's "Getting started" list is ticked from real data. Checked by screenshots in light and dark themes and at 390 px.
- [~] Automated accessibility audit (axe) in the end-to-end suite, and a screen-reader pass (NVDA on Windows). The audit is done: 20 screens in both themes, WCAG 2.2 AA rules, passing (one contrast failure found and fixed). The screen-reader pass is still to do.
- [ ] Independent security review of the permission engine, tools and local API
- [x] Backups of the database from Settings → Data and privacy: an online copy into the data folder's `backups` folder, listed newest first, with restore steps. An integration test reopens a backup.
- [~] Licence choice and contribution guide; remove `UNLICENSED`. CONTRIBUTING.md is written. The licence is the owner's choice and has not been made, so `UNLICENSED` stays.
- [x] Code-split the web bundle by route: the first load fell from 897 kB (about 260 kB compressed) to 374 kB (about 115 kB); each screen loads on first visit.
- [~] Release notes and versioning: CHANGELOG.md follows Keep a Changelog. No version has been released.
