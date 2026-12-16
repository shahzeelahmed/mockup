# Mockup workspace

Applies whenever the request is a mockup, a design, or a change to a design ("mockup X", "design X", "change the Y round").

1. Read `DESIGN.md` (taste) and check `mockups/` for an earlier round of the same screen.
2. Load the `frappe-ui` skill before writing markup. Look up props and slots in its `CORE.md`; If CORE.md is silent, read `node_modules/frappe-ui/src/components/<Name>/`.
3. Make a new `-vN` round with `bun manage.js fork`; never overwrite an earlier one.
4. Keep every variant clean while building: run `bun lint-design.js mockups/<slug>` after each edit and fix what it flags (low-contrast ink, size plus font-*, raw buttons, dashed borders, raw colours). Before showing the round, run `bun audit.js http://127.0.0.1:4818/mockups/live/<slug>/ --variants` and fix every P1 and P2; then view the screenshots for what a script cannot judge. Screenshot every visible change before calling it done.
5. Marking a round `selected` or `implemented` runs `bun manage.js check <slug>` and refuses while the selected variant (or every non-reference variant) has open P1/P2 findings. Swap tokens to fix them; for a finding that would change the approved design, ask the user, then `bun manage.js accept <slug> "<finding title>"`.
6. Say plainly where the round deviates from stock frappe-ui.
