# Design preferences (Frappe CRM / frappe-ui)

Source of truth for the user's visual taste. Learned from the workflow-builder
iterations (Oct 2026). Approved references:

- Block: `mockups/workflow-blocks-v3/` (P3) and in context `mockups/workflow-flowchart-v2/`
- Inspector side panel: `mockups/workflow-inspector-v2/` (C1)

## Taste

- Prefer less colors since usually
- Make the UI keeping UX in mind
  - Think which components to use
  - Think what we can re-use from frappe-ui
  - Think best UX practices in modern design system
  - eg: you added hover-bg to the whole clickable block in stepper, but i said just change the color
    of the text when hovered and not of the whole row

## Overall

- Modern Linear / Vercel feel, but restrained. Flat "default" UI reads as dated; loud UI is
  rejected too.
- Colours come only from frappe-ui tokens (`--surface-*`, `--outline-*`, `--ink-*`,
  `--elevation-*`), never raw hex, so light and dark both hold. `--surface-white` and
  `--surface-modal` are not defined; use `--surface-base`.
- No saturated gradients, neon glows or big coloured icon tiles.

- Keep colour off form components: inputs, sections, filter rows and tabs stay neutral gray.
  Colour is reserved for identity (a step's hue on its tab/hairline) and status dots.
- Reviewed in dark mode first; mockups always get a Dark/Light toggle.
- Flows are horizontal only for now.

## System (frappe-ui 1.1.0)

Checked against the installed frappe-ui, not memory. When this and taste disagree, taste wins.

### Components

- Pick the shipped component; raw HTML only for layout. Never a hand-rolled `<button>`.
- Colour is `variant` (`solid | outline | subtle | ghost`) plus `theme`. Button: `gray | blue | green | red`. Badge adds `amber | violet`. There is no `orange` theme and no `intent` or `kind` prop.
- Inputs take `v-model`, overlays `v-model:open`. Never `:value` plus `@change`.
- Controls carry their own `label`, `description`, `error`, `required`. No placeholder as a label, no separate `<label>`.
- Slots: `#prefix`, `#suffix`, `#trigger`, `#empty`, `#footer`, `#item-prefix`, `#item-suffix`.
- Icons are lucide CSS classes: `<span class="lucide-rocket size-4" aria-hidden="true" />`; icon props take the string `"lucide-rocket"`.
- One-shot questions use `dialog.confirm`, `dialog.danger`, `dialog.prompt`; feedback uses `toast.*`. Never hand-mount a Dialog to ask "are you sure?".
- Don't use frappe-ui's list components yet (`frappe-ui/list`, `ListView`); use the project's own table component, or plain grid markup when there is none. Page headers are `PageHeader`, app frames `DesktopShell` with `Sidebar`, overflow `ScrollArea`, settings `SettingsDialog` with `SettingsRow`.
- Theme follows `useColorScheme`; never write `data-theme` or `localStorage` by hand.

### Type

Two scales, same sizes: `text-*` (1.15) for single lines, `text-p-*` (1.5) for anything that wraps. Always the named weight class (`text-base-medium`), never size plus `font-*`; tracking is tuned, never override it.

| Class | px | Job |
| --- | --- | --- |
| `2xs` | 11 | micro labels |
| `xs` | 12 | meta, captions |
| `sm` | 13 | secondary labels and paragraphs |
| `base` | 14 | body, the default |
| `md` | 15 | dense section labels |
| `lg` | 16 | section subheads |
| `xl` | 17 | card and panel titles |
| `2xl` | 18 | page titles |
| `3xl` | 20 | prominent titles, headline numbers |
| `4xl` | 24 | the cap: nothing on a page is larger |

Sentence case everywhere. Never `uppercase` or tracked-out caps for a heading; a quiet label is `text-sm text-ink-gray-6`.

### Ink, surface, outline

| Ink | Job |
| --- | --- |
| `gray-9` | strongest values, page default |
| `gray-8` | titles, primary content |
| `gray-7` | secondary values, table cells |
| `gray-6` | descriptions, field labels, meta, timestamps, counts |
| `gray-5` | disabled text only: 4.17:1, under the 4.5:1 that readable text needs |
| `gray-4` | icons, placeholders, decorative glyphs |

`text-ink-red-6` negative, `text-ink-green-7` positive, `text-ink-amber-8` for amber text: the lightest steps that reach 4.5:1 in both themes. `ink-contrast.json` holds every ink's ratio; `bun lint-design.js` flags readable text under 4.5:1. Hover fills are `surface-gray-2` (gray-1 vanishes on elevated dark surfaces). Status dots `bg-surface-{red,amber,blue,green}-7`. Borders `outline-gray-1`/`2`; focus rings are global, never add your own. Never `bg-surface-sidebar` (transparent in dark); use `bg-surface-alpha-sidebar`.

Radius: `rounded-1` tags, `rounded-4` inputs, buttons, rows (default), `rounded-5` cards, `rounded-6` popovers and floating panels, `rounded-7` the Dialog shell (what the stock Dialog ships). Elevation: dialog `elevation-2` + `shadow-xl`, dropdown `elevation-2` + `shadow-2xl`.

### Layout

- Sidebar `14rem`, page header `min-h-12`, gutters `px-3 sm:px-5` on header and body alike.
- Reading pages `max-w-[940px]`, prose `max-w-[770px]`; list and data pages run full width.
- Rows 40 to 60px; sections `space-y-6`, form fields `space-y-4`, inline actions `gap-2`; scroll areas end with `pb-10` or more.
- A repeating trailing element (badge, time) gets a fixed-width column, never a ragged flex row.
- A list and its detail are two routes, not one component with a toggle.
- Every list has an empty state and every loading screen a skeleton shaped like the real layout, switchable as demo states.

### Screen shapes

Start from the shape the screen already is, then design inside it.

| Shape | Composition |
| --- | --- |
| Data table | Page header with title, count and the one primary action; toolbar (search, filters, status tabs `ml-auto`); the project's table at 40 to 60px rows; sort on the time column |
| Grouped list | Rows grouped under collapsible headers (dot, name, count) with a quiet `+` that creates straight into that group; two-line rows (title over id and meta) |
| Board | Columns on `surface-gray-1`, cards on `surface-elevation-1`; a column header carries dot, name, count and `+`; columns fill the height |
| Detail plus meta | Breadcrumb back to the list; content column (title, description, activity) beside a right panel `w-[20rem] shrink-0 border-l` of label and control rows; prev/next between items |
| Settings | `SettingsDialog`: nav groups, then sections of `SettingsRow` |
| Dashboard | One summary strip as cells split by `divide-x divide-outline-gray-2`, then the detail below; never a grid of many cards |
| Compose | Focused page without the sidebar, prose column `max-w-[770px]` |

- The sidebar earns its width: saved views with live counts (by status, owner or priority), never two lonely items or bare initials. Collapse it to icons only with real icons and tooltips.
- Group headers, column headers and saved views show their count in `text-ink-gray-6`.
- Every list and board has an empty state and a "no matches" state with a reset.

### Icons and status

- Icons `size-4` by default, `size-3.5` in inline meta, `size-2` for a status dot. Icons support a label; icon-only buttons only for universal actions (close, more, refresh) and always with a tooltip.
- Status colour lives in one lookup for the whole screen, e.g. `({ open: 'blue', done: 'green', error: 'red' })[status] ?? 'gray'`. Not encoding state, sign, severity or unread? Then it is gray.
- Prefer a status dot plus label in dense rows; save coloured badges for the one place status is the point.

## Taste rules

Learned from real feedback across many rounds. These are what make a mockup look finished.

- Gray first, one accent at most. The primary button is `solid` + `gray`, one per screen; everything else `subtle` or `ghost`. Colour only for status and identity.
- Hierarchy from size, weight and ink together, never one alone. A title and its description differ in at least two.
- Fewer boxes. One filled summary block on top (`surface-gray-1`), faint bordered detail cards below (1px `outline-gray-1.5`). No card shadows, no dashed or dotted borders, no gradients, no glows, no coloured icon tiles.
- Fill a page with real information at normal sizes. Never big type, stretched charts or decoration to cover space. Size a chart to its data: a few values get a thin stacked bar or inline bars in rows.
- No description sentences in cards and dialogs: labels and numbers, one line each. Never truncate a note with an ellipsis; shorten it or let it wrap.
- Clickable rows change only text colour on hover. Never dim siblings when one is hovered.
- Never hide an action behind hover. Destructive buttons are gray at rest and red on hover; the confirmation carries the red.
- Tables: search first on the left, then filters, then plain-text status tabs (no icons, no counts) with `ml-auto`. Number columns stay left-aligned; only actions sit right. Two-line cells use `gap-0.5`.
- Never list numbers side by side that look additive when they are not; nest the part under its whole.
- Blocked and empty states: gray-4 icon, gray-8 title, one gray-6 line, no card and no red.
- Editing never shifts layout: swap equal-height content, keep hidden parts' space.
- Ranges use the stock `Slider`; segmented values the stock `Progress`. Charts and controls sit outside info cards.
- Third-party marks sit in square `rounded-4` gray tiles; app icons in badges and stacks are xs circles.
- Interaction is the X factor, not decoration: hover-scrub a headline number, count-up on change, a dot tracking the hovered point.

## Workflow block (P3, approved)

- Card: `--surface-gray-1`, 1px `--outline-gray-2` border, 10px radius, width 252px.
- Type tab on top (22px high, 20px from the left), sharing the card's surface and border,
  flowing into the card's top edge with 10px concave corners (radial-gradient pseudo
  elements). The tab is `display: flex; width: fit-content` (inline-flex leaves a gap).
