# Research sources

All sources were accessed on **2026-10-26** unless stated otherwise.

## Evidence levels

| Level | Meaning |
| --- | --- |
| **Read** | The page or source file was fetched and read during research. |
| **Summary** | Only a search-engine result summary was available. Treat details as unverified until the primary page is read. |
| **Blocked** | The official page exists but refused automated access (HTTP 403). Its contents are known only through secondary sources that quote it. |

Source IDs (for example `[S2]`) are used throughout `docs/research/`.

## Model provider: FreeLLMAPI

| ID | Source | Type | Evidence | Used for |
| --- | --- | --- | --- | --- |
| S1 | [tashfeenahmed/freellmapi — README](https://github.com/tashfeenahmed/freellmapi) | Official repository | Read | Product scope, deployment model, security posture, licence (MIT) |
| S2 | [REST API reference](https://github.com/tashfeenahmed/freellmapi/blob/main/docs/en/api/01-rest-api.md) | Official docs | Read | Endpoints, auth, model naming, routing, errors, headers, usage endpoint |
| S3 | [Agent clients guide](https://github.com/tashfeenahmed/freellmapi/blob/main/docs/en/clients/01-agent-clients.md) | Official docs | Read | Base URL conventions, session handoff, MCP endpoint |
| S4 | [Architecture index](https://github.com/tashfeenahmed/freellmapi/blob/main/docs/en/architecture/00-high-level-index.md) | Official docs | Read | Router, fallback, tool-call rescue |
| S5 | [Streaming pipeline](https://github.com/tashfeenahmed/freellmapi/blob/main/docs/en/architecture/03-streaming-pipeline.md) | Official docs | Read | Usage frame, `stream_error`, tool-call buffering |
| S6 | [Observability](https://github.com/tashfeenahmed/freellmapi/blob/main/docs/en/architecture/06-observability.md) | Official docs | Read | Response headers, logging policy |
| S7 | [`server/src/routes/proxy.ts`](https://raw.githubusercontent.com/tashfeenahmed/freellmapi/main/server/src/routes/proxy.ts) | Source code | Read | `/v1/models` fields, usage `estimated` flag, error shapes, tool-call emission |
| S8 | [`server/src/routes/search.ts`](https://raw.githubusercontent.com/tashfeenahmed/freellmapi/main/server/src/routes/search.ts) | Source code | Read | Confirmed that search is a dashboard admin route, not a client API |

## Commercial agent products

| ID | Source | Type | Evidence | Used for |
| --- | --- | --- | --- | --- |
| S10 | [OpenAI — Introducing dots](https://openai.com/index/introducing-dots/) | Official announcement | Blocked | Referenced via S13 and S16 |
| S11 | [OpenAI Help — Getting started with your dot](https://help.openai.com/en/articles/20001530-getting-started-with-your-dot) | Official docs | Blocked | Referenced via S16 |
| S12 | [OpenAI Help — Dots privacy, security and safety FAQs](https://help.openai.com/en/articles/20001529-dots-privacy-security-and-safety-faqs) | Official docs | Blocked | Referenced via S16 |
| S13 | [VentureBeat — OpenAI launches Dots … and ChatGPT Space](https://venturebeat.com/technology/openai-launches-dots-always-on-ai-agent-coworkers-and-chatgpt-space-where-they-can-collaborate-with-human-teams) | Press | Read | Dots capabilities, Custom Rules, Auto-review, Activity View, ChatGPT Space |
| S14 | [TechCrunch — OpenAI launches Dots](https://techcrunch.com/2026/09/29/openai-launches-dots-its-bubbly-agentic-avatar/) | Press | Summary | Launch date and positioning |
| S15 | [NBC News — OpenAI launches Dots AI agents amid safety questions](https://www.nbcnews.com/tech/tech-news/openai-launches-dots-ai-agents-safety-questions-rcna600338) | Press | Summary | Availability (Pro, not EU/UK) |
| S16 | [DEV Community — OpenAI dots, explained from the docs: the permission model](https://dev.to/sword_luan_6dfb4e81cf5f15/openai-dots-explained-from-the-docs-the-permission-model-of-an-always-on-agent-5eoj) | Community summary of official docs | Read | Custom Rules behaviours, human-only actions, local access, proactive-research restrictions |
| S20 | [Meta — Introducing Muse](https://about.fb.com/news/2026/09/introducing-muse-personal-ai-agent/) | Official announcement | Read | Secure VM, Sentinel, approvals, memory, payments, surfaces |
| S21 | [Meta AI — Muse](https://ai.meta.com/muse/) | Official product page | Read (no substantive content) | — |
| S22 | [TechCrunch — Meta debuts its Muse AI agent](https://techcrunch.com/2026/09/08/meta-debuts-its-muse-ai-agent-will-consumers-trust-it/) | Press | Summary | Trust and privacy concerns |
| S23 | [Wikipedia — Muse (AI agent)](https://en.wikipedia.org/wiki/Muse_(AI_agent)) | Tertiary | Summary | Later announcements (macOS control, Muse Charm) |
| S30 | [xAI — Grok Bot: Approvals, security and privacy](https://docs.x.ai/grok-bot/approvals-security-and-privacy) | Official docs | Read | Approval cards, Auto Review, local execution settings, takeover, shared computer |
| S31 | [xAI — Grok Bot FAQ](https://docs.x.ai/grok-bot/faq) | Official docs | Read | Routines, skills, teach-a-task, platforms, usage, deletion |
| S32 | [xAI — Grok Bot security FAQ](https://docs.x.ai/grok-bot/security-faq) | Official docs | Summary | Sharing is not a security boundary |
| S33 | [Vellum — Official Grok Bot breakdown](https://www.vellum.ai/blog/official-grok-bot-breakdown) | Secondary | Summary | Terminal on cloud computer, no model choice |
| S40 | [OpenAI Codex — Agent approvals and security](https://learn.chatgpt.com/docs/agent-approvals-security) (redirected from developers.openai.com) | Official docs | Read | Sandbox modes, approval policies, protected paths, auto-review, OS sandboxes |
| S41 | [OpenAI Codex — Windows](https://developers.openai.com/codex/windows) | Official docs | Summary | Windows sandbox modes |
| S42 | [SmartScope — Codex MXC on Windows 11](https://smartscope.blog/en/blog/codex-mxc-windows-11-compatibility-2026/) | Secondary | Summary | Microsoft Execution Containers (MXC) requirements |
| S50 | [Claude Code — Configure permissions](https://code.claude.com/docs/en/permissions) | Official docs | Read | Permission modes, allow/ask/deny precedence, scoped rules, prompt options |
| S51 | [Claude Code — Permission modes](https://code.claude.com/docs/en/permission-modes) | Official docs | Referenced from S50, not read directly | Auto mode classifier, protected paths |

## Security research and prior art

| ID | Source | Type | Evidence | Used for |
| --- | --- | --- | --- | --- |
| S60 | [Meta AI — Practical AI agent security (Agents Rule of Two)](https://ai.meta.com/blog/practical-ai-agent-security/) | Vendor research | Summary | Rule of Two |
| S61 | [Simon Willison — New prompt injection papers](https://simonwillison.net/2025/Nov/2/new-prompt-injection-papers/) | Expert commentary | Summary | Lethal trifecta, limits of the Rule of Two, adaptive attacks |
| S62 | [Trend Micro — What OpenClaw reveals about agentic assistants](https://www.trendmicro.com/en_us/research/26/b/what-openclaw-reveals-about-agentic-assistants.html) | Vendor security research | Summary | OpenClaw incident patterns |
| S63 | [IBM X-Force — What OpenClaw reveals about agentic AI security risks](https://www.ibm.com/think/x-force/what-openclaw-reveals-about-agentic-ai-security-risks) | Vendor security research | Summary | Malicious skills, CVE-2026-25253 |
| S64 | [Cisco — Personal AI agents like OpenClaw are a security nightmare](https://blogs.cisco.com/ai/personal-ai-agents-like-openclaw-are-a-security-nightmare) | Vendor security research | Summary | Credential leakage |
| S65 | [Nebius — OpenClaw security: architecture and hardening guide](https://nebius.com/blog/posts/openclaw-security) | Vendor guide | Summary | Loopback binding as default |
| S66 | [goose — Permission modes](https://goose-docs.ai/docs/guides/goose-permissions) | Official docs | Summary | Auto / Manual / Smart approval / Chat-only modes |

## Architecture references

| ID | Source | Type | Evidence | Used for |
| --- | --- | --- | --- | --- |
| S70 | [MCP specification 2026-07-28 changelog](https://modelcontextprotocol.io/specification/2026-07-28/changelog) | Official spec | Summary | Stateless transport, removal of `initialize` handshake |
| S71 | [Docker — Docker Sandboxes](https://www.docker.com/blog/docker-sandboxes-run-claude-code-and-other-coding-agents-unsupervised-but-safely/) | Vendor blog | Summary | microVM isolation, network proxy allow/deny lists |
| S72 | [LangGraph — Durable execution](https://docs.langchain.com/oss/python/langgraph/durable-execution) and [Interrupts](https://docs.langchain.com/oss/javascript/langgraph/interrupts) | Official docs | Summary | Checkpointing, interrupt/resume, idempotent side effects |
| S73 | [Letta — Agent memory](https://docs.letta.com/guides/agents/memory) | Official docs | Summary | Memory blocks, recall vs archival memory |
| S74 | npm registry (`npm view <package> version time`) | Registry | Read | Dependency versions and publish dates (see `docs/PRD/tech-stack.md`) |

## Not available in this session

- The brief refers to **two uploaded screenshots** showing Codex and Claude Code autonomy selectors. They were not attached to the session. The autonomy design relies on S40 and S50 instead.
- **OpenAI** pages (S10–S12) returned HTTP 403 to automated fetching. Claims about dots rely on S13 and S16 and are marked *reported*.
- **xAI's launch page** for Grok Bot could not be checked. Secondary sources say it contradicts the docs on whether Bots share one computer. Only the official docs (S30, S31) are relied on here.
- **Visual references:** product screenshots could not be inspected. Clockwork's visual identity is original. Only interaction patterns are drawn from documentation.
