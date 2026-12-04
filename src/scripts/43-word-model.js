/* ============================================================
   THE CHAT'S OWN WORD MODEL (2026-12-04). Lai: "I don't want something that
   collects every keyword. Build a model — from the algorithms you found,
   derive something new — that works out by itself which words and
   sentences are used often, instead of putting in the trillions of
   combinations, which is impossible … combine the most advanced algorithms
   into one layered model."

   So nothing here is a list of words. Every word, phrase and "little word"
   is learnt from the chat itself, in layers:

   L1  Candidates (Chinese, which has no spaces). Every run of Han characters
       is read for substrings of 2–MAXLEN (4) characters, Apriori-pruned (an
       n-character string is counted only where both of its (n−1)-character
       halves were seen ≥ MINF times), with each one's left and right
       neighbours. O(C · MAXLEN) for C characters.
   L2  New-word discovery: a string is a word of this chat when
         cohesion — it sticks together: the weakest split a|b has normalised
           PMI  log(p(w) / p(a)p(b)) / −log p(w)  ≥ COH (Church & Hanks 1990;
           Bouma 2009), and
         freedom — it moves freely: the entropy of the characters on its
           left and on its right (a message edge counts as a new neighbour
           each time) are both high (branching entropy: Harris 1955; Feng et
           al. 2004 "accessor variety"; Jin & Tanaka-Ishii 2006; the method
           behind 新词发现, Matrix67 2012).
       A fragment of a longer word fails freedom (after 何意 always comes 味);
       two words that merely meet fail cohesion; a string made only of pieces
       that each live freely elsewhere is a phrase, not a word (free and
       bound forms, Bloomfield 1933).
   L3  Segmentation that learns. The learnt words, the browser's dictionary
       words (Intl.Segmenter, a prior — standard vocabulary seen once still
       counts) and single characters make a unigram language model; every
       run is cut by Viterbi (the most probable cut, O(L · MAXLEN)), the
       words are counted again from those cuts and the model re-estimated —
       hard EM, EM_ROUNDS times (Ge, Pratt & Smyth 1999; the unigram model of
       Kudo 2018). Words the cuts no longer use fall away by themselves.
   L4  Little words, learnt (wsLearnFunction): a word is "little" (也是, 都是,
       之前, the, just…) when it carries no information about WHEN it is
       said — its spread over the days is as even as if the chat's words
       were shuffled at random (Gerlach, Shi & Amaral 2019, "A universal
       information theoretic approach to the identification of stopwords":
       I(w) = H_random(w) − H(w)) — AND it never stands alone (a message or
       clause that is only that word). 晚安, 胖胖 or ok are said every day
       too, but on their own — so they stay; 也是 is glue.
   L5  Phrases (41-word-stats.js): 2–4 words in a row, cohesion (NPMI) and
       now also freedom at both ends (a phrase cut short has one fixed
       neighbour), the shorter giving way to the longer that holds it
       (C-value, Frantzi, Ananiadou & Mima 2000).
   L6  Ranking: messages that say it × evenness over time (1 − Gries' DP,
       2008, square-rooted), so one day of pasting cannot top a word said
       for years.

   Only grammar stays written down: a closed class of pronouns, particles
   and auxiliaries (finite in any language) as the prior for chats too
   short to learn from. Everything open — names, slang, new words, phrases —
   is learnt. Cost: L1–L3 O(C · MAXLEN · EM_ROUNDS) in slices, ~0.5 s per
   million characters; L4 O(W · B) for the W ≤ 4,000 most said words over
   B ≤ 400 periods.
   ============================================================ */
const WM_MAXLEN = 4, WM_MINF = 3, WM_COH = 0.25, WM_EM_ROUNDS = 2;
const _WM_HANRUN = /\p{Script=Han}+/gu;
const _WM_HAN1 = /^\p{Script=Han}$/u;

/* Learn from the chat's Han runs (strings), plus the dictionary's cuts of
   them. `slice()` yields to the page; returns null when cancelled. */
