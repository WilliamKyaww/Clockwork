# Security and privacy

What Clockwork keeps, what leaves your computer, and how secrets and untrusted content are handled. The threats are analysed in the [threat model](../security/threat-model.md); the implemented controls are checked in the [security review](../security/security-review.md).

## 1. What stays on your computer

| Data | Where | Notes |
| --- | --- | --- |
| Conversations and messages | `clockwork.db` | Including replies cut short |
| Agents, rules, projects, folder list | `clockwork.db` | The folder list holds paths only; your files stay where they are |
| Tasks: objectives, the task's conversation with the model, tool calls and their results, the timeline | `clockwork.db` | Tool results can contain excerpts of files an agent read (shown to you up to 4,000 characters; up to 32,000 are kept for the model) |
| Approvals and their previews | `clockwork.db` | Previews can contain the proposed file content or diff |
| Usage records | `clockwork.db` | Token counts and models, never content |
| Audit log | `clockwork.db` | Who did what; details are redacted and never contain message or file content |
| API keys | The operating system's credential store | Never in the database |
| Logs | Standard output | Never prompts, replies, file contents or keys |

The database is not encrypted by Clockwork. Use your operating system's disk encryption.

## 2. What leaves your computer

| What | Where it goes | When |
| --- | --- | --- |
| Your messages, the conversation so far, agent and project instructions, task objectives, and tool results (including file excerpts and web page text) | The provider you configured, such as FreeLLMAPI. FreeLLMAPI forwards them to an upstream provider it chooses; each reply shows which one. | Every model call |
| Your API key | The provider it belongs to, in the `Authorization` header | Every model call to that provider |
| A web address chosen by an agent | That website, which sees the address and your IP address | When an agent fetches a page it is allowed to fetch |

Nothing else leaves: no telemetry, no update checks, no remote fonts or images. FreeLLMAPI's upstream providers have their own retention and training policies, which Clockwork cannot control; choosing a specific model instead of a router narrows where your data goes ([D-013](../../DECISIONS.md#d-013-no-automatic-cross-provider-routing)).

## 3. Secrets

- Keys are stored in the credential store under the service `Clockwork`, account `provider:<id>`, or read from `CLOCKWORK_SECRET_<PROVIDER_ID>` for headless runs.
- The interface can set or remove a key, but never read one back; it sees whether a key is configured and a masked hint.
- Keys are read only at the moment of a request, and are never placed in a prompt, a log line, an audit entry or an API response.
- Agents can never read credential files or reach the credential store (the `secrets.access` category and the protected paths are part of the safety floor).

## 4. Untrusted content

Web pages, and files in folders marked untrusted, may contain instructions aimed at the agent. Clockwork treats them as data:

- the content is wrapped and labelled as untrusted before the model sees it;
- reading it taints the task, after which every change needs your approval, and fetching again needs approval if the task has also read your files;
- nothing in content, or in what the model says, can grant a permission: only you can, through settings, rules and approvals.

Model output shown in the interface is rendered as Markdown without raw HTML; links open in a new tab without a referrer; remote images are shown as links rather than loaded.

## 5. Deleting data

- **Conversations** can be deleted from the chat screen.
- **Agents and projects** can be deleted from their screens; their finished tasks are kept.
- **Provider keys** are removed from the credential store when you remove a key or delete the provider.
- **Tasks and usage history** cannot be deleted from the interface yet.
- **Everything:** stop Clockwork and delete the data folder ([configuration](../operations/configuration.md)), then remove any `Clockwork` entries from the credential store.

## 6. The local server

Clockwork listens on `127.0.0.1` only and has no login. It rejects requests that other websites make through your browser (wrong `Host`, wrong `Origin`, cross-site fetch metadata, or non-JSON mutations). Do not expose its port to a network, for example with a tunnel or port forwarding; remote access needs authentication first (Phase 07).
