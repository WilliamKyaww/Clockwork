# Contributing to Clockwork

Thank you for your interest. Clockwork is a personal, local-first AI agent platform. It is not yet published, and it has no licence yet: the owner will choose one before it is. Until then, please ask before using the code elsewhere.

## Before you start

Read [AGENTS.md](AGENTS.md). It holds the rules every change must keep (permissions enforced in the backend, no host shell, secrets kept out of code, logs and prompts), the conventions, and the definition of done. [STATE.md](STATE.md) says where the project is; the [phase checklists](docs/checklists/README.md) say what is planned.

## Set up

You need Node 24 and pnpm 12.

```sh
pnpm install
CLOCKWORK_ENABLE_MOCK_PROVIDER=1 pnpm dev
```

The mock provider answers locally, so you can work without any API key. [Development setup](docs/operations/development-setup.md) has the details, including how to drive the mock provider in tests.

## Checks

Run these before you ask for a review:

```sh
pnpm check      # lint, type-check and unit and integration tests
pnpm test:e2e   # builds the interface, then runs Playwright against a real server
```

The end-to-end suite includes an automated accessibility audit (axe, WCAG 2.2 AA) of every main screen in light and dark themes. Interface changes should also be looked at in both themes, at desktop and phone widths, with no console errors; [the test guide](docs/testing/test-strategy.md) describes the screenshot scripts.

## Changes

- **Keep changes focused.** One concern per change, with tests that cover the new behaviour, its failure paths and any permission boundary it touches.
- **Security-relevant changes** (the permission engine, tools, the local API guard, secrets, providers) need a test of the boundary and a note in the [security review](docs/security/security-review.md) or [threat model](docs/security/threat-model.md).
- **Decisions** that others will need to understand go in [DECISIONS.md](DECISIONS.md) as a new entry; old entries are superseded, never rewritten.
- **Dependencies** are added only when they earn their place. pnpm refuses versions published less than seven days ago, and install scripts are blocked.
- **Writing:** British English, sentence case for headings and buttons, and plain words in anything the owner reads.
- **Commits:** never add a `Co-authored-by` line for an AI model.

## Reporting a security problem

Please do not open a public issue. Contact the owner privately, describe what you found and how to reproduce it, and give them time to fix it before you share it.