async function wmLearn(runs, seg, slice) {
  // ---- L1: characters, then n-grams, Apriori-pruned ----
  const cnt = new Map();
  let C = 0;
  const inc = (k, n = 1) => cnt.set(k, (cnt.get(k) || 0) + n);
  for (let r = 0; r < runs.length; r++) {
    if ((r & 1023) === 1023 && !(await slice())) return null;
    const s = runs[r];
    for (const ch of s) { inc(ch); C++; }
  }
  if (C < 200) return null;                               // too little Chinese to learn from: the dictionary alone
  for (let n = 2; n <= WM_MAXLEN; n++) {
    for (let r = 0; r < runs.length; r++) {
      if ((r & 511) === 511 && !(await slice())) return null;
      const s = runs[r];
      if (s.length < n) continue;
      for (let a = 0; a + n <= s.length; a++) {
        const w = s.substr(a, n);
        if (n > 2 && ((cnt.get(w.slice(0, -1)) || 0) < WM_MINF || (cnt.get(w.slice(1)) || 0) < WM_MINF)) continue;
        if (n === 2 && ((cnt.get(w[0]) || 0) < WM_MINF || (cnt.get(w[1]) || 0) < WM_MINF)) continue;
        inc(w);
      }
    }
  }
  // Neighbours of the candidates (n ≥ 2, seen ≥ MINF): left and right characters.
  const nbL = new Map(), nbR = new Map();
  const edge = { n: 0 };
  for (let r = 0; r < runs.length; r++) {
    if ((r & 511) === 511 && !(await slice())) return null;
    const s = runs[r];
    for (let n = 2; n <= WM_MAXLEN; n++) {
      for (let a = 0; a + n <= s.length; a++) {
        const w = s.substr(a, n);
        if ((cnt.get(w) || 0) < WM_MINF) continue;
        // A message edge is a new neighbour every time (it says nothing about what comes next).
        const l = a > 0 ? s[a - 1] : '\u0000' + (edge.n++), rr = a + n < s.length ? s[a + n] : '\u0000' + (edge.n++);
        let m = nbL.get(w); if (!m) nbL.set(w, (m = new Map())); m.set(l, (m.get(l) || 0) + 1);
        m = nbR.get(w); if (!m) nbR.set(w, (m = new Map())); m.set(rr, (m.get(rr) || 0) + 1);
      }
    }
  }
  const H = m => { let t = 0, h = 0; for (const v of m.values()) t += v; for (const v of m.values()) h -= v / t * Math.log(v / t); return h; };
  // ---- L2: cohesion and freedom ----
  const lp = w => Math.log((cnt.get(w) || 0.5) / C);
  const learnt = new Map();
  for (const [w, f] of cnt) {
    if (w.length < 2 || f < WM_MINF) continue;
    const lw = lp(w);
    let coh = Infinity;
    for (let k = 1; k < w.length; k++) coh = Math.min(coh, (lw - lp(w.slice(0, k)) - lp(w.slice(k))) / -lw);
    if (coh < WM_COH) continue;
    const fr = Math.min(H(nbL.get(w) || new Map()), H(nbR.get(w) || new Map()));
    // Enough freedom for how often it is seen (the entropy of f neighbours is at most log f).
    if (fr < Math.min(1.2, 0.6 * Math.log(f))) continue;
    learnt.set(w, f);
  }
  nbL.clear(); nbR.clear();
  // ---- L3: dictionary prior + learnt words → unigram model, Viterbi + hard EM ----
  const dict = new Map();
  if (seg) for (let r = 0; r < runs.length; r++) {
    if ((r & 511) === 511 && !(await slice())) return null;
    for (const x of seg.segment(runs[r])) if (x.isWordLike && x.segment.length <= WM_MAXLEN + 2) dict.set(x.segment, (dict.get(x.segment) || 0) + 1);
  }
  // Free or bound (Bloomfield's minimal free form): a learnt string whose
  // every dictionary piece also lives on its own elsewhere (我 | 继续 | 睡 | 啦,
  // each said at least as often outside it as inside) is a sequence of
  // words — a phrase, for L5 — not a word. A word has a bound piece, one that
  // hardly lives outside it: 何|意味, 阿|胖, 没|事, 们|俩, 么|么|哒.
  // Shortest first, so a longer string is tested against the shorter words
  // already settled. A dynamic programme over the cut points asks whether
  // the whole string can be cut into ≥ 2 units (a dictionary word, a learnt
  // word, a settled phrase or one character) that ALL live freely outside it
  // — at least 30 % of their uses elsewhere (你|也|说 is three words; 何意|味
  // is not). O(K · MAXLEN²).
  const phrases = new Set();
  const unit = x => x.length === 1 || dict.has(x) || learnt.has(x) || phrases.has(x);
  const freeOut = (x, f) => (cnt.get(x) || dict.get(x) || 0) - f >= Math.max(WM_MINF, 0.3 * f);
  for (const w of [...learnt.keys()].sort((x, y) => x.length - y.length)) {
    const f = learnt.get(w), L = w.length, ok = new Uint8Array(L + 1);
    ok[0] = 1;
    for (let i = 0; i < L; i++) {
      if (!ok[i]) continue;
      for (let j = i + 1; j <= L; j++) {
        if (j - i === L) continue;                       // the string itself is not a cut
        const x = w.slice(i, j);
        if (unit(x) && freeOut(x, f)) ok[j] = 1;
      }
    }
    // Or the dictionary already knows every piece: known words of two or more
    // characters with only grammar characters between them (谢谢|你,
    // 我|今天|很, 这种|事情, 早安|胖胖). A coinage keeps a piece no dictionary
    // has (阿|胖, 我们|俩, 冇|问题, 何|意味).
    if (!ok[L]) {
      const kn = new Uint8Array(L + 1);
      kn[0] = 1;
      for (let i = 0; i < L; i++) {
        if (!kn[i]) continue;
        for (let j = i + 1; j <= L; j++) {
          if (j - i === L) continue;
          const x = w.slice(i, j);
          if (x.length === 1 ? wmClosed(x) : dict.has(x) || learnt.has(x)) kn[j] = 1;
        }
      }
      if (kn[L]) ok[L] = 1;
    }
    if (ok[L]) { learnt.delete(w); phrases.add(w); }
  }
  let vocab = new Map();
  for (const [w, f] of dict) vocab.set(w, f);
  for (const [w, f] of learnt) vocab.set(w, Math.max(vocab.get(w) || 0, f));
  for (const [w, f] of cnt) if (w.length === 1) vocab.set(w, Math.max(vocab.get(w) || 0, Math.min(f, 1 + (dict.get(w) || 0))));
  let maxLen = 1;
  for (const w of vocab.keys()) if (w.length > maxLen) maxLen = w.length;
  let logp = null;
  const build = () => {
    let tot = 0;
    for (const v of vocab.values()) tot += v;
    logp = new Map();
    for (const [w, v] of vocab) logp.set(w, Math.log(v / tot));
    return Math.log(0.5 / tot);
  };
  let unk = build();
  for (let round = 0; round < WM_EM_ROUNDS; round++) {
    const next = new Map();
    for (let r = 0; r < runs.length; r++) {
      if ((r & 255) === 255 && !(await slice())) return null;
      for (const w of _wmCut(runs[r], logp, maxLen, unk)) next.set(w, (next.get(w) || 0) + 1);
    }
    // Words of more than one character the cuts no longer use fall away;
    // dictionary words keep a pseudo-count (the prior), single characters stay.
    vocab = new Map();
    for (const [w, f] of next) vocab.set(w, f + (dict.has(w) ? 0.5 : 0));
    for (const [w] of dict) if (!vocab.has(w)) vocab.set(w, 0.5);
    for (const [w, f] of cnt) if (w.length === 1 && !vocab.has(w)) vocab.set(w, Math.min(f, 0.5));
    unk = build();
  }
  // A learnt word: what the cuts use, of 2+ characters, that the dictionary did not have as one piece.
  const found = [];
  for (const [w, f] of vocab) if (w.length >= 2 && !dict.has(w) && f >= WM_MINF) found.push([w, f]);
  found.sort((a, b) => b[1] - a[1]);
  return { logp, maxLen, unk, found, chars: C };
}
/* The most probable cut of one Han run: Viterbi over the unigram model,
   O(L · maxLen). Unknown characters cost `unk`. */
