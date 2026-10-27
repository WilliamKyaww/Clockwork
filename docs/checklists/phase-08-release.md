# Phase 08: Release readiness

**Status:** Not started. The owner plans to open-source Clockwork and make it usable by less technical people with their own FreeLLMAPI keys.

- [ ] Packaging: a single command or installer; consider a desktop shell around the same interface ([D-001](../../DECISIONS.md#d-001-local-first-web-application-with-a-deferred-desktop-shell))
- [ ] First-run onboarding for people who have never run FreeLLMAPI: what it is, how to get a key, how to test the connection
- [ ] Automated accessibility audit (axe) in the end-to-end suite, and a screen-reader pass (NVDA on Windows)
- [ ] Independent security review of the permission engine, tools and local API
- [ ] Backups and export of the database from Settings
- [ ] Licence choice and contribution guide; remove `UNLICENSED`
- [ ] Code-split the web bundle by route (currently one chunk of about 870 kB, about 260 kB compressed)
- [ ] Release notes and versioning
