# Frappe design workspace

Vue mockups built with frappe-ui, plus a gallery to browse them.

## Run

```sh
bun i && bun dev
```

Open the gallery at http://127.0.0.1:4818/mockups/.

Rounds are made by the agent. Ask it for a mockup and it adds one to `mockups/`. To work on one live, pass its name: `bun dev hello-v1`, then open http://127.0.0.1:4818/.

## Rounds

Each round is a folder in `mockups/`. Rounds are gitignored, only the gallery app is tracked.

| Command | Does |
| --- | --- |
| `bun manage.js index` | Refresh the gallery |
| `bun manage.js fork <round> <new-round>` | Start the next version |
| `bun manage.js status <round> <status>` | exploring, selected, superseded or implemented |
| `bun manage.js delete <round>` | Move it to `.trash` |
| `bun build.js <round>` | Export a static `mockup.html` |

## Variant captions

Caption every variant with `VariantCaption` (`import VariantCaption from '../../VariantCaption.vue'`): `<VariantCaption :label="variant.label" :note="variant.note" />`. Title on its own line, the note below it in readable gray, extra controls in its default slot on the right. The gallery preview scales designs to fit but never captions.

## Performance

- Wrap every variant in `LazyFrame` (`import LazyFrame from '../../LazyFrame.vue'`). It mounts a variant only near the viewport and unmounts it when far away, keeping its size.
- Every `figure` gets `content-visibility: auto` from `global.css`, so off-screen variants are never laid out or painted.
- Fonts come from `fonts/`: Inter subset to Latin and symbols, loaded as two shared files the browser caches once for every round. `config.js` swaps them in for frappe-ui's font CSS, which inlined each file six times into every page.

## Audits

Measure a page first. `audit.js` opens it in dark, light and 390px, measures the six ui-design checks (contrast, type scale, touch targets, gaps, alignment, repeated boxes), takes full-page screenshots, places a marker on the element behind each finding, and writes a draft `audit.json`:

```sh
bun audit.js http://staging.localhost:8081/dashboard/billing --title "Billing overview" --app Central --cookie sid=<sid> --cookie user_id=<user> --out /tmp/billing-audit
```

For a mockup round, `--variants` audits each `<figure>` with a `<figcaption>` on its own; variants labelled Current, Original or Reference are not gated. While building, `bun lint-design.js mockups/<slug>` checks the source in under a second against `ink-contrast.json` (every frappe-ui ink's contrast, regenerated with `bun audit-tokens.js`). `bun manage.js check <slug>` runs both, and `status <slug> selected` or `implemented` refuses while P1/P2 findings are open; `bun manage.js accept <slug> "<finding title>"` records one kept on purpose.

Add the findings a script cannot judge (wrong totals, copy, the primary action) to the end of the draft, then save it.

Save a ui-design audit to the gallery's Audits tab. Screens are copied beside it, and each marker points at a finding by its number, with `x` and `y` as percentages of the screen:

```sh
bun manage.js audit <slug> /path/to/audit.json
```

```json
{
  "title": "Billing overview",
  "app": "Central",
  "target": "/dashboard/billing",
  "date": "16 Dec 2026",
  "summary": [{ "value": "6", "label": "P1 wrong or risky" }],
  "findings": [{ "priority": 1, "title": "Average divides by 3", "check": "Content", "measure": "…", "fix": "…" }],
  "checks": [{ "name": "Contrast", "verdict": "fail", "measure": "4.18:1", "findings": [1] }],
  "screens": [{ "image": "/path/to/dark.png", "caption": "Dark, 1440px", "markers": [{ "finding": 1, "x": 42, "y": 40 }] }],
  "method": "…",
  "notChecked": "…"
}
```

Open one at `/audits/<slug>`.

## Inspos

Save a design reference to the gallery's Inspos tab:

```sh
bun manage.js inspo <slug> /path/to/inspo.json
```

```json
{
  "title": "Quiet navigation",
  "url": "https://example.com/design",
  "image": "/path/to/reference.png",
  "tags": ["navigation"],
  "notes": "Nice spacing and hover state."
}
```
