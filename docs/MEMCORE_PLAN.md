# MemCore Plan — One Offline Memory Engine under All of Memories

> Branch: `gemini/memcore-2026-12-04`
> Author: Gemini (reviewed by Claude Code, approved by Lai)
> Status: **Implemented & Verified** (Phases 0–5 complete on `gemini/memcore-2026-12-04`);
> reviewed after merge on 2026-12-12 — see **§6** for what was corrected and measured since.
> Where §1–§5 and §6 disagree, §6 is current.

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
- **Han segmentation**: 1-to-1 OpenCC T→S folding (preserving original surface slice for display), Apriori candidates ($n=2..4$), NPMI cohesion ($\ge 0.25$) + bidirectional branching entropy, Bloomfield free/bound DP cut, and **Kudo (2018) Unigram LM with soft Forward–Backward EM + pruning**, using `Intl.Segmenter('zh')` only as a weak prior ($\alpha = 0.5$). Since 2026-12-14 (§7) two steps after the Viterbi cut (`hanCut`): runs of 2–4 single characters the cut left behind become one word when the chat shows it is one (PMI ≥ 3, neighbour entropy ≥ 1, not two free parts, not mostly inside a longer run: 这周, 记下, 显卡), and a particle comes off a word (查了 → 查 了, 最好的 → 最好 的; 为了, 算了, 不过, 真的 … stay). A string the dictionary can spell is a phrase only if one part is a grammar character or a word said on its own (stricter Bloomfield rule).
- **Latin normalisation**: Case folding, elongation folding (`sooo` → `so`, stretched form recorded as style signal), accent folding (when chat writes both), inflections (since 2026-12-14, §7): suffix rules + a 95-form irregular table (went → go, bought → buy), joined only onto a form the chat itself says (stems ≥ 3 letters), two verb forms of an unsaid word join each other (booked + booking), `KEEP_APART` nouns never join a verb (meeting ≠ meet); the list shows each group in the form said most (finished, not finish). A possessive or contraction of a word is the word (mom's → mom) unless split with ≠.
- **Structural expressions**: Periodic 1–3 unit repeats (`呜呜呜呜`, `hahaha`, `5555`, `blablabla`, `呃呃`), keyboard walks (`asdfghjkl`), adjacent token repeats (`t t`, `bye bye`, `没事 没事`), and minimal non-periodic laugh/cry anchors (`lol`, `lmao`, `qaq`, `tt`, `笑死`, `笑哭`) routed exclusively to `expressions`, never Words/Phrases.
- **Big-O**: $O(C + C_{\text{Han}} \cdot L_{\max} \cdot R_{\text{EM}})$ ($C_{\text{Han}} \le 4\text{M}, L_{\max}=4, R_{\text{EM}}=2$).

### L1 · Shared Integer-Coded Counts & Bounded Co-occurrence
- **Algorithm**: Single-pass `Int32Array` token & surface streams, global/per-person (top 12)/per-year/per-month DF & TF, `firstMsgIdx` (O(1) lookup for Daily `said` lens), `aloneCnt`/`clauseStartCnt`/`clauseEndCnt` for both EN & ZH, `langTokens` per script, and bounded window-$\pm 3$ sparse symmetric co-occurrence over top $V_{\text{vec}} \le 1600$ words ($\text{nnz} \le 200\text{k}$, < 4 MB RAM).
- **Big-O**: $O(T)$.

### L2 · Multi-Word Expressions & Nesting
- **Algorithm**: Apriori-pruned 2–4 token phrases (integer keys; EN, ZH, and code-switched EN+ZH). Filtered by NPMI ($\ge 0.15$), weakest-split **Dunning $G^2$** significance ($G^2 \ge 6.63, O > E$) + t-score, bidirectional branching entropy freedom (whole-clause set expressions exempt), **C-value nesting suppression** (Frantzi, Ananiadou & Mima 2000), and phrase-family grouping ("see you tomorrow / later / soon").
- **Big-O**: $O(T \cdot 3 + P \log P)$.

### L3 · On-Device Semantics (No Download, 100% Deterministic)
- **Algorithm**: Shifted PPMI ($\text{shift} = \log 2$) + **Deterministic Randomized Truncated SVD** (Halko, Martinsson & Tropp 2011) with seeded `mulberry32` test matrix $\Omega$, rank $d = 64$, sketch $l = 72$, $q = 1$ power iteration, and pure-JS Jacobi eigendecomposition of the $l \times l$ core. Row $L_2$-normalised `Float32Array(V_vec * 64)` ($\le 768\text{ KB}$).
- **Behavioural variant discovery (feedback to L0/L1)**: Consonant-skeleton / subsequence match (`tmr/tmrw → tomorrow`, `ltr → later`), SymSpell 1-delete typos (`definately → definitely`), phonetic voicing pairs (`tapau/dabao`, `walau/walao`), verified by L3 cosine similarity + low in-message co-occurrence ($< 5\%$), respecting user's `apart` corrections (`≠`). Supplemented by a minimal 57-group multi-word/cross-script acronym prior (`gm`, `gn`, `ty`, `ily`, `gtg`, `omw`, `dbq`, `3q`, `冇问题`) that is also user-splittable via `≠`.
- ~~Distant emotion probe~~ — removed 2026-12-12 (computed, never shown; its F1 = 1.0 was measured on emoji the generator planted). §6.
- **Big-O**: $O(\text{nnz} \cdot l \cdot (2q+1) + V_{\text{vec}} \cdot l^2)$ (~40–80 ms in Worker).

### L4 · "Yours" vs. "The Language"
- **Embedded background prior (`tools/prior/embed.mjs`)**:
  - Source: Hermit Dave FrequencyWords (OpenSubtitles 2018 spoken dialogue corpus; word lists **CC BY-SA 4.0** — corrected 2026-12-12, first labelled MIT by mistake; licence in `docs/licences/CC-BY-SA-4.0-FrequencyWords.txt`).
  - Contents: 5,000 EN words + 5,000 Simplified ZH words (OpenCC-folded) + 293 everyday conversational phrases (EN + ZH). The phrases and their probabilities are **written by hand**, not measured (they are used only to rank; §6 R3/R4).
  - Encoding: 1-byte quantized $\log_{10} p$ bucketed lines, `deflate-raw` level 9 + base64 = **52.5 KB** (`53,736 B`).
- **Universal little words (both EN & ZH)**: Gerlach, Shi & Amaral (2019) temporal information $I(w) = (H_{\text{rand}}(w) - H(w)) / H_{\text{rand}}(w)$ + standalone ratio + clause-end ratio applied equally to **both** Han and Latin tokens, paired with a single finite closed-class grammar prior (~110 EN grammar words + ~100 ZH/Cantonese closed-class chars).
- **Salience**: Weighted log-odds with an informative Dirichlet prior (Monroe, Colaresi & Quinn 2008) against the embedded prior + closed-class grammar, and — since 2026-12-12 — against the reader's other kept chats (§6 R4; the "optional local other-chat TF" of the first plan was not built until then). The shown ratio was a per-message rate over a per-word probability (5,611×); it is now per token, exact prior entries only, < 100× (§6 R3).
- **Bilingual balance** (Our words only since 2026-12-14): Independent within-language ranking + proportional quota merge with floor ($\ge 15\%$ word-token share guarantees proportional representation in top lists), plus compact `All / 中文 / English` filter pills when bilingual ($\ge 10\%$ each). The *most said* lists (words, frequent phrases, a person's, a year's) are in plain count order — messages that say each item, both languages in one list — and the pills only filter them (DECISIONS 2026-12-14; `test:memcore` M4, M19).
- **Big-O**: $O(V + P + W \cdot B)$ ($W \le 4000, B \le 400$).

### L5 · Time, Chapters & Representative Moments
- **Joint Volume + Topic Chapters**: Combines weekly Poisson volume cost with daily L3 topic-vector cosine-divergence + ±14-day boundary refinement (targeting ±3-day accuracy on topic shifts even when message volume stays flat). Since 2026-12-12: **PELT** once + the best ≤ 10 chapters over its cut points (§6 R5), not the penalty raised until ≤ 9 cuts.
- **Representative Moments**: since 2026-12-12 **SIF** message vectors + **facility-location** greedy selection over ≤ 120 candidates (§6 R1), replacing LexRank + MMR ($n \le 60$, λ = 0.7), while keeping `chatMeta.story.seen` least-recently-seen rotation.
- **Big-O**: Chapters $O(W \cdot |R| + m^2 d + K m^2)$; moments $O(n^2 d + k n^2)$, $n \le 120$.

### L6 · One API (`memCore()` / `memCoreReady()`)
- Methods: `words()`, `salientWords()`, `phrases()`, `sent()`, `emoji()`, `expressions()`, `topics(range, k)`, `chapters()`, `salientMoments(candIdxs, k)`, `why(item)`, `canonicalOf(word)` (`similar()` removed 2026-12-12).
- Every listed item carries a localised `why` explanation (EN + ZH via `t()`).
- Compatibility adapters (`memWords()`, `wordStats()`, `computeTopWords()`) delegate directly to `MemCore`.

## 4. What This Replaces & Deletes (Phase 4)

- **Deleted pipelines**: `_wsBuild` (`41-word-stats.js`), duplicate regex rescan in `memYearMore` (`40-year-review.js`). `_memBuildWords` now only adapts MemCore.
- **Deleted hand tables**: `_MEM_SOUND`, `_memNotAPhrase`, `_WS_STOP`, `_WS_FUNC`, `_WS_KEEP`, `_WS_START_EDGE`, `_WS_END_EDGE`, and the large `_WS_LEX_SRC` (~150 entries).
- **Still there (correction, 2026-12-12 — this list first said they were deleted):** `memTokens`, `WORD_STOP`, `_MEM_EDGE_STOP` (burst topics before MemCore is ready; relabelled by MemCore when it is), `_memFirstSaidScan` (a first use in a hidden message), `computeTopWords` (the word cloud when the reading fails), the rhythm-only chapter partition in `memChapters` (before MemCore is ready). Removing them was proposed and retracted (§6 R6).
- **Kept**: Single finite closed-class grammar prior (EN + ZH/Cantonese) and compact ~25-entry multi-word/cross-script acronym prior (user-splittable via `≠`).

## 5. Risks & What We Decided NOT to Do

- **No WASM / WebGPU**: Pure JS + TypedArrays in a Blob Worker hits ≤ 1.5 s on 123k with zero CSP weakening (`'wasm-unsafe-eval'` avoided) and zero Safari/Firefox risk.
- **No Biterm Topic Model (BTM) Gibbs sampling**: On 123k–500k messages, iterative collapsed Gibbs sampling over biterms risks exceeding the 1.5 s budget and introduces sampling variance. Deterministic Shifted-PPMI + Randomized SVD ($d=64$) + spherical clustering + Monroe $G^2$/log-odds labeling gives 100% determinism in < 80 ms.
- **No generative text**: Every chapter label, topic chip, and moment is real chat words or real messages.
- **Risk — `Intl.Segmenter` inside Blob Workers on older browsers**: Guarded with `typeof Intl !== 'undefined' && typeof Intl.Segmenter === 'function'` check and clean pure-character Unigram EM fallback.
- **Risk — Existing test internals (`_mem.wsRaw`)**: `test:memedges` X19/X20/X22 inspect `_mem.wsRaw` for `ids`, `up`, `words`, `learnt`, `learntLittle`; `MemCore` exposes lightweight read-only projections on `_mem.wsRaw` so all 178 `memedges` checks stay green without duplicating computation.

## 6. Review of 2026-12-12 (Claude Code) — what was corrected, and measured

A full read of the engine with probes (held-out everyday phrases, a 25-year chat, the "why"
lines, 123k) found seven problems; each got a check in `test:memcore` that failed first.

| | Finding | Refinement | Check | Before → after |
|---|---|---|---|---|
| R1 | Moments 3–5 untypical (MMR λ = 0.7 a guess) | SIF vectors (Arora et al. 2017, first PC removed) + facility location (Lin & Bilmes 2011, 1 − 1/e) over ≤ 120 | M15 mean typicality percentile of picks 2–5 (≤ 50) | 61.7 → **46.8** |
| R2 | `topics()` / moments re-cut text with another segmenter (红糖姜茶 → 红糖\|姜\|茶; 24 of the top 200 ZH words unreachable) and mixed token / message counts | the Worker returns every message's word ids (CSR `msgTokOff` / `msgTok`), token counts on both sides | M16 红糖姜茶 among 2024's topics | absent → **first** |
| R3 | "× more than everyday" was not a measurement (5,611×, 22,347×) | per token, exact prior entries, < 100×; words otherwise; phrases never vs "everyday" | M17 multiples > 100 / phrases vs everyday (gold) | 107 / 25 → **0 / 0** |
| R4 | Everyday phrases the hand list lacks rank as "yours" (held-out: 5 of 15) | the reader's other kept chats as a measured background (count sketch beside the kept text; Monroe log-odds; min of both z) | M3h generic in top 15 / signatures | 5 / 10 → **0 / 12** (alone: reported) |
| R5 | 25 years → 2 chapters (β raised until ≤ 9 cuts), 645 ms | PELT once + the best ≤ 10 over its cuts (segment neighbourhood); merged chapters sum centroids | M18 chapters / cuts within ±7 d / L5 time | 2 / 1 of 1 / 645 ms → **10 / 9 of 9 / 132 ms** |
| R6 | (proposed) fallbacks before MemCore is ready | **retracted**: no visible swap in four chats; they are first paint / failure / hidden-message paths | — | — |
| R7 | Emotion probe and `similar()` computed, never shown | removed | M10, every suite | — |

Unchanged gates (gold): M1 0.875 / 1.000 / 0.933, M2 0, M3 0, M4 33 % / 33 %, M5 90 %, M6 3/3
(0-day error), M7 identical, M8 0 leaks (36 ms), M11–M14 pass. **123k (M9):** build 522 →
**499 ms**, longest frame 19 → **17 ms**, heap 68.1 → **70.8 MB** (+2.5 MB: the per-message word
ids). Considered and not taken: FPOP (needs a one-dimensional cost; ours has a 64-d topic term),
CROPS (all penalties — more than a fixed number of chapters needs), pretrained Chinese
segmenters (LLM-WS, ACL 2025; PLM probing, EMNLP 2023 — need model weights: a download or tens of
MB, against rule 1).

Sources: Killick, Fearnhead & Eckley 2012 (arXiv 1101.1438); Haynes, Eckley & Fearnhead 2017
(CROPS, arXiv 1412.3617); Rigaill 2015 (pDPA, arXiv 1004.0887); Maidstone et al. 2017 (FPOP,
arXiv 1409.1842); Lin & Bilmes 2011 (ACL P11-1052); Arora, Liang & Ma 2017 (SIF, ICLR);
Erkan & Radev 2004 (LexRank, arXiv 1109.2128); Monroe, Colaresi & Quinn 2008 (Political
Analysis 16:372).

## 7. What you say most (2026-12-14, Claude Code with four agents)

Lai compared Numbers → What you say most with an Android stats app Lai had used before: one
list, Chinese and English together, by count, "完美地识别了最 commonly used word". Ours
interleaved the languages by their share of the chat and discounted uneven words, cut
查了 / 问了 as words and showed "check" for a chat that says "checked". Decisions (grill-me with
Lai, then "全部按照你最推荐的方法来做", "全面升级所有的engine"): one list in count order
(messages that say the word), pills only filter; no single Chinese characters; grammar words
removed by a short visible list (`WORD_GRAMMAR_SRC`), not by learnt little words; English forms
one word shown as said most. A chat with a known answer (`generateWordTruth`) is the test (M19).

**Chinese — measured, not assumed.** Six methods on three corpora (People's Daily with its gold
segmentation, 15k real colloquial reviews against jieba, the gold chat), scratch only:

| Method | PD seg F1 | reviews P@60 vs jieba | gold: coinages / pieces / verb+了 |
|---|---|---|---|
| L0 as it was | 0.740 | 0.83 | 10 / 0 / 9 |
| **L0 + single-character merge + particle split (shipped)** | **0.754** | **0.83** | **10 / 0 / 0** |
| `Intl.Segmenter` alone | 0.751 | 0.82 | 2 / 马拉 拉面 干线 红糖 / 8 |
| n-gram discovery 1–4 (cohesion + freedom + keep longest; Lai's idea, Matrix67 2012) | 0.572 | 0.80 | 10 / 0 / 0 |
| TopWORDS-style EM + likelihood-ratio pruning (Deng et al. 2016) | 0.547 | 0.60 | 10 / 末去爬山 / 0 |
| TopWORDS + ICU boundary prior (TopWORDS-Seg-like) | 0.635 | 0.73 | 10 / 去爬山 / 0 |

Pure discovery looked best on a top-60 list and lost on whole-sentence segmentation; L0 already
is discovery with the dictionary as a weak prior. Cost of the two steps: L0 +10–25 % at worst,
123k build 539–584 ms (M9 ≤ 1,500).

**English.** Inflection merges against lemminflect's table over the 5,000 commonest words:
P 97.5 % → 99.2 %, R 74.3 % → 90.7 %; gold chat 100 % / 40 % → 100 % / 100 %. Comparatives
(-er / -est) stay off: +0.9 recall for letter → let, summer → sum, better → bet.

**Results (`test:memcore`).** M19 on the word-truth chat: top 20 = the truth (p20 1.0), every
count exact, 马拉松 / 红糖姜茶 / 晚安胖胖 / 小土豆 whole, no pieces, no grammar words, finished /
cooking shown as said most, the pills filter the same list, each person's list in count order
(0.9 / 1.0). M19g on the gold chat: verb + 了 in the top 60, 7 → 0; in count order. M4 in count
order at 90/10 … 25/75; Our words keeps its balance (33 %). Every earlier check unchanged
(M15 46.6 after keeping Our words' pool separate — review finding 3).

**Review (reviewer agent) — fixed:** ≠ on a possessive now keeps it; a year's words use the
list's words and unit; the word pool keeps the list's words and Our words' words as two sets
(M15 had drifted to 50.7); stems ≥ 3 letters (fred ≠ fr); two forms of an unsaid word join
only as verb forms (tires ≠ tired); an everyday word put back together is not "your chat's own"
(R3); 不得了 / 活着 / 来着 keep their particle.

**Left as found:** 问问 is cut 再问|问 (not a run of single characters); a chat with no
`Intl.Segmenter` keeps L0's own discovery (the shipped steps on bare characters score 0.40);
"ok", "yeah", "没有", "知道" now appear in the list (Q4: they are not grammar words); "到了"
inside a clause now ends on 了, so such phrases count only as whole clauses.

Sources: Matrix67, "互联网时代的社会语言学：基于SNS的文本数据挖掘" (2012); Deng, Bol, Li & Liu,
PNAS 113:2016 (TopWORDS); Pan, Sun & Deng, ACL 2022 (TopWORDS-Seg); Magistry & Sagot 2012
(nVBE); Kudo 2018 (Unigram LM); jieba 0.42.1 dictionary and snownlp 0.12.3 corpora (measurement
only, never in the repo).

## 8. Every word with its count; a dictionary for Chinese; planted-truth audits (2026-12-15)

Lai asked why counting the most-said words is hard ("谢谢" is 谢谢 however long the sentence).
A demo on a 31-sentence chat showed both sides: plain 2–4-character counting gives 谢你 539 and
马拉 / 拉松 366 beside the words (so a cut is needed), and the engine counted 40 words right but
listed 12 — the `wordIn` rule hid the rest. Lai approved three steps: (1) the list without
`wordIn`, (2) a pronoun is a word of its own (我知道 → 我 + 知道), (3) whole words stay whole
(好久不见, 红糖姜茶); then "尽你的全力 … 哪怕这个是 20 MB … 科学地使用多个agents" and three
agents to verify, "因为memories的engine是最重要的东西".

**Step 3 measured (agent A1, MemCore's own code in Node; F1 of word segmentation):**

| Prior | Weibo | MSR | PD | gold chats | size |
|---|---|---|---|---|---|
| none (before) | .723 | .805 | .749 | 红糖姜茶 / 你在干嘛 broken | — |
| jieba ≤ 4 characters, f ≥ 4 | .812 | .863 | .877 | loses 好久不见 (f = 3) | 0.93 MB |
| **jieba ≤ 4 characters (shipped)** | **.824** | **.874** | **.867** | **pass** | **2.16 MB** |

PD is not independent (jieba was built partly from it). The dictionary (MIT, `tools/zhdict`,
`src/scripts/46-mem-zhdict.js`) is inflated once on the main thread, passed to the Worker, and
trimmed to the words this chat's characters can spell; mixed with the chat's own words
(λ 0.3), rare entries (f < 10) need the chat's support, compounds the chat only says together
stay whole (K2). Chats under 200 characters are cut by the dictionary too. Without
`DecompressionStream` the engine runs exactly as before (re-measured equal).

**English (agent A2):** AGID as a veto on the suffix rules (472 stems, 5.6 KB, `tools/infl`),
73 more irregular forms, stretch rules (good ≠ god, soon ≠ son, yesss shown as typed). Pairwise
merges vs lemminflect, P / R %: top 5k 99.1 / 95.0 → 99.1 / 96.7; 50k 91.3 / 95.7 → 92.1 / 97.2.

**Planted-truth audit (agent V1)** on a pair, a group and a concert chat with known answers:
9 of 11 findings fixed (who says what by a Benjamini–Hochberg cut; chapter words in one unit;
bursts against the higher one-sided baseline: 7 → 1 on the pair chat, the true one; a pronoun
+ time word no phrase; topics α0 1000; a year's own words; "mostly X" over everyone; a phrase
frame counts its members). **Walk-through (agent V2)** of every page in both languages: 8 visible
problems, all fixed (memedges X24). **Parser:** "just left" is speech (parser B7).

**Tests:** `test:memcore` M20 (the 31-sentence chat, byte for byte), M21 (a natural two-year
chat with a known answer), M22 (English as said), M23 (V1's findings), M24 (whole words, the
dictionary); all failed before their fix.

**Cost (123k messages, 3 runs):** MemCore build 584 → 697 ms (longest frame 19 → 31 ms);
load 1012–1161 ms (was 1165–1334); Memories heap 59.5 → 71.2 MB; file 4.58 → 6.59 MB
(`test:emoji` E3 ≤ 8 MB).

**Left as found:** heads are lower case ("i'll", "coffee"); "chang" (a surname) can join
"change"; a phrase frame can be ≤ 3 % low (417 for 427); a 123k all-Chinese chat takes about
11–12 s in the Worker (it did before; +8 %); every chat here is synthetic or public text.

## 9. Counting, labels and speed (2026-12-16 and 2026-12-22)

**Counts (M25):** a phrase frame counts distinct messages (`_mcFrameMsgs`, one O(T) pass per
frame, cached per raw build); "who says what" takes away only the shortest listed phrases that
hold a word. **Odd chats:** compounds join from 3 times in every chat; the abbreviation rule never
takes a whole pinyin syllable (`test:memstress`, 47 shapes).

**Dictionary (M26):** unpacked in the Worker, and only for a chat with Han text.

**Labels (M27):** `WORD_LABEL_SRC` (time words, replies) goes to the Worker as `input.labels` and
serves the simple labels on the main thread too, so Today's card and the engine agree. Those words
are never a month's word or a day's topic; in "What you say most" they keep their place and count.

**One job (L-104):** a job owns its Worker; `_mcStopWorker` settles the promise of a stopped run.

**Speed:** the engine was not the slow part (about 135k messages, 82k of them Chinese: 3.1 s in the
Worker on an idle machine; the 11–12 s in §8 were measured on a busy one). The pages were; see
DECISIONS 2026-12-22. The engine now starts once Today is drawn (`memWarm`), so its result is
usually there when another page is opened.

Longest freeze when a page opens, ms, before (`4ab3a8e`) → after (`4dc171d`); medians of 5 pairs
taking turns, `tests/e2e/mem-freeze.mjs`; 0 = nothing of 50 ms or more:

| | 25 years, computer | 25 years, CPU ÷ 4 | 123k, computer | 123k, CPU ÷ 4 |
|---|---|---|---|---|
| Numbers, right after Memories opens | 1,265 → 52 | 5,809 → 210 | 790 → 0 | 3,167 → 119 |
| Numbers, first open | 547 → 0 | 2,633 → 192 | 370 → 0 | 1,479 → 98 |
| Numbers, again | 592 → 0 | 3,202 → 224 | 355 → 0 | 1,692 → 65 |
| Story, first open | 833 → 152 | 5,417 → 883 | 215 → 0 | 795 → 167 |
| Story, again | 339 → 117 | 1,683 → 567 | 130 → 0 | 573 → 92 |
| Days, first open | 319 → 0 | 1,893 → 228 | 0 → 0 | 173 → 119 |
| Days, again | 279 → 0 | 1,825 → 155 | 0 → 0 | 123 → 82 |
| Our words, first open | 0 → 0 | 180 → 209 | 0 → 0 | 59 → 57 |

Numbers opened within a second of Memories still has to count (0.5–0.7 s on a computer, 2.6–3.8 s at
÷ 4), but the page answers meanwhile. Memory really held after all pages (after full collections;
an earlier reading with one `gc()` was garbage, ±10 MB): 123k 39.4–39.6 MB before and after, 25
years 27.4 → 27.8 MB. Left: Story of 25 years at ÷ 4 (0.88 s), mostly layout of its 300 months.

