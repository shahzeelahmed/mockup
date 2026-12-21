# Frappe design workspace

Vue mockups built with frappe-ui, plus a gallery to browse them.

## Run

```sh
bun i && bun dev
```

Open the gallery at http://127.0.0.1:4818/mockups/.

The gallery starts a preview server when you open a live round. It releases that server after five minutes without a connected preview or a request. Reopen the round to start it again.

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

Run `audit.js` on the page. It checks spacing, typography, contrast, alignment, fit and repetition at 1440px, 390px and 1024px in both themes. It also checks accessible control names, image alternatives, heading levels, description lists and animation loops under reduced motion. Each run saves screenshots, a draft report with markers, and the raw measurements.

```sh
bun audit.js http://localhost:3000/overview --title "Overview" --wait 'text="By product"' --out /tmp/overview-audit
```

After each completed live view the tool saves the evidence so far. Interrupted captures list the missing views in `summary.txt`, `review.md` and `notChecked`. Retry missing views in a separate output directory and include both drafts in the review.

Use `--views dark-320,light-320` to check narrow layouts. Supported widths are 320, 390, 768, 1024, 1280 and 1440. Explicit views replace the defaults. Probes and variants keep the four default captures at 1440px and 390px. The draft and review guide flag missing phone, desktop, intermediate or theme coverage.

For signed-in pages, call `auditUrl(url, { out, cookie, wait })` from `audit.js` and pass short-lived cookie pairs in memory. Keep credentials out of commands and reports. Treat screenshots and captured page text as private.

For forms, check the Forms verdict in the draft. It covers field labels, missing references to help and error text, visible placeholder contrast, conflicting selections and extra Tab stops in custom radio groups and tab lists. The Tab check uses the rendered tabindex values. Verify actual keyboard behavior with Tab, Shift+Tab and the arrow keys before publishing. Use the form prompts in `review.md` to check validation, recovery, dependent fields and disabled actions. Avoid submitting forms during a read-only audit.

Choose a stable element for `--wait`. The tool also waits up to 5000 ms per capture for visible loading text or `aria-busy` to clear. Adjust this with `--ready-timeout`. Compare the original `*-viewport.png` with the full image after the tool expands inner scroll areas. The tool records entry focus, scroll offset and visible controls before expansion. A partially visible action gets a marker on the original viewport. Check that it matters to the task before publishing. Confirm any navigation height change against the original image. Expansion can change the sidebar. Inspect the intermediate width for truncated labels and text that enters adjacent grid cells.

Check fetch and XHR failure counts even when the layout looks complete. Counts omit request addresses and bodies.

Page audits take no actions by default. Repeat `--probe` with a unique Playwright selector for each authorized interaction, such as `--probe 'role=radio[name="3M"]' --probe 'role=radio[name="12M"]'`. Each view runs the sequence on a fresh page in the same session. Each step clicks, saves the state before Tab in `*-opened.png`, then presses Tab and captures the focus destination. Compare the two images and verify whether focus is covered. Each step reports its own request failures and any changed or persistent alerts. Clicks can change real data. Use only safe, reversible controls. Probes are unavailable with variants.

Use `--variants` to check each captioned figure. Use `--variant V02` or the exact caption title to check a finalist. A selection must match exactly one design.

```sh
bun audit.js http://127.0.0.1:4818/mockups/live/billing-overview-v5/ --variants
bun audit.js http://127.0.0.1:4818/mockups/live/billing-overview-v5/ --variant V02
```

Start with the console summary or its saved copy in `summary.txt`. Repeated findings share a line. For example, `F3#2` points to finding 2 in `audit-v3.json` and the screenshots ending in `-v3.png`. File numbers count Current. Use the caption to identify the design. For a single page, use `audit.json`. Add `--verbose` for type, contrast, box and control details. Query `measurements.json` only for the specific nodes you need.

Read `review.md` alongside the images. It suggests checks based on this run, including dates, totals, precision, truncation, charts and controls that moved below the fold. With `--variants` it also compares enabled control labels against Current in the same view. Verify each lead before reporting it. The tool uses no AI service or prior audit.

Run `bun lint-design.js mockups/<slug>` while building. `bun manage.js check <slug>` reports lint and checks the selected design or all designs when no selection is set. Open P1 and P2 browser findings block selection and implementation. Reference screens are exempt. Record an approved exception with `bun manage.js accept <slug> "<finding title>"`.

