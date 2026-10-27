---
name: Clockwork
description: A self-hosted agent workspace that reads like a transit system's signage.
colors:
  band: "#141414"
  band-ink: "#ffffff"
  band-ink-2: "#b9b9b3"
  band-ink-3: "#8f8f89"
  band-hover: "#222222"
  band-active: "#2f2f2e"
  band-rule: "#2b2b2a"
  ground: "#ffffff"
  ground-2: "#f7f7f4"
  ground-3: "#efefeb"
  ink: "#141414"
  ink-2: "#4f4f4a"
  ink-3: "#6b6b65"
  rule: "#e2e2dd"
  rule-2: "#cdcdc7"
  rule-strong: "#141414"
  accent: "#1f5fd6"
  accent-ink: "#ffffff"
  accent-ground: "#e9f0fd"
  focus: "#1f5fd6"
  hold: "#f2b705"
  hold-ground: "#fff6d6"
  hold-rule: "#e6c75a"
  hold-ink: "#3b2d00"
  fail: "#c4271d"
  fail-ground: "#fdeceb"
  fail-rule: "#f0b4ae"
  fail-ink: "#8c1a13"
  ok: "#1b7f45"
  ok-ground: "#e8f5ec"
  band-dark: "#0a0a0a"
  ground-dark: "#1b1b1a"
  ground-2-dark: "#222221"
  ground-3-dark: "#2b2b29"
  ink-dark: "#f1f1ec"
  ink-2-dark: "#c4c4bd"
  ink-3-dark: "#9d9d96"
  rule-dark: "#33332f"
  rule-2-dark: "#46463f"
  accent-dark: "#7aa6ff"
  fail-dark: "#ff7a6e"
  ok-dark: "#4cc283"
  line-blue: "#1f5fd6"
  line-green: "#1b7f45"
  line-orange: "#c4500f"
  line-purple: "#7a3fb8"
  line-teal: "#0b7480"
  line-brown: "#8a5a2b"
  line-grey: "#5c6066"
  line-crimson: "#b0274f"
  band-ok: "#3fb27a"
  band-fail: "#ff7a6e"
  on-hold: "#1d1600"
typography:
  display:
    fontFamily: "'Archivo Variable', 'Archivo', system-ui, 'Segoe UI', sans-serif"
    fontSize: "1.75rem"
    fontWeight: 620
    lineHeight: 1.22
    letterSpacing: "-0.01em"
    fontVariation: "'wdth' 88"
  headline:
    fontFamily: "'Archivo Variable', 'Archivo', system-ui, 'Segoe UI', sans-serif"
    fontSize: "1.375rem"
    fontWeight: 620
    lineHeight: 1.22
    letterSpacing: "-0.01em"
    fontVariation: "'wdth' 88"
  title:
    fontFamily: "'Archivo Variable', 'Archivo', system-ui, 'Segoe UI', sans-serif"
    fontSize: "1.125rem"
    fontWeight: 620
    lineHeight: 1.22
    letterSpacing: "-0.01em"
  body:
    fontFamily: "'Archivo Variable', 'Archivo', system-ui, 'Segoe UI', sans-serif"
    fontSize: "1rem"
    fontWeight: 400
    lineHeight: 1.62
  ui:
    fontFamily: "'Archivo Variable', 'Archivo', system-ui, 'Segoe UI', sans-serif"
    fontSize: "0.9375rem"
    fontWeight: 400
    lineHeight: 1.4
  label:
    fontFamily: "'Archivo Variable', 'Archivo', system-ui, 'Segoe UI', sans-serif"
    fontSize: "0.875rem"
    fontWeight: 620
    lineHeight: 1.4
  caption:
    fontFamily: "'Archivo Variable', 'Archivo', system-ui, 'Segoe UI', sans-serif"
    fontSize: "0.8125rem"
    fontWeight: 400
    lineHeight: 1.4
  figure:
    fontFamily: "'Fragment Mono', ui-monospace, 'Cascadia Mono', Consolas, monospace"
    fontSize: "0.75rem"
    fontWeight: 400
    lineHeight: 1.4
    fontFeature: "'tnum'"
  figure-large:
    fontFamily: "'Fragment Mono', ui-monospace, 'Cascadia Mono', Consolas, monospace"
    fontSize: "1.125rem"
    fontWeight: 400
    lineHeight: 1.4
    fontFeature: "'tnum'"
