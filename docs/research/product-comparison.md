# Product comparison

This document compares the products named in the brief, from their public documentation. Source IDs refer to [sources.md](sources.md). **Reported** marks claims that only secondary sources make. **Unverified** marks claims where sources conflict or that could not be checked.

Clockwork reproduces none of these products' code, branding or proprietary text. Only publicly documented behaviours and patterns are compared.

## 1. Product profiles

### 1.1 OpenAI dots

Launched at DevDay on 29 September 2026 [S13, S14]. OpenAI's own pages refused automated access, so this profile relies on press coverage and a community summary of the help centre [S13, S16].

- **Always-on agents** run inside ChatGPT and keep working after the chat closes [S13].
- **Execution environment:**
  - Each dot has its own cloud computer and browser (reported) [S13].
  - Access to the user's own computer is opt-in and off by default. It is enabled from the ChatGPT desktop app and can be revoked [S16].
- **Proactive research:**
  - A dot scans connected apps for items that need attention.
  - The tools it uses for this are read-only. They cannot send messages, change content or control a computer, and Custom Rules cannot lift this restriction [S13, S16].
  - Follow-up actions go through the normal rules.
- **Automations** are recurring work triggered by a schedule or an external event (reported) [S13].
- **Custom Rules:** each supported action can be set to one of four behaviours [S16]:
  - *Take action without asking*
  - *Take action if pre-approved* (pre-approved means the user explicitly requested the action in their prompt)
  - *Ask before taking action*
  - *Hand off to you*
- **Auto-review** checks consequential actions against the user's instructions, rules and safety requirements before deciding whether approval is needed. Approval cannot override core safety requirements [S13, S16].
- **Human-only actions:**
  - Changing a password and transferring money always return to the user.
  - Permanently deleting data and installing software may need approval each time.
  - Approving one message does not grant ongoing permission to contact people [S16].
- **Monitoring:**
  - Activity View shows ongoing and delegated tasks and the steps taken.
  - Each dot's profile lists tasks as *In progress*, *Scheduled* and *Completed* [S16].
- **Collaboration:** ChatGPT Space is a shared workspace of Pages and files. Humans, ChatGPT, Codex and dots work there from shared context [S13].
- **Memory:** a dot learns preferences over time (reported) [S13].
  - Disconnecting an app stops new access but does not remove data the dot has already absorbed [S16].
- **Access:** Pro and Business Premium; enterprise beta. Reported as unavailable in the EU and UK [S15].

### 1.2 Meta Muse

Announced on 8 September 2026. Meta's newsroom post was read directly [S20].

- A **personal agent for consumers.** It sends email, books travel, fills in forms, browses and negotiates on the user's behalf [S20].
- **Long-running work:** it keeps working after the app closes and returns when something changes or when it needs approval [S20].
- **Muse Secure VM:** a dedicated cloud VM that holds the agent, the user's data and their service credentials. Meta describes it as isolated from other users' agents but does not state the mechanism.
  - A *Confidential VM*, encrypted with a key only the user holds, is announced as "later this year" [S20].
- **Sentinel:** a separate agent on the same machine, "kept apart from Muse at the system level" [S20].
  - Nothing reaches the internet unless Sentinel approves it.
  - Sentinel asks the user for permission when needed.
- **Approvals:** confirmation is required before sensitive actions such as sending email or making a purchase [S20].
- **Per-app scopes:** for example, email can be read-only or read-and-send. Services can be disconnected at any time [S20].
- **Credential isolation:**
  - Muse can use stored credentials without seeing them.
  - Passwords typed directly into the browser are hidden from the agent.
  - Payments use one-time cards through Link (by Stripe) [S20].
- **Memory:** it remembers what matters and the user can tell it to forget specific things. Meta does not describe a way to view stored memories [S20].
- **Audit trail:** Meta lists "a complete audit trail of actions done and planned" among the protections [S20].
- **Surfaces:** iOS, Android, the web and WhatsApp. AI glasses are "coming soon" [S20].
  - macOS app control and a "Muse Charm" device were announced later (summary only) [S23].

### 1.3 xAI Grok Bot

An early beta from 11 August 2026. The official docs were read directly [S30, S31].

