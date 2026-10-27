---
version: 1
slug: "src-app-tsx"
primary_target: "src/App.tsx"
related_targets: ["src/styles/tokens.css"]
---

# Surface brief: Clockwork app shell

## Scope

- **Surface:** the Clockwork web app shell and its first working screens. These are Chat (with activity visible), the Activity overview, Settings → Providers and Usage. Later screens (Tasks, Approvals, Agents, Projects and Memory) inherit this world.
- **Visitor mode:** Operate.
- **Audience and job:** the technical owner in long desktop sessions; later, open-source users running their own copy with their own FreeLLMAPI keys. The job is to chat with models, connect a provider, see what agents are doing, answer approvals and check usage.
- **Confirmed constraints:**
  - British English.
  - WCAG 2.2 AA.
  - Light and dark themes.
  - The start screen is the user's choice: chat with activity visible, or the Activity overview.
  - Density is the user's choice: sparse, balanced or dense. Sparse hides models, usage and tool detail.
  - No cute, chatty or over-friendly persona.
  - Never overwhelming.
  - Nothing fabricated: statuses, figures and costs come from recorded data.
- **Memorable moment:** each reply's route is drawn as a short line, Clockwork → FreeLLMAPI → the upstream model that served it.
- **Unresolved:** there is no logo yet, and the wordmark is set in type.

## Direction contract

- **THESIS:** Clockwork reads like a transit system's signage. Every agent is a line with a route disc. Every run is a line of stations. Every reply shows its route from Clockwork through FreeLLMAPI to the upstream model. It refuses the category default of a grey sidebar, a centred chat and one indigo accent.
- **OWN-WORLD:**
  - A black signage-band rail in both themes, with white or graphite work areas.
  - Archivo neo-grotesk in sentence case, at medium weight.
  - Fragment Mono only for tabular figures, IDs and tokens.
  - Enamel route discs in a fixed set of line colours identify agents.
  - States are station marks: filled for passed, ringed for current, an amber diamond for a hold, struck red for failed, hollow for pending.
- **STORY:** The owner sees which model and upstream answered, what each agent is doing and what waits on them. Estimates look different from reported figures, so the numbers can be trusted.
- **FIRST VIEWPORT:**
  - **Left:** a 248 px black rail holding the wordmark, navigation with run and approval counts, agent discs, and the provider status at its foot.
  - **Centre:** a header with the title and model picker, then a reading column of at most 72ch. Route lines sit above replies, with a tabular meta row. The composer is pinned at the bottom with Send and Stop.
  - **Right:** a 360 px "Running now" panel with run lines and the first waiting approval. It collapses below 1280 px.
- **FORM:** Transit Standards (grounded direction 6 of 7; seed 91609f69). It carries four raises: tabular figures, fixed agent identity plates, hollow estimated figures, and fixed-scale run lines.
- **FINISH:** unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