rounded:
  plate: "0px"
  sm: "4px"
  item: "6px"
  md: "8px"
  lg: "12px"
  full: "999px"
spacing:
  "1": "4px"
  "2": "8px"
  "3": "12px"
  "4": "16px"
  "5": "20px"
  "6": "24px"
  "8": "32px"
  "10": "40px"
  "12": "48px"
  rail: "248px"
  panel: "360px"
  reading: "72ch"
components:
  button-primary:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.ground}"
    typography: "{typography.label}"
    rounded: "{rounded.md}"
    padding: "0 14px"
    height: "36px"
  button-secondary:
    backgroundColor: "{colors.ground}"
    textColor: "{colors.ink}"
    typography: "{typography.label}"
    rounded: "{rounded.md}"
    padding: "0 14px"
    height: "36px"
  button-ghost:
    backgroundColor: "transparent"
    textColor: "{colors.ink-2}"
    typography: "{typography.label}"
    rounded: "{rounded.md}"
    padding: "0 14px"
    height: "36px"
  button-ghost-hover:
    backgroundColor: "{colors.ground-3}"
    textColor: "{colors.ink}"
  button-danger:
    backgroundColor: "{colors.fail-ground}"
    textColor: "{colors.fail-ink}"
    typography: "{typography.label}"
    rounded: "{rounded.md}"
    padding: "0 14px"
    height: "36px"
  input:
    backgroundColor: "{colors.ground}"
    textColor: "{colors.ink}"
    typography: "{typography.ui}"
    rounded: "{rounded.md}"
    padding: "8px 12px"
    height: "40px"
  segmented:
    backgroundColor: "{colors.ground-2}"
    textColor: "{colors.ink-2}"
    rounded: "{rounded.md}"
    padding: "3px"
  segmented-checked:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.ground}"
    rounded: "{rounded.item}"
    height: "32px"
  rail:
    backgroundColor: "{colors.band}"
    textColor: "{colors.band-ink}"
    width: "{spacing.rail}"
  rail-link:
    textColor: "{colors.band-ink-2}"
    rounded: "{rounded.item}"
    padding: "0 10px"
    height: "36px"
  rail-link-active:
    backgroundColor: "{colors.band-active}"
    textColor: "{colors.band-ink}"
  route-disc:
    backgroundColor: "{colors.line-blue}"
    textColor: "#ffffff"
    rounded: "{rounded.full}"
    size: "24px"
  notice:
    backgroundColor: "{colors.ground-2}"
    textColor: "{colors.ink-2}"
    rounded: "{rounded.md}"
    padding: "12px 16px"
  notice-hold:
    backgroundColor: "{colors.hold-ground}"
    textColor: "{colors.hold-ink}"
  notice-fail:
    backgroundColor: "{colors.fail-ground}"
    textColor: "{colors.fail-ink}"
  dialog:
    backgroundColor: "{colors.ground}"
    textColor: "{colors.ink}"
    rounded: "{rounded.plate}"
    padding: "24px"
    width: "440px"
  activity-panel:
    backgroundColor: "{colors.ground-2}"
    width: "{spacing.panel}"
    padding: "24px 24px 32px"
---

# Design System: Clockwork

## Overview

**Creative North Star: "Transit Standards"**

Clockwork reads like a transit system's signage. A black signage band runs down the left edge in both themes; the work areas beside it are white or graphite. Every agent is a line with an enamel route disc, every run is a line of stations, and every reply carries a short route line from Clockwork through FreeLLMAPI to the upstream model that served it. The grammar comes from wayfinding, not from software chrome: heavy horizontal rules open sections, square plates hang under the band, and figures are set in a tabular monospace like a timetable.

The system is built for long operating sessions, so it stays quiet. Archivo sets everything in sentence case at medium to semibold weight, with its narrower widths kept for titles, as signage lettering is. Colour is never decorative: it carries identity (line colours), state (hold, fail, ok) or focus (accent), and the rest of the surface is ink on ground. Density is the user's choice, and the whole spacing scale moves with it rather than individual screens deciding for themselves.

The build refuses the category default of a grey sidebar, a centred chat and a single indigo accent. Trust is a visual property here: an estimated figure is drawn hollow so it can never pass for one the model reported, and a state is shown by shape as well as colour.