function _wmCut(s, logp, maxLen, unk) {
  const L = s.length;
  if (L <= 1) return L ? [s] : [];
  const best = new Float64Array(L + 1).fill(-Infinity), from = new Int32Array(L + 1);
  best[0] = 0;
  for (let e = 1; e <= L; e++) {
    for (let k = 1; k <= maxLen && k <= e; k++) {
      const w = s.slice(e - k, e);
      let p = logp.get(w);
      if (p === undefined) { if (k > 1) continue; p = unk; }
      const v = best[e - k] + p;
      if (v > best[e]) { best[e] = v; from[e] = e - k; }
    }
  }
  const out = [];
  for (let e = L; e > 0; e = from[e]) out.push(s.slice(from[e], e));
  return out.reverse();
}
/* Cut a clause that may mix Han with other text: Han runs by the learnt
   model, the rest by the browser's segmenter (or as one piece). Returns
   [{ segment, index }] for the word-like pieces, in order. */
function wmSegment(model, seg, pt) {
  const out = [];
  let last = 0;
  const rest = (a, b) => {
    if (b <= a) return;
    const sub = pt.slice(a, b);
    if (seg) { for (const x of seg.segment(sub)) if (x.isWordLike) out.push({ segment: x.segment, index: a + x.index }); }
    else { const re = /[\p{L}\p{N}]+/gu; let m; while ((m = re.exec(sub))) out.push({ segment: m[0], index: a + m.index }); }
  };
  _WM_HANRUN.lastIndex = 0;
  let m;
  while ((m = _WM_HANRUN.exec(pt))) {
    rest(last, m.index);
    let at = m.index;
    for (const w of _wmCut(m[0], model.logp, model.maxLen, model.unk)) { out.push({ segment: w, index: at }); at += w.length; }
    last = m.index + m[0].length;
  }
  rest(last, pt.length);
  return out;
}