- **Named, always-on Bots** work on a persistent cloud computer with a browser and files, and continue after the app closes [S31].
  - Secondary sources also describe a terminal [S33]. The FAQ does not mention one.
- **Shared computer:** all of an account's Bots share one cloud computer, including its files, browser sessions and logins [S30].
  - The docs say: "Do not use separate Bots as a security boundary".
  - Deleting a Bot does not remove files or logins from the shared computer [S31].
  - Secondary sources say the launch page claims each Bot has its own computer (unverified).
- **Routines** assign a workflow to one Bot and run it on a schedule or after an event [S31].
- **Skills and teach-a-task:**
  - A skill describes how to perform a task.
  - The user can record a browser workflow of up to ten minutes. The Bot turns it into a draft skill for the user to review and test [S31].
- **Approval cards** show the proposed operation and its inputs, with the options *Allow once*, *Always allow* (which can save a rule) and *Deny* [S30].
  - Approvals from routines, triggers or other Bots expire after about ten minutes, and the action does not run.
  - "An approval controls the proposed action. It does not reverse work already completed."
- **Auto Review** evaluates tool calls before they run, using *Ask first* and *Allow automatically* rules [S30].
  - When both kinds of rule match, *Ask first* wins.
  - Admin-locked rules can only make behaviour stricter.
  - xAI states that Auto Review "is model-based and should complement, not replace, least privilege and explicit approval boundaries."
- **Local computer execution** offers *Ask every time* (the default), *Always allow* or *Never allow*. The docs recommend *Never allow* unless a Bot needs local files [S30].
- **Takeover:** passwords, 2FA, CAPTCHAs and payment confirmations are completed by the human, who takes control and then selects "I'm done" [S30].
  - Secure secret requests are masked and excluded from the transcript.
- **Sharing:** a template link copies a Bot's configuration but not its computer, logins or history [S30].
- **Surfaces:** desktop apps for macOS, Windows and Linux, plus iOS, iPadOS and Android companion apps that sync. Voice input is supported [S31].
- **Usage:** included weekly usage, plus on-demand top-ups [S31].
  - Accounts and data settings follow Cursor's [S30].

### 1.4 OpenAI Codex (approval and execution pattern)

From the official docs [S40].

- **Two independent layers:**
  - The **sandbox mode** decides what is technically possible: `read-only`, `workspace-write` or `danger-full-access`.
  - The **approval policy** decides when to ask: `on-request`, `never`, or `granular` per category. `untrusted` has been retired.
  - The default *Auto* preset combines `workspace-write` with `on-request`.
- **Network** access is off by default. A proxy can constrain it with domain rules.
- **Protected paths** such as `.git`, `.agents`, `.codex` and `.aws` stay read-only even inside writable roots.
- **OS-level sandboxes:**
  - macOS: Seatbelt.
  - Linux: `bwrap` plus seccomp.
  - Windows: Microsoft Execution Containers (MXC) are preferred, with legacy `elevated` and `unelevated` modes as fallbacks [S40, S42].
- **Auto-review ("guardian"):** an optional reviewer agent assesses actions that already need approval.
  - It denies critical-risk actions, lets low and medium risk proceed, and sends high risk to the user.
  - It fails closed.
- **Trust defaults:** version-controlled folders default to *Auto*; other folders default to `read-only`.

### 1.5 Claude Code (permission pattern)

From the official docs [S50].

- **Modes:**
  - `default` (labelled *Manual*)
  - `acceptEdits`
  - `plan` (read-only exploration)
  - `auto` (a classifier reviews actions)
  - `dontAsk` (denies anything that would prompt)
  - `bypassPermissions` (only for isolated environments; actions that no mode auto-approves are still blocked)
- **Rules** are *allow*, *ask* and *deny*, scoped by tool and pattern, for example `Bash(npm test *)`, `Read(./.env)` or `WebFetch(domain:…)`.
  - They are evaluated **deny, then ask, then allow**. Specificity never reorders them.
  - "An allow rule can't carve an exception out of a deny rule."