**Key Characteristics:**
- A black signage band (the rail) in both light and dark themes.
- Enamel line colours that are identical in both themes and stable per provider or upstream.
- Station marks whose shape carries state: filled, ringed, amber diamond, red struck, hollow struck, hollow.
- Archivo in sentence case; Fragment Mono only for figures, identifiers and tokens.
- Flat work areas divided by rules; shadows only on things that float or that you type into.
- One spacing scale multiplied by the density preference.

## Colors

Ink on ground, a black band, and a fixed set of enamel line colours; every hue has a job.

### Primary
- **Signal Blue** (`accent`; dark theme `accent-dark`): links, the caret, the selection tint and the focus ring (`focus` matches it). It is not a brand wash; it never fills a panel or a primary button.

### Secondary
- **Enamel Line Colours** (`line-blue`, `line-green`, `line-orange`, `line-purple`, `line-teal`, `line-brown`, `line-crimson`, `line-grey`): the identity of a provider, upstream platform or agent, shown as route discs and as the ring of a route stop. They are the same in both themes and each carries white lettering at 4.5:1 or better. A key is assigned one of the first seven by a stable hash, so the same source always wears the same colour; grey is reserved for "unknown".

### Tertiary
- **Hold Amber** (`hold`, with `hold-ground`, `hold-rule`, `hold-ink`): anything waiting on the owner. The amber diamond station, the approval count in the rail, the hold notice.
- **Fault Red** (`fail`, with `fail-ground`, `fail-rule`, `fail-ink`; dark `fail-dark`): failures only. The struck station, failed route stops, error notices, the danger button.
- **Running Green** (`ok`, `ok-ground`; dark `ok-dark`): a healthy provider. Used sparingly, as a station colour, never as a success banner.

### Neutral
- **Signage Black** (`band`; dark `band-dark`): the rail, the mobile bar, the usage ledger's header and the top rule of plates. With `band-ink`, `band-ink-2`, `band-ink-3` for lettering at three levels, and `band-hover`, `band-active`, `band-rule` for states and dividers inside the band.
- **Platform White / Graphite** (`ground`; dark `ground-dark`): the work area. `ground-2` (the activity panel, notices, segmented track) and `ground-3` (user messages, ghost hover, inline code) step it.
- **Timetable Ink** (`ink`, `ink-2`, `ink-3`; dark `ink-dark` family): primary text, secondary text, and hints, captions and meta.
- **Rules** (`rule`, `rule-2`, `rule-strong`): hairline dividers, control borders, and the heavy section rule. `rule-strong` equals ink, so heavy rules read as part of the lettering.

### Named Rules
**The Colour Carries a Job Rule.** Every coloured pixel is identity, state or focus. If it is none of those, it is ink, ground or rule.

**The Fixed Line Rule.** Line colours never change between themes and are never chosen by hand per screen. Use the stable assignment for the key; use grey only when the source is unknown.

**The Black Band Rule.** The band is black in both themes. Dark mode darkens it (`band-dark`); it never turns into a grey or coloured sidebar.

## Typography

**Display Font:** Archivo Variable, with its width axis (with Archivo, system-ui, Segoe UI)
**Body Font:** Archivo Variable (same stack)
**Label/Mono Font:** Fragment Mono (with ui-monospace, Cascadia Mono, Consolas)

**Character:** A neo-grotesk used like signage lettering, condensed for titles and open for reading, paired with a mono that only ever sets numbers, IDs and tokens. Both are self-hosted through @fontsource; the content security policy allows fonts and images from the app's own origin only.

### Hierarchy
- **Display** (620, 1.75rem, 1.22, width 88%): page titles. Drops to the headline size below 720px.
- **Headline** (620, 1.375rem, 1.22, width 88%): the chat header title and the activity panel title. The rail wordmark uses this size at 720 with -0.015em tracking.
- **Title** (620, 1.125rem, 1.22): section titles, dialog titles, Markdown headings.
- **Body** (400, 1rem, 1.62): replies, user messages and the composer. Reading column capped at 72ch (68ch sparse, 80ch dense); descriptions cap at 64ch. Dense density sets body at 0.9375rem.
- **UI** (400, 0.9375rem, 1.4): the default body text of the interface, inputs and rail links (at 520).
- **Label** (620, 0.875rem): buttons, field labels, notice titles.
- **Caption** (400 to 620, 0.8125rem): hints, table headers, group titles in the rail and menus, footnotes.
- **Figure** (Fragment Mono 400, 0.75rem, tabular): token counts, durations, model identifiers in route lines. **Figure large** (1.125rem) sets ledger and overview totals.