/* Chinese grammar, as a closed class of CHARACTERS (finite in the
   language, not a list of the chat's words): pronouns, demonstratives,
   numerals and measure words, locatives, the copula and auxiliaries,
   negation, adverbs of degree and scope, prepositions, conjunctions,
   question words and sentence particles. A word made of these alone (也是,
   都是, 我也, 这种, 之前, 一下) is grammar; one open character makes it a word
   (上帝, 我们俩, 好的). */
const _WM_CLOSED = new Set([...'的地得了着过是在有和与跟同及或而且但就都也还又再才只很太更最挺我你他她它您咱们这那哪此其每各某之所以因为如果虽然然后可要会能该把被给对向从往到于为个些种次件点下样么什怎谁儿里上前后中内外边面不没别无未吗呢吧啊呀啦嘛哦喔哈呐哇嗯欸诶一两几多少']);
function wmClosed(w) {
  if (!/^\p{Script=Han}+$/u.test(w)) return false;
  for (const ch of w) if (!_WM_CLOSED.has(ch)) return false;
  return true;
}
/* ---- L4: little words, learnt ----
   `counts[w][b]` occurrences of each of W words in B periods, `tot[b]` all
   words in each period, `alone[w]` messages where the word stands alone,
   `df[w]` messages that say it. → { little: Uint8Array(W), even: Float64Array(W) }
   where even = 1 − DP (Gries 2008). O(W · B). */
function wmLittleWords(counts, tot, alone, df, B) {
  const W = df.length, T = tot.reduce((a, b) => a + b, 0) || 1;
  const pi = Array.from(tot, x => x / T);
  const little = new Uint8Array(W), even = new Float64Array(W), info = new Float64Array(W);
  // E[(k/n) log(k/n)] for k ~ Binomial(n, π): Poisson terms when nπ is small,
  // the delta method (π log π + (1 − π)/2n) when it is large.
  const ex = (n, p) => {
    const lam = n * p;
    if (lam >= 12) return p * Math.log(p) + (1 - p) / (2 * n);
    let e = 0, pk = Math.exp(-lam);
    for (let k = 1; k <= 60; k++) { pk *= lam / k; if (k <= n) e += pk * (k / n) * Math.log(k / n); if (pk < 1e-12 && k > lam) break; }
    return e;
  };
  for (let w = 0; w < W; w++) {
    let n = 0;
    for (let b = 0; b < B; b++) n += counts[w * B + b];
    if (!n) continue;
    let h = 0, hn = 0, dp = 0;
    for (let b = 0; b < B; b++) {
      const c = counts[w * B + b];
      if (c) h -= c / n * Math.log(c / n);
      if (pi[b] > 0) hn -= ex(n, pi[b]);
      dp += Math.abs(c / n - pi[b]);
    }
    even[w] = Math.max(0, 1 - dp / 2);
    info[w] = hn > 0 ? Math.max(0, (hn - h) / hn) : 1;
    // Judged only where there is enough to judge by (said in ≥ 20 messages).
    // Conservative: said in ≥ 50 messages, spread as evenly as chance (under
    // 6 % of the information a word could carry about when) and almost never
    // alone. The caller keeps the chat's own coinages and names out of it.
    little[w] = df[w] >= 50 && info[w] < 0.06 && alone[w] / df[w] < 0.02 ? 1 : 0;
  }
  return { little, even, info };
}
