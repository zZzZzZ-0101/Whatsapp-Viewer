# CLAUDE.md — WhatsApp Viewer-Zzz (whatsapp_viewer.html)

You are picking up a long-lived personal project. It may have been dormant for
years. Read this file fully, then `docs/HANDOVER.md` (latest entry first), before
touching anything. The SessionStart hook prints the latest handover entry and a
static-check summary into your context automatically.

## What this is

A single HTML file that turns a WhatsApp "Export chat" (.zip or folder) back
into something that looks and feels like WhatsApp — on a computer or a phone —
for anyone who wants to read their chats again outside the app: on a big
screen, searchable, privately, for years to come. Every decision should make
reading and revisiting a chat more faithful, calmer, faster and more reliable.
(Lai, 2026-11-25: it is not positioned as a tool "for lost ones" — the README
and the interface say what it does, plainly and with a little humour.)

Author: Lai (signs `~ Lai`). Bilingual product: English + Simplified Chinese.

## Non-negotiable rules

1. **Offline. The user's data never leaves the device.** No network requests at
   runtime — no fonts, CDNs, analytics, telemetry, update checks, or "optional"
   calls. `tests/static-checks.mjs` fails on any new external dependency and the
   browser suites block and record every request. KNOWN_EXTERNAL in that file
   (and ALLOWED_ATTEMPTS in the smoke suite) are empty since Phase 1 — keep
   them empty.
2. **Single self-contained file for users** (`whatsapp_viewer.html`, kept in
   the repo). No build step is required to *use* it. Since 2026-10-14 (Lai) it
   is **built from `src/`** (`npm run build`: plain concatenation, byte for
   byte — see `src/README.md`). Edit `src/`, never the built file; `npm run
   check` and CI fail if they differ. Any optional distribution wrapper (the
   PWA in `app/`) must ship the *same* file and must not add runtime network
   use beyond loading the app shell itself.
3. **Read-only toward user data.** The program has no right to modify or delete
   the user's exports or saved memories. No bulk-delete, no "forget/clear all"
   for chats. (Deleting a single bookmark the user created is fine.)
4. **No personal data in the repo or the file.** Tests use synthetic exports
   from `tests/gen-fixture.mjs`. Real exports live outside the repo or in
   `private/` (git-ignored). Corpus lines must be anonymised.
5. **Pure WhatsApp viewer.** The voxel game (`block_world_3d.html`) and Bobby's
   easter-egg build are permanently out of scope. Do not reintroduce them.
6. **Full i18n.** Every user-facing string goes through `t()` / `data-i18n*`
   with both `en` and `zh` entries. New keyboard shortcuts are documented in
   the info modal, not just in code.

## How Lai works (respect this)

- Plan first, then wait for approval. "Continue" means execute the approved plan.
- Fully integrated code only: no scaffolding, no TODO stubs, no partial snippets.
- Non-trivial changes come with the algorithm, its Big-O, and why it is better.
- Honest retractions are welcome ("this optimisation isn't worth its cost").
- Honest findings over silent fixes: report pre-existing problems you notice.
- Minimal, targeted edits to existing code; do not reflow or restyle unrelated
  parts of the sources (≈ 20k lines across `src/`).
- Communicate in the language Lai writes in (often Chinese for discussion,
  English for code and commit messages).

## Engineering principles (hard-won — see docs/DECISIONS.md for the history)

- **Single mutator.** Every change to the chat DOM window (jumps, scrubber,
  lazy loads, soft refresh) goes through `enqueueDomOp` with generation tokens.
  Two independent queues racing caused weeks of blank-screen bugs.
- **Render-window invariant.** `state.messageEls[i]` is non-null ⟺
  `renderStartIdx <= i < renderEndIdx` (true since Phase 2: rows are built
  lazily, L-03; `tests/e2e/scrubber.mjs` asserts it after every scenario).
  Loops over rows use `forEachRenderedRow` (O(window)), never 0..N.
- **Event lines are not speech.** Every message has `kind`; anything in
  `EVENT_KINDS` (calls, notices, pins…) is excluded from statistics, search,
  word cloud, Rewind and participant/group detection (`isEventKind`).
  New export wording goes into the corpus + lexicon (EDGE_CASES.md §3–4),
  not into ad-hoc regexes.