### Named Rules
**The Sentence Case Rule.** Every heading, label, button and group title is sentence case. Nothing is uppercased or widely tracked; tracking stays between -0.015em and 0.01em.

**The Mono for Figures Rule.** Fragment Mono appears only for tabular figures, identifiers and tokens. Display names stay in Archivo, even inside a route line.

**The Narrow Title Rule.** Archivo's narrower width (88%) is for page and screen titles and the ledger header. Body text stays at full width.

## Layout

The desktop shell is a two-column grid: the 248px rail, then the main area. On the chat screen the main area splits again into the conversation column and a 360px activity panel on `ground-2` with a left rule; the panel hides below 1280px and in sparse density. The chat column has a 72px header with a bottom rule, a thread whose messages are 32px apart, and the composer pinned at the bottom; thread and composer share a max width of the reading width plus 2 × 40px padding plus 80px. Pages (Overview, Usage, Settings) use a centred column of 1040px (normal) or 1320px (wide) with 32/40/48px padding; Overview splits into a main column and a 280 to 380px side column, collapsing to one column below 1100px.

Below 900px the rail is replaced by a 56px band-coloured mobile bar with a menu button that opens the rail as a drawer (up to 300px or 86vw). Below 720px horizontal page and chat padding drops to 16px.

Spacing follows a 4px base (`spacing.1` to `spacing.12`), and every step is multiplied by `--density`: 1 for balanced, 1.18 for sparse, 0.78 for dense. Control heights are density-scaled too, with floors (buttons never below 30px, small buttons never below 28px, inputs never below 34px). Density also decides content: sparse hides route lines, token figures and the composer hint behind a per-reply "Details" toggle and hides the activity panel. The preference is written to `data-density` on the root, beside `data-theme` (system, light or dark, chosen in Settings).

### Named Rules
**The One Scale Rule.** Spacing comes from the density-scaled scale. A screen does not invent its own compact or roomy variant; it inherits the user's density.

## Elevation & Depth

Work areas are flat and divided by rules, not cards. Tonal layering does the rest: `ground-2` for the panel and notices, `ground-3` for user messages and inline code. Shadows are reserved for two cases: the composer (the one surface you type into at the foot of the thread) and floating plates (the confirm dialog, the model picker menu). Overlays dim the page with near-black at 45 to 50 per cent.

### Shadow Vocabulary
- **Composer lift** (`shadow-1`; light `0 1px 2px rgb(20 20 20 / 0.06), 0 2px 8px rgb(20 20 20 / 0.05)`, dark `0 1px 2px rgb(0 0 0 / 0.4), 0 2px 8px rgb(0 0 0 / 0.3)`): the composer only.
- **Floating plate** (`shadow-2`; light `0 10px 30px rgb(20 20 20 / 0.14), 0 2px 6px rgb(20 20 20 / 0.08)`, dark `0 12px 34px rgb(0 0 0 / 0.55), 0 2px 6px rgb(0 0 0 / 0.4)`): dialogs and select menus.

### Named Rules
**The Flat Platform Rule.** Lists, tables, sections and panels sit flat on the ground. If something casts a shadow, it floats above the page or it is the composer.

## Shapes

Two shape families meet. Controls have gentle corners: 4px for inline code, estimate boxes and the focus ring, 6px for items inside a group (rail links, segmented items, menu items), 8px for buttons, inputs, notices and the segmented track, 12px for the composer and user messages. Signage is geometric: route discs, station marks and route stops are circles; the hold station is a rotated square; the failed station carries a strike at -35°. Plates that hang under the band (the confirm dialog, the model picker menu) are square with a band-coloured top rule (6px on the dialog, 4px on the menu), because rounded corners would clash with the band.

Rules are part of the form. Sections and activity blocks open with a 3px `rule-strong` top rule; tables use a 1px `rule-strong` under the header and 1px `rule` between rows; the usage ledger closes with a 3px `rule-strong`. Route segments and idle tracks are 3px bars with 2px ends.

### Named Rules
**The Signage Plate Rule.** Anything that hangs below the band as a plate has square corners and a band-coloured top rule. Rounded corners belong to controls, not plates.

