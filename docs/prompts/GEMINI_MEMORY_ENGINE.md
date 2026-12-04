# Prompt for Gemini: one memory engine under all of Memories

> How to use: paste everything below the line into Gemini, in this repository
> (`zZzZzZ-0101/Whatsapp-Viewer`, branch from `main`). It is written so that a
> model with no earlier context can do the work. Claude reviews the result
> (see "Teamwork" at the end).

---

## 0. Who you are working for, and what this is

You are joining a long-lived personal project: **WhatsApp Viewer-Zzz**. It is one
self-contained HTML file (`whatsapp_viewer.html`, about 4.4 MB) that turns a
WhatsApp "Export chat" (.zip or folder) back into something that looks and feels
like WhatsApp, on a computer or a phone. It works completely offline. The author
is **Lai** (signs `~ Lai`). The product is bilingual, English and Simplified
Chinese, and these are the only two languages that matter for quality.

Lai's goal for this task, in their words (translated): *"Every Memories feature
should be powered by one underlying model, far more powerful than today's:
built with the newest operations and the most advanced algorithms, absorbing
everything that is known about this problem, so that every calculation is the
fastest, most efficient and highest-quality possible. Right now the model still
has holes. It isn't strong enough or intelligent enough. For example, the most
used words it finds are almost all Chinese, never English."*

Your job is to make that real. Lai wants something truly state of the art, not
marketing. "Hundreds of times better" has to be **measured** (section 6), never
claimed.

**Before you write any code, read these in this order:**
1. `CLAUDE.md`: the non-negotiable rules and how Lai works.
2. `docs/HANDOVER.md`: the newest entries first, at least the top five.
3. `docs/FOR_THE_NEXT_MODEL.md`: what is load-bearing, and how to prove an overhaul is safe.
4. `docs/DECISIONS.md`: what was tried and failed. Do not repeat it.
5. `docs/ARCHITECTURE.md`: the function-level map. `src/README.md` covers the build.
6. `docs/AI_BRIDGE.md`: the rules for anything "AI".
7. The Memories sources, completely (section 2).

## 1. Rules you must not break (these override anything below)

1. **Offline. Nothing leaves the device and nothing is fetched.**
   - No network at runtime: no model downloads, no CDNs, no fonts, no APIs, no telemetry.
   - The CSP is
     `default-src 'none'; script-src 'unsafe-inline'; worker-src 'self' blob:; connect-src 'none'; …`.
   - `tests/static-checks.mjs` and every browser suite record and fail on any request.
   - Anything the engine needs (priors, tables, weights) is **embedded in the file**.
2. **One file, built from `src/`.**
   - Edit `src/` only, then `npm run build`. Never edit `whatsapp_viewer.html` by hand.
   - `npm run check` fails if the built file and the sources differ.
   - Scripts share one scope and load in file-name order (`src/scripts/NN-name.js`).
3. **WebAssembly is currently blocked by the CSP** (it needs `'wasm-unsafe-eval'`).
   - Plain JavaScript, typed arrays and Web Workers built from a `blob:` URL are allowed today.
     `19-indexes-search.js` already builds such a Worker.
   - If you believe WASM or WebGPU is worth it, write the trade-off (speed, bytes, CSP change, browser
     support) and let **Lai decide**. Do not change the CSP on your own.
4. **Read-only toward the user's data.** The engine never changes or deletes the export.
5. **No personal data in the repository.**
   - Test only with synthetic chats: `tests/gen-fixture.mjs`, or a new generator you write.
   - Lai's real chats and screenshots are private and are **never** given to you or committed. Do not ask for them.
6. **Every memory is a real message.** No generated or summarised text is shown as if someone said it.
   Scores, labels and groupings are fine.
7. **Corrections, not silent guesses.**
   - Every inference must be visible and correctable by the user.
   - Hiding a word or phrase with ✕ is a correction stored as the user's own annotation (`hiddenWords()`),
     and it must apply on **every** surface.
8. **Event lines are not speech.** Calls, notices, pins and other `EVENT_KINDS` lines are never counted
   (`isEventKind`, `_memSaid`).
