---
name: phase-gate
description: Verify a ROADMAP phase is truly done before opening the PR - runs all gates, an independent review, and compares the benchmark. Use before claiming any phase or large change is complete.
---

1. Run `npm test` (check, smoke, zip, parser, scrub, corpus `--strict`) and
   `npm run bench`. Bench targets: loadMs < 3000, heapMB < 100, rowsInMemory ≤ 6000.
2. Compare the new bench line with the previous one in `tests/bench-history.jsonl`;
   any regression > 10 % in loadMs, heapMB, farJumpMs or analyticsMs must be explained
   or fixed.
3. Launch the `reviewer` subagent on the diff against `main`
   (`git diff main...HEAD -- whatsapp_viewer.html`). It has not seen your reasoning,
   so it grades the work independently against CLAUDE.md.
4. Fix everything the reviewer marks as must-fix, re-run the gates.
5. Report to Lai: a table of gates (before → after), the reviewer's findings and
   what you did about each, and anything you could not verify in the browser.
