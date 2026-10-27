# Phase 04: Permissions, approvals and tools

**Status:** Done, except the shell tool, which waits for a verified sandbox.

## Permission engine (R10, R11)

- [x] Pure, deterministic engine: safety floor, then tool enabled, then rules (never beats ask beats allow), then profile, then guards, then approvals and task grants (`permissions/engine.ts`, 28 unit tests)
- [x] Profiles: Manual, Supervised, Autonomous within boundaries, Custom (per-action overrides on a base profile)
- [x] Safety floor that no profile or rule can change: credentials and secret files, purchases and account security (handed to the owner), `.git` and `.clockwork` never writable
- [x] Rule-of-Two guard: after untrusted input, any change (including creating files, [D-015](../../DECISIONS.md#d-015-creating-files-after-untrusted-input-needs-approval)) needs approval; after untrusted input and private data, fetching needs approval
- [x] Unattended guard for runs without the owner present (engine only; nothing runs unattended yet)
- [x] Internet access per agent: off, listed sites only, or public web with listed sites trusted
- [x] Every decision recorded on the tool call, in the timeline and in the audit log

## Approvals (R12)

- [x] Approve once, approve for this task (within a folder or site), always allow (adds a rule, only where the scope can be enforced), deny with a note to the agent, stop the task (all tested)
- [x] The card shows the action, why Clockwork asks, the agent's stated purpose (marked unverified), the affected paths or address, side effects, risk, a diff or the proposed content, and the exact request
- [x] An approved action whose situation changed before it ran (for example, the file now exists) is not carried out
- [x] Rail count, overview and the activity panel show what is waiting

## Tools (R9)

- [x] Registry with names, input schemas, categories and side effects; two-phase prepare then execute
- [x] `list_files`, `read_file`, `write_file`: workspace-confined (no traversal, absolute paths, UNC, device names, alternate streams; real-path containment), protected paths refused, atomic writes, binary files refused (security tests)
- [x] `fetch_url`: SSRF guard on every hop (private, loopback, link-local, IPv4-mapped, NAT64, 6to4; connect-time lookup; literal addresses), size, time and content-type limits, same-host redirects only (security tests)
- [x] Untrusted results wrapped and marked; the task is tainted
- [ ] Shell tool: not built. Docker was not running, so no sandbox could be verified ([D-009](../../DECISIONS.md#d-009-no-host-shell-sandbox-only-command-execution)). Clockwork never runs commands on the host.
- [x] Memory tools (`search_memory`, `propose_memory`), bound to the task's scopes (Phase 05)
