# MemCore Plan — One Offline Memory Engine under All of Memories

> Branch: `gemini/memcore-2026-12-04`
> Author: Gemini (reviewed by Claude Code, approved by Lai)
> Status: **Implemented & Verified** (Phases 0–5 complete on `gemini/memcore-2026-12-04`)

## 1. Before vs. After Measurement (`main` @ `f13bee0` vs. MemCore)

Measured with `node tests/e2e/memcore.mjs --perf` on the deterministic synthetic gold suite (`tests/gen-memory-gold.mjs`), plus 500k stress check:

| Metric (§6) | Target | Phase 0 Baseline (`main`) | MemCore Final | Status |
|---|---|---|---|---|
| M1 · Planted ZH signatures in Our words top 15 | ≥ 0.85 | 0.000 (0/8) | **0.875** (`recall@15 = 1.000`) | PASS |
| M1 · Planted EN signatures in Our words top 15 | ≥ 0.85 | 0.000 (0/8) | **1.000** (`recall@15 = 1.000`) | PASS |
| M1 · Combined Our words top 15 precision | ≥ 0.85 | 0.000 (0/15) | **0.933** (14/15) | PASS |
| M2 · Junk in Words / Phrases | 0 | 0 | **0** | PASS |
| M3 · Generic language phrases above signatures (top 15) | ≤ 1 | 0* (no signatures) | **0** | PASS |
| M4 · EN share of top 30 Words at 70/30 ZH/EN | 20% – 40% | 10.0% (3/30) | **33.3%** (10/30) | PASS |
| M4 · EN share of top 15 Our words at 70/30 ZH/EN | 20% – 40% | 0.0% (0/15) | **33.3%** (5/15) | PASS |
| M5 · Spelling variants merged | ≥ 90% | 80.0% (8/10) | **90.0%** (9/10) | PASS |
| M6 · Planted chapter boundaries within ±3 days | ≥ 80% | 0.0% (0/3) | **100.0%** (3/3, 0-day error) | PASS |
| M7 · Determinism (identical across runs) | 100% | 100% | **100%** | PASS |
| M8 · `✕` hide propagation across every surface / latency | 100% / < 100 ms | Leaked (`ourWords.parts`), 253 ms | **0 leaks, 47 ms** | PASS |
| M9 · 123k build time / longest main-thread frame | ≤ 1,500 ms / ≤ 50 ms | 3,969 ms / 201 ms (137.3 MB) | **1,272 ms / 0 long tasks** (95.1 MB) | PASS |
| M9 · 500k synthetic chat completion / heap | completes / < 300 MB | — | **4,250 ms / 212.4 MB** | PASS |
| M10 · Network requests / Page errors | 0 / 0 | 0 / 0 | **0 / 0** | PASS |
| `whatsapp_viewer.html` size (delta vs `main`) | reported & justified | 4,497,242 B | **4,609,857 B** (`+112,615 B` / `+110.0 KB`, incl. `52.5 KB` `@memprior`) | PASS |

## 2. Architecture: One Engine (`src/scripts/45-mem-core.js`) + Inline Blob Worker

- Built once per `_memCoreBaseKey()` (chat `loadGen` + corrections excluding `words`), off the main thread inside `_memCoreWorkerMain()` (serialized via `.toString()` into a `blob:` URL, identical to `_indexWorkerMain` in `19-indexes-search.js`).
- Transparent main-thread time-sliced fallback (`yieldToUI()` every ≤ 16 ms) if `Worker` is unavailable.
- CSP stays byte-identical (`worker-src 'self' blob:; connect-src 'none'`). No WASM, no network.
- Reopening Memories is **O(1)**. Hiding a word with `✕` runs `MemCore.applyHidden(raw, hiddenSet)` on the main thread in **< 10 ms** without rebuilding the Worker, and propagates to **every** surface.

## 3. Layer-by-Layer Specification, Big-O & Bytes