**The Heavy Rule Rule.** A section starts with a 3px rule in ink, not a card, a fill or a label above the title.

## Components

### Buttons
Solid and plain, like ink on a sign.
- **Shape:** gently rounded (8px); 36px tall at balanced density, 14px horizontal padding, both density-scaled; 16px icons with an 8px gap.
- **Primary:** ink fill with ground lettering. Hover mixes the ink 84 per cent with ground.
- **Secondary:** ground fill, `rule-2` border; the border darkens to ink on hover.
- **Ghost:** transparent with `ink-2` text; hover fills `ground-3` and darkens the text.
- **Danger:** `fail-ground` fill, `fail-ink` text, `fail-rule` border that turns `fail` on hover.
- **Small and icon:** small is 30px (floor 28px) with 10px padding and caption text; icon buttons are square at the same heights. Disabled is 45 per cent opacity.
- **Motion:** colour and border transitions at 120ms with the ease-out curve.

### Segmented control
- **Style:** a `ground-2` track with a `rule-2` border and 3px inset; items are transparent with `ink-2` text at 520.
- **State:** the checked item is an ink fill with ground lettering at 620, like the rail's active state turned inside out. Used for theme, density and start-screen preferences.

### Notices
- **Style:** `ground-2` fill, `rule` border, 8px corners, 12/16px padding, an 18px icon, a semibold title and `ink-2` text, with an optional action aligned at the end.
- **Tones:** hold uses the amber ground, rule and ink; fail uses the fault ground, rule and ink.

### Inputs / Fields
- **Style:** ground fill, 1px `rule-2` border, 8px corners, 8/12px padding, 40px minimum height (density-scaled, floor 34px). Labels are semibold at the label size above the control with a 6px gap; hints are captions in `ink-3`.
- **Focus:** the border turns `focus` and a 2px focus outline sits 1px outside it. Hover darkens the border to `ink-3`.
- **Error:** the border turns `fail`; the message is a caption in `fail-ink` at 520.
- **Composer:** a 1.5px `rule-strong` border at 12px corners with the composer lift; focus-within draws the 2px focus ring 2px outside.

### Navigation
- **Rail:** the black band, 248px. The wordmark (a ringed station mark plus "Clockwork") at the top, a "New chat" button in `band-active` with a `band-rule` border, then nav links, then conversation and agent groups under caption-size group titles in `band-ink-3`.
- **Links:** `band-ink-2` at the UI size and 520, 6px corners, 36px tall (density-scaled). Hover is `band-hover`; active is `band-active` with full `band-ink`. Counts are pill badges in tabular bold; a waiting-approval count turns amber.
- **Foot:** provider status above a `band-rule` divider, with a small health dot in `band-ok` or `band-fail` (state colours tuned for the black band, the same in both themes). A waiting-approval count sets `on-hold` text on `hold`.
- **Mobile:** the band becomes a 56px top bar; the rail opens as a drawer from the left with a 220ms slide.

### Route disc (signature)
An enamel disc in a line colour carrying one white bold capital, in three sizes: 18px (10px letter), 24px (13px letter) and 36px (18px letter). It identifies providers in the model picker and in Settings, and identifies agents. When it carries meaning it is exposed as an image with a label; otherwise it is hidden from assistive technology.