- **Corrections, not silent guesses** (from Phase 3). Every inference the viewer
  makes should be visible and correctable by the user, stored as the user's own
  annotation — never by changing the export.
- **Whole characters only.** Shorten user text with `truncateText` /
  `graphemeCut`, never `.slice(0, n)` — half an emoji renders as a box (L-23).
- **Atomic swaps.** Build into a detached `DocumentFragment`, commit with one
  `replaceChildren`. Never wipe-then-rebuild across frames.
- `overflow-anchor: none` on windowed scroll containers; scroll with the
  deterministic `scrollMsgIntoView`, not `scrollIntoView`, after a swap.
- **Scrubber lives in time space** (`state.scrub`), both directions. Do not
  reintroduce a Fenwick/pixel-height model or `content-visibility` on rows —
  both were tried and caused regressions.
- **One drag = one scrub session** (2026-10-14): latest-position-wins renders
  into a small preview window; the session ends when the release's render
  lands; the thumb then stays put (`_thumbHold`). Lazy loads are `background`
  queue ops and must never cancel a jump. Test timeline changes with
  `test:glitch` (real mouse) — synthetic events hid these glitches for months.
- **Nothing moves under the reader.** Anything that changes size after it
  is in the chat (a photo, a video) goes through `keepReaderPlace`; photos
  are decoded before they replace their placeholder. Fixtures with 1×1
  pictures can't show this — `test:steady` uses real shapes.
- O(log n) on scroll-frame paths; yield to the UI every ~10k lines when parsing;
  heavy indexes (word index) in `requestIdleCallback`.
- **Kept results** (anything cached to be fast) are keyed by `dataGen()` or `_mcBaseKey()`
  (`state.corrKey`: the corrections the messages carry); text kept longer is checked again with
  `hiddenTextTest`. What a reader hid or corrected must never come back (L-108).
- A builder that throws must never silently abort navigation: errors inside a
  DOM op are bugs to surface, not swallow.

## Map

- `whatsapp_viewer.html` — the product, **built** from `src/` (`npm run build`).
- `src/` — the source by section: `index.html` (table of contents), `styles/`,
  `markup/`, `scripts/` (one shared scope, load order). Map: `src/README.md`;
  function-level map: `docs/ARCHITECTURE.md`.
- `开始这里.md` — Lai's from-zero setup guide (GitHub + Claude Code), Chinese.
- `docs/MANUAL.md`, `docs/使用手册.md` — the user manual (EN / ZH). A change
  users can see updates both, and `test:truth` covers what they promise.
- `docs/ROADMAP.md` — the phased plan Lai follows (Chinese guide + prompts).
- `docs/LEGACY_ISSUES.md` — every issue ever raised, with status and evidence.
- `docs/EDGE_CASES.md` — every WhatsApp line type and how it must render.
- `docs/MARKET.md` — competitors and the bar this project must clear.
- `docs/DECISIONS.md` — decisions and failed approaches (read before redesigning).
- `docs/HANDOVER.md` — session log. Newest entry at the top.
- `docs/FOR_THE_NEXT_MODEL.md` — what is load-bearing vs replaceable, known
  weak spots, how to prove an overhaul is safe. Read before redesigning.
- `docs/AI_BRIDGE.md` — the rules any outside (AI) connection must keep.
- `docs/MEMCORE_PLAN.md` — MemCore (`src/scripts/45-mem-core.js`), the one
  engine under all of Memories: its layers, baseline and measured results.
- `docs/prompts/` — task prompts handed to other models (Gemini built MemCore
  from `GEMINI_MEMORY_ENGINE.md`; Claude reviewed it).
- `tests/` — static checks, fixture generator, real-browser suites, corpus,
  `coverage-report.mjs` (which functions no test runs).