Compare each design with Current at full size in both themes. Check the primary action, hierarchy and copy. Exercise keyboard navigation and loading, empty and error states. Verify amounts, units, dates, chart scales and totals against the data. Save a separate reviewed JSON with strengths, verified findings and gaps in coverage. Check that marker numbers still match after sorting.

### Pages with a simulator

New server and Billing overview have a hand-written simulator. Other pages get one by recording, see below. Audit them with one command. It rebuilds the preview when the dashboard source changed, so a re-audit always sees the current code.

```sh
bun audit.js --simulator billing-overview --out /tmp/billing
```

It captures the usual six views, then runs the same fixed checks every time:

- Opens every state at 1440px and 390px.
- Fails every request one at a time and compares the page with the healthy one. When the failed page looks the same, it changes the numbers in the reply to prove the page shows them. When the reply was empty, it adds one sample item instead: if the page shows it, a failed load reads as having none.
- Sets every `status` in a reply to `Expired`. When the page reads the status but shows the item as before, an item that is not active passes for an active one.
- Delays every reply to find zero amounts and jumps while loading.
- Clicks every button, then tests focus, Escape and focus return in each panel and dialog. It checks the page behind an open panel too.
- Fails requests again with each panel open, because a panel can hide its own failed load.
- Switches every tab and range and checks that warnings outside that section stay the same.
- Types bad values into every number field in a dialog.
- Compares totals with the same label, the amounts on the page with the dialog they open, and the amount each button with the same name puts in its dialog.
- Searches for a value from every table column, hovers every tooltip, and checks headings, dates, codes, table roles and repeated names.

Two runs on the same code give the same findings. Each finding has a `rule` id such as `failed-read/get_forecast` and a ready `preview`. Keep both when you edit the row.

**P1 rows are locked.** The save step keeps every measured P1 with the same title, evidence and priority, whichever model reviewed it. It rejects a merge or a dismissal. If a P1 is wrong, keep the row and put the proof in `dispute`: the report shows it under the evidence. Other measured rows keep their measured priority.

**A reviewer’s own P1 needs proof.** The tool only finds what it has a check for, so a reviewer can add a P1 that the tool missed. It needs `"proof": { "steps": "how to repeat it", "saw": "what happened" }`, or the save step rejects it. The report shows it in red with the tag **Found by AI, not measured**. These can differ between models. When one is real, add a check for it so that every model gets it next time.

`review.md` lists what was covered, what passed and what the sample data could not show. Do not write scripts to repeat those checks. Spend the review on what a measurement cannot judge, and on dismissing results that are wrong for this page.

Any other dashboard page gets a simulator by recording it. Open it on the dashboard dev server while signed in:

```sh
bun record.js http://localhost:8081/dashboard/billing --id billing-live
bun audit.js --simulator billing-live --out /tmp/billing-live
```

For a signed-in page, call `recordPage`, `saveRecording` and `finishRecording` from `record.js` with a browser context that holds short-lived cookies in memory, as with `auditUrl`.

The recorder loads the page, keeps every JSON reply it gets and blocks every request that is not a GET. Then it opens the offline copy, clicks every button, tab and choice, and asks the live server for each GET that the copy could not answer, such as a panel’s data or another date range. It does this twice. The page component and route come from the dev server, so a production build cannot be recorded.

A recording shows the page as the server answered at that moment. `review.md` lists every reply that came back empty, because the page was never seen with that data. Record again with richer data, or write a simulator folder by hand for states a server cannot produce. Replies stay on this machine in `simulator/recorded/<id>/recording.json`, which git ignores. Treat them as private. Record again after a backend change.

A hand-written simulator folder holds `profile.json`, `page.js` and `fixtures.js`. The profile names its `folder` and the composables to `mock`. The checks need no setup for each page.

### Repeatable coverage

Run `bun test --isolate` to verify the workflow with each test file in a fresh environment. Build the local preview first with `bun build-simulator.js` to include the browser tests that use it.

Browser captures record each view’s measurements and readiness before review. The default live set is dark and light at 390, 1024 and 1440px. Missing views, interrupted probes and unsettled pages remain visible in the published limitations. A failed request may prevent you from verifying the successful state.