- **Enforcement:** rules are enforced by the harness, not the model. Instructions in prompts or project files do not change what is allowed.
- **Prompt options:** *Yes*, *Yes, and don't ask again for &lt;scope&gt;* and *No*.
  - The persistent option appears **only when the prompt can show everything it would allow**. Otherwise only a one-time approval is offered.
  - The persistence of an approval depends on the tool. File edits last for the session; commands and domains are saved per repository.
- **Symlinks:** deny rules apply to both the requested path and the path it resolves to.
- **Managed settings** override all other sources. Deny rules from any scope win.

## 2. Comparison matrix

| Dimension | dots | Muse | Grok Bot | Codex | Claude Code |
| --- | --- | --- | --- | --- | --- |
| Primary user | Pro and business users | Consumers | Teams and individuals | Developers | Developers |
| Execution | Cloud computer per dot; opt-in local | Dedicated cloud VM | Shared cloud computer per account; opt-in local | Local OS sandbox; cloud tasks | Local, with optional sandbox |
| Persistence | Always-on, background | Always-on, background | Always-on, routines | Session or cloud task | Session |
| Scheduling | Automations (reported) | Not described | Routines (schedule or event) | — | — (external tooling) |
| Approval UI | Custom Rules (four behaviours) and Auto-review | Sentinel confirmations | Approval cards and Auto Review rules | Approval policy and guardian | Allow/ask/deny rules and modes |
| Human-only actions | Passwords, money transfers | Payments via one-time cards | Takeover for credentials, payments, CAPTCHAs | — | — |
| Memory | Learns preferences (reported) | Remembers and forgets on request | Per-Bot memory | Project instruction files | Project instruction files |
| Monitoring | Activity View; In progress / Scheduled / Completed | Audit trail (claimed) | Conversation; routines | Approval statuses | Transcript |
| Isolation claim | Own cloud computer (reported) | Secure VM; Sentinel separated "at the system level" | Shared computer; Bots are not a security boundary | OS sandbox | OS sandbox (optional) |
| Model choice | Fixed (reported) | Fixed (Muse Spark) | Fixed (reported) | Configurable | Configurable |

## 3. Takeaways for Clockwork

1. **Separate capability from permission.** Codex shows that "what the sandbox allows" and "when to ask" are independent axes. Clockwork's tool layer enforces execution boundaries (workspace roots, network policy). The permission engine separately decides allow, ask or deny.
2. **Precedence must be predictable.** Claude Code's deny, ask, allow order and Grok Bot's "Ask first wins" are the same rule. Clockwork adopts it, with a non-overridable safety floor above it.
3. **Offer persistent approvals only when the scope can be enforced.** Claude Code offers *don't ask again* only when it can show the full scope. Clockwork offers "approve for this task" and "approve within scope" only where the scope is mechanically checkable, such as a path prefix or an exact domain.
4. **Keep some actions human-only.** dots, Muse and Grok Bot all route credentials, payments and account-security changes to the human. Clockwork marks these categories `deny`, a hand-off, in every profile.
5. **Restrict background work.** dots restricts proactive work to read-only tools. Clockwork applies a stricter default to unattended or scheduled runs, where state-changing actions require approval.
6. **Make activity inspectable.** Every product exposes some form of activity log. Clockwork's task timeline is built from persisted events, not presentational progress messages.
7. **Treat model-based review as a supplement.** Grok Bot's and Codex's own docs say auto-review supplements least privilege. Clockwork's MVP uses deterministic policy only. A model-based reviewer may be added later behind the deterministic floor.
8. **Do not treat agents as a security boundary by accident.** Grok Bot's shared computer shows the risk. In Clockwork each agent's tool context is limited to its own project's workspaces and memory scopes, enforced in the backend.
9. **Provider transparency.** FreeLLMAPI routes requests across upstream providers. Clockwork shows which upstream served each response, using the `X-Routed-Via` header [S2, S6], and warns when `auto` routing is selected.

## 4. Evidence limitations

- The OpenAI help-centre and announcement pages could not be fetched. The dots profile depends on S13 and S16.
- The Grok Bot launch page could not be checked. The docs-based profile above may differ from marketing claims.
- No product was used hands-on. Behaviour is described from documentation, not observation.
- Pricing and availability change frequently and are not relied on for any design decision.
