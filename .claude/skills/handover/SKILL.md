---
name: handover
description: End-of-session handover for WhatsApp Viewer-Zzz. Use when Lai says /handover, "wrap up", "结束", or when a phase is complete. Updates HANDOVER.md, LEGACY_ISSUES.md and bench history, then commits.
disable-model-invocation: true
---

Write the handover so that a different model, years from now, with no access to
this conversation, can continue from the repository alone.

1. Run every gate and capture the results:
   `npm run check`, `npm run test:smoke`, `npm run test:zip`, `npm run test:parser`,
   `npm run test:scrub`, `npm run test:corpus -- --strict` (or simply `npm test`).
   If the session touched performance or rendering, also `npm run bench -- --label "<phase/date>"`.
2. Prepend a new entry to `docs/HANDOVER.md` (newest on top) with these headings:
   date + one-line title · Who/where (session, branch) · Done (with issue ids) ·
   Measured (gate results, bench numbers vs previous line in tests/bench-history.jsonl) ·
   Not verified / open questions for Lai · Next (the exact next step, ideally a ROADMAP phase).
   Be honest: anything you could not verify in the browser suites goes under "Not verified".
3. Update `docs/LEGACY_ISSUES.md`: change statuses, add new issues found (with evidence),
   never delete history — mark items FIXED with date and the test that proves it.
4. If a design decision was made or an approach failed, add a row to `docs/DECISIONS.md`.
5. If code structure changed, update `docs/ARCHITECTURE.md`.
6. Commit with message `handover: <date> <title>` and push the branch.
7. Reply to Lai with a 5-line summary in the language Lai used in this session.
