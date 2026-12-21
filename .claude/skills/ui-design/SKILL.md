---
name: ui-design
description: Audit a finished screen before it is shared. Use after building or changing any UI, mockup round or page, and when asked to review, audit, critique or check a design. Measures spacing, type, contrast, alignment, fit and repetition in light, dark and 390px, checks the content for consistency, and reports P1/P2/P3 findings.
---

# ui-design audit

Use evidence from the current screen. For an audit alone, leave the application and earlier reports unchanged. When building a design, fix P1 and P2 findings before delivery.

## Review workflow

1. Identify the user's main task. Open the installed skills by their short names or the equivalent names in the client's catalog. Use `frappe-ui` for components and `accessibility-review` for semantics and keyboard access. For a full screen also read `design-critique` for hierarchy and task flow. For labels, actions, instructions or error messages read `ux-copy`. Apply the relevant checks in a single report. If a skill is unavailable, state the gap and continue with the evidence available.
2. For a live page run `bun ~/mockup/audit.js <url>` with a stable `--wait` selector. Use `--variants` for a mockup round. For authenticated pages pass short-lived cookie pairs in memory to `auditUrl`. Keep credentials out of shell arguments and reports. For a static review use only the supplied material and flag untested behavior.
3. Read `summary.txt` and `review.md`. Inspect the viewport and expanded screenshots in both themes at 1440px and 390px. For live pages check the intermediate layout at 1024px and use 320px when reflow is in doubt. Verify initial scroll, focus and sticky controls on the original viewport. Treat changes caused by expanding scroll containers as capture artifacts. Query `measurements.json` for specific elements. Check loading, request failures and missing data before drawing conclusions. Record the state that was actually visible.
4. Trace the main task through safe, reversible interactions. Check Tab, arrow keys in choice groups, Escape, visible focus and focus return. On forms check the label, placeholder contrast, validation, disabled actions, preserved input after recovery and consistency between choices and summary. Use `--probe` only on explicitly safe controls. Never submit a transaction as part of an audit.
5. Verify each candidate against the rendered UI and relevant source when available. Check disabled text, stretched panels, alignment, repeated explanations and custom components. Treat untested theories as open questions. Keep the user's design rules and use the local 44px touch target as a design rule.

## Visual checks

Each gets Pass, Mixed or Fail plus the measurement behind it.

1. **Spacing.** Gaps between sibling cards and sections are equal (list the px). Padding of a banner matches the cards below it. Gutters `px-3 sm:px-5`.
2. **Typography.** Every size has its job (2xs to 4xl, nothing above 24px on a page). Wrapping text uses `text-p-*`. Weights are named classes. Card and section titles are bigger or heavier than body. Buttons carrying money or destructive actions are at least `sm`.
3. **Contrast.** Compute the ratio of every text colour on its surface in both themes. Body and labels need 4.5:1. Count elements on gray-5 or lighter; if most of the page is gray-5, fail it. Labels belong on gray-6, values on gray-7 or darker.
4. **Alignment.** Icon, name, value and action columns keep the same x in every row, including rows with an empty cell. Repeating trailing elements get a fixed-width column. Numbers are `tabular-nums`. Edges of banner text and card text line up.
5. **Fit.** At 390px nothing is cut off or needs sideways scroll that is not intended. Touch targets are 44px. Counts do not wrap under titles. No card is stretched to match a taller neighbour. A chart is sized to its data, not to the space.
6. **Repetition.** Count the bordered cards. Seven cards of the same weight fails. One summary block on top, then sections separated by headings and hairlines. The same number, note or tax line appears once.

## Content checks

- Every total for the same period is the same number, or labelled with why it differs (tax, rounding, scope).
- One formatter for money and numbers: same locale, grouping and decimals everywhere, no stray spaces.
- An average divides by the same range the UI says is selected.
- Labels use the user's words, never internal units or codes (ERP unit names, airport codes, field names).
- Colour encodes state, sign, severity or unread, or it is gray. Legend dots match their bar segments. 0% for a non-zero value reads "<1%".
- Exactly one solid primary button. The urgent task is that button. No action appears twice.
- Destructive actions are not on an overview page. They sit in a danger zone, are gray at rest, and confirm with `dialog.danger`.
- Warning banners use the same hue as the warning they describe.
- Every list has empty, no-match and loading states.

## Report

Group symptoms that share a cause. Give each finding its impact, measured evidence, specific fix and verification step. Use P1 for wrong or risky outcomes, P2 for usability and design problems, and P3 for cleanup. Report the six visual checks plus accessibility and forms where relevant. Include what works and what remains unverified.

For live audits, go beyond automated checks. Trace each prerequisite through the form, alert, summary and disabled action. Compare the instructions with the observed response. Test reversible failure and recovery with the keyboard. Verify limits with an unsaved boundary value when safe. Compare page gutters and section gaps, empty-state emphasis, visual size relative to the data, and the shell around the task. Follow component warnings to the rendered behavior. Record what you could not exercise.

Before saving a browser audit, use `bun manage.js review /tmp/reviewed.json <draft.json> [...]` from `~/mockup`. Include all current drafts for that page, even separate widths or probe runs. Use a new output path. Read the review and publish instructions in docs/audits.md. Keep each D id and decide every row. Use `decision: "keep"` for verified issues, `"merge"` with `into` and `reason` for the same cause, or `"dismiss"` with evidence in `reason`. Add manual findings with new ids and no decision. Use ids for check links and screenshot markers. Preserve the measurements, affected states and fixes when combining rows. Update checks, method, summary and notChecked.

When requested, save with `bun manage.js audit <fresh-slug> /tmp/reviewed.json`. Verify check links, marker numbers and positions after sorting. Confirm the saved report and images load in the gallery. For independent reviews, use only the current run's evidence.