9. **Whole characters only.** Shorten with `truncateText` / `graphemeCut`, never with `.slice(0, n)` on text.
10. **Full i18n.** Every user-facing string goes through `t()` with both `en` and `zh` entries
    (`src/scripts/01-i18n.js`). Both manuals (`docs/MANUAL.md`, `docs/使用手册.md`) describe what users see.
11. **Main thread stays smooth.**
    - Heavy work runs in a Worker or yields every ~10k items (`yieldToUI`).
    - No frame blocked > 50 ms on the 123k-message bench.
12. **Size.** There is no hard limit, but every KB must earn its place. Report the byte delta of the built
    file. Embedded data (priors, weights) must be compact (typed arrays, delta-coded, base64), not JSON
    blobs of words.

## 2. What exists today (read all of it)

| File | What it does |
|---|---|
| `src/scripts/11-memories.js` | **`memModel()`**: days, months, years, bursts (Kleinberg), firsts, photo and quote pools; O(n), cached per `dataGen()`. **`memTokens()`** tokenises with `Intl.Segmenter('zh')`. **`memWords()` / `_memBuildWords()`** builds the "Our words" page: Dunning G² for "phrases that keep coming back", log-odds for each year and person, `_memNotAPhrase` + `_MEM_SOUND` (a hand regex for crying, filler, single letters), `_MEM_EDGE_STOP` (a hand stop list). |
| `src/scripts/43-word-model.js` | **The learnt word model, L1–L6**: Han n-gram candidates (Apriori); new-word discovery (NPMI cohesion + branching entropy); Viterbi segmentation with hard EM over a unigram model; "little words" learnt from temporal spread (Gerlach, Shi & Amaral 2019) **for Han only**; `_WM_CLOSED`, a closed class of Chinese function characters. |
| `src/scripts/41-word-stats.js` | **`wordStats()` / `_wsBuild()` / `_wsBoards()`**: Numbers → Words / Phrases / Sent most / Emoji / Expressions, built on the word model. Many hand-written tables: `_WS_STOP`, `_WS_FUNC`, `_WS_KEEP`, `_WS_PARTICLES` (Singlish), `_WS_LEX_SRC` (spelling variants), laugh / cry / keyboard-smash regexes, `_WS_NUMISH`, plurals. |
| `src/scripts/10-numbers-albums.js` | `WORD_STOP`, another large hand stop list (English and Chinese). |
| `src/scripts/39-stats-corner.js` | At-a-glance facts, common words and emoji per person, head-to-head. |
| `src/scripts/38-memories-daily.js` | Today's memory: a daily headline over rotating "lenses", least-recently-seen, stored once per day. |
| `src/scripts/40-year-review.js` | Year in review cards (numbers, busiest month and day, words of the year, photos…). |
| `src/scripts/42-memories-deep.js` | Sessions, silences, chapters, MMR diversity, lunar dates, reunions, dates that come back. |
| `src/scripts/19-indexes-search.js` | The search index (BM25, OpenCC T2S/S2T). It is a useful reference for tokenising and for the Worker pattern. |

Tests that guard this area (all must stay green): `test:memories`, `test:memedges` (178 checks: 1 message,
CJK, Singlish, 25 years, 40 people, hard text, the word model X22, motion X23), `test:story`, `test:upgrades`,
`test:injection`, `test:a11y`, `test:spacing`, `test:extremes`, `test:truth`, `test:props`, `bench`.

## 3. The holes (honest findings: reproduce each one first)

1. **Two word engines that disagree.**
   - "Our words" (`11-memories.js`) tokenises with `Intl.Segmenter`.
   - Numbers → Words (`41-word-stats.js`) uses the learnt model (`43-word-model.js`).
   - The same chat gets different words, counts and phrases on two pages. The year review and the daily
     lenses read from these as well.
   - **There must be one engine.**
2. **English disappears in a mixed chat.** Lai: "the most used words it finds are basically all Chinese,
   no English". The likely causes, which you must confirm by measurement:
   - (a) One ranked list across scripts. The language with more tokens per message wins every slot.
   - (b) English is cut by several overlapping hand stop lists (`WORD_STOP`, `_WS_STOP`, `_WS_FUNC`,
     `_MEM_EDGE_STOP`). Chinese is judged by the learnt model.
   - (c) The learnt "little words" test (L4) runs only on Han words, so English function words are never
     *learnt*, only *listed*.
   - (d) Thresholds differ by script (`okUni`: Han ≥ 2 characters, Latin ≥ 3 letters).
   - (e) English spelling variants, elongations ("sooo"), slang ("tmr", "ltr") and code-switching inside
     one clause ("今天好 tired") split one word's count into many.