Every route uses the same live checks. The URL never selects a simulator or adds review questions. Supply a local fixture manifest only when you want to test specific offline states alongside a live page.

```sh
bun audit.js http://localhost:8080/settings --fixtures ./fixtures.json
```

```json
{
  "template": "./settings.html",
  "views": ["light-390", "dark-1440"],
  "states": [
    { "value": "empty" },
    { "value": "offline", "wait": "[role=alert]", "views": ["dark-390"] }
  ]
}
```

Use a self-contained HTML template relative to the manifest. The runner replaces `__SCENARIO__` with the state value and `__THEME__` with the view theme. The template must render each state. Give each state a unique kebab-case value. Views default to the live capture set and can be overridden per state. Use `wait` to identify a specific visible state, including an intentional loading state. Otherwise the runner waits for loading to finish.

Each case runs sequentially in a fresh offline context with no live cookies. Inspect `simulation.json`, `fixture-*.png` and `review.md`. The same layout, form and accessibility rules run on each rendered fixture. Verify behavior and data independently. Missing content and timeouts leave gaps. A missing manifest or template stops the run. Keep fixture evidence separate from live observations.

### Review and publish

Start from the automated drafts for the current page. Include every output from this run, even when you captured widths or probes in separate commands. Use a separate review for each variant and do not mix previous runs into it.

```sh
bun manage.js review /tmp/reviewed.json /tmp/desktop/audit.json /tmp/phone/audit.json
```

The command creates a new file and refuses to overwrite one. It groups identical evidence across views. Each row has a stable id such as `D1`. The `from` list maps it to the input files in command order. For example, `2#3` means finding 3 from the second file. Keep the original drafts accessible and unchanged until publication.

For new page captures, complete every row in `tasks`. These cover the task flow, layout, responsive behavior, keyboard, semantics, input boundaries, data, live states and recovery. An explicit fixture run adds one row per requested state. Give each row concrete `evidence` from the current run and a `status`.

- Use `issue` with retained finding ids in `findings`. Link every retained finding from at least one task and a checklist row. One finding can explain several failed checks.
- Use `pass` for verified behavior, `blocked` for a test you could not complete or `na` for something the page does not offer. Leave `findings` empty and explain the result or limitation.
- Keep all six measured visual checks. Update verdicts after dismissals and merges. A passing check cannot link issues. The gallery derives summary counts labelled P1, P2 and P3 from retained findings.

Keep every candidate row and set its `decision`.

| Decision | What to record |
| --- | --- |
| `keep` | Verify the measurement and update the title, impact, fix and verification step as needed. |
| `merge` | Set `into` to the retained id, such as `D1`. Explain the shared cause in `reason` and preserve the evidence in the retained finding. |
| `dismiss` | Give evidence in `reason`, for example a matching viewport capture that disproves clipping. |

Add independent findings with new ids such as `focus` and no decision. Link each retained finding from a check. Reference the ids in `checks[].findings` and `screens[].markers[].finding`. Use the images from the relevant state. Adjust their captions and markers when cropping. Review the summary, verdicts, method, strengths and remaining limitations. The save step resolves ids to final numbers, redirects merged links and removes dismissed links.

```sh
bun manage.js audit <fresh-slug> /tmp/reviewed.json
```

The saved audit JSON includes the source counts, decisions, reasons and links under `coverage`. Local draft paths stay out of the gallery. You can transfer a completed report with this record and updated image paths. Existing gallery reports remain readable.

For a standalone review with no automated drafts, use `bun manage.js audit <fresh-slug> /path/to/static.json --static`. Static inputs use the numeric format below. Marker coordinates are percentages of the actual saved image.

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

### Compare only after publication

Finish the fresh audit without reading any previous report. For a re-audit, the organizer then compares the two published slugs outside the independent review. Use a new private file.

```sh
bun manage.js compare page-v1 page-v2 /tmp/page-comparison.json
```

The comparison lists view checks and simulator tests by stable key. A simulator check that passed and now fails is a regression signal. Missing tests stay unverified. Live views with failed requests, duplicate captures or incomplete loading require manual inspection. Verify the account, build and task state before drawing conclusions. Older reports still support a manual comparison.

