# Phase 06: Background work

**Status:** In progress. Schedules, unattended runs, notifications and daily budgets are done. The sandbox is blocked: Docker is installed on this machine but its daemon was not running on 27 October 2026, so there is still no shell tool.

- [x] Schedules: run an agent's task on a timetable (U8). Every day, on chosen days, or every so many minutes or hours, in local time. A missed run happens once; a run is skipped while the previous one is unfinished or the agent is off ([D-019](../../DECISIONS.md#d-019-schedules-run-in-local-time-catch-up-once-and-never-overlap))
- [x] "Run now", pause and resume, edit and delete; schedules go with their agent or project
- [x] Unattended runs: the engine's unattended guard is applied. Folder and site rules and the agent's site list count as advance permission; the request offers "Always allow" for that folder or site; requests lapse after 24 hours and count as denied ([D-018](../../DECISIONS.md#d-018-unattended-runs-need-advance-permission-and-their-requests-lapse))
- [x] Notifications when a task finishes or waits for approval: desktop notifications, off by default, shown only when Clockwork's tab is in the background
- [x] Usage budgets across tasks: a per-agent daily token limit
- [ ] Event triggers (for example, a file appearing in a workspace)
- [~] Sandboxed command execution: verify Docker (`--network none`, read-only root, non-root user, resource limits, workspace mount only) or another sandbox; only then add a shell tool, in the `shell.exec` category. Blocked: the Docker daemon was not running
- [ ] A `verifying` task phase for test runs inside the sandbox (depends on the sandbox)
