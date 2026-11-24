# For the next model

Lai, 2026-10-14: *"all the concepts we design today might not necessarily be
the best … if in two or three years a smarter model takes over, who knows what
kind of adjustments it might make to the overall system? It could be a
complete overhaul. So the handover documentation needs to be very clear so
that better adjustments can be made later on."*

This page is for you, whoever you are. It says:
- what must not change without Lai;
- what is only the best guess of its time, and the evidence behind it;
- where the system is weak;
- how to prove that an overhaul didn't hurt anyone.

You are welcome to replace almost everything. Keep the promises.

## 1. Read in this order

1. `CLAUDE.md`: the rules, how Lai works, the verification gates.
2. `docs/HANDOVER.md`: the newest entry first, i.e. what happened last.
3. This page.
4. `docs/DECISIONS.md`: every decision and every approach that **failed**,
   with measurements. Read it before redesigning anything. Several "obvious"
   improvements (pixel-height scrubber, `content-visibility` on rows, two DOM
   queues, bigger prefetch chunks) were tried and made things worse.
5. `docs/LEGACY_ISSUES.md`: every problem ever raised, with evidence and
   what is still open.
6. `docs/ARCHITECTURE.md` and `src/README.md`: where each function lives.
7. As needed:
   - `docs/EDGE_CASES.md`: WhatsApp's line types;
   - `docs/AI_BRIDGE.md`: the rules for any outside connection (Step 0,
     "Copy for AI", is built; Steps 1–2 need Lai to change rule 1);
   - `docs/MANUAL.md` / `docs/使用手册.md`: what the user is told. A visible
     change updates both; `test:truth` checks the promises they make.

## 2. Load-bearing: change only with Lai's own words

These are promises to people, not design choices:

| Promise | Why it exists | What enforces it |
|---|---|---|
| **Nothing leaves the device** (rule 1) | People open their most private conversations, often after a loss | `tests/static-checks.mjs` (no external URL), every browser suite blocks and counts requests; `docs/AI_BRIDGE.md` for any future exception |
| **Read-only toward the user's data** (rule 3) | "The program has no right to modify or delete my data" | No delete/clear-all anywhere; corrections are an overlay (`chatMeta.corrections`), the export is never changed |
| **Corrections, not silent guesses** | Every inference can be wrong for someone | Every guess (kind, sender, group, dates, who is me, duplicate photos) is shown and correctable, stored as the person's own annotation, undoable |
| **One self-contained file still works** | Someone may only ever have that one file | `whatsapp_viewer.html` built from `src/`, kept in the repo; `npm run check` |
| **No personal data in the repo** (rule 4) | Lai shared real chats to debug; they must never be published | Synthetic fixtures only (`tests/gen-fixture.mjs`); corpus lines anonymised; `private/` is git-ignored |
| **Both languages, everywhere** (rule 6) | Lai and the people Lai cares about read English and Chinese | `t()` / `data-i18n`, static check counts both |
| **The person's saved things survive** | Bookmarks, notes, names, photos, corrections are years of someone's care | Fingerprints (below), sanitised backups, settings migrations (`settingsVersion`) |

## 3. Today's best guesses: replace freely, with evidence

Each row: what it is, why it was chosen, what proves a replacement is better.