3. **Junk on the phrase list.** An older version showed crying (呜呜呜呜), letters ("t t"), filler (呃呃) and
   single common words (为啥, 干嘛, 没事) as "phrases that keep coming back".
   - v2.3.0 hides these with a hand regex (`_MEM_SOUND`) and length rules.
   - That is a patch, not a model. The engine should *know* that these are expressions (laughing / crying /
     filler) or single words, from their behaviour: they repeat one unit, they stand alone, they have no
     internal structure.
4. **Generic ≠ "yours".** Common phrases of the language itself (等一下, 什么意思, 真的假的; "see you",
   "on my way") rank as if they were special to this chat.
   - The page promises "not the most common words — the ones that are yours".
   - That needs a **background model of the language** to compare against. Today there is none, only stop
     lists.
5. **Hand lists everywhere.** Lai has asked before for a model that *learns*, not keyword lists (see the
   header of `43-word-model.js`). About ten hand tables remain: stop lists, particles, a spelling-variant
   lexicon, laugh and cry regexes.
   - Keep a closed-class grammar prior where it is truly finite.
   - Everything open must be learnt or derived from an embedded, measured prior.
6. **No meaning.** Nothing knows that two words are used alike (spelling variants, nicknames, 宝宝 ~ 宝贝,
   "tmr" ~ "tomorrow"), what a stretch of conversation is about, or how it felt. Chapters, Story picks,
   daily lenses and the year review choose moments by counts and bursts only.

## 4. What to build: **one on-device memory engine**

Call it, for example, `MemCore` in a new `src/scripts/45-mem-core.js`, plus a Worker body if you use one.

- It is built **once per data generation** (`dataGen()`), incrementally and cancellably, off the main thread.
- **Every** Memories feature reads from it: Our words, Numbers → Words / Phrases / Expressions, the stats
  corner, Today's lenses, Story, Year in review, chapters, This day, Days.
- Then delete the duplicate pipelines and the hand lists it makes unnecessary.

### 4.1 Layers (each one stated with its algorithm, its Big-O and why it beats today's)

**L0 · Normalise and tokenise (one tokeniser for everything).**
- Detect the script and language per token, not per message. Code-switching inside a clause is normal.
- Han:
  - Fold Traditional to Simplified for counting (OpenCC tables already embedded), but show the user's own form.
  - Segment without supervision: keep or improve the current discovery + Viterbi/EM. Consider a nested
    Pitman–Yor language model (Mochihashi, Yamada & Ueda 2009) or a unigram LM with EM and pruning
    (Kudo 2018).
  - Use `Intl.Segmenter` only as a weak prior.
- Latin:
  - Case folding, elongation folding ("sooo" → "so", with the stretched form kept as a style signal),
    apostrophes, light lemmatising (plurals, -ing / -ed) learnt or rule-based but tested.
  - Variants found by **behaviour**, not by a lexicon: a short edit distance + the same contexts
    (distributional similarity, L3) + never used together in one message. Examples: tmr / tmrw / tomorrow.
- Emoji, numbers, links, @mentions and laughter are typed tokens, not words.
- Pinyin, Singlish particles (lah / leh / lor) and Cantonese characters must come out right.

**L1 · Counts that every feature shares.**
- One integer-coded token stream (typed arrays), document frequency per message, per person, per day / month / year.
- Sparse co-occurrence within a clause or window.
- Built in one pass, O(T) for T tokens. Memory is bounded: prune with Apriori / count-min sketch where V is huge.

**L2 · Words and multi-word expressions.**
- Learnt for both languages. Phrases by NPMI + branching entropy at both ends + C-value / NC-value nesting,
  with Dunning G² as the significance gate.