For each item in `previous`, record fresh `evidence`. Use `persistent` or `partial` with current finding numbers in `links`. Use `resolved` only after reproducing the original conditions and verifying the fix. Use `unverified` with a reason when a retest is impossible. Leave links empty for those last two statuses. The `rechecks` field gives the current reviewer's evidence for related tasks. A missing title alone proves nothing.

```sh
bun manage.js compare page-v1 page-v2 /tmp/page-comparison.json --verify
```

Verification checks both report digests and every prior finding, then prints the totals and unlinked current findings. Unlinked items may have existed before. Neither command changes a gallery report.

When both audits ran the sweep, the comparison fills in every previous finding that has a `rule`. It is `resolved` when the same check ran again and stayed quiet, and `persistent` when it still reports. Each current finding gets an `origin`. **New** means the same check ran before and found nothing, so the problem came with a later change. Other origins say why an older problem may only show up now.

### Interactive previews

Open [Simulate New server](http://127.0.0.1:4818/audits?simulate=new-server) from Audits. The simulator runs Central’s NewServerPage.vue in an isolated frame. The preview shows only the page content. Width measures the full content area without the dashboard header or sidebar. The account, permissions and API responses use local fixtures. Payments, provisioning and navigation are disabled. Open the findings list and select Requests to see simulated calls. Keep these results separate from observations on a signed-in site.

Choose a state and try the controls. For example, [recover on retry at 390px](http://127.0.0.1:4818/audits?simulate=new-server&state=retry&width=390&theme=light) starts with an image error. Enter a name and retry. Restart restores the selected state. Full width follows the available space as the browser resizes. Drag the right edge, use the arrow keys (Shift moves 10px), enter a width from 280 to 2560px, or choose a device size. Fit scales the display. The embedded page still receives the exact viewport width. Switching theme or width keeps the current form. Copy the URL to share the starting conditions. Form values stay in memory.

Select **ui-design checklist** in the simulator sidebar for the six automated measurements at the current width, theme and state. These update locally and do not change saved reports. A finding’s `check` supplies its category badge. Add optional `"tags": ["frappe-ui"]` when the finding also concerns a particular component library.

All numbered markers appear together. Hover or focus a marker for the finding, evidence, fix and original conditions. A marker identifies the relevant control even when a different width or state is needed to reproduce the problem. Click it to restore the width and state while keeping the selected preview theme. **Outside this view** holds markers for hidden controls and findings that only have saved evidence.

To include the component in an offline check, run `bun build-simulator.js` and pass `--fixtures simulator/profile.json` to the audit command. This uses the built file on disk.

To open an audit in this interactive preview, add `"simulator": "new-server"` to its reviewed JSON or attach a verified finding preview. The route alone never opts a report into replay. Linked cards keep their thumbnail and open directly into the component. **Report** opens the written findings and checklist. Both views omit screenshot panels. Attach optional replay settings to each finding verified in the simulator, for example `"preview": { "state": "retry", "anchor": "retry", "width": 390, "theme": "dark" }`. See `simulator/profile.json` for states and anchors. **Replay finding** from a saved report opens the recorded width, state and theme and positions the marker on the rendered element. Browsing between findings in the simulator preserves your chosen theme. Keep original screenshots for evidence. Findings without a preview expand in the list. To add a verified component location after publication, put a map from exact finding titles to preview settings in the audit folder’s `replays.json`. These extra locations never override a recorded preview or change the original audit. The standalone examples are separate from saved audits.

[Billing overview](http://127.0.0.1:4818/audits?simulate=billing-overview) works the same way with the id `billing-overview`. Each page has a folder with `profile.json` (states and anchors), `fixtures.js` (sample replies) and `page.js` (routes, anchors and how a state opens a panel or dialog). New server uses `simulator/`, Billing uses `simulator/billing/`. To add a page, create its folder, then list it in `audit-scenarios.js`, `folders` and `mocked` in `build-simulator.js`, and `gallerySettings` in `dev.js`. `bun build-simulator.js <id>` builds one page.

The development server builds the isolated page on demand from `~/pilot/benches/test-bench/apps/central/dashboard`. Set `CENTRAL_DASHBOARD` to override this path. Reload the viewer after source edits. Run `bun build-simulator.js` to refresh the local bundle manually. Both projects need their dependencies installed. The simulator uses no site session.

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