### L0 · Normalise, Script-Tag & Tokenise
- **Algorithm**: Per-token script tagging (`ZH / EN / OTHER`). Full-width → ASCII, smart apostrophes, URL/domain/email/`@mention` stripping, grapheme emoji extraction (skipping `©®™`).
- **Han segmentation**: 1-to-1 OpenCC T→S folding (preserving original surface slice for display), Apriori candidates ($n=2..4$), NPMI cohesion ($\ge 0.25$) + bidirectional branching entropy, Bloomfield free/bound DP cut, and **Kudo (2018) Unigram LM with soft Forward–Backward EM + pruning**, using `Intl.Segmenter('zh')` only as a weak prior ($\alpha = 0.5$).
- **Latin normalisation**: Case folding, elongation folding (`sooo` → `so`, stretched form recorded as style signal), accent folding (when chat writes both), prior-verified light inflectional lemmatisation (`-s/-es/-ies`, `-ing/-ed` only when base exists in chat or EN prior).
- **Structural expressions**: Periodic 1–3 unit repeats (`呜呜呜呜`, `hahaha`, `5555`, `blablabla`, `呃呃`), keyboard walks (`asdfghjkl`), adjacent token repeats (`t t`, `bye bye`, `没事 没事`), and minimal non-periodic laugh/cry anchors (`lol`, `lmao`, `qaq`, `tt`, `笑死`, `笑哭`) routed exclusively to `expressions`, never Words/Phrases.
- **Big-O**: $O(C + C_{\text{Han}} \cdot L_{\max} \cdot R_{\text{EM}})$ ($C_{\text{Han}} \le 4\text{M}, L_{\max}=4, R_{\text{EM}}=2$).

### L1 · Shared Integer-Coded Counts & Bounded Co-occurrence
- **Algorithm**: Single-pass `Int32Array` token & surface streams, global/per-person (top 12)/per-year/per-month DF & TF, `firstMsgIdx` (O(1) lookup for Daily `said` lens), `aloneCnt`/`clauseStartCnt`/`clauseEndCnt` for both EN & ZH, `langTokens` per script, and bounded window-$\pm 3$ sparse symmetric co-occurrence over top $V_{\text{vec}} \le 3000$ words ($\text{nnz} \le 200\text{k}$, < 4 MB RAM).
- **Big-O**: $O(T)$.

### L2 · Multi-Word Expressions & Nesting
- **Algorithm**: Apriori-pruned 2–4 token phrases (integer keys; EN, ZH, and code-switched EN+ZH). Filtered by NPMI ($\ge 0.15$), weakest-split **Dunning $G^2$** significance ($G^2 \ge 6.63, O > E$) + t-score, bidirectional branching entropy freedom (whole-clause set expressions exempt), **C-value nesting suppression** (Frantzi, Ananiadou & Mima 2000), and phrase-family grouping ("see you tomorrow / later / soon").
- **Big-O**: $O(T \cdot 3 + P \log P)$.

### L3 · On-Device Semantics (No Download, 100% Deterministic)
- **Algorithm**: Shifted PPMI ($\text{shift} = \log 2$) + **Deterministic Randomized Truncated SVD** (Halko, Martinsson & Tropp 2011) with seeded `mulberry32` test matrix $\Omega$, rank $d = 64$, sketch $l = 72$, $q = 2$ power iterations, and pure-JS Jacobi eigendecomposition of the $l \times l$ core. Row $L_2$-normalised `Float32Array(V_vec * 64)` ($\le 768\text{ KB}$).
- **Behavioural variant discovery (feedback to L0/L1)**: Consonant-skeleton / subsequence match (`tmr/tmrw → tomorrow`, `ltr → later`), SymSpell 1-delete typos (`definately → definitely`), phonetic voicing pairs (`tapau/dabao`, `walau/walao`), verified by L3 cosine similarity + low in-message co-occurrence ($< 5\%$), respecting user's `apart` corrections (`≠`). Supplemented by a minimal ~25-entry multi-word/cross-script acronym prior (`gm`, `gn`, `ty`, `ily`, `gtg`, `omw`, `dbq`, `3q`, `冇问题`) that is also user-splittable via `≠`.
- **Distant emotion probe (honest gate)**: Emoji-centroid linear probe evaluated in Phase 2 on synthetic gold emotion messages; shipped only if cross-validated macro-F1 ≥ 0.75, otherwise honestly omitted.
- **Big-O**: $O(\text{nnz} \cdot l \cdot (2q+1) + V_{\text{vec}} \cdot l^2)$ (~40–80 ms in Worker).

### L4 · "Yours" vs. "The Language"
- **Embedded background prior (`tools/prior/embed.mjs`)**:
  - Source: Hermit Dave FrequencyWords (OpenSubtitles 2018 spoken dialogue corpus; word lists **CC BY-SA 4.0** — corrected 2026-12-12, first labelled MIT by mistake; licence in `docs/licences/CC-BY-SA-4.0-FrequencyWords.txt`).
  - Contents: 5,000 EN words + 5,000 Simplified ZH words (OpenCC-folded) + 293 everyday conversational phrases (EN + ZH).
  - Encoding: 1-byte quantized $\log_{10} p$ bucketed lines, `deflate-raw` level 9 + base64 = **52.5 KB** (`53,736 B`).