### Station mark (signature)
A 14px mark whose shape carries state so it reads without colour vision: **passed** is a filled disc; **current** is a ringed disc on ground with a soft 4px halo of its colour; **hold** is an amber diamond; **failed** is a red disc struck through at -35°; **stopped** (cancelled, refused, interrupted or archived: nothing failed, but it did not happen or is not in use) is a hollow `ink-3` disc struck through the same way; **pending** is a hollow disc in `rule-2`. Its colour defaults to ink and can take a line or state colour (for example `ok` for a healthy provider, or the agent's line colour on its run line).

### Route line (signature)
A single unwrapped line of stops at caption size in `ink-2`: Clockwork, then the provider in its line colour, then the upstream identifier in mono. Stops are 11px ringed dots joined by 3px ink segments up to 36px long (minimum 10px). The order of give is fixed: segments shorten first; below a 420px container the constant origin label drops; below 240px the middle label drops; the final stop never shrinks and truncates only when it alone exceeds the line less 72px. The final stop's dot takes the reply's state (current while streaming, failed on error). It sits above each reply and is announced as one labelled diagram ("Route: Clockwork to …").

### Idle line (signature)
A dormant track for "nothing is running": five hollow 11px stations on 2px `rule-2` rings joined by 3px `rule` tracks, up to 260px wide.

### Token figures and hollow estimates (signature)
Below each reply a meta row sets token counts and duration in figure type. Figures the model reported are set plain. Figures estimated by the gateway or by Clockwork are drawn hollow: a 1px dashed `rule-2` box at 4px corners with an italic "est." tag. The usage page uses the same hollow box for estimated call counts.

### Run line (signature)
A task's recorded steps as stations on a vertical 3px track (2px ends) in the agent's line colour; passed and current stations take that colour, hold and failure keep their state colours. Everything about one action (its permission decision, any approval and its result) folds into one station titled with the action itself ("Change notes/plan.md"), with a mono timestamp, its outcome and a Details disclosure for the agent's stated purpose, the permission reason, the affected paths and what was returned. While a task runs between recorded steps, a current station names its recorded phase ("Thinking…"). Sparse density shows milestones only (status changes, approvals, errors) behind a "Show all steps" disclosure; dense opens every Details.

### Approval plate (signature)
A request for the owner's decision is a plate: square, 1px `rule-2` border, 4px band top rule, on ground, up to 920px wide. It opens with an amber hold diamond, the action as the title and the risk in caption weight; then the agent and task; then a two-column fact list (why Clockwork is asking, what the agent says it is for, marked "Written by the agent, not checked", what it affects in mono, its side effects); then the preview. A change is a unified diff whose + and − signs sit in the gutter, so it reads without colour; added lines take `ok-ground`, removed lines `fail-ground` and a strike. The exact request sits behind a disclosure. Choices are a list, each button beside one sentence of what it allows ("For the rest of this task, allow changing existing files under notes/."), so no choice is ambiguous. "Always allow" appears only when the scope can be enforced; deny and stop are always present.

### Departures board
The task list reads like a departures board: a 3px `rule-strong` under a header row of filters and right-aligned column names, then one ruled row per task with its station (in the agent's line colour), the title over the agent's disc and project, what it is doing now (amber ink when waiting, fault ink when failed), and mono figures for calls, tokens and the time. Below 900px the figures drop and the row stacks.

### Forms as plates
Creation forms that open inside a page (new task, new project, attach a folder, add a provider) are plates on `ground-2`. Editors that are a whole page (an agent) are sections opened by heavy rules, ending in a ruled action row.

### Usage ledger
A one-row data sheet: a header row in the band's colours (`band` fill, `band-ink-2`, caption size at width 88%) with 8px top corners, then large mono totals closed by a 3px `rule-strong`. Totals read as a timetable, not as hero numbers.

### Confirm dialog and menus
Square plates (0 radius) on ground with a band top rule and the floating-plate shadow. The dialog is 440px wide with 24px padding, a title-size heading and end-aligned actions, entering with a 220ms fade and an 8px rise. The model picker menu groups providers under discs, divided by hairline rules.

## Do's and Don'ts

### Do:
- **Do** keep the rail black (`band`) in both themes and put only white or near-white lettering on it.
- **Do** give every provider, upstream and agent its stable line colour from the assignment function, and use `line-grey` only for unknown sources.
- **Do** show state with a station mark whose shape differs per state, never with colour alone.
- **Do** draw every estimated figure hollow (1px dashed `rule-2`, 4px corners, italic "est.") so it cannot pass for a reported one.
- **Do** set figures, IDs and tokens in Fragment Mono with tabular numerals, and everything else in Archivo, sentence case.
- **Do** open sections with a 3px `rule-strong` rule and keep their contents flat on the ground.
- **Do** take spacing and control heights from the density-scaled scale, and let sparse density hide routes, figures and the activity panel.
- **Do** self-host fonts and images; the content security policy blocks remote ones.

### Don't:
- **Don't** use colour decoratively: no tinted panels, gradient washes or accent-filled primary buttons. Primary buttons are ink.
- **Don't** change line colours between themes or pick a line colour by hand for a screen.
- **Don't** round plates that hang under the band; dialogs and menus are square with a band top rule.
- **Don't** uppercase or widely track labels, or place small labels above titles.
- **Don't** put shadows on lists, tables, sections or panels; only the composer and floating plates cast them.
- **Don't** wrap a route line or truncate its final stop before the middle stops have given way.