- Tab text + icon in `--ink-{hue}-7`; 2px `--ink-{hue}-6` hairline along the tab top.
- Visible side ports: 9px rings (`--surface-base` fill, 1.5px `--outline-gray-4`), centred on
  the card, not the tab.
- Body: 14px semibold label, 12px `--ink-gray-6` detail, one line each, 10px/12px padding.
- Dashed footer (`--outline-gray-2`): status dot + label left, timing right.
- Timing in Inter `tabular-nums`, not monospace.
- One shared `filter: drop-shadow(...)` on the wrapper so tab and card cast one silhouette.

### Block states

- Selected: border `--outline-{hue}-3`, soft tight hue glow
  (`drop-shadow(0 2px 5px color-mix(in oklch, <hue dot> 14%, transparent))`).
  Bigger glows were "too much".
- Hover: lift 1px, ports grow and take the hue.
- Running: dot ping, shimmer on the status text, light sweep along the footer divider, live timer.
- Needs setup: amber dashed card border, slowly breathing amber dot.
- Done green dot, failed red, skipped/queued gray.

## Inspector side panel (C1, approved)

- Panel = same language as the block: P3 tab with hue hairline on the panel's top edge,
  then a header with the step's title (15px semibold) + detail (12px gray-6) and ghost
  more/close buttons, then a dashed status strip (dot + status + timing).
