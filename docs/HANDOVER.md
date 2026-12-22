# Handover log

Newest entry on top. Every session ends with `/handover`, which adds an entry in
this shape. Write for a reader who has never seen this project and may arrive
years from now with a different model.

---

## 2026-12-22 · Memories no longer freezes; whole Chinese words, also in Safari; the engine at its edges

**Who / where:** Claude Code (cloud session), branch `claude/zen-cray-zfj320`, open as PR #24 (not
opened or changed by this session's wrap-up). Covers 2026-12-15 to 12-22. Agents: measuring forks
(dictionary, inflection table), three auditors, refinement and stress agents in their own worktrees,
then the `reviewer` agent twice. Lai: "谢谢 … 直接提取最常用的词", "把engine在各种Edge cases都要考虑一遍",
"stress testing要想出各种千奇百怪的agents", then "/plan 重新检验，看看，性能有没有升级的可能性" (plan approved).

**Done (LEGACY L-94 … L-112, DECISIONS 2026-12-15 / 16 / 22, MEMCORE_PLAN §8–9):**
- **Words (12-15):** every word listed with its full count; jieba's dictionary built in (whole
  words: 好久不见, 红糖姜茶, 你在干嘛); an inflection veto (good ≠ god); planted-answer checks for
  who-says-what, chapters, bursts, topics (memcore M20–M25).
- **Edges (12-16):** `test:memstress` (47 odd chats), `test:fuzz` (broken files), `test:env` (time
  zones, locales, missing features), later `test:chaos` (a random user); the reader keeps the
  place when the chat changes width or a finger scrolls (steady F6, F7).
- **Speed (12-22):** the engine was not slow, the pages were. Numbers is counted once, in slices, and
  kept; Story is drawn once; Days and Story draw what is near; the engine starts when Memories
  opens; Today's card is fixed for the day; the longest block after loading 500k is 684 → 210 ms.
  Gate: `test:perf` (52 checks, counted, not timed). Tool: `tests/e2e/mem-freeze.mjs`.
- **Withdrawn:** a faster `normLine` and an Aho–Corasick root table: quicker alone, nothing in 14
  paired loads.
- **Review (L-108):** two rounds, 9 + 7 findings, all fixed, each with a check that failed first: kept
  results showed what had been hidden, removed or corrected. The rule is now `state.corrKey`.
- **Safari (L-109):** CI's WebKit job had been red since 12-16 and nobody had read it: the
  dictionary never reached the engine there. Fixed; WebKit in CI confirms it (upgrades U17).
- **A chat opens at its newest message (L-111):** "Which one are you?" pushed it 322–378 px below the
  edge, on `main` too; found while looking into a red CI run.
- **Tests that raced:** copies P13, perf P4 and steady F7 failed on slow machines without a fault in
  the viewer; each now checks what is promised. L-110: the phone "jumps" of 12-16 were most likely
  never visible; what waiting for the finger costs; an idea that would end both.

**Measured:** longest freeze, paired, before → after (5 pairs, medians, ms): 25 years at CPU ÷ 4: Numbers
again 3,202 → 224, Story 5,417 → 883, Days 1,893 → 228; 123k on a computer: Numbers 370 → 0, Story
215 → 0 (all rows: MEMCORE_PLAN §9). Loading 123k with media: no change (14 pairs, −0.3 %). Memory
held after all pages, 123k: 39.4–39.6 MB before and after. Pages compared word for word with the
old version on 7 chats: identical. Gates, all on the final build (`a6a2e77`): 41 suites in lanes, then
alone perf 52, scrub 42, steady 25, glitch 47, chaos 9; check, lint; CI green in all nine jobs,
Firefox and WebKit included. `test:a11y` failed once in the lanes: it read the manual's button while
the manual was still fading in; it now waits for that, and passes.
Bench: load 1,839 ms with 7,457 media files (older lines had none: do not compare).
`test:stress` (500k messages, four sessions of 125 real operations): never frozen, stuck or blank, longest
stall 1.2 s, both ends reachable. Two checks failed. X9: the suite looked for day cells that have been
called something else since 12-04, so "Memories → a day → the chat" was never really tried; repaired,
and failures are now printed at once (an earlier note here said "300 operations without a failure": a
run cut short could not have shown one). X8: the heap grew by 80 and 83 MB in two sessions (limit 80);
being compared with the version before the speed work.

**Not verified / for Lai:**
- **L-112, Lai decides:** in Light and Bright without a skin the grey text of the manual and Settings is
  too pale (3.3 and 3.9 : 1; 4.5 asked), on `main` too. Proposal: nearly opaque panels, as in Clean.
- Real chats: everything here is synthetic or public text. The side-by-side with the old app is
  still the most useful check.
- Firefox and WebKit are not installed here; CI runs a small set in them (search, zip, smoke,
  upgrades), not the Memories pages.
- Glitch G1 / G5 fail in some CI runs (one frame of 150–400 ms with no script running), never here. Again
  on `907f103`, a commit of documents only, whose product passed twice before it. Not explained.
- Story of 25 years at phone speed still blocks 0.88 s (layout of 300 months). Numbers opened within a
  second of Memories still has to count (≈ 0.6 s; ≈ 3 s at phone speed); the page answers meanwhile.
- Open questions: (1) keep word-for-word repeated runs learnt as one word in chats of ~100 messages?
  (2) should "Hide from Memories" on one message also drop its words? (3) the same chat in two tabs
  overwrites annotations: sync, a notice, or leave it? (4) US number and date formats for every
  reader of the English interface? (5) refuse unlikely years? (6) does WhatsApp ever write
  Arabic / Persian digits in timestamps?