- Families ("see you tomorrow / later / soon").
- "Expressions" (laughing, crying, filler, keyboard smash, repeats, stretches) recognised by structure:
  - a periodic unit repeated (呜呜呜呜, hahaha, 555);
  - stands alone in a message;
  - very low internal information.
- They go to Numbers → Expressions, never to Words or Phrases.

**L3 · Meaning, learnt from this chat (no download).**
- Word vectors from PPMI co-occurrence + truncated randomized SVD (Halko, Martinsson & Tropp 2011), or a
  GloVe-style factorisation in a Worker. Dimension ~64–128. O(nnz · k).
- Uses:
  - variants and synonyms (L0);
  - "words that mean the same to you";
  - topic clusters;
  - better phrase families.
- For short texts, consider the Biterm Topic Model (Yan et al. 2013) or clustering of message vectors for
  "what this stretch / chapter is about". Show these as labels made of the chat's own words, never generated sentences.
- Emotion without a lexicon: use the chat's own emoji as distant labels (the DeepMoji idea, Felbo et al.
  2017, done as a linear model on the learnt vectors). Report its accuracy on the synthetic gold set; do not
  ship a signal that measures as noise.

**L4 · "Yours" vs. "the language".**
- Salience = weighted log-odds with an informative Dirichlet prior (Monroe, Colaresi & Quinn 2008) of the
  chat against a **background model**. The background is the sum of:
  - (a) a compact embedded frequency prior for English and for Chinese: top N words and short phrases with
    log frequencies, quantised. State N, the source and its licence, and the bytes. A permissively licensed,
    general corpus only. Add the licence to `docs/licences/`.
  - (b) the user's other kept chats, if any (the library, on device only).
  - (c) the closed-class grammar prior.
- Little / function words learnt for **both** languages with the temporal-information test
  (Gerlach et al. 2019; already in `wmLittleWords`) plus "never stands alone". Then remove the hand stop lists
  that the learnt result makes redundant, and prove it with the gold set.
- **Balanced by language.**
  - Rank inside each language, then merge so that a language with a meaningful share of the chat
    (e.g. ≥ 15 % of word tokens) gets a fair share of the top lists, proportional to its share, with a floor.
  - Or offer 中文 / English filters where that reads better. Decide by testing on the gold set and at 360 px.
  - The user must never see "no English" in a chat where English is a quarter of what was said.

**L5 · Time and moments.**
- Keep Kleinberg bursts, Gries' DP (evenness) and sessions. Add change-point detection on topic mixtures
  (e.g. Bayesian online change-point, Adams & MacKay 2007) for chapters.
- Representative messages by LexRank / TextRank over message vectors, with MMR diversity (already in
  `42-memories-deep.js`), so Story, Today's memory and Year in review pick moments that are central,
  varied and real.
- The daily "least recently seen" rotation stays as it is (`chatMeta.story`).

**L6 · One API for all features.**
- Small, documented, typed. For example:
  - `memCore()` → a Promise of a frozen result;
  - `words({scope, person, year, lang, k})`, `phrases(...)`, `expressions(...)`, `similar(word)`,
    `topics(range)`, `salientMoments(range, k)`, `why(item)`.
- Every listed item carries **why**: "you say this 9× more than everyday English", "said in 14 months",
  "most by …". Show it in the UI (tooltip / small line) in EN and ZH.
- ✕ (hide) feeds back into the engine as a correction and is respected everywhere.

### 4.2 Performance budgets (measure with `npm run bench` and a 500k-message synthetic chat)

- Engine build on 123k messages: ≤ 1.5 s wall time in a Worker, and no main-thread frame > 50 ms.
  Report the times before and after.
- 500k messages: finishes, heap < 300 MB, and the UI stays responsive (`test:glitch` / `test:stress` style).
- Cached per `dataGen()`. Reopening Memories costs O(1). A correction (✕) re-ranks in < 100 ms without a
  full rebuild.
- Every layer is stated with its Big-O in its header comment, the way the existing files do it.

## 5. Process (Lai's way of working: plan first)

