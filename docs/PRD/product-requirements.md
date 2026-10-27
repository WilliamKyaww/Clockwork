# Product requirements

## 1. Vision

Clockwork is a **personal AI agent platform that runs on your own machine**. You create persistent agents, give each one an objective, tools and a permission boundary, and watch their work as it happens. The platform is useful with a single agent and a single provider (FreeLLMAPI).

Clockwork prioritises dependable execution, user control and transparency over impressive but unreliable autonomy.

## 2. Users and scenarios

There is one primary user: the owner of the machine, a technical individual.

| # | Scenario | MVP |
| --- | --- | --- |
| U1 | Chat with any available model, keeping the history | Yes |
| U2 | Create a research agent with read-only web access and ask it to investigate a topic, keeping the source links | Yes. Uses fetch only; search comes later. |
| U3 | Give an agent a project workspace and ask it to draft or edit documents, approving each change | Yes |
| U4 | Leave a task running, close the browser, come back and see what happened | Yes. Works while the local server runs. |
| U5 | Restart the computer mid-task and resume | Yes. Resumes from the last completed step. |
| U6 | Review and delete what the system remembers | Yes |
| U7 | See which models and upstream providers consumed tokens, per agent and task | Yes |
| U8 | Run an agent on a schedule to monitor a topic | Later (Phase 06) |
| U9 | Have an agent run tests in a sandbox | Later (sandbox verification) |
| U10 | Delegate between specialist agents | Later (Phase 07) |

## 3. MVP requirements

The priorities follow the brief. Each requirement has an ID that tests and checklists refer to.

### Foundation

- **R1. Application shell.**
  - Polished, responsive and keyboard-accessible.
  - Light and dark themes.
  - Sidebar navigation: Chat, Tasks, Approvals, Agents, Projects, Memory, Usage, Settings.
- **R2. Local-only by default.**
  - The server binds `127.0.0.1`.
  - The local API rejects cross-site and DNS-rebinding requests.

### Providers and chat

- **R3. FreeLLMAPI configuration.**
  - The user can set the base URL and API key.
  - The key is stored in the OS credential store and never returned to the browser.
  - A test-connection action reports a clear status.
- **R4. Model discovery and selection.**
  - Models are listed from `/v1/models`, with context window, availability and capabilities. Unknown capabilities are shown as unknown.
  - Selection levels: a default model, a model per conversation, a model per agent, and an override per task.
- **R5. Streaming chat.**
  - Responses are generated server-side and streamed to the UI.
  - The user can stop generation.
  - The served upstream model (`X-Routed-Via`) is shown per response.
- **R6. Persistent conversations.**
  - Conversations survive a closed browser and a restarted server.
  - A response interrupted by a restart is marked *interrupted* and keeps its partial text.

### Agents and runtime

- **R7. Agents.**
  - Create, rename, duplicate, enable or disable, and delete with confirmation.
  - Configuration covers instructions, model, tools, autonomy profile and limits.
- **R8. Task runtime.**
  - An agent runs a task as a loop of model calls and tool calls.
  - It has budgets for model calls, tokens and wall time.
  - It supports cancellation.
  - It ends with a completion summary, or with an error report that says what remains unfinished.
- **R9. Tools.**
  - The registry declares each tool's purpose, input schema, permission category, side effects and constraints.
  - MVP tools: list, read and write workspace files; fetch a web page; search and propose memory.

### Permissions and approvals

- **R10. Autonomy profiles.** Manual, Supervised, Autonomous within boundaries, and Custom.
- **R11. Action-level enforcement.**
  - The backend evaluates every tool call: safety floor, then deny, then ask, then grants, then profile.
  - Tools re-validate workspace and network boundaries themselves.
- **R12. Approvals.** The user can approve once, approve for this task, approve within a scope (only where enforceable), deny, or cancel the task.
  - The card shows the action, the reason, the affected resources, the exact operation, side effects and risk.

### Visibility and organisation

- **R13. Task status and timeline.**
  - Statuses: queued, running, waiting for approval, completed, failed, cancelled.
  - A live timeline is built from persisted events. Nothing is fabricated.
- **R14. Projects.** Projects group conversations, tasks, workspaces, instructions and project memory. Data never crosses projects.
- **R15. Memory.**
  - User, project and agent scopes.
  - Agent proposals need review before use.
  - Retrieval is relevance-based and limited to permitted scopes.
  - The user can inspect, edit and delete memories.
- **R16. Usage.**
  - Tokens per call are recorded with a provenance label: provider, provider estimate, or local estimate.
  - Views by provider, model, agent and task.
  - Cost shows as "not reported" unless pricing is configured.

### Quality

- **R17. Tests and docs.**
  - The test suite runs without credentials, using a mock provider.
  - The setup docs work from a clean checkout.

## 4. Non-functional requirements

| ID | Requirement |
| --- | --- |
| N1 | **Security.** Secrets never reach logs, the browser, prompts or the database. Untrusted content cannot expand permissions. |
| N2 | **Reliability.** Task state is durable in SQLite. A restart neither loses nor duplicates side effects. |
| N3 | **Transparency.** Statuses reflect real events. Usage and cost provenance is labelled. The UI shows which provider receives data. |
| N4 | **Accessibility.** WCAG 2.2 AA: keyboard operation, visible focus, contrast, labels, reduced motion, accessible dialogs. |
| N5 | **Performance.** The UI stays responsive while streaming. The first token is rendered as soon as it arrives. |
| N6 | **Maintainability.** Clear module boundaries, typed interfaces, small files, and documentation kept in sync. |
| N7 | **Language.** British English in code comments, documentation and UI copy. |

## 5. Out of scope for the MVP

These are deferred to later phases; see the [checklists](../checklists/README.md):

- unrestricted host shell
- payments
- email and messaging integrations
- desktop automation
- skill or plugin marketplaces
- multi-agent swarms
- remote or multi-user deployment
- automatic cross-provider routing
- mobile apps

## 6. Interface surfaces

| Surface | Purpose | MVP |
| --- | --- | --- |
| Chat | Conversations; model picker; streaming; stop and retry; routed-provider label | Yes |
| Tasks | Queue and history with status filters; create a task for an agent | Yes |
| Task detail | Objective, live timeline (model calls, tool calls, approvals, results), usage, cancel and retry | Yes |
| Approvals | Inbox of pending approvals with full context and decision options; history | Yes |
| Agents | List and editor: instructions, model, tools, autonomy profile, limits, effective permissions | Yes |
| Projects | List and detail: instructions, workspaces, conversations, tasks | Yes |
| Memory | Browse by scope; review proposals; edit and delete | Yes |
| Usage | Token totals by provider, model, agent and task; provenance labels | Yes |
| Settings | Providers and models; appearance; data and privacy; diagnostics | Yes |
| Tools | Tool catalogue with categories and risk | Yes, read-only |
| Logs and diagnostics | Recent audit events; server status | Basic |

The design direction is recorded in `DESIGN.md` once the UI is built. It is a calm, typographic, low-chrome interface for long sessions. Colour is reserved for state: running, waiting, failed and approved.