- Body: plain collapsible sections, NOT cards. Each section is a full-width 40px header row
  (chevron on the left that rotates, 13px medium title, gray-4 one-line summary on the right
  when collapsed), hover `--surface-gray-2`. Sections separated by 1px solid
  `--outline-gray-2` hairlines. Content padded 16px, 12px gap; grid-rows collapse
  animation (180ms).
- Fields: frappe-ui outline FormControls, neutral. Missing required values show a gray
  "Required" note, not amber borders.
- Conditions: frappe-ui `Tabs` (`TabList variant="underline" size="sm"`) with Filters /
  Expression; Expression shows the real code editor. Filters render as neutral sentence rows
  ("Status equals New" with an x), on `--surface-gray-2` with `--outline-gray-1` border.

## Motion

- Use motions wherever necessary.
- Try to add subtle "satisfying" click animations
- Subtle, purposeful: staggered fade-up on load, 150 to 180ms transitions, dot pop on state
  change. Everything off under `prefers-reduced-motion`.

## Working style

- Show 3 to 6 labelled variants side by side with the current UI as reference, each in all
  relevant states.
- Save every round as a new `-vN` mockup; never overwrite earlier ones.
- Mockup pages paint `html, body` with `--surface-base`, the same as the app and gallery. The workspace index.html sets no background, so a round must set it itself.
- Scrollbars come from `workspace/global.css`: thin, hidden until hover. Rounds never restyle scrollbars or show native ones.
- Small details get noticed: a 1 to 2px gap or seam is called out. Check joins at 3 to 4x
  zoom and reset the zoom afterwards.
- "Implement it" during a mockup session means the mockup tool, unless the user says CRM/repo.
- Clickable list rows (e.g. Stepper steps): hover changes only the text colour (darker
  ink) plus `cursor: pointer`. No background fill on hover or active.
- Never dim or fade other items when one is hovered (rows, chart bars, pips, dots). Highlight
  only the hovered item. Dimming siblings was called "shit" (agent-home-v9).
- Reuse existing frappe-ui components as they ship (e.g. `Progress` for a segmented bar), with
  their own defaults. No re-implementations or restyling (rounding, sizes, tricks). Always say
  explicitly when anything deviates from an existing base design.

## Dashboards and charts (agent home, Oct 2026)

Approved: `mockups/agent-performance-v2/` variant 4 (Editorial · polished), in context in `mockups/agent-home-v7/`.
Also loved: variant 1 (Linear style: hairline frame, segmented switcher with number shortcuts, muted bars with one accent, SLA as pips).

- Fewer cards. Never dump every chart on the page; one rich section with several charts inside one card beats many cards.
- No card shadows; a visible 1px `--outline-gray-2` border does the work. No glows (a glowing donut was "too much").
- Charts may go beyond stock frappe-ui: custom SVG combo charts (`ComboSvg.vue`) are welcome when tasteful. Use ghost or muted bars under one clear line, quiet axes, dashed hairline grids, rolling-average lines rather than noisy daily ones.
- Add an X factor through interaction rather than decoration: hover-scrubbing the headline number, count-up on change, a dot tracking the hovered point on sparklines.
- Fill empty space only with meaningful context (e.g. daily average, busiest day, team median), never forced filler.
- Rejected: v5's ten-card grid, heavy elevation without borders, stock-looking echarts, glowing dials.
- Only show data the CRM actually has (Deals, Leads, Tasks, SLA, call logs, notes, email). No calendar, meetings or video-call features: there is no calendar or meet integration (v8's Today card was rejected for this).