1. **Phase 0, reproduce (no product code yet).**
   - Write `tests/gen-memory-gold.mjs`. It generates synthetic chats with known truth:
     - mixed EN/ZH at several ratios (90/10, 70/30, 50/50, 25/75);
     - planted "signature" phrases and nicknames in both languages (said often, by one person or in one year);
     - generic phrases of each language at normal rates;
     - laughing / crying / filler / smash;
     - spelling variants ("tmr / tmrw / tomorrow"), Traditional characters, Singlish and Cantonese;
     - code-switching inside a clause;
     - planted topics and chapters with dates.
   - Measure today's engine on it and write the numbers down. That is the baseline.
2. **Phase 1, the plan.** Write `docs/MEMCORE_PLAN.md`: each layer's algorithm, Big-O, bytes, what it
   replaces, the risks, and what you decided not to do and why. Then **stop and wait for Lai's approval**.
   "Continue" from Lai means execute the approved plan.
3. **Phase 2, the core** (`MemCore` + Worker) behind the existing pages. Old and new run side by side in
   tests only, to compare.
4. **Phase 3, migrate every feature** to `MemCore`: Our words, Numbers, the stats corner, Today, Story,
   Year in review, chapters, This day, Days. One commit per feature, each with its tests green.
5. **Phase 4, delete** the duplicate pipeline (`memTokens` / `_memBuildWords` word counting, if superseded)
   and every hand list the gold set proves redundant. Keep only the finite grammar prior.
6. **Phase 5, ship.**
   - All gates in `CLAUDE.md` ("Verification gates"), including `npm run lint`, `test:memedges`,
     `test:injection`, `test:a11y` and `bench` (append to `tests/bench-history.jsonl`).
   - Docs: ARCHITECTURE, DECISIONS (why this design, what failed), LEGACY_ISSUES, both manuals,
     RELEASE_NOTES (EN + ZH), and a HANDOVER entry at the top.
   - A PR to `main`, CI green on all shards. Do not merge yourself.

Every bug you fix gets a regression test that **failed before** the fix. Never claim a UI change works
from reading code: show the browser suite passing.

## 6. How "far more powerful" is measured (all on synthetic gold chats, in a new `test:memcore`)

| Measure | Target |
|---|---|
| Planted signature phrases in the top 15 of "Our words" (precision@15) | ≥ 0.85 in both languages |
| Junk in Words / Phrases (laughs, cries, filler, single letters, repeats) | 0 |
| Generic language phrases ranked above planted signature phrases | ≤ 1 in the top 15 |
| English share of the top 30 when English is 30 % of word tokens | between 20 % and 40 % |
| Spelling variants merged (tmr / tmrw / tomorrow, sooo / so) | ≥ 90 % |
| Planted chapter boundaries found within ±3 days | ≥ 80 % |
| Same input → same output (determinism) | 100 % |
| ✕ on a word: gone from every page | 100 % |
| 123k build time / main-thread longest task | report; ≤ 1.5 s / ≤ 50 ms |
| Byte delta of `whatsapp_viewer.html` | report; justify every embedded table |

Report the baseline (Phase 0) next to the result in the PR. If an algorithm does not beat what it replaces
on these numbers, say so and leave it out. Honest retractions are welcome here.

## 7. Do not

- Do not download, call or embed anything that needs the network. That includes "optional" model fetches.
- Do not show generated or summarised text as memories.
- Do not add streaks, badges, notifications or anything that nags.
- Do not reformat or restyle unrelated code. Keep edits minimal and targeted (the sources are about 20k lines).
- Do not reintroduce what `docs/DECISIONS.md` says failed.
- Do not commit real chat data or screenshots of real chats.
- Do not merge your own PR, and do not change the CSP without Lai's decision.

## 8. Teamwork

- **You (Gemini):** build, on a branch named `gemini/memcore-<date>`. Write the plan, then implement it in
  phases with a commit per step, and open the PR.
- **Claude Code:** reviews the PR independently. It runs every gate, reads the diff adversarially against
  the rules above, re-measures section 6, and checks a11y, phone widths and the injection suite. Its findings
  come back to you as PR review comments. Fix them or reply with your reasoning.
- **Lai:** approves the plan and decides what ships. Talk to Lai in Chinese. Write code, comments and
  commit messages in English.

When you finish a session, write the `docs/HANDOVER.md` entry so that the next model (Claude or Gemini) can
continue from the files alone.