| Area | Today | Why | What a replacement must still pass |
|---|---|---|---|
| Render window | Lazy rows, one DOM queue (`enqueueDomOp`), atomic swaps, `overflow-anchor: none` | Two queues raced (blank screens for weeks); browser anchoring fought the swaps | `test:scrub` invariant after every scenario, `test:glitch`, `test:steady`, `test:stress` at 500k |
| Timeline | Time-space scrubber; one drag = one session, 80-row preview window, latest-wins | Measured with the real mouse: old design matched the thumb in 36–45 % of frames | `test:glitch` (real mouse, every frame) |
| Steady scrolling | Photos decoded before they replace the placeholder; `keepReaderPlace` compensates size changes above the middle | 38 jumps (worst 509 px) on real photo shapes | `test:steady` |
| Parser | Hand-written EN/ZH `LINE_RULES` + WhatsApp's own UI strings (104 languages) in an Aho–Corasick automaton | Guessing wording never converges; the app's strings are the closest thing to a spec | `test:parser`, `test:corpus --strict`, `test:chars`, `tests/e2e/torture.mjs` |
| Identity of a message | cyrb53 fingerprint of (date, time, sender, text, attachment, occurrence) | Survives re-opening, newer exports and combining; indices don't | **Changing it orphans every stored bookmark and correction**: write a migration that maps old → new fingerprints on first open, and a test with a stored chatMeta from today |
| Combining exports | Parse each, merge lists (clock offset by anchor voting, names by votes, two-pointer merge) | Lai's own case: history split across two phones | `test:combine` |
| Duplicate photos (L-42) | 16×16 averaged grey thumbnails, per-cell cap, sure/maybe tiers; always asks | Measured on synthetic pictures only | `test:copies`. **Better is possible**: on-device image embeddings, if small enough to ship offline. Keep "ask, hide as a correction, undo" |
| Memories | Kleinberg bursts (important days), Dunning G² (our words), `Intl.Segmenter` | Plain counts favour busy years and "ok/the" | `test:memories` |
| Search | CSR trigram index in typed arrays, built after first paint | 100–1000× faster than scanning | `test:smoke`, `test:props` |
| Anonymising (report line, Copy for AI) | `_anonScrubber`: names (full, unique first names, the reader's own) → Person A/B…; e-mails, phones, link digits masked; places, contacts, file names → placeholders | Least data (AI_BRIDGE rule 4); first names were a real leak (L-47) | `test:ai` (C1–C2 list every kind of leak), `test:corrections` (report line) |
| Readable colours | Computed to WCAG AA after a theme/accent is applied | Fixed tables rot as themes grow | `test:a11y` (every theme) |
| Build | Plain concatenation of `src/` | Behaviour cannot change in the build step | A bundler or modules are fine if the output is still one offline file and `npm run check` still compares it |
| Storage | IndexedDB for chats' metadata, a second IndexedDB for cached photo previews (never backed up, 30-day expiry), localStorage for settings; backups as JSON | Simple, offline | `test:corrections` (backups), `test:props` (backup round-trips) |

## 4. Where it is weak (honest list, updated 2026-10-15)

- **Everything runs on the main thread.** Parsing 300k messages takes ~1.4 s
  (2026-11-24, after a profiled 26 % speed-up; it yields to the UI with a
  progress bar) and a correction re-renders for ~1 s at 500k. A Web Worker
  parser and an incremental correction pass are the next steps
  (DECISIONS 2026-11-24 says why the Worker waited).
- **Stored data may be evicted by the browser.** Since 2026-10-15 the app asks
  for persistent storage (`navigator.storage.persist()`, on the first save),
  but the browser decides; Safari may still evict after weeks unused.
  Bookmarks and notes are the most precious data here. Backups exist, but
  people don't make them.
- **Whole-record writes.** `dbPut(state.chatMeta)` writes the open chat's
  whole record from memory. Anything that changes the stored record behind
  the open chat's back is overwritten by the next save. Two cases were found
  and fixed with `dbUpdate` (one-transaction read-modify-write, L-46); the
  third — importing a backup *while that chat is open* — now re-opens the chat
  from its own files (`reopenCurrentChat`, L-48). New code
  that touches a stored record it did not load must use `dbUpdate`.
- **Tests run in headless Chromium on a VM.** Safari, Firefox, old Android
  phones and real fingers are not tested. Every scroll/drag fix was verified
  with the real mouse in Chromium only.
- **Duplicate-photo thresholds** were set on synthetic PNGs. Real JPEG
  HD/normal pairs have not been measured (no real data may enter the repo;
  ask Lai to try it on the real export).
- **Very fast flicks** read about 12 % fewer messages per second than Phase 4
  (L-37, explained, not fixed); at 800 px per wheel step, 2 small jumps remain
  (L-41).
- **WhatsApp changes its export wording without notice.** The lexicon must be
  refreshed (`/whatsapp-format-watch`, `tools/lexicon/`).
- **The personas suite** (`tests/e2e/personas.mjs`) is new. It finds what
  five imagined people break. Real people are more inventive.

## 5. How to prove an overhaul didn't hurt anyone

1. Every gate in `CLAUDE.md` passes (`npm test`), plus `npm run test:stress`
   and `npm run bench` (targets in CLAUDE.md).
2. The real-input suites matter most: `test:glitch`, `test:steady`,
   `tests/e2e/personas.mjs`. Synthetic events hid real glitches for months.
3. **A person's saved data from before the overhaul still opens.** Keep a
   backup JSON from the old version; import it into the new one; bookmarks,
   notes, names, photos and corrections must all come back on the same
   messages.
4. Zero network requests in every suite.
5. Ask Lai to open the real export. Some things only show there
   (`图像已忽略`, the duplicated photos, a PDF named "… (Statistics).pdf").

## 6. Ideas I would pursue with more capability

- Parsing and indexing in a Worker; streaming the first screen while the
  rest parses.
- An on-device model (shipped with the app, never fetched) for:
  - photo duplicates by meaning;
  - search by meaning ("the day we talked about the hospital");
  - describing photos for people who can't see them.
- Persistent storage plus a gentle, local, opt-in automatic backup reminder.
- A formal model of the UI overlays (which can be open together, what Escape
  does) checked by property tests, instead of case-by-case fixes.
- The personas suite at scale: thousands of seeded sessions overnight,
  minimising any failure to the shortest action list that reproduces it.

## 7. Working with Lai

- Plan first and wait for approval; "continue" means execute.
- Honest findings over silent fixes; retractions are welcome.
- Discuss in the language Lai writes in; code and commits in English.
- Lai is a careful tester: "it still glitches" from Lai has always been right,
  even when every test passed. Reproduce it with real input before arguing.