- `tools/` — `lexicon/` (WhatsApp's own wording → embedded lexicon),
  `prior/` (EN + ZH word-frequency prior → MemCore's `@memprior`, `npm run
  prior:embed`), `zhdict/` (jieba's Chinese dictionary → `46-mem-zhdict.js`, `npm run
  zhdict:embed`), `infl/` (AGID inflection veto → `@meminfl`, `npm run infl:embed`),
  `opencc/`, `screenshots.mjs` (README images from a synthetic chat).
- `.claude/` — skills (`/handover`, `/phase-gate`, `/whatsapp-format-watch`),
  the `reviewer` agent, hooks (session orientation, static check after edits).

## Verification gates (run before saying anything is done)

```
npm run build        # src/ → whatsapp_viewer.html (the hook runs it after edits)
npm run check        # built file = src/, then static: syntax, offline rule,
                     #   i18n, personal-data guard                          (~1 s)
npm run test:smoke   # real Chromium: open, albums, search, offline, group/ZH,
                     #   + one regression scenario per Phase 1 fix            (~3 min)
npm run test:zip     # real Chromium: built-in ZIP reader/writer, chooser      (~2 min)
npm run test:scrub   # real Chromium: every reported scrubber/jump scenario +
                     #   render-window invariant + fast flick (L-14)          (~3 min)
npm run test:parser  # real Chromium: kinds in 104 languages, negatives, polls,
                     #   locations, emoji, dates, vCards, exclusions, cards   (~1 min)
npm run test:chars   # real Chromium: no broken emoji/characters where text is
                     #   shortened (L-23)                                     (~1 min)
npm run test:corrections # real Chromium: every correction type, undo, re-open,
                     #   backups, menu by mouse/touch, 123k timing            (~3 min)
npm run test:combine # real Chromium: two exports of one chat → one timeline,
                     #   offsets, names, media, "which one are you?"          (~3 min)
npm run test:memories # real Chromium: On this day, firsts, bursts, Our words,
                     #   Story, Days jump, hiding, keepsake, ZH, groups       (~30 s)
npm run test:memedges # Memories at the edges (2026-12-04): 1 message, 1 day, one voice, photos /
                     #   emoji only, 中文 + 日本語, Singlish, 25 years, 29 Feb, 40 people, all hidden,
                     #   calls, 100k chars; the word engine on hard text (laughs, repeats, skin
                     #   tones, flags, @mentions); Year in review by hand; 30 mornings; the review's
                     #   findings (✕ without re-reading, long laughs, focus at a year's ends); X22 the
                     #   word model; X23 motion on (ghost, count-up, quiz kept, picture, theme circle)
                     #   and the year in the theme's own surfaces (≥ 4.5 : 1 light and dark) (~6 min)
npm run test:memcore # MemCore gold-standard evaluation (M1–M27): ZH/EN signature phrases,
                     #   zero junk, generic suppression, bilingual 70/30 balance, variant merging,
                     #   topic-aware chapters (±3d), determinism, <100 ms ✕ propagation; units and
                     #   numbers not words, a failed Worker's fallback, Chinese moments by meaning,
                     #   the language pill on Our words only; typical moments (M15), topics on the
                     #   engine's words (M16), "why" only what was measured (M17), everyday phrases
                     #   the hand list lacks, with another kept chat (M3h), 25 years → ≥ 8 chapters
                     #   (M18); what you say most on a chat with a known answer: count order, ZH + EN
                     #   in one list, whole 3–4-character words, no 查了, forms as said most (M19);
                     #   Lai's 31-sentence chat, every word with its exact count (M20); a natural
                     #   ZH + EN chat with a known answer (M21); English as typed, good ≠ god (M22);
                     #   planted who-says-what / chapters / bursts / topics (M23); whole words with
                     #   the embedded dictionary, 你在干嘛 / 红糖姜茶 (M24); phrase frames count messages,
                     #   who says what subtracts each message once (M25); the dictionary unpacked in
                     #   the Worker, only for Chinese (M26); labels: no time word, no 等下要开, heads as
                     #   typed (M27) (--perf: 123k) (~5 min)
npm run test:perf    # Memories opens without freezing (2026-12-22): counted, not timed — Numbers counted
                     #   once and kept, Story drawn once, Days / Story fill what is near, Today's card fixed
                     #   for the day, counts = a plain re-computation, sliced jobs = the same result, nothing hidden /
                     #   removed / from before a correction still shown (P9) (~2 min).
                     #   Times: node tests/e2e/mem-freeze.mjs --a old.html --b new.html [--rate 4]
npm run test:memstress # the Memories engine on 47 odd chats (2026-12-16): 1 → 100k messages (--full
                     #   500k), 7 export formats, only media / notices, names that are words, renamed,
                     #   40 people, a 100k-character message, 5,000 pastes, 繁 + 简, Cantonese, slang,
                     #   pinyin, full-width, emoji, RTL, HTML-looking text, DST, 29 Feb, 25 years: runs,
                     #   deterministic, count order, counts = the engine's own tokens, no notice / link /
                     #   unit / grammar word / piece, whole characters, ~linear; renamed, said twice,
                     #   one day hidden, other kept chats; every jump to a real message (~6 min)
npm run test:env     # hostile conditions (2026-12-16): time zones across the date line (Apia's
                     #   skipped day, +5:45), clock on 29 Feb / New Year / DST, 8 browser locales
                     #   under en + zh (numbers in the interface's language), reduced motion, forced
                     #   colours, 200 % zoom, 320 / 3840 px, 11 missing features (Worker silent,
                     #   no IndexedDB, no Segmenter …), 6× CPU, two tabs, reload mid-build (~4 min)
npm run test:chaos   # a restless reader (2026-12-16): seeded random clicks, keys, wheel, touch, resizes, new
                     #   chats while Memories is built; 9 invariants after every burst; a failure is cut
                     #   down to the fewest steps (--seed N, --long) (~5 min)
npm run test:fuzz    # broken exports (2026-12-16): 71 seeded mutations (--long 103) — truncated,
                     #   flipped bytes, GBK / Big5 / UTF-16 / NUL, CR-only lines, impossible and far
                     #   years, a 5 MB line, zip bombs refused: no hang, no crash, a plain message (~3 min)
npm run test:media   # real Chromium: every photo/file shown exactly as often as
                     #   the export lists it (iPhone, Android, combined)      (~2 min)
npm run test:app     # the installable phone app: offline, Share → app, privacy (~1 min)
npm run test:phone   # 390 / 360 px phones: name visible, 40 px buttons, ⋮   (~2 min)
npm run test:a11y    # axe-core WCAG 2.1 AA, every theme: 0 critical/serious  (~5 min)
npm run lint         # ESLint on the embedded script (real bugs, not style)  (~5 s)
npm run test:props   # fast-check property tests (cutting text, parser, backups) (~1 min)
npm run test:glitch  # the timeline with the REAL mouse: fast zig-zag drags, with
                     #   the search panel open, right after Memories / a bookmark /
                     #   a search result, fast taps — thumb under the pointer, chat
                     #   keeping up, no twitch on release (--messages 500000)  (~5 min)
npm run test:steady  # scrolling with the real wheel through photos of real shapes:
                     #   the chat never jumps under the reader (120 & 400 px); the message being read
                     #   stays when the chat changes width (F6) or a finger scrolls, also when photos are
                     #   ready late (F7); a chat opens at its newest message, under a note (F8) (~4 min)
npm run test:copies  # photos the export holds twice: found (sure / look-alike),
                     #   asked once, hidden as a correction everywhere, undo,
                     #   menu, .zip without keeping photos                   (~1 min)
npm run test:torture # the hardest text WhatsApp can export through every surface:
                     #   newest emoji, CJK Ext B–I, RTL marks, UTF-16, 100k chars (~1 min)
npm run test:personas # five kinds of users with real input (grieving reader, tapper,
                     #   archivist 500k, first-timer, multilingual): nothing breaks (~5 min)
npm run test:appearance # Theme · Skin · Accent: old themes migrate pixel-for-pixel,
                     #   each choice changes only its own area, 168 mixes readable,
                     #   a switch lands in one frame (A7, L-79)              (~1 min)
npm run test:truth   # what the screen (and the manual) says, it does: ⓘ in the menu,
                     #   B key, Chinese dates, wallpaper size, remove a photo  (~1 min)
npm run test:ai      # Copy for AI (AI_BRIDGE Step 0): nothing identifying in the text,
                     #   exactly what is previewed is copied, limits, no network (~1 min)
npm run test:story   # Memories → Story: same wall all day, other real moments the next,
                     #   unseen first, 📌 pin, ✕ for good, the fixed-wall switch (~20 s)
npm run test:cache   # cached previews: second visit unpacks nothing for grids, shapes known,
                     #   copies search instant, 30-day forget, Settings, no backup (~1 min)
npm run test:audit   # the 2026-10-17 outside audit: album "where am I", bookmark
                     #   video/import/other chat, replies after a correction,
                     #   Tab in panels, no alert(), 2-character CJK search  (~2 min)
npm run test:newer   # a newer export of the same chat: asked, "Use it" brings back names,
                     #   bookmarks, corrections; different chat / undo; groups; old records (~1 min)
npm run test:features # what no suite ran before (2026-11-23 coverage): bookmark notes, contact
                     #   photo, chat background, gallery keys, Save file, folder drops… (~1 min)
npm run test:walk    # what five imagined readers ran into (2026-11-23): phone Back, phone search,
                     #   bookmark undo, device dark mode, header name as a button… (~1 min)
npm run test:spacing # precise layout: nothing overlaps or touches (< 4 px) on any screen, computer
                     #   and phone; Save reachable in Contact / Group info at six sizes (~3 min)
npm run test:fidelity # reads as WhatsApp shows it: formatting incl. lists / quotes / `code`,
                     #   @mentions (iPhone isolates, numbers, ~ names), round video notes (~1 min)
npm run test:archive # the archive copy: the export byte for byte + media, chat.html with no
                     #   script, plain text, notes, README — read back by Python (~1 min)
npm run test:library # option E step 1: the chat list beside the chat; a kept chat's text opens
                     #   with one click (no file chooser), ✕ forgets it, combined chats, phone ‹/Back (~2 min)
npm run test:river   # option E steps 2–3: the time river (month bars, ★), This day, immersive (F / Esc),
                     #   Ctrl+K (dates, words, commands, chats), This day on a phone (~2 min)
npm run test:review  # the final review (2026-11-27): refused saves said, search context is speech,
                     #   ✕ on the open chat stays, a wrong folder keeps the chat, restore keeps
                     #   newer bookmarks, river one Tab stop, a jump during the first draw (~1 min)
npm run test:search  # accents ignored (cafe → café, Łódź, Vietnamese) but not Korean / dakuten / Hindi;
                     #   exact highlight; "Did you mean …?" from the chat's own words (~1 min)
npm run test:upgrades # Search 2.0 (OpenCC T2S/S2T, operators, BM25, CSS Highlight API, river heatmap,
                     #   cross-chat search), jump history, Voice Note 2.0, Lightbox 2.0/EXIF, Justified Gallery (~30 s)
npm run test:extremes # nothing fights at the extremes (2026-11-29): chat-list 📌/✕ beside the text, river ★
                     #   grouped (25 years × 3,000 bookmarks, 360 px), the bottom stack (↓, Back, notes,
                     #   Undo), Settings in 5 pages + manual in 12 chapters, the panda default,
                     #   reopen where you left off, the accent palette (~3 min)
npm run test:injection # text that looks like HTML stays text on every surface (chat, search, Ctrl+K,
                     #   This day, every Memories page, every year card, bookmarks, group info,
                     #   Copy for AI…): nothing runs, nothing becomes an element (~1 min)
npm run test:firefox / test:webkit # a core set in Firefox and WebKit (CI: cross-engine)
npm run test:emoji   # Noto Color Emoji built in: emoji only, loaded when needed,
                     #   ZWJ / skin tones / flags, text untouched, file ≤ 8 MB (~20 s)
npm run emoji:noto   # re-embeds a newer Noto (network, git, Python fontTools)
npm run test:stress  # 500 real drags/searches/jumps on 500k messages: no freeze, no leak (~25 min, not in CI);
                     #   in parts, two at a time: -- --ops 125 --seed 7 (8, 9, 10) (~7 min each)
npm run test:corpus -- --strict   # edge-case corpus, every line must pass  (~1 min)
npm run bench        # 123k-message benchmark, appends tests/bench-history.jsonl; freezeMs = the longest
                     #   freeze per Memories page, first / again, 1× / 4×, 123k and 25 years
                     #   targets: loadMs < 3000, heapMB < 100, rowsInMemory ≤ 6000
npm run lexicon:embed  # after editing tools/lexicon/wa-lexicon.json (check verifies)
```

Never claim a UI/scroll fix works from reading code alone — the scrubber saga
(May–Oct 2026) is why. Reproduce in the browser suite first, then fix, then
show the suite passing. Add a regression scenario for every bug you fix.

## Ending a session

Run `/handover` (skill in `.claude/skills/handover/`). It updates
`docs/HANDOVER.md`, `docs/LEGACY_ISSUES.md`, and the bench history, then commits.
A future model with zero context must be able to continue from those files alone.