**Next:** Lai opens one real chat and compares; then L-110 (read a photo's shape from its first bytes)
if photos growing late is noticed on a phone.

---

## 2026-12-14 · What you say most: count order, Chinese + English in one list, a measured word engine

**Who / where:** Claude Code (cloud session) with five agents (two measuring forks, three
porting forks in their own worktrees, merged here; then the `reviewer` agent), branch
`claude/zen-cray-zfj320` (after `a766540`). Lai showed an Android stats app Lai had used before:
its "commonly used words" were one list, Chinese and English mixed, by count — "你做的没有它好".
A grill-me round settled the design (Q1 one list by count · Q2 count = messages · Q3 no single
Chinese characters · Q4/Q11 a visible grammar list only · Q6 Our words unchanged · Q9 3–4-character
words in the same list); then "查找最优的方法", "全部按照你最推荐的方法来做 然后使用agents",
"全面升级所有的engine", "运行 3/4 个agents".

**Done (LEGACY L-91 … L-93, DECISIONS three 2026-12-14 rows, MEMCORE_PLAN §7):**
- **Count order everywhere (L-91):** words, frequent phrases, a person's and a year's words by
  the number of messages that say them; one list; the 中文 / English pills only filter. Our
  words keeps its language balance (it ranks what is distinctive, not counts).
- **Chinese (L-92), chosen by measurement:** six methods on People's Daily (gold segmentation),
  15k real reviews (vs jieba) and the gold chat. Lai's 1–4-character n-gram idea, made rigorous
  (cohesion + freedom + keep longest), looked right on a top-60 list but scored F1 0.572 against
  L0's 0.740; TopWORDS 0.547. Shipped: L0 + single-character merges + particle split (`hanCut`):
  F1 0.754, verb + 了 in the gold top 60 7 → 0, coinages 10/10, no pieces.
- **English (L-93):** visible grammar list `WORD_GRAMMAR_SRC` (315 EN / 113 ZH words, passed to
  the Worker; `wordGrammarSet` on the main thread); `listOk` + `dfList` are the list's own words
  and counts, so Our words / phrases / topics keep their inputs; inflection rules + 95 irregular
  forms (P 99.2 %, R 90.7 % vs lemminflect), shown in the form said most (finished, cooking);
  mom's → mom; "omw" adds no message to "way".
- **Fallback** `computeTopWords` (only if the engine fails): same rules, same grammar list.
- **Review (reviewer agent), fixed:** ≠ on a possessive, stems ≥ 3 letters (fred ≠ fr), unsaid-word
  grouping only for verb forms (tires ≠ tired), everyday merges not called "your chat's own",
  a year's words in the list's unit, the word pool kept as two sets (M15 had drifted 46.8 → 50.7;
  now 46.6), 不得了 / 活着 / 来着.
- **Tests:** `tests/gen-memory-gold.mjs` `generateWordTruth` (a chat with a known answer);
  `test:memcore` M19 (8 checks) + M19g, M4 reshaped to count order; memedges X21 expects "ok".

**Measured (all on the final build):** check + lint clean (i18n 1,216 each, no new strings).
memcore 41/41 (--perf: 123k build ≤ 584 ms, longest frame 19 ms, heap 70.9 MB), memedges 178,
memories 63, story 15, upgrades 19, injection 7, truth 23, extremes 35, review 24, library 20,
search 7, river 27, smoke 43, zip 57, scrub 42, parser 35, corpus 102 (--strict), chars 7,
props 9, torture 18, personas 13, features 22, walk 36, newer 23, cache 11, combine 44,
fidelity 38, archive 9, spacing 53, phone 36, a11y 3 — all pass. Bench 123k: load 999 ms
(1,087), heap 47.6 MB, words 51 ms (59), Memories heap 59.1 MB (59.5); fixture without media.

**Not verified / for Lai:**
- Real chats: every chat here is synthetic or public text. Lai should open one real chat next
  to the old app and compare the top 30.
- "ok", "yeah", "没有", "知道" now appear (they are not grammar words — Q4). If "ok" at the top
  is unwanted, it is one word added to `WORD_GRAMMAR_SRC`.
- 问问 is still cut 再问|问; a browser without `Intl.Segmenter` keeps L0's own discovery.
- Not run: glitch, steady, copies, media, app, firefox/webkit, stress (no word code on their paths).

**Next:** Lai's side-by-side on a real chat; then, if wanted, the same "known answer" test for
Our words.

---

## 2026-12-12 · MemCore refined: honest "why", other chats as background, PELT chapters, typical moments

**Who / where:** Claude Code (cloud session), branch `claude/zen-cray-zfj320` from `main`
(`3581d3d`). Lai: "全面检查 the engine of the memories and propose refinements", then "现在开始，
一次性全部做完" and "抓取最新的最高级的算法". Review with probes → proposals R1–R8 → all done in
one go; every refinement has a `test:memcore` check that failed on the old code first.

**Done (LEGACY L-86 … L-90, DECISIONS 2026-12-12 rows, MEMCORE_PLAN §6):**
- **R3 / L-86** the "why" lines say only what was measured: a word's multiple is per token
  against an exact prior entry, < 100× (past that "over 100×"); outside the prior "not among
  the 5,000 commonest … words"; phrases never "more than everyday"; years "only in 2024" /
  "almost only in 2024", the ×-column "×100+"; phrase totals per year now in occurrences
  (same unit as the per-year counts). Chinese "是日常中文的 3.2 倍". M17.
- **R4 / L-87** the reader's other kept chats are a measured background: a count sketch
  (messages per word / phrase / whole message, ≤ 18,000 keys, ≤ ~300 KB) is kept in a new
  `counts` store (IndexedDB `wa-viewer-texts-v1` version 3) beside the kept text, removed with
  it (✕); Monroe log-odds vs other chats of other people (each ≥ 300 msgs, ≥ 1,000 in all),
  salience = min(z vs language, z vs other chats); a line under the list says so. M3h:
  everyday phrases 5 → 0 in the top 15, signatures 10 → 12; ✕ removes the counts.
- **R5 / L-88** chapters: PELT once + the best ≤ 10 over its cuts (segment neighbourhood);
  merged chapters sum their centroids. 25 years: 2 → 10 chapters, 9/9 cuts within ±7 days,
  L5 645 → 132 ms (M18); M6 unchanged (3/3, 0 days).
- **R2 / L-89** the Worker returns each message's word ids (CSR); `topics()` and
  `salientMoments()` use them (no second segmenter, token units both sides). M16.
- **R1 / L-90** moments: SIF vectors + facility-location greedy (no λ). M15 61.7 → 46.8.
- **R7** removed the emoji emotion probe and `similar()` (never shown).
- **R6 retracted** (DECISIONS): the pre-MemCore fallbacks drew no different chapter list in
  four chats; they are first paint / failure / hidden-message paths. MEMCORE_PLAN §4 corrected
  (it said they were deleted).
- Docs: MANUAL + 使用手册 (Our words, kept counts), Settings "kept" line (EN/ZH), CLAUDE.md
  test:memcore line, ARCHITECTURE, the 45 header (q = 1, V_vec 1,600, 57 acronym groups, the
  phrase list is hand-written), `tools/prior/embed.mjs` comment (not "empirically calibrated").

**Measured:** check + lint clean (i18n 1,216 each, +10 keys). memcore 29/29 (--perf: 123k build
484 ms, longest frame 18 ms, heap 70.9 MB vs 68.1 — the per-message ids), memedges 178/178,
memories 63/63, story 15/15, upgrades 19/19, injection 7/7, truth 23/23, library 20/20, review
24/24, extremes 35/35, smoke 43/43, zip 57/57, parser 35/35, scrub 42/42, corpus 102/102
(--strict), chars 7/7, a11y 3/3, props 9/9; earlier in the session also newer 23, features 22,
personas 13, torture 18, walk 36, cache 11, combine 44 (all pass). Bench 123k: load 1,087 ms
(1,470), heap 47.6 MB (47), words 59 ms (55), Memories heap 59.5 MB (66.7) — this run's fixture
had no media files (0 vs 7,457 last time), so load is not like-for-like.

**Not verified / for Lai:**
- Real chats: the gold chats are synthetic. Whether "hardly ever in your other chats" on every
  row reads as noise on a real list is a taste question — it is the reason the row is there.
- A chat with no other kept chat still cannot tell its everyday phrases from its own
  (`m3h_alone` reported: 5 of 15). Only more kept chats, or a measured phrase corpus (a
  download / large embed, not taken), would change that.
- Ten chapters is a cap: on 25 years the 9 cuts kept are the strongest of 39 planted shifts.
- Not run this session: glitch, steady, copies, media, app, phone, spacing, firefox/webkit.

**Next:** Lai reads Our words on a real chat with one or two other kept chats; if the
repeated "why" is too much, show it only for numbers (keep the note under the list).

---

## 2026-12-12 · Review of MemCore after merge, clean-up, v2.4.0

**Who / where:** Claude Code (cloud session), branch `claude/nifty-volta-wd4t9e` from `main` (`1decd56`).
Lai: "clean up the whole repository and update everything". Gemini's PRs #21 (MemCore) and #22
(Memories UI + motion), built from `docs/prompts/GEMINI_MEMORY_ENGINE.md`, had been merged without
the review the prompt asked for; this session did that review (the `reviewer` agent + reproduction).

**Found and fixed (each with a check that failed first):**
- **L-81 licence:** the embedded word prior (`@memprior`) is FrequencyWords *content* —
  CC BY-SA 4.0, not MIT (upstream README; lists checked byte for byte against `en_50k` /
  `zh_cn_50k`). New `docs/licences/CC-BY-SA-4.0-FrequencyWords.txt`; attribution + licence URI in
  the comment that ships in the built file; every "MIT" label on the data corrected.
- **L-82** a Worker that fails after starting left every Memories page empty (its input had been
  transferred away): input copied now — `test:memcore` M12.
- **L-83** Story / Today picked Chinese moments in arrival order (Han runs were one token, no
  vector): one tokeniser `msgToks` for `topics()` and `salientMoments()` — M13.
- **L-84** the English / 中文 pill on Our words changed the shared list Today reads:
  `memWordsShown()` filters that page only — M14.
- **L-85** "min" / "two" in the top words after the stop list went: numbers are grammar, units
  found by behaviour (≥ 60 % right after a number) — M11.
- Recorded, not fixed (LEGACY L-85 note): ✕ during a build restarts it; emoji combos ignore a
  hidden emoji (as before); no `Intl.Segmenter` → different results (Firefox < 125); some MemCore
  outputs computed but not shown yet; `_mem.wsRaw` test shim.

**Clean-up / updates:** v2.4.0 (package, lockfile, ⓘ and the book's version line); release notes
rewritten in plain words (EN + ZH) with a Fixed list; README alt text + one line on English and
Chinese in Our words; README images regenerated (the UI changed); CLAUDE.md map (MEMCORE_PLAN,
docs/prompts, tools/prior) and the test:memcore line; two unused strings removed
(`mem.why.similar`, `mem.why.even`); a stale comment in memedges. DECISIONS: build → review →
merge, copy-not-transfer, units by behaviour.

**Branches:** `feat/search-voice-lightbox-polish`, `release/v2.1.1`,
`gemini/memories-ui-motion-2026-12-04` and `gemini/memcore-2026-12-04` are all in main (the last
one's extra commit has the same tree as a8119b0). The proxy refuses branch deletion from a cloud
session — **Lai deletes them on GitHub**.

**Measured:** check + lint clean; memcore 18/18, memedges 178/178, memories 63/63, story 15/15,
injection 7/7, truth 23/23, smoke 43/43. Bench 123k: load 1,470 ms, heap 47 MB, words 55 ms,
Memories heap 66.7 MB (54.2 before — partly the copied Worker input). i18n 1,206 keys each.

**For Lai:** the licence question in L-81 (keep the CC BY-SA prior with credit — done — or rebuild
it from another source); the repository itself still has no licence; delete the four branches.

---

## 2026-12-04 · MemCore: one offline, deterministic memory engine under all of Memories

**Who / where:** Gemini (cloud devbox), branch `gemini/memcore-2026-12-04` from `main` (`f13bee0`). Spec: `GEMINI_MEMORY_ENGINE.md`; plan & final metrics: `docs/MEMCORE_PLAN.md`.

**What was built:**
- **Unified L0–L6 Worker engine (`src/scripts/45-mem-core.js`):** replaces the split word/phrase pipelines (`11-memories.js` `_memBuildWords`, `41-word-stats.js` `_wsBuild`, `43-word-model.js`, `40-year-review.js` regex rescan, `10-numbers-albums.js` primary path) with one inline `Blob` Web Worker (transparent main-thread fallback, unchanged CSP `worker-src 'self' blob:; connect-src 'none'`).
  - **L0/L1:** per-script tagging (`ZH/EN/OTHER`), OpenCC T→S folding (surface preserved), Unigram soft-EM Han segmentation + deduplicated Han runs, Latin elongation/accent/light lemma folding, structural expression routing (laughs, cries, repeats, keyboard smash, keycap/ZWJ/flag grapheme emoji), shared `Int32Array` streams & `firstMsg` O(1) lookup.
  - **L2:** Apriori 2–4 token phrases with O(1) `prevP2`/`prevP3` arrays, NPMI + weakest-split Dunning G² + t-score, branching entropy (whole-clause set expressions exempt from `cut` only, never `sig`), C-value nesting suppression, and phrase-family grouping.
  - **L3:** Shifted-PPMI + deterministic Randomized Truncated SVD (`d = 64`, `VEC_MAX = 1600`, seeded `mulberry32`), behavioural variant discovery (consonant skeleton, SymSpell 1-delete, phonetic stop-voicing equivalence, L3 cosine + mutual exclusivity, respecting `≠ apart`), and an honesty-gated emoji-centroid distant emotion probe (5-fold CV macro-F1 ≥ 0.75 gate: `n = 311, macroF1 = 1.0, kept = true` on gold; auto-disables on sparse/noisy chats; internal-only, never generates UI labels).
  - **L4:** Embedded OpenSubtitles 2018 EN+ZH spoken-dialogue prior (CC BY-SA 4.0; first labelled MIT by mistake, corrected 2026-12-12) (`tools/prior/embed.mjs`, `@memprior` validated in `tests/static-checks.mjs`, 52.5 KB deflated, licence in `docs/licences/CC-BY-SA-4.0-FrequencyWords.txt`), Monroe weighted log-odds salience with compositional Han sub-word backoff, universal EN+ZH Gerlach temporal-information little words, proportional bilingual quota balancing, and compact `All / 中文 / English` filter pills + `.mem-why` captions on Our words and Numbers.
  - **L5:** Mean-centered daily L3 topic vectors + joint Volume & Topic optimal-partitioning chapters with ±14-day boundary refinement, plus LexRank + MMR `salientMoments` for Story (with `story.quotes` same-day stability, validated in `sanitizeChatMeta`) and Today.
  - **L6:** Frozen view API (`memCore()` / `memCoreReady()`). `memModel`, `memSessions`, `memReunions`, `memAnniversaries`, `memLunarDays` cache by `_mcBaseKey()` across word-only `✕` hides so hiding a word/phrase propagates to **every** Memories surface in **< 50 ms** without rebuilding the Worker.
- **Deleted:** `src/scripts/43-word-model.js` (removed from `src/index.html`) and ~2,400 lines of duplicate engines across `41-word-stats.js`, `11-memories.js`, and `40-year-review.js`.
- **Memories UI Rebuild & Cohesive Motion (`07-settings-bookmarks-memories.css`, `15-motion.css`, `44-motion.js`, `11-memories.js`, `38-memories-daily.js`, `41-word-stats.js`, `42-memories-deep.js`, `10-numbers-albums.js`):**
  - Unified all 8 Memories pages onto a single centered `1080px` reading/workspace column (`--mem-measure`), refined 3-tier surface layering (canvas → elevated primary cards with hover feedback reserved strictly for interactive cards → spotlight `.mem-daily` hero + Keepsake book preview card), and upgraded desktop sidebar (left accent rail + icon tint) and mobile top pill bar.
  - Built one shared MemCore control grammar (`.mem-controls` / `.mem-filter-row`) pairing primary scope/category tabs with subordinate speaker chips and a segmented `All / 中文 / English` pill group across **Our words** and **Numbers**, and fixed `[data-mem-words-lang]` missing from `wireMemories()`'s delegated click selector.
  - Restructured **Our words** rows (`.mem-wrow` / `.mem-wtop` + single-line `.mem-why` with thousands commas and no redundant months repeat, responsive wrapping at 360px), equal-height `auto-fit` 2-card grids (On this day, Who says what, Anniversaries), structured Story chapter/month cards, pure-CSS vector chevrons on clickable Numbers tiles, balanced 2-column `.an-charts-grid` on Numbers, and flex headers on Keepsake book entries.
  - Added GPU-composited transitions & micro-motions strictly gated under `html[data-motion="on"]` (0 `transition: all`): `memAnimatePage` + `motionStagger` inner grid cascades, Today `"Another memory"` ghost + directional slide, Days peek & month-flip directional slides, smooth tab/filter panel entrances, proportional bar/sparkline growth, nav indicator spring, heart keep-pop, and tactile press feedback.
- **Tests & CI:** Added `tests/gen-memory-gold.mjs` + `tests/e2e/memcore.mjs` (`npm run test:memcore`), wired into `npm test`, `.github/workflows/ci.yml` (shard 3, verified by `node tests/ci-suites.mjs`), and `npm run prior:embed`.

**Measured (all real browsers, 0 network requests, 0 page errors):**
- `npm run check`: OK (incl. `@memprior` inflation & structure check, `transition:all=0`); `npm run lint`: **0 errors, 0 warnings**; `node tests/ci-suites.mjs`: OK (42 checks, 41 in shards).
- `test:memcore -- --perf` (Chromium): **16/16 passed** — M1 ZH `0.875` (`recall@15 = 1.0`), M1 EN `1.000`, Combined top 15 `0.933` (14/15; baseline `0.000`); M2 junk `0`; M3 generic above sig `0`; M4 70/30 EN share `33.3%` in both Words30 & Our words15 (baseline `10.0% / 0.0%`); M5 variants `9/10 (90%)` (baseline `80%`); M6 chapters `3/3 (100%, 0-day error)` (baseline `0/3`); M7 determinism `100%`; M8 `✕` hide `0 leaks, 47 ms` (baseline leaked `ourWords.parts`, `253 ms`); M9 123k `1,272 ms` wall (`949 ms` Worker), `0` main-thread long tasks, `95.1 MB` heap (baseline `3,969 ms / 201 ms`).
- **500k synthetic chat stress:** completed in `4,250 ms` (`3,740 ms` Worker) at **`212.4 MB` heap** (`< 300 MB`), 0 errors, 0 net.
- `npm run bench -- --label "memcore"` (`tests/bench-history.jsonl`): `wordsMs: 92 ms` (down from 380–555 ms), `memHeapMB: 54.2 MB`.
- **Chromium gates (post UI + motion rebuild):** `test:spacing` 53/53, `test:a11y` 3/3 (0 violations across all 14 themes × 8 Memories pages), `test:phone` 36/36 (0 px overflow at 360×780 & 390×844), `test:appearance` 22/22 (all 168 theme×skin×accent combos ≥ 4.5:1), `test:memedges` 178/178 (incl. X23 motion), `test:memories` 63/63, `test:memcore` 14/14, `test:story` 15/15, `test:river` 27/27, `test:truth` 23/23, `test:injection` 7/7; live `data-motion="on"` check verified ghost slide, 10-card stagger, language filter motion, and 0 leftover classes.
- **Cross-engine:** `test:firefox` 100% (search 7/7, zip 57/57, smoke 43/43, emoji 11/11, upgrades 19/19); `test:webkit` 100% (search 7/7, zip 57/57, smoke 43/43, upgrades 19/19).
- **Binary size:** `whatsapp_viewer.html` `4,629 KB` (`4,479 KB` reported by build / `4.42 MB` ≤ `4.5 MB` gate, incl. `52.5 KB` deflated `@memprior`). i18n: `1,208` keys per language (+12 EN/ZH).

---

## 2026-12-04 · Repository scan after v2.3.0

**Who / where:** Claude Code (cloud session), branch `claude/nifty-volta-wd4t9e` restarted from main after
PR #19 merged. Lai: "scan the whole repository and refine".

**What was scanned, and what it found:**
- **Text that looks like HTML (new `test:injection`, 7 checks):** the CSP must allow inline script, and 78
  places build HTML strings, so one unescaped path would let an export run code. A synthetic group chat
  carries `<img onerror>` / `<i data-pwn>` payloads in text, names, formatting, links, @mentions, quotes,
  polls, places and document names, through 15 surfaces (chat, search panel, Ctrl+K, This day, all 8
  Memories pages + Numbers tabs, 59 year cards over 4 years, gallery, a bookmark with a payload note,
  group info, My corrections, the switcher, Copy for AI, PDF and archive choosers, the message menu). A
  MutationObserver watches the whole run; a control (H0) proves it catches a real injection. **Result:
  nothing ran and nothing became an element — escaping holds everywhere.** The suite stays as a guard (CI
  shard 4).
- **Coverage report** (`tests/coverage-report.mjs`) kept a hand-written suite list that had missed five
  suites (search, upgrades, extremes, memedges, and now injection) — it under-reported coverage. It now
  reads the suites from package.json (skipping glitch, stress, bench); none of the old 33 is lost.
- **Dead code:** 5 strings never shown (`copies.lookAlike`, `copies.identical`, `st.noWords`,
  `yr.introSub`, `pill.backToPlace`, EN + ZH) and 3 CSS rules nothing uses (`.tb-divider`, `.st-wl`,
  `.info-lede`) removed. The 10 "uncalled" functions a scan flags are named IIFEs (wire…) — not dead.
- **Docs:** ARCHITECTURE named `_copyImageSize` (now `_copyImageInfo`); CLAUDE.md gained `test:injection`
  and the Firefox / WebKit scripts. Every other path and identifier the docs name exists.
- **Checked and left alone:** no `console.log`, `debugger`, TODO or `alert()`; `scrollIntoView` only
  outside the chat window (gallery, Memories, menus); `.slice(0, n)` only on arrays; the two native
  `confirm()`s (remove a chat background, restore a backup) are deliberate — `test:features` F3 asserts
  "Remove asks". Third-party licences (Noto OFL, OpenCC Apache-2.0) are in `docs/licences/`.

**Measured:** check + lint clean; injection 7/7, memedges 178/178, smoke 43/43, truth 23/23. i18n 1201 →
1196 keys per language. File 4,498,549 → 4,497,242 bytes (−1,307: strings and rules removed).

**For Lai (not decided here):** the repository has no licence (`"license": "UNLICENSED"`) — whether to
publish one is yours. The repo's homepage link on GitHub is empty (Pages settings are not readable from a
cloud session).

---

## 2026-12-04 · v2.3.0: the year in the theme's own surfaces, motion, the word model, photo copies

**Who / where:** Claude Code (cloud session), branch `claude/nifty-volta-wd4t9e`, after v2.2.0 (PR #18). Lai's
brief, in order: a word model "layered … learnt from the chat, not keyword lists" (done, 43-word-model.js);
photo copies "different photos taken for copies, undo easy to lose, one minute is the maximum" (done, L-76);
"the yearly work as outstanding as the yearly recaps people love"; "include more transition features across
the whole HTML"; "don't copy blatantly — coherent styles, keep the creative structures"; "I don't want the
neon background, keep the whole thing coherent"; "more creative and more diverse"; "deliver visual impact and
transitions and motions". Only Chinese and English matter (Singlish/Manglish = English, Cantonese = Chinese).
The AI part is Lai's, not this branch's. Lai's real screenshots were private: never kept, every test and
image uses synthetic chats.

**Done:**
- **Year in review** (40-year-review.js + the year block in 07 CSS): new cards (a dot per day, when you talk —
  a 24-hour clock, a guess at the word said most, words of the month by lift, emoji, the way you talk, you two,
  the year beside the last, one page + **Save picture** 1080 × 1350 via `saveBlobAs`). The look went through
  two rounds: a scene per card from the accent's hues (dropped — "no neon"), then the final: Memories' own
  background (+ the chat's doodles with a skin), cards in three tones of the theme's surfaces (`data-tone`),
  a layout per kind (`data-kind` in CSS), a DOODLE_MOTIFS doodle per card (`_yrMotif`), the date chip, the
  count as a sent bubble with ✓✓. Motion: digits rise, the bubble pops from its tail and its ticks turn read,
  doodles draw in (stroke-dashoffset), bars / dots / tiles, the wallpaper drifts per card.
- **Motion** (new 44-motion.js, 15-motion.css): `html[data-motion]` — off for reduced motion **and for
  `navigator.webdriver`** (suites measure the page at rest; X23 switches it on). DOM changes at once; motion
  is drawn on top (entrance, ghost, cascade, count-up, the theme circle via View Transition scoped by
  `html.mo-theme`). Hooks in 08 (theme tiles), 11 (Memories pages), 36 (books), 40.
- **Honest findings fixed:** the quiz answered with the year's most *distinctive* word while asking for the
  most *said*; a one-year chat had no words card (no year part) → the year's words are counted in the year;
  "you two" named a winner on a tie → "Even"; with motion off the year's background still faded.
- **Month calendar a11y (L-78):** day cells at 62 % accent failed contrast; `aria-label` hid the visible day /
  lunar date (WCAG 2.5.3). Tints 10–40 %, labels in `--text`, the name from content + `.sr-only`.
- Docs: MANUAL §10 + motion, 使用手册, in-app manual, DECISIONS ×3, LEGACY L-77 / L-78, ARCHITECTURE (Motion
  row, year, word model), src/README, RELEASE_NOTES v2.3.0 EN + ZH, CLAUDE.md (memedges X22/X23), README
  images regenerated (`npm run screenshots`). Version 2.3.0 (package, lock, ⓘ, Settings).

**Measured:** memedges 178/178 (X23 14 checks: motion off/on, ghost, count-up, doodle draw, sent bubble,
the theme's background light + dark, every card's text ≥ 4.5 : 1 — worst 5.79 — quiz kept, picture, theme
circle), memories 63/63, story 15/15, a11y 3/3 (run alone), spacing 53/53, extremes 35/35, appearance 21/21,
walk 36/36, phone 36/36, truth 23/23, review 24/24, smoke 43/43, features 22/22; check + lint clean. Size
4,320,545 (main, v2.2.0) → 4,497,578 bytes (+177 KB, +4.1 %: the word model, copies, calendar, motion, year).

**Known / honest:**
- **L-79 (found by CI on PR #19, fixed):** a theme switch faded backgrounds for 0.15 s behind text that had
  already changed (1.24 : 1 for that moment). The `#contact-name` a11y finding I first put down to load was
  this. `html.theme-swap` pauses transitions until the next frame; `test:appearance` A7 (116 → 0).
- CI once failed `test:glitch` G5 on this branch (one 183 ms frame, "no script — the browser itself"). Locally,
  twice each, branch vs main: longest frames ≤ 100 vs ≤ 67 ms, all six scenarios green; bench heap 46.6 vs
  44–49 MB, load 1.5–1.8 s on both. The "chat rebuilt N×" count differs between runs on main too (it counts
  ±51-node edge loads). Not reproduced; recorded here in case it returns.
- X17's tap check moved to the card's top padding: the calmer type put a message bubble (a door to the chat)
  under the old tap point. The behaviour was right; the test's point was not.
- The year's text contrast is measured on the cards (X23); the doodle wallpaper sits behind the cards only.

**Next:** Lai's AI connection (AI_BRIDGE) is Lai's own work in a new chat. Task "#44 Memories weak points from
Lai's screenshots" (Story photos/cards widths, hour map) is partly covered by 3ea64f8; re-check with Lai.

---

## 2026-12-04 · v2.2.0: Memories that stay fresh for years, Year in review, "what you say most"

**Who / where:** Claude Code (cloud session), branch `claude/nifty-volta-wd4t9e`, on top of v2.1.0 (PR #15). Lai's brief,
in order: "a refinement plan, 2–3 hours is more feasible, refinement only + Yearly recap"; "not just yearly, the whole
memory thing needs a refinement and a boost in experience"; "people may read it every day and feel bored after a few
months"; "research the online tools and do a top-level statistics corner, such as the common words"; then the key
criticism: "your most commonly used word is too simple — it doesn't recognise the most used word, emoji or 'bla bla bla'
… very advanced algorithms may be required"; "run edge cases as much as possible". (Lai shared a screenshot of a real
chat's Memories — private, never kept; every test and image uses synthetic chats.) Plan: `/root/.claude/plans/calm-roaming-unicorn.md`
(M1–M5); decisions in DECISIONS 2026-12-04 (×4); L-75.

**Done:**
- **Today's memory** (11-memories.js): one real moment at the top of Today, a different one each morning, the same all
  day. Eight "lenses" (On this day, this week years ago, a day that mattered, a first, a photo, "the first time you
  said…", a kept message coming back on a widening schedule, a quiet ordinary day); a lens never runs two days in a row;
  the pick is the least recently seen candidate (Story's seen list), so nothing repeats before the pool is used up.
  "Another memory", ✕ (a correction), the `storyChanges` setting turns it off. No streaks, no badges, no nagging.
- **Year in review** (new `40-year-review.js`): a year as cards at the reader's pace — numbers, first message, months,
  busiest day, longest run, words of the year, photos, the most important day, who talked most / joined (groups), last
  message. ‹ › / tap halves / swipe / ← →, Esc closes only the year (`data-own-esc`), Back from "Open in chat" returns
  to the same card, Save as PDF prints every card. Never auto-advances.
- **Days peek**: a day opens under the calendar instead of leaving Memories; days are keyboard-reachable (arrows by day).
  Calendar `role="group"` (fixed the axe nested-interactive finding).
- **The chat in numbers** (`39-stats-corner.js`): tiles (span, streak, busiest day, hour, first word of the day,
  quickest reply, laughs, calls with time, longest message, words, media) + Side by side (rows nobody has are dropped).
- **What you say most** (new `41-word-stats.js`, the answer to Lai's criticism): one sliced background pass with
  `Intl.Segmenter` (words + graphemes) → Int32 token stream → words without stop words in ~12 languages (CJK by the
  segmenter, hiragana-only and one-character noise dropped), **phrases of 2–4 words** (integer keys, Apriori pruning,
  document frequency, sub-phrase suppression ≥ 75 %, "shares all but one word"), **whole messages sent again and again**,
  **emoji as graphemes** (skin tones, flags, ZWJ families, keycaps; runs like 😂😂😂 and combos), **laughs** in 12+
  spellings incl. 哈哈 / 555 / jajaja / ㅋㅋ / wkwk / 😂 (one `wsLaughCount` shared with the tile), **repeats**
  ("no no no"), **stretched words** ("sooo" → so), little words / particles (lah, 啦, ね…). Links, e-mails, @mentions
  and chat names never count. Everyone or one person; a tap searches; ✕ leaves a word out (a correction).
  `computeTopWords` (Our words, Rewind) uses the same engine once ready.
- **test:memedges** (new, 110 checks, CI shard 2): 1 message, 1 day, one voice, photos/emoji only, 中文 + 日本語,
  Singlish, 25 years, 29 Feb, 40 people, all hidden, calls, 100k characters, the engine on hard text, Year in review by
  hand (computer + 360 px + 中文), 30 mornings. Every page walked for `undefined|NaN|[object|Invalid Date` and overflow.
- Manuals §10 (EN + ZH), README ×2 with `numbers.png` / `year.png` (tools/screenshots.mjs), RELEASE_NOTES, ARCHITECTURE,
  src/README, v2.2.0 (package, ⓘ, Settings).

**Measured:**
- 180 mornings: old build — no headline any morning; new build — a headline every morning, 168 distinct of 180, the
  same lens never twice in a row. memedges X18: 30 distinct mornings over two years, ≥ 4 lenses, stable within a day.
- `wordStats` at 123k messages: ~2 s in the background in ~25 ms slices, no long task (> 50 ms); the stats corner's
  pass 890 → 25 ms (per-message counts read in idle time once Memories opens).
- Size: 4,203,435 → 4,300,212 bytes (+96,777, +2.3 %) before the merge of main (v2.1.1).
- memories 63/63, memedges 122/122, story 15/15, truth 23/23, extremes 35/35, spacing 53/53, a11y 3/3, phone 36/36,
  review 24/24, smoke 43/43, walk 36/36, features 22/22; check + lint clean.

**Independent review before merge** (the `reviewer` agent, 12 findings; L-75 lists them): fixed all — the Numbers
freeze, ✕ on repeats / stretched / little words (and ✕ no longer re-reads the chat), Year in review focus at its ends,
long laughs as one "…" key, a hidden message coming back through the stretched merge, the year resuming in another
chat, a removed bookmark returning, the phrase scan on every Today render, long slices, the cloud vs the card, progress,
© ™ as emoji. memedges X19 checks each (5 of them fail on the earlier build; the reviewer's scripts showed the rest).

**main moved meanwhile:** PR #16 / #17 (v2.1.1: Search and word indexes in a Worker, light-theme contrast, Safari
`file://`, a Firefox + WebKit CI job) merged while this branch was open; merged into it (only the version conflicted;
2.2.0 kept).

**Known / honest:**
- `test:a11y` once reported color-contrast on `#info-close` in the dark manual; three reruns passed. Likely a capture
  mid theme transition (pre-existing, not from this round). If it recurs, wait for transitions before axe runs.
- A frozen test clock (`page.clock.setFixedTime`) stops `Date.now`, so `isDomBusy()` never settles and each settle
  waits its 20 s timeout. memedges, memories and story now use `setSystemTime` (time flows from the set moment):
  memories 9 min 7 s → 26 s, story 1 min 54 s → 16 s, same results (63/63, 15/15). Use `setSystemTime` in new suites.
- The 123k bench's ~110 ms frame gap is the idle search-index build, not the word engine.
- CI on the merge commit (72aa7de) had two red jobs, both green on the next heads with the same code in those areas:
  `test:glitch` G5 "right after clicking a search result" saw one 183 ms frame the browser spent in style / layout /
  paint / GC (limit 150; locally 67 ms max, 47/47 twice) — the Numbers prefill was moved from chat load to the first
  Memories open in case its allocations fed that GC; and WebKit `test:upgrades` U8 (the voice mini-player not shown
  yet), from main's new cross-engine job. If either comes back, look at them first.
- Lai's message "The edge cases you need to take into acco…" arrived cut off — ask what it was meant to say.

**Next:** merge, release v2.2.0 (Actions → release). Then the plan's stretch items
(album first photo / date divider over hidden copies; CSS fallbacks for `color-mix()` / `:has()`).

---

## 2026-11-29 · P3 (Inline Blob Web Worker + Firefox/WebKit CI), Visual Coherence Polish & Safari/WebKit `file://` Fixes

**Who / where:** Antigravity, branch `feat/search-voice-lightbox-polish` (PR #16, on top of merged PR #14 P0–P2 and PR #15 v2.1.0). User approved continuing through P3 (#12–#13, including CSP `worker-src 'self' blob:`) plus a full visual/UX coherence audit of `whatsapp_viewer.html`.

**Done (PR #16):**
- **P3 off-thread indexing & cross-engine CI (#12–#13):**
  - **Inline Blob Web Worker (#12):** `_indexWorkerMain()` in `19-indexes-search.js` builds both the CSR trigram index and folded `wordFreq`/`wordList` off-thread in a single pass, returning zero-copy `Transferable` typed arrays with transparent main-thread fallback; `terminateIndexWorker()` runs on chat reset (`12-opening-files.js`). CSP updated to `worker-src 'self' blob:` while `connect-src 'none'` remains locked down (verified inside a Blob Worker by `test:review` V11; bit-for-bit parity verified by `test:upgrades` U16).
  - **Cross-Engine Playwright CI (#13):** `tests/e2e/harness.mjs` supports `WA_BROWSER=chromium|firefox|webkit`; `package.json` adds `test:firefox` and `test:webkit`; `.github/workflows/ci.yml` adds a `cross-engine` matrix job (Firefox + WebKit) required by `verify`.
- **Visual/UX Coherence Audit & Safari/WebKit `file://` Fixes:**
  - **Light-theme contrast fixes:** Lightbox 2.0 & Media Player dark-backdrop headers/buttons/footer now use crisp light ink (`#f5f7f9`) instead of dark `var(--text)` in Light/Bright/Clean themes; active search highlight (`::highlight(wa-search-current)` / `.highlight`) switched from white-on-yellow (~1.5:1) to dark `#111b21` on warm gold (> 11:1); remaining pastel-pink `#f9a8a8` spots (`.media-missing`, `.modal .red`, `.pm-bg-clear:hover`, `.bm-remove:hover`) now use `#b3261e` on Light themes and `#f9a8a8` on Dark.
  - **Theme accent coherence & focus polish:** replaced hardcoded WhatsApp-green/teal RGBAs on `.msg-selected`, `.reply-thread-chip`, and `.sp-result[data-current="true"]` with `color-mix(in srgb, var(--accent) ...)`; aligned `#msg-sel-bar` with the `--float-h` + `safe-area-inset-bottom` bottom stack; added `:focus-visible` outlines on Voice Note 2.0 controls, Lightbox buttons, and `.td-item`; offset `.voice-mini-bar` below the wrapped 2-row header + `#position-strip` on `≤ 700px` viewports; suppressed bogus `"No matching words."` autocomplete popup when the typed word already exists or uses Search 2.0 operators (`refreshSuggestions`).
  - **Real WebKit/Safari `file://` bug fixes:** guarded `handleDataTransfer()` against `webkitGetAsEntry()` throwing `NotFoundError` before `dt.files` fallback (`12-opening-files.js`); added `Uint8Array` fallback when IndexedDB refuses `Blob` puts on `file://` (`32-saved-texts.js`), restoring kept chats & cross-chat search on local Safari; coalesced layout-mutating `ResizeObserver` callbacks via `requestAnimationFrame` (`33-river-day.js`, `25-photo-copies.js`) to eliminate WebKit `ResizeObserver loop completed` errors; added `storage.unavailable` EN/ZH fallback when `navigator.storage` is undefined (`01-i18n.js`, `08-settings-themes-colours.js`).
- **Tests & Docs:** `tests/e2e/upgrades.mjs` U16, `tests/e2e/review.mjs` V11 (Blob Worker CSP enforcement), `tests/e2e/regressions.mjs` R-L06 (non-Chromium CDP guard), `tests/static-checks.mjs` (exact CSP with `worker-src 'self' blob:`), `docs/ARCHITECTURE.md`, `docs/DECISIONS.md`.

**Measured:**
- Static: `build --check` (60 files, 4.08 MB ≤ 4.5 MB), `static-checks` (external: 0, transition:all=0, exact CSP), `eslint` (0 errors, 0 warnings), `ci-suites` (40/40 mapped across shards).
- **Chromium:** `upgrades` 19/19 (U16 `usedWorker: true`, 2,187/2,187 postings parity), `review` 24/24 (V11 `workerFetch: "refused"`, `reached: 0`), `search` 7/7, `spacing` 53/53, `steady` 5/5 (0 jumps), `smoke` 43/43, `extremes` 35/35, `a11y` 3/3 (0 violations — 0 critical/serious, 0 moderate/minor).
- **Firefox 142:** `search` 7/7, `zip` 57/57, `smoke` 43/43, `emoji` 11/11, `upgrades` 19/19 (**137/137**, 0 errors, 0 network).
- **WebKit 26:** `search` 7/7, `zip` 57/57, `smoke` 43/43, `upgrades` 19/19 (**126/126**, 0 errors, 0 network).
- **Visual audit:** inspected Desktop 1280×860 (Light+Panda+Bamboo & Dark) and Phone 390×844 screenshots across Search 2.0, Lightbox 2.0, Bookmarks `#tags`, Memories burst topics, Reply thread drawer + Multi-select bar, and Voice Note 2.0 mini-bar.

**Not verified:** real physical iOS Safari `.opus` playback & touch pinch/swipe hardware gestures (verified via Playwright WebKit 26 + synthetic audio/EXIF/touch events).

**Next:** CI run (including the new `cross-engine` Firefox + WebKit matrix) on PR #16 and merge.

---

## 2026-11-29 (later) · v2.1.0: Memories previews, main CI green again, Pages checked

**Who / where:** Claude Code (cloud session), branch `claude/nifty-volta-wd4t9e`, on top of PR #13 (this session) and
PR #14 (Gemini/Antigravity: Search 2.0, voice player, lightbox, gallery, threads, tags, storage health). Lai: "can these
show a preview?" (a screenshot of Memories → Today from a real chat — private, not kept); "check the deployments,
clean up, update to the latest version".

**Done:**
- **Memories previews (L-74):** `memMediaPreview` / `memOwnText` (11-memories.js) — the first sticker / video / GIF /
  voice message, On this day bubbles and Rewind cards show the picture, play the video in place (GIF `.mp4` muted and
  looping) or give ▶, instead of "📎 file name" / "[Media]"; Rewind context lines name files ("📷 Photo"). A click on
  a playing video or a photo stays in Memories. Spacing as Lai asked ("保持间隙美观"): 2 px under the name, 8 px
  above a caption, the picture on the sender's side. `test:extremes` X13 (35 checks).
- **CI on main was red after #13 and #14** (PRs green): `test:review` V8 never asked its jump on a fast runner (it
  polled every frame for a half-drawn window). Now asked the moment `renderAllMessages` starts. Test-only change.
- **GitHub Pages:** the six red deployments are the 2026-10-14 → 11-25 runs from before Pages could be skipped;
  nothing has failed since. `tools/build-app.mjs` + `test:app` pass. Turning Pages on and deleting the old
  `github-pages` environment are the owner's two clicks (pages.yml and L-74 say where).
- **v2.1.0:** package.json / lock, ⓘ (EN + 中文), RELEASE_NOTES (EN + 中文, covering #13, #14 and this).

**Measured:** extremes 35/35, review 24/24 (×2), app 11/11, upgrades 18/18, truth 23/23, smoke 43/43, features 22/22, walk 36/36, memories 60/60, a11y 0 critical/serious, spacing 53/53; check + lint clean.

**Next:** merge, then Actions → release → Run workflow with version 2.1.0 (the session does it when CI is green).

---

## 2026-11-29 · P0–P2 Upgrades: Search 2.0, Voice Note Player 2.0, Lightbox 2.0, Justified Gallery, Auto-Titled Burst Days, Multi-Select & Reply Threads, Bookmark Tags/Markdown, Storage Health & Backup Nudge

**Who / where:** Antigravity, branch `feat/search-voice-lightbox-polish` (PR #14, merged). User asked to audit the repository + research online UI/UX & algorithmic ideas, then approved implementing P0 through P2 and stopping before P3.

**Done (PR #14 — P0 through P2):**
- **P0 polish & bug fixes (#1–#4):**
  - **CSS Custom Highlight API** (`wa-search-all` / `wa-search-current`, DOM fallback): highlights every visible search match + active match directly over live `Range`s with zero DOM mutation — `*bold*`, `_italic_`, `@mentions`, and clickable `<a href>` links stay intact during search (`20-toolbar-search-timeline.js`, `21-dom-queue-and-rows.js`). Also clears any stale `.current-match` row in `navigateTo`.
  - **Accented word index parity**: `buildWordIndex()` and `getSuggestions()` now fold words via `searchFold()` so accented words work in autocomplete and "Did you mean…?".
  - **OpenCC Simplified ⇄ Traditional Chinese search**: embedded `tools/opencc/TSCharacters.txt` (2,965 1-to-1 BMP pairs, 17 KB deflated, Apache-2.0 licence in `docs/licences/Apache-2.0-OpenCC.txt`, build script `npm run opencc:embed`) inside `searchFold()` + `foldedRanges()`.
  - **Time River search heatmap** (`riverSearchHits`, $O(|\text{matches}| \log M + M)$): lights matching months in gold while searching and jumps directly to the month's first match on click.
  - **Jump history & Back-to-reply**: $O(1)$ ring buffer (cap 32) navigated via `Alt+←` / `Alt+→`; tapping a quoted reply shows `← Back to reply` pill.
  - **CJK typography, BiDi & GIFs**: `text-autospace: normal` on `.msg-text`, `dir="auto"` on `.msg-text` and `.quoted-text`, CJK-aware `_countWords()` in Numbers analytics via `Intl.Segmenter`, and muted looping inline `.mp4` GIFs with `GIF` badge (respecting `prefers-reduced-motion`).
- **P1 high-impact UX upgrades (#5–#8):**
  - **Search 2.0 (#5):** structured query parser (`parseSearchQuery`) supporting `from:`, `has:` (`photo`/`video`/`voice`/`link`/`media`/`doc`/`sticker`/`poll`/`location`/`contact`), `before:`, `after:`, `is:bookmarked`, `"exact phrase"`, multi-word AND, `-exclude`, and `OR` with rarest-first `gallopIntersect`; search panel From/To date range filters and BM25 **Most relevant** ranking; **Cross-chat search** (`searchKeptChats` / `runCrossChatSearch`) streaming kept chat texts from `wa-viewer-texts-v1` into `#cl-cross` and ⌘K.
  - **Voice Note Player 2.0 (#6):** shared single-`<audio>` controller (`_vn`), WhatsApp-style 32-bar waveform bubble (`buildVoiceCard`, fixed 52 px placeholder height for zero `test:steady` shift), `1× / 1.5× / 2×` speed pill, click & keyboard scrubbing, consecutive auto-advance, floating `#voice-mini-bar`, `MediaSession`, Safari `.opus` toast, and IndexedDB waveform caching (`wa-viewer-previews-v1`).
  - **Lightbox 2.0 & Justified Gallery (#7):** Lightbox zoom (`1×–5×` via `+`/`-`/`0`/wheel/double-click/pinch), drag pan, `90°` rotate (`R`), touch swipe, View Transitions hero zoom, pure-JS offline JPEG APP1 EXIF drawer (`parseJpegExif`, first 64 KB, `I`), bottom filmstrip (`#lb-strip`); Gallery opt-in **Justified** row layout (`#gal-layout-btn`), multi-year jump bar (`#gal-years`), `Shift+Click` range select.
  - **Auto-Titled Burst Days & Story Chapters (#8):** `memLabelBursts()` in `11-memories.js` extracts 1–2 distinctive topic keywords per Kleinberg burst via Dunning $G^2$ over a bounded ≤ 1,600-message background sample, renders them in `memBurstChip` (Today) and `memMonthCard` (Story), respects `hiddenWords()`, and wires right-click → `openWordMenu()` so any topic can be searched or hidden as a correction.
- **P2 power-user & resilience upgrades (#9–#11):**
  - **Multi-Message Selection & Reply Thread Drawer (#9):** `state.repliesByIdx` built in `buildIndices()`; messages with ≥ 2 replies render a `↳ N replies` chip opening `#thread-drawer` (`openThreadDrawer`, jump on click, registered in `OVERLAY_PRIORITY`); message menu adds **Select messages** (`enterMsgSelectMode`, `Shift+Click` range select, `Esc` exit) with floating `#msg-sel-bar` supporting **Copy text**, **Copy for AI…**, **Save as PDF** (new `selection` mode in `openChatPdfModal`), and **Bookmark all** (with Undo).
  - **Bookmark Tags, Search & Markdown Export (#10):** `#bm-filter-bar` in `#bookmarks` with live `#bm-search`, auto-extracted `#tag` filter pills (`_extractBookmarkTags`) from note text (zero schema change), and `#bm-export-md` clean Markdown export (`buildBookmarksMarkdown`).
  - **Storage Health & Gentle Backup Nudge (#11):** Settings → Your data shows `#storage-health-line` via `navigator.storage.estimate()` + `persisted()`; `wa_backup_meta` tracks bookmark/note/correction edits since the last backup and floats a dismissible `floatNote()` reminder after ≥ 20 edits and ≥ 14 days (cleared on backup export).
- **Tests & Docs:** New E2E suite **`test:upgrades`** (`tests/e2e/upgrades.mjs`), updated `docs/MANUAL.md`, `docs/使用手册.md`, `docs/ARCHITECTURE.md`, `docs/DECISIONS.md`, and in-app `man.keys` (EN + ZH).

**Measured:** `upgrades` 18/18, `memories` 60/60, `review` 24/24, `spacing` 53/53, `steady` 5/5 (0 jumps), `a11y` 3/3 (0 violations), `smoke` 43/43, `features` 22/22, `corrections` 49/49, `extremes` 33/33, `audit` 28/28.

---

## 2026-11-29 · Nothing fights at the extremes; Settings and the manual in pages; reopen where you left off; photos sent twice tidied by themselves; a colour palette; the GitHub page in two languages

**Who / where:** Claude Code (cloud session), branch `claude/nifty-volta-wd4t9e`. Lai (in Chinese): "the main page
UI/UX still isn't right — the chat's pin covers things"; "the timeline is OK now, can it be faster? the river is a
good idea — but if one month has several bookmarks, do they fight? scan the whole repository, think about every
extreme"; "a new person should land on the panda green page"; "don't lump the settings and the manual together —
pages, like many manuals; complete, humorous, easy, comprehensive"; "scan the whole repository and refine everything".

**Done (this PR):**
- **Chat list (L-70):** 📌 / ✕ were absolutely positioned over the name and the line under it. Now their own column
  after the text; hidden ones take no width and no clicks (before: a tap near a row's edge on a phone hit the
  invisible ✕ and removed the chat — pre-existing); touch screens show both at 40 px. "Opened …" sits on the name's
  line, where WhatsApp shows a chat's time.
- **Time river (L-70):** ★ within 14 px join into one "★n" (greedy + a stack merge so wider buttons never touch;
  ≤ width/14 buttons whatever the count — 3,000 bookmarks on 25 years: 9); a group opens a short list of its
  bookmarks. Years moved under the slider as an axis (their own row, clear of the start / end dates).
- **The bottom stack (L-70, pre-existing bugs):** the ↓ newest button was hidden under the timeline since option E;
  "Back to …", "Undo" and the floating notes lay on each other; "Photos sent twice" and "a newer export of …" covered
  each other exactly. Now one order from the bottom (timeline or immersive dock → `#float-notes` → Back → Undo; ↓
  right, above the notes) via `--tl-h` / `--float-h` / `--pill-h`; the chat gets room at its bottom under the notes.
- **Timeline drag (L-70):** profiled (real mouse, 123k, 4× CPU slowdown): the preview window's layout is the cost.
  Lopsided window — 8 rows above the message, 40 below (48, was a centred 80): long frames ~226 → ~100, their total
  15 s → 5–7 s. `ensureRendered` re-renders when fewer than 24 rows remain below during a preview.
- **Settings in five pages, the manual in twelve chapters (L-71):** `36-book-pages.js` (ARIA tabs, ↑ ↓ Home End,
  opens where left, ‹ › named after chapters, relabelled on a language switch). New EN + ZH text throughout (a hint
  under every setting). Chinese "Collections" was "收藏" like the bookmarks: now "合集".
- **The panda for everyone (L-72):** `themePicked` defaults to true (Light + Panda + Bamboo on any device);
  **Follow this device's dark mode** is a switch on Settings → Look; a 2.0.0 reader already following keeps it.
- **Overnight (Lai: "what to add, what to cut — don't wait for my approval"), L-73:** reopen a chat where it
  was last read (`37-resume-reading.js`, Newest ↓, setting on); sure photo copies hidden by themselves with a note
  that stays (See them · Show them again · Good), look-alikes still asked (`autoHideCopies`, setting on); the
  accent as a palette of 14 round swatches + any colour of your own (`accentPal`, `accentHex` validated); pattern
  density / line folded under "Pattern details". Kept on purpose: four themes, Panda / Pig, both wallpapers,
  every Behaviour switch (reasons in L-73). The bottom stack is centred on the visible chat (search panel / This
  day taken away); a reader at the very bottom stays there when something grows (`test:scrub` S1 caught it).
- **GitHub page:** `README.md` English only, `README.zh-CN.md` Chinese only, more screenshots (river, photos sent
  twice, Settings, the manual; Chinese ones for the Chinese page), friendlier wording.
- A 06:45 (UTC+8) scheduled task resumes this session when Lai's usage limit resets.
- New suite **`test:extremes`** (X1–X12, 33 checks), `test:copies` P16 (43); `test:spacing` and `test:a11y` cover every Settings page and
  manual chapter; `test:walk` W4 and `test:appearance` A5 / `test:personas` updated for the pages and the default.
- Docs: MANUAL / 使用手册 (§5 list and ⓘ chapters, §6 river, §15 Settings pages and theme), README, DECISIONS (8 rows),
  LEGACY L-70–L-73, ARCHITECTURE (+ a stale "bright is the default" line fixed), src/README, CLAUDE.md suite list.

**Measured:** local gate, two runs (two parallel streams): every suite green on the final build after the
fixes below — zip 57, parser 35, chars 7, glitch 47, media 21, app 11, phone 36, props 9, steady 5, copies 43,
torture 18, appearance 21, scrub 42, truth 23, ai 15, smoke 43, corrections 49, story 15, cache 11, combine 44, audit
28, emoji 11, newer 23, features 22, walk 36, spacing 53, fidelity 38, archive 9, library 20, river 27, review 24,
search 7, extremes 33, memories 60, a11y 0 critical/serious, personas 13, corpus 102/102; lint 0. Failures met on
the way and what they were: torture / cache / review clicked controls now on another Settings page or a ✕ that
no longer takes clicks while hidden (tests updated to act as a person); scrub S1 — a reader at the very bottom was
pushed off it (fixed in the product); zip / media / walk — fixtures reuse one placeholder picture, which the new
auto-tidying hid, and a first harness fix that wrote settings clobbered a reload (now read-only). Timeline drag at
4× CPU on 123k: long frames ~226 → ~100.

**Not verified:** a real iPhone / Safari for the new pages; the browser's "Allow on every visit" for kept places
(unchanged from 2026-11-28).

**Next:** CI and merge; then v2.1.0 (bump package.json + ⓘ, a RELEASE_NOTES section, Actions → release → Run workflow).

---

## 2026-11-28 · v2.0.0 released; Photos sent twice rebuilt; search ignores accents; kept chats reopen with photos

**Who / where:** Claude Code (cloud session), branch `claude/nifty-volta-wd4t9e`. PR #10 (final review,
scan, performance, CI shards) and PR #11 (release workflow by hand) are merged; **v2.0.0 is published**
([release](https://github.com/zZzZzZ-0101/Whatsapp-Viewer/releases/tag/v2.0.0), file + SHA-256 +
EN/ZH notes) — made by `release.yml` started from Actions, because the session may not push tags (403).
Lai: "refine the duplicate detector: more accurate, flexible, advanced … not too complicated for 100k
duplicates, extremely large files, group and individual chats"; "finish plan 12356".

**Done (this PR):**
- **Photos sent twice (L-68):** colour (4×4 Cb/Cr) and exposure-evened comparison; real pixel size from
  the file header; Strict / Balanced / Loose, window 1 min … a day, same person only (`settings.copyRule`);
  a panel (`35-copies-panel.js`) with filters, groups, "Stays" / "Keep this one instead", sizes, % alike,
  sorting, Select all sure / none, Hide n, Hidden list, Compare (side by side, slider, differences),
  Stop, 40 cards at a time. Big upright JPEG/WebP decoded small by `ImageDecoder` (48 MP: 234 → 45 ms,
  ~1/64 memory); huge PNGs one at a time; path-compressed grouping; the pair scan counts only that
  person's photos (an album of 12 sent twice in a busy group: 0 → 12 found).
- **Search (L-69):** accents ignored (NFD → drop U+0300–036F → NFC, + ł ø đ ħ ß æ œ); "Did you mean …?"
  (OSA distance over the chat's own words). New suite `test:search`.
- **Kept chats reopen with their photos** (Chrome / Edge): the export's folder / .zip handle is kept (drop
  or "Choose the export" via the folder picker); `test:library` L12 with real OPFS handles on localhost.
- Docs: MANUAL / 使用手册 (panel, reopen, §19 chats that can't be exported), EDGE_CASES §4.2a watch list,
  LEGACY L-68 / L-69, DECISIONS, ARCHITECTURE, src/README.

**Measured:** local gate on this branch 905/905 (36 suites), corpus 102/102, lint 0. `test:copies` 39:
P13 2,500 pairs found in 12.5 s, panel 85 ms, hide all 0.36 s; P14 24 MP; P15 the group album.

**Not verified:** the browser's "Allow on every visit" question and a real drop / folder picker
(needs a real Chrome); a real iPhone / Safari.

**Next:** CI and merge this PR; then v2.1.0 (bump package.json + ⓘ, a RELEASE_NOTES section, Actions →
release → Run workflow).

---

## 2026-11-27 · Final review, repository scan, performance, group chats, CI in parallel — PR #10

**Who / where:** Claude Code (cloud session), branch `claude/nifty-volta-wd4t9e`,
[PR #10](https://github.com/zZzZzZ-0101/Whatsapp-Viewer/pull/10). PR #9 (option E 2–3, README) is
merged. Lai: "continue the work", "search the areas to improve and scan the whole repository",
"proceed with all candidates", "improve the overall performance".

**Done:**
- **Release workflow** (`release.yml`): a `vX.Y.Z` tag on main publishes the GitHub Release with
  `whatsapp_viewer.html`, its SHA-256 and the EN + ZH notes. It refuses a tag off main, or a version
  differing from package.json or the ⓘ window.
- **ROADMAP final review (L-65):** an independent reviewer read src/ from the first commit; each real
  finding was reproduced in the new `test:review`, then fixed. Refused saves were taken for done;
  search context could be a call; ✕ on the open chat came back; a folder without a chat lost the open
  chat; a restore deleted newer bookmarks; the river had 120 Tab stops; a jump during the first draw
  broke the window (the first draw is now a DOM op).
- **Repository scan (L-66):** a Content-Security-Policy (the browser enforces "offline"; a static check
  pins it); accessible names (axe 4.14); coverage list; actions v5; dev deps; README's browser claim.
- **CI in four parallel shards** + static + a `verify` summary; `tests/ci-suites.mjs` fails if a suite
  of `npm test` is in no shard.
- **Performance (L-67):** `yieldToUI()` instead of `setTimeout(0)`: Our words ~1.36 s → 0.38–0.55 s;
  tokenizer and `initialOf` trimmed. Measured and left alone: page open, far-jump layout, the blurs
  (L-08 closed: no difference).
- **Group chats (L-17) done:** five of six October problems were already fixed; "me" now has one
  wording everywhere. `test:review` V13.
- MARKET's "PDF date range" gap was already there — corrected.

**Measured:** local gate 868/868 before the scan; CI green on each later head; bench lines labelled
"before yieldToUI" / "yieldToUI" / "+ memTokens" in `tests/bench-history.jsonl`.

**Open / for Lai:**
- A real iPhone / Safari / Firefox — only Chromium is tested.
- The two "UNVERIFIED" corpus sets need real (anonymised) lines.
- GitHub Pages: on or off (`pages.yml`).

**Next:** merge PR #10, tag v2.0.0 (the Release publishes itself), then a fresh coverage run.

---

## 2026-11-25 (later) · Option E complete: time river, This day, immersive, ⌘K; README rewritten

**Who / where:** Claude Code (cloud session), branch `claude/nifty-volta-wd4t9e`. PR #7 (step 1) and
PR #8 (the Pages deploy check) are merged. This work goes through a new PR. Lai said: "do step 2, finish
the whole phase, tidy the repository, especially the front page; humorous; no 'for lost ones'".

**Done:**
- **L-64 · option E steps 2–3.**
  - **Time river** (`33-river-day.js`): month bars behind the timeline slider, in its time space. ★ marks
    bookmarks; a click opens the month or the message.
  - **This day:** the chat's name opens it (a side panel ≥ 1000 px, full screen on a phone).
  - **Immersive** (`34-immersive-cmdk.js`): F, ⚙ or ⌘K.
  - **Ctrl/⌘K:** one box for dates, words, chats and commands.
  - The header keeps four buttons. A ⤢ button was tried and removed (Lai's 2026-10-16 rule).
- **Bugs found on the way, each with a test:**
  - The position caches went stale after a photo grew or the width changed: the pill, the thumb and This
    day read a row 338 away. They are now refilled when the content height or the chat's width changes.
    Test: `test:river` R4.
  - On phones, the menu button wrapped onto a second line. Test: `test:phone` H3.
  - In immersive mode, bottom notes covered the dock.
  - With This day open, the chat's name in the header was dark green on the green bar (contrast 1.0).
    It is now underlined in the header's own colour. Test: `test:river` D1, ≥ 4.5 in every theme.
  - The chat list kept the name it drew at opening: after "Which one are you?" or a rename, the row
    named the reader until a reload (since step 1). A save of the open chat now redraws the list.
    The row also counts what people said, as the header does (it said 360 where the header said 357).
    Test: `test:library` L11.
  - Both were found by looking at the new README screenshots, not by a suite.
- **Repository:**
  - README rewritten: a light tone, screenshots of the new UI from made-up chats (`tools/screenshots.mjs`
    rewritten), a 中文简介, and a short developer section.
  - The old README images and `docs/design/group-chat-review/` were removed.
  - CLAUDE.md "What this is" and both manuals no longer position the viewer as "for lost ones" (Lai).
- New suite: `test:river` (27 checks), in CI. Updated: walk W5, truth T10, spacing P7 / P2, phone H3, library L11.

**Measured (local Chromium):** all 34 suites 850/850 checks, corpus 102/102 (strict), lint 0, static check OK. Bench 123k: load 1720 / 1697 ms, heap 47.9 MB, 800 rows (main measured alongside: 1689 / 1481 ms, 45.7 MB — the river's month model is the +2 MB; load within noise).

**Not verified / open for Lai:**
- Real iPhone / Safari: This day as a sheet, the dock with the home indicator, Ctrl+K on an iPad
  keyboard.
- The export wordings in EDGE_CASES §4.2b.
- Tagging v2.0.0 and the GitHub Release, when Lai says so.
- GitHub Pages stays off until Lai turns it on (see the top of `.github/workflows/pages.yml`).

**Next:**
1. Lai looks at the new README and the app.
2. Tag v2.0.0 and publish the GitHub Release from `docs/RELEASE_NOTES.md` (steps 2–3 are in it).
3. The ROADMAP final review.

---

## 2026-11-25 · Option E step 1 (WhatsApp's structure, chat text kept), rare characters, v2.0.0 prepared — PR #7

**Who / where:** Claude Code (cloud session), branch `claude/nifty-volta-wd4t9e`. It continues
after PR #6 was merged. All work from 2026-11-23 to 11-25 is in
[PR #7](https://github.com/zZzZzZ-0101/Whatsapp-Viewer/pull/7). Lai said: "decide yourself, do
everything as you recommend, don't ask me". Lai's real export was used only on Lai's side; nothing
from it is in the repo.

**Done and pushed:**
- **L-59 · repository scan.**
  - Focus is a stack of traps: a dialog over a panel gives Tab back to the panel.
  - The coverage report covers every suite and keeps the numbers across reloads.
  - Esc in a bookmark note closes only the note.
  - `test:features` runs what no suite ran before.
- **L-26 · another export of the same chat** (`29-earlier-export.js`, `test:newer`).
  - The viewer finds what was saved for the chat by a sample of message fingerprints: at least 3,
    and at least ¼ of the sample, must match.
  - It asks first. "Use it" links the two records (`linkedTo`); "Not the same chat" is remembered
    (`notSameAs`).
- **L-60 · five imagined readers walked the site** (`test:walk`).
  - Phone Back closes the top layer: history is push-only and reuses spare steps; a second Back on
    an empty chat leaves (DECISIONS 2026-11-23).
  - Phone search covers the screen; removing a bookmark can be undone; the theme follows the device
    until one is picked.
  - The header name is a real button; Contact info and Jump to a date are in the ⚙ menu.
  - PDFs of more than 2,000 messages are saved in parts; the "where am I" strip names media as
    WhatsApp does.
  - Chinese text uses full-width punctuation, enforced by a static check.
- **L-61 · every device and the long term.**
  - Contact / Group info always fits on screen, with Save in view.
  - `test:spacing` checks every screen on computer and phone: no overlap, no gap under 4 px.
  - Full-width wallpaper; a sidebar at ≥ 1200 px (`30-chat-side.js`); a two-column start page;
    short screens kept compact.
  - WhatsApp fidelity (`test:fidelity`): @mentions (iPhone isolates, Android digits, plain names),
    `code`, lists, quotes, "~ Name", round video notes, Read more.
  - Archive copy (`31-archive.js`, `test:archive`, read back by Python), `docs/FORMAT.md`, and a
    `<noscript>` notice.
  - Wrong files are explained in plain words.
  - Parser 26 % faster: 300k messages in 1,937 → 1,431 ms, identical output. A Web Worker parser was
    deferred (DECISIONS 2026-11-24).
- **L-62 · ROADMAP Phase 6 step 3.**
  - A character no font on the device can draw is shown as a dashed chip with its code (`U+20BB7`),
    not a silent box.
  - The character stays in the text, so copying keeps it; a tap explains it.
  - Detection draws it on a canvas and compares with the device's .notdef box, once per character.
  - No CJK font pack: 20–60 MB (DECISIONS 2026-11-25).
  - Test: `test:torture` K10.
- **ROADMAP Phase 7.**
  - Step 1 was already met by existing features.
  - Step 2: MARKET.md re-checked, with a new "where we are behind" table and a recommendation for
    each gap.
  - Step 3: version 2.0.0 (info modal, package.json) and `docs/RELEASE_NOTES.md` (EN + ZH).
- **Search box** (Lai: "text too close to the edge, corners too sharp"). A `#toolbar input` rule
  painted a square white box with 0 px padding inside the rounded field. Now it is one round field
  with an icon, and the text sits 43 px in. Covered by `test:spacing` P12.
- **L-63 · the UI redesign** (Lai: "not small changes — redo the whole UI").
  - Five proposals were drawn as an Artifact page: A WhatsApp on a computer, B memory book, C one
    window four pages, D immersive, E = A + B + D. Lai chose **E**, in three steps, and to **keep chat
    text on the device**.
  - **Step 1 (done):**
    - One header with search inside; the chrome went from about 190 px to 61 px.
    - The timeline is at the bottom, with the date box; "where am I" is a floating pill.
    - At ≥ 1000 px, a rail and the chat list sit on the left, on the start page too.
    - On a phone, the start page leads with the list, and ‹ and Back return to it.
    - The chat's text is kept in its own database (`32-saved-texts.js`), so the list opens a chat
      with one click. ✕ forgets it, Settings can switch it off, and it is never in a backup.
    - The 2026-11-24 sidebar is retired.
    - Tests: new `test:library` (16); `test:spacing` P7–P10 rewritten; `test:walk` W1 checks Back to
      the list.
  - **Found on the way:**
    - The file pickers lived inside the start page, so nothing could ask for an export once a chat
      was open. Moved out.
    - Kept in the page, the folder picker held thousands of files, and Chromium handled the
      timeline's mouse moves about 240 ms late (`test:glitch` G1). Found by bisecting; each picker
      now lets go of its files.
    - Pre-existing, found by CI: the render window claimed its whole range before the rows were
      built during the first draw (561 rows). Fixed; `test:scrub` now checks every frame.
    - `_pvSize` read `File.size` on every call (2 s of a 20 s drag). It is now cached per chat.
    - CI fonts: gallery tiles 3 px apart (a sticky :hover on touch) and two Memories links touching.
    - a11y: an empty `#cl-list` had role=list.
- **CI:** `ubuntu-latest` became 26.04, where Playwright 1.56.1 cannot install Chromium. The runner
  is pinned to `ubuntu-24.04`; upgrade both together.

**Measured (local Chromium, this VM):**
- Full gate on the 2026-11-24 build, all green:
  - check · lint
  - smoke 43 · zip 57 · parser 35 · chars 7 · corrections 49 · combine 44 · memories 60 · media 21
  - app 11 · phone 34 · a11y 3 · props 9 · scrub 41 · glitch 47 · steady 5+5 · copies 17
  - torture 13 · personas 13 · appearance 21 · truth 23 · ai 15 · story 15 · cache 11 · audit 28
  - emoji 11 · newer 23 · features 22 · walk 34 · spacing 33 · fidelity 38 · archive 9 · corpus 102
- After step 1 and its fixes, every suite was green again:
  - check · lint
  - smoke 43 · zip 57 · parser 35 · chars 7 · corrections 49 · combine 44 · memories 60 · media 21
  - app 11 · phone 34 · a11y 3 · props 9 · scrub 42 · glitch 47 · steady 5+5 · copies 17
  - torture 18 · personas 13 · appearance 21 · truth 23 · ai 15 · story 15 · cache 11 · audit 28
  - emoji 11 · newer 23 · features 22 · walk 35 · spacing 37 · fidelity 38 · archive 9 · library 16
  - corpus 102
- Bench 123k (vs 2026-11-24): load 1623 → 1457 ms, heap 45.7 MB, 800 rows, search 1.3 ms. All
  targets met.

**Not verified / open for Lai:**
- Real iPhone / Safari: Back swipe, "Pick ZIP" first, Apple emoji instead of Noto, PDF print, and
  whether Safari's Last Resort font keeps the glyph chip off.
- Export wordings with no reliable sample (EDGE_CASES §4.2b): video note omitted, silenced call from
  an unknown number, group events, permanent pins. Lai can send these lines from a real export,
  names removed.
- The CJK two-character index on a real Chinese chat.

**Next (in order):**
1. Lai looks at step 1 (screenshots were sent). Then **option E step 2**:
   - the bottom timeline becomes the "time river", with months by how much was said and the ★ and
     photo marks;
   - "This day" opens on the right from the chat's name (photos of that day, On this day, bookmarks;
     Contact info under it).
   Then **step 3**: an immersive mode (F / ⤢) and a ⌘K command box. The design is in DECISIONS
   2026-11-25 and in the proposals Artifact.
2. CI green on PR #7, then Lai merges it.
3. After the merge: tag `v2.0.0` on main and draft a GitHub Release with `whatsapp_viewer.html` and
   `docs/RELEASE_NOTES.md`.
4. The ROADMAP "final review" prompt, in a new Plan-mode session.
5. Candidates from MARKET.md: a "from … to …" range in Save as PDF. Voice-to-text and more interface
   languages stay out unless a reader asks; reasons in MARKET.md.

---

## 2026-10-17 · Outside audit taken in, Save as PDF, "what the viewer decided", Noto emoji built in

**Who / where:** Claude Code (cloud session), branch `claude/nifty-volta-wd4t9e` (restarted from `main`
after PR #5 was merged; PR #6 opened for this work).

**Done and pushed:**
- **L-55 outside audit.** Lai had another AI (Gemini) review the code. Every claim was checked; five bugs
  held up and were reproduced first in the new **`test:audit`**, then fixed.
  - BUG-01 (the big one): album/hidden-copy rows broke `messageTopCache`'s order, so "where am I" was off
    by up to 362 messages.
  - Also fixed: bookmark video tap, bookmark import, kept-aside bookmarks leaking to the next chat,
    replies after a sender correction, Tab in panels, 14 `alert()` boxes → quiet notice.
  - Two-character Chinese/Japanese/Korean search is indexed: 48–80 ms → 6–10 ms at 123k, identical
    results.
  - Not taken, with reasons: LEGACY L-55 and DECISIONS 2026-10-17.
- **L-56 Save chat as PDF** (the audit's own addition): ⚙ menu only; albums as one card; local dates;
  long messages over several pages; light paper prints light.
- **L-57 "What the viewer worked out by itself"** (Lai: make every operation transparent) at the top of My
  corrections: notices, replies, reactions, albums, copies, names read as notices (with "Show the line"),
  search index.
- **L-58 Emoji: Noto Color Emoji built in** (Lai chose it after seeing four styles side by side).
  - COLRv1 data: URL with `tech(color-COLRv1)` and an emoji-only range; Safari keeps Apple's emoji.
  - The file is now 3.6 MB. Other styles are only links in the manuals.
  - `tools/noto-emoji.mjs` rebuilds the font; licence in `docs/licences/`.
- An independent review (reviewer agent) found no must-fix problems. Its should-fix and nit points are
  fixed: PDF pagination, light-paper print, chat switch, "edited", CJK width, print timer, reply names,
  ↗ → icon.

**Measured (local Chromium, last build):**
- New suites: audit 25 · emoji 11.
- Every other suite green on this branch: smoke 43 · zip 57 · parser 35 · chars 7 · corrections 49 ·
  combine 44 · memories 60 · media 21 · app 11 · phone 34 · a11y 3 · scrub 41 · glitch 47 · steady 5+5 ·
  copies 17 · torture 13 · personas 13 · appearance 21 · truth 23 · ai 15 · story 15 · cache 11 · props 9 ·
  corpus 102; check and lint clean.
- Bench 123k (vs 2026-10-15): load 1785 → 1998 ms, heap 59.9 → 64.1 MB, 800 rows, search 1.4 ms. All
  targets met; the extra comes from the 2.5 MB font in the file.
- Chinese 123k synthetic: index postings +29 %, heap +1.5 MB.

**Not verified / open for Lai:**
- Safari / iPhone: Noto should be skipped there (Apple's emoji shown) — not tested on a real device; the
  PDF print path on phones likewise.
- The two-character index on a real Chinese chat (more distinct pairs than the synthetic one).
- Small focus gaps the review noted (one shared focus trap: after a sheet opens and closes over Memories
  or Bookmarks, the panel has no trap until reopened) — left as they were.

**Next (in order):**
1. Lai merges PR #6.
2. Lai looks at the real export: the PDF, the new My corrections section, Noto emoji.
3. ROADMAP Phase 6 step 3 (missing-glyph hint for rare CJK), then Phase 7 release.

---

## 2026-10-16 · Photos twice made transparent, cached previews, one ⚙ in the header — PR #5 green

**Who / where:** Claude Code (cloud session), branch `claude/nifty-volta-wd4t9e`,
PR #5 (https://github.com/zZzZzZ-0101/Whatsapp-Viewer/pull/5). PRs #3 and #4 were merged by Lai.

**Done and pushed (feedback from Lai using a real export; nothing of it is in the repo):**
- **L-50 photos twice, every step readable:** progress line while searching, sure vs look-alike counts,
  each hidden copy records the kept photo and why (`keep`, `why` in the correction), "See them" lists, Show
  again per copy, "Copy numbers for a report" (numbers only). Decoding 4 at a time: 600 synthetic photos
  9.9 s → 6.0 s (4-core VM).
- **L-51** gallery ✕ and title were white on white; gallery header colours now come only from the shared
  hero rule in `05-chat-chrome.css` (`12-gallery.css` is layout only).
- **L-52** switching language left the header line, timeline ends and date strip in the old language.
- **L-53 cached previews** (Lai chose "small previews, auto-forgotten"): `27-preview-cache.js`, its own
  IndexedDB `wa-viewer-previews-v1`; grids use ≤ 320 px previews, chat and full screen stay full size;
  photo shapes and copy fingerprints are reused; never in a backup; forgotten after 30 days unopened;
  Settings → Your data shows size + "Forget cached previews". `test:cache`.
- **L-54 one ⚙ menu** (Lai: keep the header simple): Settings, Which side is me, Switch chat, How this viewer
  works, Refresh, Load a different chat. Tests open those through `fromMenu()` in `harness.mjs`.

**Measured (local Chromium, head 077890c):**
- truth 23 · phone 34 · a11y 3 · personas 13 · smoke 43 · appearance 21 · torture 13 · zip 57 · app 11;
- memories 60 · corrections 49 · combine 44 · copies 17 · cache 11 · story 15 · ai 15 · media 21 · chars 7;
- scrub 41 · steady 5+5 · glitch 47 · parser 35 · props 9 · corpus 102; check and lint clean.
- Bench 123k: load 1785 ms, heap 60 MB, 800 rows (all targets met; line "2026-10-15 cached previews").
- CI `verify` green on 077890c; PR mergeable.

**Not verified / open for Lai:**
- Copies scan speed and the preview cache on real multi-MB phone photos (only synthetic photos measured).
- Safari, Firefox and real phones: still untested.
- Lai asked to "make every operation transparent": other silent automatic steps (beyond photo copies) have
  not been audited yet — needs a plan first.

**Next (in order):**
1. Lai merges PR #5.
2. Plan (for approval) an audit of the remaining silent automatic operations.
3. Phase 6 step 2: emoji packs with the pig side-by-side comparison (ROADMAP), then Phase 7 release.

---

## 2026-10-15 · The manual, Copy for AI, a Story that changes each day — PAUSED (Lai: stop at 50 % of the session)

**Who / where:** Claude Code (cloud session), branch `claude/nifty-volta-wd4t9e`,
PR #3 (https://github.com/zZzZzZ-0101/Whatsapp-Viewer/pull/3).

**Done and pushed:**
- **L-44 user types:** `test:personas` (5 people, real input) and `test:torture`, both green and in CI;
  `navigator.storage.persist()`; reduced motion respected.
- **L-45 appearance:** Theme · Skin · Accent as three separate choices; the old themes migrate token-for-token
  (`test:appearance`).
- **L-43 screen = code:** 13 places where the screen, the ⓘ panel and the code disagreed were fixed (About in
  the ⋮ menu, the B key, Chinese dates, Remove photo, wallpaper size, truthful wording…). `test:truth`.
- **User manual** `docs/MANUAL.md` + `docs/使用手册.md`, pointed to from the ⓘ panel.
- **L-46** a backup import could be undone by a concurrent save → `dbUpdate` (one transaction).
- **Copy for AI** (AI_BRIDGE Step 0, no network) + **L-47** first names leaked in "Copy line for a report".
  `test:ai`.
- **L-49 Story** (Lai: "go Story"): a different real moment per month each day, unseen first, 📌, ✕, and a
  switch for the fixed wall. `test:story`.

**Measured (this session, local Chromium):**
- truth 15 · ai 15 · story 15;
- smoke 40 · corrections 49 · memories 60 · personas 13 · torture 13 · appearance 21;
- phone 34 · a11y 3 · chars 7 · copies 10 · combine 43 · zip 57 · app 11;
- check, lint clean.
- CI green on d7ec0b3; the runs for 479660e and 1107ee0 had not reported when the session paused.
- The last batch on the Story build (a11y, personas, chars, smoke, corrections, appearance, props) was still
  running at the pause — see `tests/out/gates7.log` if the container survives, otherwise re-run them.
- No bench run (no rendering-path change; the Story pick is O(months + pools) per render).

**Not verified / open for Lai:**
- **L-48 (fixed after the first pause; Lai allowed 20 % more):** importing a backup while that chat is open
  now re-opens it from its own files and returns to the message being read (smoke R-L48, combine M13).
- The Story's changing wall was tested on synthetic chats; please look at it with the real export — does the
  daily change feel right, are the lens labels ("From its busiest days", "On …", "A first: …") clear?
- Three commits (5d51060, 94527ee, d7ec0b3) have their whole message on the subject line (a quoting slip);
  rewriting pushed history is not allowed, so they stay. Content is correct.
- Safari / Firefox / real phones: still untested (as before).

**Next (in order):**
1. Check PR #3 CI on the newest head; re-run the gates listed above if `gates7.log` is incomplete.
2. Open a new PR for the commits after the PR #3 merge (Copy for AI, Story, L-48) — Lai to confirm.
3. Phase 6 step 2: emoji packs, with the pig side-by-side comparison (ROADMAP).
4. Keep `docs/MANUAL.md` / `docs/使用手册.md` and `test:truth` in step with every visible change.

---

## 2026-10-14 (late) · Steady scrolling, photos twice, docs for the next model — STOPPED EARLY (Lai: tokens)

**Done and pushed (PR #3, https://github.com/zZzZzZ-0101/Whatsapp-Viewer/pull/3):**
- **L-41 steady scrolling:** decode before swap, `keepReaderPlace`, `test:steady`.
- **L-42 photos the export contains twice:**
  - finding: union–find groups; tiers identical / sure / maybe;
  - the **sharper copy stays** (larger file; Lai's choice);
  - asks once with a floating note; "Hide this copy" in the menu; undoable correction;
  - fixed the independent review's 13 findings;
  - fixed a scan-overwrites-backup race (smoke R-L11);
  - `test:copies` 10/10.
- **图像已忽略** is now parsed as omitted media.
- Scrubber S8 measures read-back per frame.
- New docs: `docs/FOR_THE_NEXT_MODEL.md`, `docs/AI_BRIDGE.md` (Lai approved design + Step 0 only).

**Gates on the PR head before the last change:** every suite green.

**After the last change (keep the sharper copy + the race fix):** only these ran:
- smoke 39 · copies 10 · media 21 · corrections 49 · memories 60;
- check and lint clean.

**Next, in Lai's approved order:**
1. Watch PR #3's CI.
2. **User-type tests:** `tests/e2e/personas.mjs` and `tests/e2e/torture.mjs` are written but **never run**. Run them, reproduce each finding, fix, add to `npm test` and CI. Known findings to fix:
   - no `navigator.storage.persist()`, so a browser may evict bookmarks and notes;
   - the opening slide-in (`21-dom-queue-and-rows.js`, "staggered entrance") ignores `prefers-reduced-motion`.
3. **Theme / Skin / Accent as three separate controls.** Lai approved this.
   - The plan is in this session's chat: settings v6 with `theme`, `skin` and `accent`.
   - Migrate the old combined themes:
     - bamboo → light + panda + bamboo
     - ink → light + panda + ink
     - nightbamboo → dark + panda + bamboo
     - sakura → light + pig + sakura
     - peach → light + pig + peach
     - strawberrynight → dark + pig + sakura
   - Regression check: the old themes' computed colour tokens must equal the migrated ones. Capture them from commit 90e255f.
4. **User manual** in English and Chinese (`docs/MANUAL.md`, `docs/使用手册.md`): boundaries, how it works, every function. Link it from the ⓘ panel.
5. **AI Step 0:** "Copy for AI" (anonymised excerpt, no network). Spec in `docs/AI_BRIDGE.md`.
6. **Phase 6 step 2:** emoji packs, with a side-by-side comparison of Lai's pig.

## 2026-10-14 · The timeline rebuilt (one scrub session), 500k stress, review fixes

**Who/why:** Lai: "the scrubber is still working very badly and glitches every
time I drag with high frequency, or jump from another page, or the search
panel is open … needs a very big clean up and stress test; 123k is too low".

**Found** (L-38): the suites drove the slider with synthetic events in the
wrong order and only checked the end state, so they passed while it felt
broken. A new recorder, `tests/e2e/scrub-glitch.mjs`, drives the REAL mouse
and samples every frame: thumb vs pointer, the message in the middle vs the
thumb, blank frames, frame times, renders per drag, thumb after release.
Old file: chat matched the thumb in 36–45 % of frames, frames up to 383 ms,
6–7 renders per drag. Five causes in the code (listed in L-38).

**Done**
- One scrub session per drag (`requestScrubRender` / `beginScrub` /
  `finishScrub` in `src/scripts/20-toolbar-search-timeline.js`): newest
  position wins, 80-row preview window (`PREVIEW_WINDOW`), session ends when
  the release's render lands, `_thumbHold` keeps the thumb where it was let go
  until the user scrolls to other messages; targets go to the top.
- `enqueueDomOp(…, { background: true })` for lazy loads: never cancels a
  jump. `test:scrub` S9 proves it.
- The harness's `dragSlider` now fires pointerup before change, like a browser.
- `test:glitch` (in `npm test` and CI) and the stress test now default to
  **500k** messages for stress. Results: glitch 47/47 at 123k and at 500k
  (old file 37/47); stress 10/10 on 500k (longest stall 1.18 s on a
  correction, heap 165 → 214 MB).
- Phase 5 review: "Share → app" removed (could upload the chat if the worker
  was gone — L-39); landing icon typo; ⋮ "which side is me" off screen;
  "Our words" substring clash; colour lookup per row (L-40).

**Gates (cloud VM, `npm test` exit 0):** check OK · lint 0 · smoke 39 · zip
57 · parser 35 · chars 7 · corrections 49 · combine 43 · memories 60 · media
21 · app 11 · phone 34 · a11y 3 · props 9 · scrub 41/41 (S8 read-back 2,118)
· glitch 47/47 · corpus 101/101.

**Not verified / open for Lai**
- Please drag the timeline on your real chat, fast, with the search panel
  open and after coming back from Memories — the recorder says it is fixed;
  your hands are the real test.
- "Share → app" is gone on purpose; if you want it back knowing the risk
  (L-39), say so.
- 500k: loading takes ~13 s and a correction re-renders for ~1 s (scales
  with the chat); L-37 (flick read-back) unchanged.

---

## 2026-10-14 · The source is split into src/ (the built file stays)

**Who/why:** Lai: "in the GitHub don't put everything in a single HTML file —
organize the files and break into sections"; asked where the ready file
should live, Lai chose to keep it in the repo.

**Done:** `src/index.html` (table of contents with `<!-- @include -->`
lines), `src/styles/` (13 files, cascade order), `src/markup/` (9),
`src/scripts/` (25, one shared scope, load order); `src/README.md` maps every
file. `tools/build.mjs` (`npm run build`) concatenates them — no bundler, no
transforms; the first build was **byte-identical** to the committed
Phase 5 file (cmp), so no behaviour can have changed and the suites' results
above still apply. `npm run check` (and so CI) refuses a built file that
differs from `src/`; `npm run lint` reports `src/file:line`;
`lexicon:embed` writes into `src/scripts/` and rebuilds; the post-edit hook
rebuilds after a `src/` edit and refuses hand edits to the built file;
`node tools/build.mjs --where N` maps a built line to its source.
`.gitattributes` collapses the built file's diffs on GitHub. CLAUDE.md
rule 2, ARCHITECTURE, README, DECISIONS and 开始这里.md updated.

**Next:** the independent Phase 5 review's findings (running), then Phase 6.

---

## 2026-10-14 · Phase 5: panda & pig, own icons, phones, the phone app, open-source checks

**Who/where:** Claude in a Claude Code cloud session; Lai asleep for most of
it ("continue with the way you like"). Branch `claude/nifty-volta-wd4t9e`,
PR #1. Phase 4's review findings were fixed first (MR1–MR8 in
`test:memories`).

**Why:** Lai asked for the panda & pig look from `docs/design/` across the
whole interface, the yellow face on the landing page replaced, custom icons
instead of emoji, phones (L-24), open-source tools, and the heaviest
scrubber stress test.

**Done**
- **Panda & pig themes** (six variants, line-doodle wallpapers, default
  Bamboo; the mascot replaces the yellow face), **Clean**, and an **icon
  sprite** of our own line icons; the remaining emoji in the gallery, file
  cards, deleted marks, camera badges, close buttons, poll/contact labels and
  help texts are now icons too. Plain-text previews (position strip, search
  snippets) still use emoji — noted.
- **Readable colours (L-32/L-33):** axe-core found 307 problems (white on
  WhatsApp green is 2:1). `applyReadableColors()` deepens a header/accent
  only as far as 4.5:1 needs (bisection, O(1)), reading theme tokens from the
  stylesheet so a theme switch costs no extra restyle (it first cost +200–
  400 ms on 123k — measured and fixed; `test:props` Q7 proves the tokens equal
  the browser's computed ones in 10 themes × 3 accents). Faint text and times
  re-tuned per theme; "edited" was invisible on light "me" bubbles.
- **Phones (L-24 fixed):** the name had 0 px; now three 40 px buttons + ⋮,
  counts hidden, full-width timeline. `test:phone` 30/30 (was 16/24).
- **Phone app** (`app/`, option B): offline after first visit; Android
  Share → app; the Share test now submits a real form (a `fetch()` hid the
  redirect). Found on the way: sender colours crashed with no participants
  yet (L-34).
- **Open-source checks** (dev only, nothing ships): ESLint (`npm run lint`),
  axe-core (`test:a11y`, every theme), fast-check (`test:props`). CI runs
  them (`npm ci` first, 60 min).
- **"Same photo shown twice"** (Lai, today): `test:media` (21 checks: iPhone,
  Android, both combined, a 6,000-line chat; scrolling, jumps, timeline,
  gallery) finds no duplication in the viewer → L-36 says how Lai can tell
  whether his export lists the picture twice (the file name at the bottom of
  the full-screen viewer).
- Search results said "Deleted message" in English only (L-35).

**Gates (cloud VM):** check OK · lint 0 · props 9/9 · smoke 39/39 · zip
57/57 · parser 35/35 · chars 7/7 · corrections 49/49 · combine 43/43 ·
memories 60/60 · media 21/21 · app 11/11 · phone 30/30 · a11y 3/3 (0
critical/serious) · scrub 38/38 on the last two runs, **37/38 on two
earlier ones (S8, L-37)** · corpus `--strict` 101/101 · **stress 10/10**
(500 real ops on 123k: no freeze, longest stall 1,014 ms on a theme switch,
heap 54.8 → 62.8 MB).

**Measured:** bench "phase-5" load 3,059 ms (over the 3,000 target), but the
machine was slow today: alternating A/B runs gave this file 2,308 / 2,480 /
2,778 ms and the Phase 4 file 2,438 / 2,345 / 2,553 ms — no load regression.
Heap 51 MB, 800 rows in memory.

**Not verified / open for Lai**
- **L-37:** a fast flick reads ~12 % fewer messages than Phase 4 on the same
  machine; cause not found after ruling out eight suspects (details in
  LEGACY_ISSUES). The S8 bar was not lowered.
- **L-36:** please check a doubled photo's file names (see LEGACY_ISSUES).
- The phone app on a real iPhone/Android, and the GitHub Pages deploy (runs
  on `main` only).

**Next:** split the single file into `src/` (done — entry above), then the
review's findings, then Phase 6.

---

## 2026-10-12 · Phase 4: Memories, the Clean theme, the default group icon

**Who/where:** Claude in a Claude Code cloud session, with Lai. Branch
`claude/nifty-volta-wd4t9e`; PR #1 (Phases 1–3.5) is open on GitHub and this
work is pushed on top of it. Lai approved the plan with "continue: all
according to your recommendations" — (a) Numbers inside Memories, (b) the
keepsake made from bookmarks, (c) the mood card removed.

**Why:** after offline and safety, the most important thing this file does is
let people look back — gently. Lai lost his history; others open it for a
person who is gone.

**Done**
- **Memories** replaces "Chat analytics" (same 📊 button, same overlay
  `#analytics`): a page list (`#mem-nav`; a row of tabs on a phone) and one
  page at a time.
  - *Today*: On this day (same date in each earlier year; the nearest day
    within ±3 if that date is empty, and it says so), Firsts, Milestones
    (1,000th message…, one/two/three years of the chat), the top important
    days, and Rewind (moved here).
  - *Story*: years → month cards (activity sparkline, the month's own word,
    one moment from its busiest day, photo, 🌟 important day).
  - *Our words*: phrases that keep coming back; each year's and each
    person's words (EN + ZH via `Intl.Segmenter`, no dictionary).
  - *Days*: a calendar row per year; click a day → the chat at the top of
    that day; "Back to Memories" returns to the same page and scroll.
  - *Collections*: photo wall by month, voice messages (play in place),
    places, links by site. *People* (groups only). *Numbers* = the old
    analytics without the mood card and the calendar. *Keepsake*: built from
    bookmarks + notes, a title and first-page words (`chatMeta.keepsake`),
    "in the book" per bookmark (`book: false`), print → Save as PDF.
  - Gentle defaults: nothing opens by itself; no "last message" or "longest
    silence"; ✕ hides a memory (`rewind` flag, now "hidden from Memories")
    or a date (new correction `days`, listed and undoable in My
    corrections; a hidden date is skipped in On this day, not replaced);
    ✕ on a phrase = a hidden word; hidden periods leave every page; ♡ keeps a
    memory (adds a bookmark).
- Algorithms (comments next to the code): `memModel` O(n) + O(D), cached by
  `dataGen()` so every correction rebuilds it; Kleinberg burst automaton
  (3 states, rates ×3, γ·ln D per level up, base rate = the 61 days around
  each day so busy and quiet years each have their own "usual"), Viterbi
  O(D); `memWords` in 2,000-message slices: tokenise once, Apriori-pruned
  2/3-word phrases (every word ≥ 3 times), Dunning G² (collocation for "keeps
  coming back", part-vs-rest for a year/person), a phrase that almost only
  occurs inside a longer one is absorbed by it.
- **Mood card removed** (honest finding from the plan: its word list scored
  "I miss you" and "dead" as negative). Calendar moved to Days.
- **Clean theme** (Lai, from the mock-up): white header and panels on a cool
  light grey; built on Light (body has both classes); default accent
  WhatsApp's teal unless the user picks one.
- **Default group icon** (Lai: the 2×2 initials collage "looks shabby"; then a
  WhatsApp screenshot as the reference): two people, the second behind the
  first with an even gap — plain SVG paths (no masks), grey on a pale circle
  (dark theme: light on grey). Header, recent chats and Group info. Also
  found: `#topbar #avatar` outranked every avatar background rule.
- Days calendar weekday letters were English-only → `Intl` (周一/周三/周五).
- Tests: `tests/e2e/memories.mjs` (50 checks, T1–T19: planted On-this-day
  dates with a fixed clock, firsts, milestones, a 150-message day and a
  two-day burst, phrases EN/ZH, story, calendar jump + invariant + back pill,
  hidden period, ✕ day/memory/phrase, keepsake persistence and print,
  backup validation, Chinese UI, group People + default icon, combined
  exports, Numbers without the mood card, zero requests). Existing suites
  now open the right Memories page; characters C2 scans Story/Words/People/
  Collections for broken characters too. CI runs `test:memories`.

**Gates (cloud VM, `npm test`):** check OK · smoke 39/39 · zip 57/57 ·
parser 35/35 · chars 7/7 · corrections 49/49 · combine 43/43 ·
**memories 50/50** · scrub 38/38 · corpus `--strict` 101/101.

**Measured (123k bench, "phase-4"):** load 1,909 ms in that run; an A/B on
the same VM right after (pre-Phase-4 file vs this one) gave 1,690 vs 1,640 ms
— noise, Memories does nothing at load. Memories → Today 322 ms, Numbers
542 ms, Days 118 ms, **Our words 1,487 ms** (sliced, with progress),
Story 112 ms; heap after all of them 65 MB (target < 100).

**Not verified / open for Lai**
- Your 12万-message chat and the combined chat on your own devices; a real
  keepsake PDF in Safari/Chrome print dialogs (tested: the print layout in
  Chromium's print emulation).
- "Our words" quality on real Chinese: the browser's segmenter is good but
  not perfect for slang; ✕ hides anything odd.
- L-24 and the wider UI system (icons, header layout) stay in Phase 5.

**Next:** fix the independent review's findings for Phase 4, then Lai's
request for open-source tools (proposal in the session), then Phase 5.

---

## 2026-10-11 · Phase 3.5: one chat from several exports, "Which one are you?", real-export fixes

**Who/where:** Claude in a Claude Code cloud session, with Lai. Branch
`claude/nifty-volta-wd4t9e` (no PR). Lai approved with "continue".

**Why:** Lai lost his history in April. The two years live in a friend's
export (other person's phone, often iPhone); his own export starts on 18 May
2026 (the Chinese encryption notice is its first line). The reader is often
NOT the person who exported.

**Done**
- `parseAndRender` → `parseChatText` (one export → messages) +
  `renderParsedChat` (show them). Behaviour-identical for one export.
- Combine exports: each export parsed + fingerprinted alone; clock offset by
  anchor voting (texts unique in both, 15-minute steps); names paired by
  anchor votes ("Lai Li" ↔ "Li Lai"); ±2-minute minute buckets; the richer
  side wins (real photo over "media omitted", words over a deleted/waiting
  placeholder); reactions united; reply targets re-pointed; colliding file
  names kept apart; a divider where an export starts/ends; dates normalised
  to year-first. Chooser button "These are the same chat — combine", profile
  button "Add another export of this chat". Exports that don't overlap are
  refused and the previous chat reopened with an explanation. The combined
  chat keeps the earliest export's identity, so names/bookmarks/corrections
  are shared with it.
- "Which one are you?" banner, once per chat; "just reading" option.
- From Lai's real Android/Chinese export (private, inspected in the sandbox,
  deleted afterwards, nothing committed): L-27 PDFs with spaces/brackets in
  the name were plain text → WhatsApp's own "(file attached)" wording in 58
  languages added to the lexicon (`attach`); L-28 WhatsApp formatting was
  shown as raw `*`/`_`/`~` → rendered. Format facts recorded in EDGE_CASES.
- Tests: `tests/gen-two-exports.mjs` (one invented chat exported twice) and
  `tests/e2e/combine.mjs` (23 checks: duplicates, order, offset, names,
  photos, deleted-vs-kept, identical "ok"s, quotes, divider, who-banner,
  corrections across re-combining, add-export, refusal, Chinese 12-hour
  times, the same export twice, 123k + 24k merge in ~0.5 s); parser A11,
  A12, B6.

- **Independent review** of this phase: 2 must-fix + 11 should-fix, each
  reproduced first (combine RC1–RC12, corpus folder android-zh-documents),
  then fixed: bookmarks were keyed by list position, so a combined chat
  showed them on the wrong messages and wrote positions into the friend's
  export (now stored by fingerprint, L-25 fixed, old ones migrated, ones on
  messages this export lacks kept aside); different chats with no overlap
  were merged and a 60k × 12k case froze the page 9.7 s (now refused in
  0.17 s); a placeholder could steal an exact match (two-pass matching);
  the same event worded by each phone showed twice; an export's own
  date-order correction was ignored; 半夜/夜里/午夜 times; a 65k-character
  line took 3.3 s to format; "<n>~" file-name prefixes reached downloads;
  an unreadable export lost the open chat; deletions kept the other phone's
  name; the automatic name pairing was silent (now shown, and "Not the same
  person" in My corrections); "just reading" and ⇄ re-tagged rows outside
  the DOM queue. Also found: `dbPut` swallowed every error, so "couldn't
  save" could never show — it now returns whether it saved.

**Gates (cloud VM, `npm test`):** check OK · smoke 39/39 · zip 57/57 ·
parser 35/35 · chars 7/7 · corrections 49/49 · **combine 43/43** · scrub
38/38 · corpus `--strict` 101/101.

**Measured:** bench "phase-3.5": load 1,755 ms (target < 3,000), rows 800,
heap 74.6 MB. That run looked like a +22 % regression; the new attachment-
label check ran on every line, so it got an O(1) pre-check, and then this
version vs the previous commit, ×3 each on the same VM: 1,587 / 1,660 / 1,736
vs 1,470 / 1,823 / 1,617 ms — within the VM's ±15 % noise.

**Not verified / open for Lai**
- Combine on real exports (a friend's + your own). Group chats where people
  joined at different times are covered by the same code but not tested
  with three-perspective data yet.
- System lines written from different perspectives ("You added X" vs
  "Chung added X") don't pair and both show.

**Next:** Phase 4 · Memories — plan first.

---

## 2026-10-11 · Phase 3 done: corrections layer (human-in-the-loop)

**Who/where:** Claude in a Claude Code cloud session, with Lai. Branch
`claude/nifty-volta-wd4t9e` (no PR). Lai approved the plan with "continue".

**Done**
- Every message has a fingerprint (cyrb53 of date, time, sender, text,
  attachment + occurrence number; `state.fps`, Float64Array), taken before
  any correction. Corrections live in `chatMeta.corrections`, are applied at
  load right after `removedSenders`, and re-applied in one O(N + C) pass after
  each change (`applyCorrections` → `deriveChatModel` → `commitCorrections`,
  re-render via a `mustRun` DOM op). Originals are kept in `m._orig`, so every
  correction undoes exactly.
- What can be corrected: message kind (message / call voice-video answered-
  missed / WhatsApp notice / deleted / media not in export), for one line or
  every line with the same wording; sender; two names → one person; reply
  quote target or "no message"; album → single photos; group or one-to-one;
  business; day/month/year order; words hidden from the word cloud; memories
  hidden from Rewind; periods hidden from analytics + Rewind (never from the
  chat).
- UI: right-click / long-press menu (bookmark, copy, Not right?, hide from
  Rewind, copy line for a report, My corrections); "Not right?" sheet;
  "My corrections" (chat info button + menu) with Go to / Undo per entry;
  "Saved · Undo" notice; word cloud and Rewind cards have their own hide
  actions. Copy-for-report replaces names, numbers, e-mails and link digits,
  clipboard only. Info modal explains it (EN + ZH, 74 new string pairs).
- Imports: `sanitizeCorrections` (kinds whitelisted, fingerprints/regex-
  checked, lengths capped, bad entries counted in the import report).
- Found while building: a merge loop from a backup would split one person in
  two (fixed: the loop resolves to one name); a correction saved while another
  chat opens threw (fixed: generation guard). New ledger items L-25
  (bookmarks keyed by index) and L-26 (chat identity = participants + first
  date) — both pre-existing.

- **Independent review** (`reviewer` agent, after the first commit): 3
  must-fix + 8 should-fix, all reproduced first as suite scenarios RV1–RV8,
  then fixed: a one-sender chat showed every line as "me"; a line reading
  "constructor"/"__proto__" plus any wording rule (or a crafted backup) stopped
  the chat from opening (maps are now prototype-free, `__proto__` refused);
  the "Saved · Undo" notice could write one chat's corrections into another
  chat opened within 6 s; a correction while searching jumped to the first
  match; long-press could swallow the next tap; right-click hid the browser's
  menu on links and selected text (and photos got a "Save file" item); a
  removed participant came back after a later correction (removal is now the
  last step of `applyCorrections`, and `removeSenderAsParticipant` no longer
  patches rows outside the DOM queue); a failed save said "Saved". Also: the
  re-render builds rows `fresh` and commits refs only after the swap; the
  date-picker range and media count follow corrections; the word-cloud title
  was hard-coded English.

**Gates (cloud VM, final code, `npm test`):** check OK · smoke 39/39 · zip
57/57 · parser 31/31 · chars 7/7 · **corrections 49/49** · scrub 38/38 ·
corpus `--strict` 92/92.

**Measured:** bench "phase-3": load 1,440 ms (target < 3,000), rows 800,
heap 81 MB. Heap is bimodal on this VM depending on GC timing — settled heap
×3: this version 81 / 72.8 / 81 MB, previous commit 83.7 / 83.7 / 71.7 MB — so
no regression; fingerprints add 1 MB (8 bytes × 123k). 500 corrections + a
wording rule on 123k messages apply in ~240 ms including the window re-render.

**Not verified / open for Lai**
- On a real phone: long-press feel (500 ms), and that the iOS text-selection
  callout no longer appears on message rows.
- Try it on the real chat: correct one wrongly shown line, close, reopen.

**Next:** Phase 4 · Memories (ROADMAP) — plan first.

---

## 2026-10-11 · Housekeeping: repo at the root, lost files restored, broken-emoji fix (L-23), dead code, new roadmap

**Who/where:** Claude in a Claude Code cloud session, with Lai. Branch
`claude/nifty-volta-wd4t9e` (no PR).

**Lai's requests this session:** organise the repository and remove everything
redundant (permission given to delete unused files); a user-correction design
("human-in-the-loop") across the whole viewer; one whole session on
reminiscence/analytics; future phone/desktop apps; emoji that render as boxes or
crash, and switchable emoji styles; a professional redesign of icons and UI.
**Decisions:** emoji styles = offline style packs · order = Corrections →
Memories → Phones + redesign → Emoji & characters → Release · repository at the
root · delete the style mockup (**not done** — see below).

**Done**
- Repository flattened from `whatsapp-viewer-zzz/` to the root. The uploaded
  `whatsapp-viewer-zzz.zip` turned out to contain 9 files the GitHub web upload
  had silently dropped: `开始这里.md`, `.github/workflows/ci.yml`, `.claude/`
  (settings, hooks, `/handover`, `/phase-gate`, `/whatsapp-format-watch`,
  `reviewer` agent). Restored and updated to the current gates; the zip was
  removed (still in git history, including the older inner `.git`).
- **Kept** `docs/design/zzz_styles.html`: my question called it an old mockup;
  it is the Phase 5 theme chooser that THEMES.md and the roadmap use. Lai's
  approval was based on my wrong description.
- **L-23 fixed** (Lai's "empty box / box with a cross"): 10 places cut text in
  the middle of an emoji. `graphemeCut` / `truncateText` / `graphemeFloor` /
  `graphemeCeil`; new suite `tests/e2e/characters.mjs` (`npm run test:chars`)
  failed on every surface before, passes after.
- Dead code (L-18): 3 unreferenced functions, 3 unused CSS rules, a fully
  overridden `.modal-backdrop` block, 14 unused EN/ZH key pairs (60 lines).
- New tooling: `npm run coverage` (V8 function coverage across all suites →
  `tests/out/coverage.txt`; 287/347 named functions = 82.7 % run), `npm run
  screenshots` (README images from a synthetic chat). Smoke U1–U4 cover four
  paths coverage showed untested (me/them switch incl. `forEachRenderedRow`,
  lightbox, media player, info modal).
- README rewritten with screenshots; CI now runs every suite; CLAUDE.md gains
  two principles (corrections, whole characters); ROADMAP renumbered with the
  new phases 3–7 and a "becoming an app" section (PWA, Capacitor, Tauri,
  Electron; trademark note on the name).

**Gates (cloud VM, final code, `npm test`):** check OK · smoke 39/39 · zip 57/57 ·
parser 31/31 · chars 7/7 · scrub 38/38 · corpus `--strict` 92/92.
Bench not re-run: nothing on the load/scroll path changed.

**Not verified / open for Lai**
- Boxes caused by missing fonts (new emoji on old systems, rare CJK) and the
  emoji "crashes" Lai mentioned are not reproduced yet → Phase 6; an example
  line or screenshot would help.
- 60 functions still run in no test (`npm run coverage`): profile editing,
  avatar upload, user switcher UI, gallery keyboard navigation, note editor,
  chat background, bundle gallery… — untested, not dead.
- L-24: seconds in times, crowded phone header, ↓ button over jumbo emoji.

**Next:** Phase 3 · Corrections — plan proposed to Lai, waiting for approval.

---

## 2026-10-11 · Phase 2 done: every line has a kind (104 languages), lazy rows, CSR search index, L-14

**Who/where:** Claude in a Claude Code cloud session, with Lai. Branch
`claude/nifty-volta-wd4t9e` (no PR). Still no `/handover` skill in the repo;
written by hand.

**Lai's decisions this session:** 1 = A (Lai adds real lines later; work
meanwhile) · 2 = the app sets two local User Timing marks, `loadMs` = app time ·
3 = keep the maps link with an "opens outside the viewer" hint · 4 = calls and
notices not searchable; poll/location/contact text searchable · "apply the most
advanced algorithms … elegantly" · red lines: "search and give as many
variations as possible so it works on all platforms".

**Done**
- **Kinds (L-05):** `classifyLine` → `finalizeKind` give every message `kind` +
  `meta`. EN/ZH `LINE_RULES` table (each rule: `source`, `verified`; unverified
  rules are strict, i.e. need U+200E or detail) + WhatsApp's own strings for
  104 languages (`tools/lexicon/`, 2,798 entries, 48 KB embedded, Aho–Corasick)
  + structural poll/location parsers. Components: call chip (caller's side),
  notice pills + header business badge, poll/location/contact (vCard 2.1–4.0)
  cards, view-once, pending, jumbo emoji, one-time media-cap banner,
  day/month-first inference. Event kinds excluded from statistics, search,
  word cloud, Rewind, participants and `isGroupChat()`.
- **L-03:** rows built lazily; invariant asserted in `scrubber.mjs`.
- **Search:** CSR trigram index in typed arrays, built in idle time after first
  paint; galloping intersection; scan fallback until ready.
- **L-14:** velocity-aware prefetch on the single queue; chunk scaling tried
  and retracted.
- **Found and fixed:** L-19 analytics total counted system lines · L-20 stray
  ": " in the position strip · L-21 ZH fixture covered only a non-WhatsApp
  omitted wording. Noted: L-22 cold search scans for ~0.8 s after load.
- **Tests:** new `tests/e2e/parser.mjs` (A1–A10, B1–B5: all 2,798 templates,
  744 invisible-character/case mutations, 41 ordinary sentences that must stay
  text, polls, locations, 17 emoji cases, 12 date-order cases, vCards,
  Aho–Corasick and galloping intersection vs naive versions, index vs brute
  force on 200 queries, statistics unchanged by event lines, group matrix,
  banner, rendered cards in EN/ZH, month-first chat). Scrubber S7 (200 random
  ops) and S8 (fast flick). Four new corpus folders (labelled RESEARCH).
  `npm test` now runs parser + corpus `--strict` too. Static check verifies the
  embedded lexicon equals `tools/lexicon/wa-lexicon.json`.

**Gates (cloud VM, final code):** check OK (external 0) · smoke 35/35 · zip
57/57 · parser 31/31 · scrub 38/38 · corpus `--strict` 92/92.

**Measured (bench-history.jsonl, same VM):**

| | phase-2-before | phase-2 | target |
|---|---|---|---|
| loadMs (app) | 8,669 | **1,468** | < 3,000 |
| wallMs | 10,924 | 3,089 | |
| heapMB | 60.3 | **69.3** | < 100 |
| rowsInMemory | 127,453 | **800** | ≤ 6,000 |
| search (index ready) | 3 ms | 1.6 ms | |
| search right after paint | (index built during load) | 43 ms (scan), index ready after 765 ms | |
| far jump / analytics | 512 / 753 ms | 398 / 553 ms | |
| zip load / heap | 5,654 ms / 59.7 MB | 1,414 ms / 70.3 MB | |

Heap is ~9 MB higher: the typed-array search index and the lexicon automaton
are JS heap, whereas the 127k prebuilt rows most likely lived mainly in DOM memory that
`usedJSHeapSize` does not count.

**Not verified / open for Lai**
- Every corpus line is a *research* line. Real anonymised lines still needed
  for: answered/declined call lines with duration, view-once, pinned, Chinese
  business notice, polls and locations from a ZH phone. Those rules are
  marked `verified: false`.
- The string snapshot is from 2022 app versions (EDGE_CASES.md §4).
- Real-device check from ROADMAP Phase 2: open the real 123k chat, flick and
  scrub back and forth, look at calls and the Didi chat.
- L-17 group-chat UI plan still waits for approval.

**Next:** Phase 3 (phones + UI polish, L-08, L-13, L-17, L-18).

---

## 2026-10-11 · Phase 1 done: zero outside requests, built-in ZIP, L-04/06/07/09/10/11/12

**Who/where:** Claude in a Claude Code cloud session, with Lai.
Branch `claude/nifty-volta-wd4t9e`. `/handover` skill does not exist in the
repo (`.claude/skills/handover/` is missing, as is `开始这里.md`), so this entry
was written by hand.

**Lai's decisions this session:** A fonts = System + Serif; B analytics export =
print → Save as PDF; C activity logs = remove and delete the stored log;
D several chats per drop = "Which chat?" chooser, reopenable until reload.
Also: group chats need work, "in the later stages" → L-17 / Phase 3 item 6.

**Done** (each issue: reproduced in the browser first, then fixed; details and
evidence in LEGACY_ISSUES.md)
- L-04: no Google Fonts, no JSZip, no html2canvas. Built-in ZIP reader (ZIP64,
  UTF-8/CP437 names, STORE/DEFLATE, nested, multi-chat, lazy per-file
  extraction) and STORE writer for the gallery. Info modal says zero requests.
- L-06 wire-once · L-07 humanised durations · L-09 all strings through t()
  (static check now fails on literals, incl. markup title/aria-label) ·
  L-10 logs removed · L-11 image/CSS sinks + import/settings validation
  (was real script execution) · L-12 dead wallpaper code, import refreshes tiles.
- Found and fixed: L-15 name/avatar memo never cleared on chat load; L-16 drops
  without file-system entries opened nothing.
- Tests: `tests/zip-writer.mjs` (node:zlib, independent of the viewer),
  `tests/e2e/zip.mjs` (Z1–Z12), `tests/e2e/regressions.mjs` (one scenario per
  fix, runs inside smoke; `regressions-run.mjs` alone), harness `loadZip`,
  `dropFiles`, `dropFolder`. `KNOWN_EXTERNAL` and `ALLOWED_ATTEMPTS` emptied.
  Added `.gitignore` (tests/out, private, node_modules).

**Gates (cloud VM, final code):** check OK (external 0) · smoke 35/35 · zip
57/57 · scrub 20/20 · corpus 8/23 (report-only, unchanged — Phase 2).

**Measured (bench-history.jsonl, label phase-1):** 123k messages → folder load
7.1 s, heap 61.5 MB, search 2 ms, far jump 0.41 s, analytics 0.76 s; **same
export as .zip: 5.8 s, 63.2 MB, 5 entries extracted at load** (chat + what is on
screen). The folder number is not a regression: the 2026-10-10 line came from a
different machine; on this VM, back-to-back ×6, the old file loads in ~6.3 s and
the new one in ~5.9 s. Compare runs from the same environment only.

**Not verified / open for Lai**
- Real phone/desktop check from ROADMAP Phase 1: Wi-Fi off, double-click the
  html, drag the *original* .zip in: photos, voice notes, albums; switch to 中文
  and trigger a few dialogs. Browsers older than Chrome 103 / Safari 16.4 /
  Firefox 113 can't unpack deflate zips natively; they get a message to unzip
  first (no network fallback).
- Print keepsake was verified with print emulation + a stubbed `print()`; please
  save one real PDF and look at it (page breaks, colours in Dark theme).
- L-02, L-13 and the corpus strings are still waiting as before.

**Group chats (L-17) — review, nothing changed yet.** Screenshots (synthetic
5-person group) in `docs/design/group-chat-review/` (screenshots of the old interface, removed 2026-11-25; in git history). What makes it confusing:
1. "Me" is guessed silently (Mei Ling here); nobody is asked "which one is you?".
2. One person, several colours: Mei Ling is green in the chat but orange in the
   lists; Alex Tan and Mei Ling share orange; Priya's lime name is hard to read
   on white.
3. Two different places/words for the same thing: ⇄ "View chat as…" and
   Group info "Set as me"; each participant also has a bare "×" that demotes
   them to system lines — alarming in a comfort tool.
4. Header numbers disagree: "100 media" (53 files + 47 "media omitted" lines)
   vs Group info "53 media items".
5. Phone (390 px): the group name disappears from the header (stats take the
   space), the refresh button falls off-screen, "Jump to date" takes a whole row.
6. Your own messages show your avatar on every bubble (WhatsApp shows none);
   the header says "5 participants" instead of who they are.
Proposal (needs Lai's approval, plan-first): ask "Which one is you?" on the
first open of a group (with "just viewing"); one colour per person everywhere,
contrast-checked, no repeats up to 8 members; WhatsApp-style header subtitle
("Alex, Jordan, Priya, Sam, You") and stats moved into Group info; merge the two
"me" controls; move "not a real person" behind "…" with undo; drop own-avatar;
label the two media counts; phone header/toolbar fixes. Regression scenarios:
colour uniqueness/contrast, first-open question, 390×844 screenshots.

**Next:** Lai's real-device check above → Phase 2 (`docs/ROADMAP.md`), or group
chats first if Lai prefers.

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