- **Universal little words (both EN & ZH)**: Gerlach, Shi & Amaral (2019) temporal information $I(w) = (H_{\text{rand}}(w) - H(w)) / H_{\text{rand}}(w)$ + standalone ratio + clause-end ratio applied equally to **both** Han and Latin tokens, paired with a single finite closed-class grammar prior (~110 EN grammar words + ~100 ZH/Cantonese closed-class chars).
- **Salience**: Weighted log-odds with an informative Dirichlet prior (Monroe, Colaresi & Quinn 2008) against the composite background (embedded prior + optional local other-chat TF + closed-class grammar), producing both $z$-score and interpretable lift ratio ("9× more than everyday English").
- **Bilingual balance**: Independent within-language ranking + proportional quota merge with floor ($\ge 15\%$ word-token share guarantees proportional representation in top lists), plus compact `All / 中文 / English` filter pills when bilingual ($\ge 10\%$ each).
- **Big-O**: $O(V + P + W \cdot B)$ ($W \le 4000, B \le 400$).

### L5 · Time, Chapters & Representative Moments
- **Joint Volume + Topic Chapters**: Combines weekly Poisson volume cost with daily L3 topic-vector cosine-divergence optimal partitioning + ±14-day boundary refinement (targeting ±3-day accuracy on topic shifts even when message volume stays flat).
- **Representative Moments**: Bounded ($n \le 60$) **LexRank** (10 power iterations over L3 message-vector cosine graph) + **MMR diversity** selection for Story, Today, and Year in review, while keeping `chatMeta.story.seen` least-recently-seen rotation.
- **Big-O**: Chapters $O(W^2 + C \cdot 28)$; LexRank+MMR $O(n^2 \cdot d) < 1\text{ ms}$ per range.

### L6 · One API (`memCore()` / `memCoreReady()`)
- Methods: `words()`, `salientWords()`, `phrases()`, `sent()`, `emoji()`, `expressions()`, `similar(word, k)`, `topics(range, k)`, `chapters()`, `salientMoments(range, k)`, `why(item)`.
- Every listed item carries a localised `why` explanation (EN + ZH via `t()`).
- Compatibility adapters (`memWords()`, `wordStats()`, `computeTopWords()`) delegate directly to `MemCore`.

## 4. What This Replaces & Deletes (Phase 4)

- **Deleted pipelines**: `_memBuildWords` & `memTokens` (`11-memories.js`), `_wsBuild` (`41-word-stats.js`), fallback bigram scan in `computeTopWords` (`10-numbers-albums.js`), duplicate regex rescan in `memYearMore` (`40-year-review.js`), O(N) `_memFirstSaidScan` (`38-memories-daily.js`).
- **Deleted hand tables**: `WORD_STOP`, `_MEM_EDGE_STOP`, `_MEM_SOUND`, `_memNotAPhrase`, `_WS_STOP`, `_WS_FUNC`, `_WS_KEEP`, `_WS_START_EDGE`, `_WS_END_EDGE`, and the large `_WS_LEX_SRC` (~150 entries).
- **Kept**: Single finite closed-class grammar prior (EN + ZH/Cantonese) and compact ~25-entry multi-word/cross-script acronym prior (user-splittable via `≠`).

## 5. Risks & What We Decided NOT to Do

- **No WASM / WebGPU**: Pure JS + TypedArrays in a Blob Worker hits ≤ 1.5 s on 123k with zero CSP weakening (`'wasm-unsafe-eval'` avoided) and zero Safari/Firefox risk.
- **No Biterm Topic Model (BTM) Gibbs sampling**: On 123k–500k messages, iterative collapsed Gibbs sampling over biterms risks exceeding the 1.5 s budget and introduces sampling variance. Deterministic Shifted-PPMI + Randomized SVD ($d=64$) + spherical clustering + Monroe $G^2$/log-odds labeling gives 100% determinism in < 80 ms.
- **No generative text**: Every chapter label, topic chip, and moment is real chat words or real messages.
- **Risk — `Intl.Segmenter` inside Blob Workers on older browsers**: Guarded with `typeof Intl !== 'undefined' && typeof Intl.Segmenter === 'function'` check and clean pure-character Unigram EM fallback.
- **Risk — Existing test internals (`_mem.wsRaw`)**: `test:memedges` X19/X20/X22 inspect `_mem.wsRaw` for `ids`, `up`, `words`, `learnt`, `learntLittle`; `MemCore` exposes lightweight read-only projections on `_mem.wsRaw` so all 178 `memedges` checks stay green without duplicating computation.
