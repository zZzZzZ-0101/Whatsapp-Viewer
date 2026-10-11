# Handover log

Newest entry on top. Every session ends with `/handover`, which adds an entry in
this shape. Write for a reader who has never seen this project and may arrive
years from now with a different model.

---

## 2026-10-10 · Repo created, legacy bugs re-checked in a real browser

**Who/where:** Claude (Opus 5.5) in a claude.ai project chat, with Lai.

**Done**
- Imported the internal build verbatim as the baseline commit.
- Built the tooling: synthetic export generator (iOS-EN / Android-ZH, 1-on-1 /
  group, albums, deletions, edits, reactions, replies), static checks (offline
  rule, i18n, personal-data guard), real-Chromium suites (smoke, 6 scrubber
  scenarios, edge-case corpus), 123k-message benchmark.
- Mined every past chat for reported issues → `docs/LEGACY_ISSUES.md`.
- **Fixed L-01**: albums never rendered (`bundle.members` doesn't exist) and the
  same exception silently aborted jumps back into album regions — the real cause
  behind "after a few rounds I can't jump back". Verified: scrubber 19/20 → 20/20,
  smoke 10/12 → 12/12.
- Researched the market and export-format edge cases → `docs/MARKET.md`,
  `docs/EDGE_CASES.md`.

**Measured (bench-history.jsonl, cloud VM)**: 123k messages → load 4.7 s, heap
61.7 MB, 127,453 rows built in memory for 800 on screen, search 2 ms, far jump
~0.3 s, analytics 0.5 s. Edge-case corpus 8/23.

**Not verified / open questions for Lai**
- L-02: please re-run the old scrubber repro on the real 123k chat.
- L-10: keep or remove activity logs?
- L-13 / Phase 3: phone distribution A (file only) or B (offline PWA)?
- Corpus strings are from memory — replace with anonymised real lines before Phase 2.

**Next:** Phase 1 in `docs/ROADMAP.md`.
