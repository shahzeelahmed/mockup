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
