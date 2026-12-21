# Frappe design workspace

Vue mockups built with frappe-ui, a gallery to browse them, and an audit tool that measures a page and replays each finding.

## Layout

| Path | Holds |
| --- | --- |
| `audit.js` `record.js` `manage.js` `lint-design.js` `dev.js` | The commands you run |
| `audit/` | Audit internals: page measurements, rules, the state sweep, review, report |
| `simulator/` | Offline page previews: the build, hand-written pages and local recordings |
| `workspace/` | Gallery and round tooling: Vite config, builds, live previews, inspos |
| `components/` | Shared components for rounds: `VariantCaption`, `LazyFrame` |
| `mockups/` | Rounds, one folder each. Only the gallery app `design-workspace-v1` is tracked |
| `docs/` | Reference: [audits](docs/audits.md) |
| `tests/` | `bun test --isolate` |

## Run

```sh
bun i && bun dev
```

Open the gallery at http://127.0.0.1:4818/mockups/. Opening a live round starts a preview server, which stops after five minutes without a connected preview. To work on one round directly, run `bun dev hello-v1` and open http://127.0.0.1:4818/.

## Rounds

Each round is a folder in `mockups/`. The agent makes them; rounds are gitignored.

| Command | Does |
| --- | --- |
| `bun manage.js index` | Refresh the gallery |
| `bun manage.js fork <round> <new-round>` | Start the next version |
| `bun manage.js status <round> <status>` | Set exploring, selected, superseded or implemented |
| `bun manage.js delete <round>` | Move it to `.trash` |
| `bun workspace/build.js <round>` | Export a static `mockup.html` |
| `bun lint-design.js mockups/<round>` | Lint while building |

Caption every variant with `<VariantCaption :label="variant.label" :note="variant.note" />` and wrap it in `LazyFrame`, which mounts a variant only near the viewport. Import both from `../../components/`. Fonts come from `fonts/` and global styles from `workspace/global.css`.

## Audits

Audit any page by URL, or a dashboard page through its simulator to also run the state sweep:

```sh
bun audit.js http://localhost:3000/overview --wait 'text="By product"' --out /tmp/overview
bun audit.js --simulator billing-overview --out /tmp/billing
bun record.js http://localhost:8081/dashboard/billing --id billing-live
```

Review the draft with `bun manage.js review`, then save it with `bun manage.js audit <slug>`. Saved audits open in the gallery under Audits. Everything else, including flags, the sweep, review rules and the interactive preview, is in [docs/audits.md](docs/audits.md).

## Inspos

Save a design reference to the gallery's Inspos tab with `bun manage.js inspo <slug> /path/to/inspo.json`:

```json
{
  "title": "Quiet navigation",
  "url": "https://example.com/design",
  "image": "/path/to/reference.png",
  "tags": ["navigation"],
  "notes": "Nice spacing and hover state."
}
```

## Tests

`bun test --isolate` runs each test file in a fresh environment. Build the local preview first with `bun simulator/build.js` to include the browser tests.
