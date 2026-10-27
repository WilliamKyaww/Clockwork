# Phase 06: Background work

**Status:** Not started.

- [ ] Schedules: run an agent's task on a timetable (U8)
- [ ] Event triggers (for example, a file appearing in a workspace)
- [ ] Unattended runs: the engine's unattended guard is applied (already built and tested); approvals requested by unattended runs expire
- [ ] Notifications when a task finishes or waits for approval (desktop notification, optional)
- [ ] Sandboxed command execution: verify Docker (`--network none`, read-only root, non-root user, resource limits, workspace mount only) or another sandbox; only then add a shell tool, in the `shell.exec` category
- [ ] A `verifying` task phase for test runs inside the sandbox
- [ ] Usage budgets across tasks (per day, per agent)
