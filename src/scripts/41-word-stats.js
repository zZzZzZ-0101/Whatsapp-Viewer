/* ============================================================
   WHAT YOU SAY MOST (2026-12-04). Lai: "your most commonly used word is too
   simple … it doesn't recognise the most used word, the most used emoji, or
   the most used 'bla bla bla' … in a real chat the most used words are not
   so simple." A real chat is not a book: people laugh in a dozen spellings
   (haha, hahahaha, 哈哈哈, lol, ㅋㅋㅋ, wkwk, 555), stretch words (sooo,
   noooo), repeat them (bye bye, bla bla bla, 好好好), say whole messages
   again and again ("ok", "on my way", "good night"), write Chinese without
   spaces, mix languages in one line, and put skin tones, flags and joined
   emoji (👨‍👩‍👧) that are several code points but one picture.

   One sliced pass over the messages, then counting on integer ids:
     tokens     — clauses (split at punctuation) of lower-cased NFC tokens;
                  Han, kana, Thai, Lao, Khmer and Myanmar text through
                  Intl.Segmenter (dictionary word breaks), everything else a
                  Unicode word pattern. Links, e-mail addresses and @mentions
                  are not words.
     laughs     — recognised before anything else and counted as one family
                  with their spellings; they never become "words".
     stretched  — a letter run of 3+ folds to 2 ("soooo" → "soo"), so every
                  stretch of a word counts as that word; the stretched
                  spellings are listed on their own.
     words      — total uses; stop words of ~12 languages, the little
                  particles (lah, leh, 啦, 吧, よ…: listed on their own),
                  numbers and single Han characters left out.
     phrases    — 2–4 words in a row inside one clause, counted once per
                  message (document frequency), Apriori-pruned: a 3-word
                  phrase is counted only where both of its 2-word halves
                  occur in ≥ 3 messages, a 4-word phrase only where both
                  3-word halves do. A shorter phrase is dropped when a
                  longer one holds ≥ 75 % of its uses ("see you" inside
                  "see you tomorrow"). A 2-word phrase needs a word that is
                  not a stop word; a longer one a word that is not a pronoun,
                  article or preposition ("on my way" yes, "what are you" no).
     sent most  — whole short messages (≤ 30 characters), normalised (case,
                  spaces, end punctuation, stretched letters); emoji-only
                  messages belong to the emoji.
     emoji      — Intl.Segmenter graphemes: 👍🏽, 🇸🇬, 👨‍👩‍👧, 1️⃣ count as the one
                  picture they are (variation selectors ignored); emoji next
                  to each other are counted as combinations ("🙏🏻❤️", "😂😂😂").
     repeats    — the same word 2+ times in a row ("bye bye", "no no no"),
                  one word repeating its own syllable ("blablabla"), the
                  same Han character 3+ times ("好好好"; 2 is ordinary word
                  formation: 妈妈, 谢谢).
   Everything for the whole chat and for each of the three people who said
   most. What is never counted: events (calls, notices…), deleted messages,
   hidden copies, hidden periods, files' names; the reader's hidden words
   (✕) are out of every list.

   Cost: O(T) for T tokens (one Map lookup per token, then integer keys),
   O(B + B₃) for the bigram and Apriori-pruned trigram/4-gram tables, then
   O(k log k) to rank the k candidates. Memory: an Int32 token stream and
   the tables; the stream and the tables are dropped when the reading is
   done (what is kept: the counts per word, the phrases that can be shown).
   Runs in slices of ~25 ms (the page stays responsive) and only when the
   Numbers page asks; cached per chat and corrections. The reader's ✕ is
   applied afterwards, when the lists are made (_wsBoards), so it takes a
   line away at once without reading the chat again.
   ============================================================ */
const _WS_SEGSCRIPT = /[\u0E00-\u0EFF\u1000-\u109F\u1780-\u17FF\u3040-\u30FF\u3400-\u9FFF\uF900-\uFAFF]/;
const _WS_ONECHAR = /^[\u0E00-\u0EFF\u1000-\u109F\u1780-\u17FF\u3040-\u30FF\u3400-\u9FFF\uF900-\uFAFF]$/;
const _WS_NOISE = /https?:\/\/\S+|www\.\S+|\S+@\S+\.\S+|@\u2068[^\u2069]*\u2069|@[\p{L}\p{N}_.+-]+|\u2068|\u2069/giu;
const _WS_EMOJI_ALL = /[\p{Extended_Pictographic}\p{Regional_Indicator}\uFE0F\u20E3\u200D\u{1F3FB}-\u{1F3FF}]/gu;
const _WS_HIRA = /^[\u3040-\u309F\u30FC]+$/;
const _WS_CLAUSE = /[.,!?;:，。！？；：、…"“”()（）\[\]【】{}<>《》\n\r\t|\/\\*_#=+~～·•]+/;
const _WS_WORD = /[\p{L}\p{N}][\p{L}\p{M}\p{N}']*/gu;
/* A token that is a laugh, in the spellings of the chats this viewer has
   met: haha / hehe / hihi / lol / lmao / rofl / jaja / jeje / jsjs (es) /
   kkkk (pt) / www (ja) / wkwk (id) / xaxa (el) / ахах (ru) / ههه (ar) /
   חחח (he) / ㅋㅋ ㅎㅎ (ko) / 555 (th) / xd. */
const _WS_LAUGH = /^(?:a?(?:h+a+){2,}h*|(?:h+e+){2,}h*|(?:h+i+){2,}h*|l+o+l+[sz]*|lmf?a+o+|rofl+|(?:j+a+){2,}j*|(?:j+e+){2,}j*|(?:js){2,}j?|k{3,}|w{3,}|(?:wk){2,}w?k*|(?:x+a+){2,}|а?(?:х+а+){2,}х*|ه{3,}|ח{3,}|[ㅋㅎ]{2,}|5{3,}|x+d+)$/u;
const _WS_HANLAUGH = /[哈呵嘻嘿]{2,}/g;
const _WS_LAUGHMOJI = /\u{1F602}|\u{1F923}|\u{1F606}|\u{1F639}/gu;      // 😂 🤣 😆 😹
/* Laughs in one message, by the same rules as the word engine (the Laughs
   tile and the side-by-side table use it, so the numbers agree). O(length). */
function wsLaughCount(tx) {
  const s = tx.toLowerCase();
  let n = (s.match(_WS_HANLAUGH) || []).length + (s.match(_WS_LAUGHMOJI) || []).length;
  _WS_WORD.lastIndex = 0;
  let w;
  while ((w = _WS_WORD.exec(s))) if (_WS_LAUGH.test(w[0].replace(/'+$/, ''))) n++;
  return n;
}
const _WS_PARTICLES = new Set(['lah', 'leh', 'lor', 'loh', 'meh', 'sia', 'hor', 'liao', 'mah', 'wor', 'nia', 'bah', 'yaar', 'yar',
  '啦', '嘛', '咯', '喔', '哦', '呀', '啊', '吧', '呢', '噢', '哇', '嘞', '喇', '囉', '啰', '咧', '喲', '哟', '呐', '嗯', '嘅', '咩', '囖', 'よ', 'ね', 'わ', 'さ', 'な']);
/* Stop words beyond WORD_STOP (English + Chinese, 10-numbers-albums.js):
   contractions and chat filler, then compact lists for Malay/Indonesian,
   Spanish, Portuguese, French, German, Italian, Dutch, Turkish, Russian,
   Japanese and more Chinese (traditional too). The most frequent function
   words only: enough that the list is about what a chat is about. */
const _WS_STOP = new Set(('i\'m im i\'ve i\'ll i\'d you\'re you\'ve you\'ll it\'s that\'s there\'s what\'s don\'t doesn\'t didn\'t can\'t won\'t isn\'t aren\'t wasn\'t haven\'t let\'s ' +
  'youre thats theres whats doesnt didnt cant wont isnt arent wasnt havent ' +
  'ha ok okk oki okie okies okey kk k would could there here because cause cos coz gonna wanna gotta like oh ah eh uh um hmm hmmm mm u ur r pls plz thx ya yah yea yeh ' +
  'something anything nothing much many every ever may might must shall while yet would\'ve got ' +
  'yang dan di ke dari itu ini aku saya kamu awak dia kita kami mereka tak tidak nak mau dah sudah ada dengan untuk pun lagi je jer kan apa ni tu nya juga sama kalau tapi atau boleh akan masih saja aja gak ga nggak udah ' +
  'de la que el en los se del las un por con una su para es al lo como más pero sus le ya fue este ha sí porque esta son muy sin ser también me hay todo nos eso esto yo mi te tu qué ' +
  'do da em um para é com não uma os no na mais as dos ao ele das seu sua ou quando muito já eu só pelo isso ela você vc essa nem meu minha tá pra pq tb ' +
  'le et les des du une est pour qui dans par plus pas au sur ne ce il je nous vous ils elle mais ou mon ma mes ton ta avec c\'est j\'ai ça ca aux été être fait tout bien oui non moi toi cette ces très ' +
  'der die das und zu den von ist nicht mit es sich auf für ein eine als auch dem an er sie ich du wir ihr wie aber noch nach bei um aus wenn nur was oder hat haben bin bist sind war mal ja nein doch schon kann mir mich dich dir uns im zum dass hier jetzt ' +
  'di il che per è non sono mi si ho ma ti con io del della cosa anche più gli sei nel questo poi sì già ' +
  'het een van ik te dat je niet op aan met voor ook er maar om dan zijn wat nog bij ze al wel we kan als hij mijn jij heb naar dit nu nee hoe ' +
  've bir bu ne için ben sen biz siz ama çok gibi mi mı daha var yok şey ile evet değil kadar sonra şimdi ' +
  'и в не на я что он с как а то все она так его но да ты к у же вы за бы по только мне было вот от меня еще нет о из ну ли если уже или там это мы тебя ' +
  'です ます この その それ これ ない ある いる する から まで こと もの よう ので けど でも だけ ' +
  '我的 你的 他的 她的 就是 还是 没有 不是 一下 现在 然后 知道 觉得 已经 这样 那样 一样 的话 时候 不要 不会 可能 应该 真的 这么 那么 还有 其实 而且 或者 一起 有点 一点 只是 只有 是不是 有没有 要不要 ' +
  '這個 那個 什麼 怎麼 為什麼 沒有 這樣 現在 覺得 已經 時候 還是 還有 這麼 那麼 應該 我們 你們 他們 一個').split(' '));
/* Words that make a phrase hollow when they are all it has ("what are you"). */
const _WS_FUNC = new Set(('i you he she it we they me him her us them my your his its our their a an the and or but of to in on at for with from by ' +
  'is are was were be been am do does did have has had will would can could should this that these those what which who how when where why ' +
  'so not no if then just there here it\'s i\'m don\'t u ur as all any ' +
  '的 了 是 在 我 你 他 她 它 们 和 也 就 都 不 有 这 那 吗 呢 吧 啊 我们 你们 他们').split(' '));
const _WS_START_EDGE = new Set(['the', 'a', 'an', 'and', 'or', 'but', 'of', 'that', 'which', 'is', 'are', 'was', 'were', '的', '和']);
const _WS_END_EDGE = new Set(['the', 'a', 'an', 'and', 'or', 'but', 'of', 'to', 'in', 'on', 'at', 'by', 'for', 'with', 'from', 'my', 'your', 'his', 'her', 'our', 'their', 'is', 'are', 'was', 'were', 'be', 'i', 'if', 'that', 'so', 'the', '的', '和', '在', '是']);
const _WS_SKIP_KINDS = new Set(['location', 'omitted', 'pending', 'view-once', 'deleted', 'poll', 'contact', 'vcard']);
const _WS_EMOJI_TEST = /[\p{Extended_Pictographic}\p{Regional_Indicator}\u20E3]/u;
const _WS_ISEMOJI = /\p{Extended_Pictographic}|\p{Regional_Indicator}|\u20E3/u;
const _WS_PUNCT_ENDS = /^[\s.!?~,。！？～…'"]+|[\s.!?~,。！？～…'"]+$/g;
let _wsGraph;
function _wsGraphemes() {
  if (_wsGraph === undefined) { try { _wsGraph = new Intl.Segmenter(undefined, { granularity: 'grapheme' }); } catch (_) { _wsGraph = null; } }
  return _wsGraph;
}
/* "soooo" → "soo": a letter run of 3+ folds to 2, in scripts that stretch
   (Latin, Greek, Cyrillic; not digits — 555 is a laugh — and not Han, where
   好好好 is a repeat). _wsUnstretch then decides "soo" → "so" when the chat
   itself writes "so" (O(length) per stretched word). */
const _WS_RUN3 = /([\p{Script=Latin}\p{Script=Greek}\p{Script=Cyrillic}])\1\1/u;
const _WS_RUNS = /([\p{Script=Latin}\p{Script=Greek}\p{Script=Cyrillic}])\1{2,}/gu;
function _wsFold(w) { return _WS_RUN3.test(w) ? w.replace(_WS_RUNS, '$1$1') : w; }
/* The spellings a folded word could stand for: every doubled letter singled
   in turn, then all of them ("noo" → "no"; "goood" → "good" stays "good"). */
function _wsSingles(w) {
  const out = [];
  for (let k = 0; k + 1 < w.length; k++) if (w[k] === w[k + 1] && /\p{L}/u.test(w[k])) out.push(w.slice(0, k) + w.slice(k + 1));
  const all = w.replace(/(\p{L})\1/gu, '$1');
  if (all !== w && !out.includes(all)) out.push(all);
  return out;
}
/* Merge stretched keys of a counter into the plain spelling the chat uses
   more (O(keys × length)). */
function _wsUnstretch(map, stretchedKeys) {
  for (const k of stretchedKeys) {
    if (!map.has(k)) continue;
    let best = null, bn = 0;
    for (const c of _wsSingles(k)) { const n = map.get(c) || 0; if (n > bn) { bn = n; best = c; } }
    if (best) { map.set(best, bn + map.get(k)); map.delete(k); }
  }
}
/* An emoji as it should be drawn: without variation selectors as a key,
   with U+FE0F back on a lone character that would otherwise be text (❤). */
function _wsEmojiShow(k) {
  if (k.indexOf('\u20E3') > 0) return k.replace('\u20E3', '\uFE0F\u20E3');           // keycaps
  return [...k].length === 1 && !/\p{Emoji_Presentation}/u.test(k) ? k + '\uFE0F' : k;
}
/* Words joined back: no space next to Han, kana, Thai… (they are written without). */
function _wsJoin(ws) {
  let s = '';
  for (const w of ws) s += (s && !(_WS_SEGSCRIPT.test(s[s.length - 1]) || _WS_SEGSCRIPT.test(w[0])) ? ' ' : '') + w;
  return s;
}

/* A small counter for string keys: the whole chat (all) and up to three people (by). */
function _wsCtr() { return { all: new Map(), by: [new Map(), new Map(), new Map()] }; }
function _wsAdd(c, g, key, n = 1) {
  c.all.set(key, (c.all.get(key) || 0) + n);
  if (g >= 0) c.by[g].set(key, (c.by[g].get(key) || 0) + n);
}
function _wsTop(map, k, min = 1, skip) {
  const out = [];
  for (const [key, n] of map) if (n >= min && !(skip && skip(key))) out.push([key, n]);
  out.sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1));
  return out.slice(0, k);
}

/* The reading depends on the chat and its corrections, but not on the words
   the reader left out (✕): those are applied when the lists are made
   (_wsBoards, O(V + phrases)), so a ✕ takes a line away at once instead of
   reading the chat again. The key: this chat + its corrections without
   `words` (hashed, O(size of the corrections)). */
function _wsBaseKey() {
  const c = corrStore(false);
  // Empty lists and the format number are left out, so "no corrections yet"
  // and "an empty store made by the first ✕" are the same key.
  const rest = {};
  if (c) for (const k of Object.keys(c)) {
    const v = c[k];
    if (k === 'words' || k === 'v' || (v && typeof v === 'object' && !Object.keys(v).length)) continue;
    rest[k] = v;
  }
  const s = JSON.stringify(rest);
  return `${state.loadGen}|${s.length}|${cyrb53(s)}`;
}
function wordStatsReady() {
  const gen = dataGen();
  if (_mem.ws && _mem.wsGen === gen) return _mem.ws;
  if (_mem.wsRaw && _mem.wsRawKey === _wsBaseKey()) { _mem.ws = _wsBoards(_mem.wsRaw, hiddenWords() || new Set()); _mem.wsGen = gen; return _mem.ws; }
  return null;
}
function wordStats() {
  const ready = wordStatsReady();
  if (ready) return Promise.resolve(ready);
  const gen = dataGen(), key = _wsBaseKey();
  if (_mem.wsJob && _mem.wsJobGen === gen) return _mem.wsJob;
  _mem.wsJobGen = gen; _mem.wsPct = 0;
  _mem.wsJob = _wsBuild(gen).then(raw => {
    if (_mem.wsJobGen === gen) _mem.wsJob = null;
    if (raw && gen === dataGen()) { _mem.wsRaw = raw; _mem.wsRawKey = key; }
    return raw ? wordStatsReady() : null;
  }).catch(e => {
    console.error('[numbers] word statistics failed', e);
    if (_mem.wsJobGen === gen) _mem.wsJob = null;
    return null;
  });
  return _mem.wsJob;
}

async function _wsBuild(gen) {
  const model = memModel();
  const msgs = state.messages, N = msgs.length;
  const seg = _memSegmenter(), graph = _wsGraphemes();
  const pct = p => { _mem.wsPct = p; const el = document.getElementById('st-say-pct'); if (el) el.textContent = t('st.say.reading', { pct: p }); };
  let t0 = performance.now();
  const ok = i => {
    const m = msgs[i];
    if (!_memSaid(m) || m.isDeleted || _WS_SKIP_KINDS.has(m.kind)) return '';
    const k = model.msgDay[i] - model.d0;
    if (k < 0 || k >= model.D || model.hid[k]) return '';
    return memOwnText(m);
  };
  // The three people who said most (by counted messages): O(n).
  const per = new Map();
  for (let i = 0; i < N; i++) if (ok(i)) per.set(msgs[i].sender, (per.get(msgs[i].sender) || 0) + 1);
  const people = [...per.entries()].sort((a, b) => b[1] - a[1]).map(x => x[0]);
  const shown = people.length > 1 ? people.slice(0, 3) : [];
  const groupOf = new Map(shown.map((p, g) => [p, g]));

  const laughs = _wsCtr(), repeats = _wsCtr(), stretched = _wsCtr(), particles = _wsCtr(), sent = _wsCtr(), emoji = _wsCtr(), combos = _wsCtr();
  const laughN = [0, 0, 0, 0];               // all, then per person
  const sentStretched = new Set(), wordStretched = new Set();
  // @mentions by name ("@Mei Ling"): the names of this chat, longest first.
  const names = [...new Set(state.senders.concat(state.senders.map(n => getResolvedDisplayName(n) || n)))].filter(Boolean).map(n => '@' + n.toLowerCase()).sort((a, b) => b.length - a.length);
  const ids = new Map(), words = [];
  let stream = new Int32Array(1 << 16), len = 0;
  const push = v => { if (len === stream.length) { const x = new Int32Array(len * 2); x.set(stream); stream = x; } stream[len++] = v; };
  const msgG = [];                           // group of each tokenised message (−1: someone else)
  const idOf = w => { let id = ids.get(w); if (id === undefined) { id = words.length; ids.set(w, id); words.push(w); } return id; };

  for (let i = 0; i < N; i++) {
    if ((i & 63) === 63 && performance.now() - t0 > 24) {          // slices of ~25 ms, whatever the text
      pct(Math.round(i / N * 85));
      await yieldToUI();
      if (gen !== dataGen()) return null;
      t0 = performance.now();
    }
    const raw = ok(i);
    if (!raw) continue;
    const g = groupOf.has(msgs[i].sender) ? groupOf.get(msgs[i].sender) : -1;
    let s = raw.normalize('NFC');
    // Emoji, as pictures (graphemes), and the ones sent side by side.
    if (graph && _WS_EMOJI_TEST.test(s)) {
      let run = [];
      const flush = () => {
        if (run.length >= 2) {
          const same = run.every(e => e === run[0]);
          if (same) _wsAdd(combos, g, run[0].repeat(Math.min(3, run.length)));
          else if (run.length <= 4) _wsAdd(combos, g, run.join(''));
        }
        run = [];
      };
      for (const { segment: gr } of graph.segment(s)) {
        if (_WS_ISEMOJI.test(gr) && !/^[0-9#*\u00A9\u00AE\u2122]$/.test(gr)) {   // © ® ™ written as text are not emoji
          const k = gr.replace(/\uFE0F/g, '');
          _wsAdd(emoji, g, k);
          if (_WS_LAUGHMOJI.test(k)) { _wsAdd(laughs, g, k); laughN[0]++; if (g >= 0) laughN[g + 1]++; }
          _WS_LAUGHMOJI.lastIndex = 0;
          run.push(_wsEmojiShow(k));
        } else if (!/^\s$/.test(gr)) flush();
      }
      flush();
    }
    // The whole message, when short: what is sent again and again.
    if (s.length <= 30) {
      const k0 = s.toLowerCase().replace(/\s+/g, ' ').replace(_WS_PUNCT_ENDS, ''), key = _wsFold(k0);
      if (key !== k0) sentStretched.add(key);
      if (key && !/https?:|www\./.test(key) && key.replace(/[\p{Extended_Pictographic}\p{Regional_Indicator}\p{Emoji_Modifier}\p{M}\u200D\u20E3\s]/gu, '') ) _wsAdd(sent, g, key);
    }
    s = s.toLowerCase();
    if (s.indexOf('@') >= 0) for (const nm of names) if (s.indexOf(nm) >= 0) s = s.split(nm).join(' ');
    if (graph && _WS_EMOJI_TEST.test(s)) s = s.replace(_WS_EMOJI_ALL, ' ');
    if (s.indexOf('@') >= 0 || s.indexOf('http') >= 0 || s.indexOf('www.') >= 0 || s.indexOf('\u2068') >= 0) s = s.replace(_WS_NOISE, ' ');
    if (s.indexOf('’') >= 0) s = s.replace(/’/g, "'");
    // Han laughs (哈哈哈) and repeats (好好好) before the segmenter splits them.
    if (_WS_SEGSCRIPT.test(s)) {
      s = s.replace(_WS_HANLAUGH, m => { _wsAdd(laughs, g, m); laughN[0]++; if (g >= 0) laughN[g + 1]++; return ' , '; });
      s = s.replace(/(\p{Script=Han})\1{2,}/gu, (m, c) => { _wsAdd(repeats, g, c + c + c); return ' , '; });
    }
    msgG.push(g);
    for (const part of s.split(_WS_CLAUSE)) {
      if (!part.trim()) continue;
      const toks = [];
      if (seg && _WS_SEGSCRIPT.test(part)) { for (const x of seg.segment(part)) if (x.isWordLike) toks.push(x.segment); }
      else { _WS_WORD.lastIndex = 0; let w; while ((w = _WS_WORD.exec(part))) toks.push(w[0].replace(/^'+|'+$/g, '')); }
      let prev = '', reps = 1;
      const endRun = () => {
        if (reps >= 2 && prev && !/^\d+$/.test(prev)) _wsAdd(repeats, g, Array(Math.min(3, reps)).fill(prev).join(' '));
      };
      for (const w0 of toks) {
        if (!w0) continue;
        if (_WS_LAUGH.test(w0)) {
          _wsAdd(laughs, g, w0); laughN[0]++; if (g >= 0) laughN[g + 1]++;
          endRun(); prev = ''; reps = 1; push(-1); continue;     // a laugh ends a phrase
        }
        const w = _wsFold(w0);
        if (w !== w0) { wordStretched.add(w); _wsAdd(stretched, g, w0); }
        if (_WS_PARTICLES.has(w)) _wsAdd(particles, g, w);
        else if (/^(\p{L}{2,4})\1{2,}$/u.test(w)) _wsAdd(repeats, g, w);   // blablabla, nonono
        if (w === prev) { reps++; continue; }              // "bla bla bla" is one "bla" (and a repeat)
        endRun(); prev = w; reps = 1;
        push(idOf(w));
      }
      endRun();
      push(-1);
    }
    push(-2);
  }
  const V = words.length;
  // "soo" → "so", "okk" → "ok" where the chat writes the plain spelling more:
  // every stretched id points at its plain one, in the stream too.
  const canon = new Int32Array(V);
  {
    const raw = new Int32Array(V);
    for (let x = 0; x < len; x++) if (stream[x] >= 0) raw[stream[x]]++;
    for (let id = 0; id < V; id++) canon[id] = id;
    for (const w of wordStretched) {
      const id = ids.get(w);
      let best = -1, bn = 0;
      for (const c of _wsSingles(w)) { const j = ids.get(c); if (j !== undefined && raw[j] > bn) { bn = raw[j]; best = j; } }
      if (best >= 0) canon[id] = best;
    }
    if (wordStretched.size) for (let x = 0; x < len; x++) if (stream[x] >= 0) stream[x] = canon[stream[x]];
  }
  // Whole messages: "soo tired" → "so tired" word by word where the chat
  // writes the plain word, then the whole message's own plain spelling.
  for (const m of [sent.all, ...sent.by]) {
    for (const k of sentStretched) {
      const n = m.get(k);
      if (!n) continue;
      const k2 = k.split(' ').map(x => { const id = ids.get(x); return id === undefined ? x : words[canon[id]]; }).join(' ');
      if (k2 !== k) { m.set(k2, (m.get(k2) || 0) + n); m.delete(k); }
    }
    _wsUnstretch(m, sentStretched);
  }
  // Words: total uses, everyone and each person.
  const cnt = [new Int32Array(V), new Int32Array(V), new Int32Array(V), new Int32Array(V)];
  {
    let q = 0, g = msgG[0];
    for (let x = 0; x < len; x++) {
      const v = stream[x];
      if (v === -2) { g = msgG[++q]; continue; }
      if (v < 0) continue;
      cnt[0][v]++;
      if (g >= 0) cnt[g + 1][v]++;
    }
  }
  const isStop = new Uint8Array(V), isFunc = new Uint8Array(V), okWord = new Uint8Array(V);
  for (let id = 0; id < V; id++) {
    const w = words[id];
    const stop = WORD_STOP.has(w) || _WS_STOP.has(w);
    isStop[id] = stop ? 1 : 0;
    isFunc[id] = _WS_FUNC.has(w) || _MEM_EDGE_STOP.has(w) ? 1 : 0;
    okWord[id] = !stop && !_WS_PARTICLES.has(w) && !/^[\d']+$/.test(w) && !_WS_ONECHAR.test(w) && !_WS_HIRA.test(w) && [...w].length >= 2 ? 1 : 0;
  }
  if (gen !== dataGen()) return null;
  pct(86);
  await yieldToUI();
  t0 = performance.now();

  // Phrases: document frequency (once per message), Apriori-pruned. Keys
  // are integers: a 2-word phrase a·V+b, a 3-word one (its first two words'
  // phrase)·V+c, a 4-word one (its first three's)·V+d — no strings built.
  const MIN = 3;
  const K = [null, null, new Map(), new Map(), new Map()];
  const PH = { toks: [], n: [new Int32Array(1024), new Int32Array(1024), new Int32Array(1024), new Int32Array(1024)], last: new Int32Array(1024) };
  const tokGood = new Uint8Array(V);
  for (let id = 0; id < V; id++) tokGood[id] = cnt[0][id] >= MIN && !/^\d+$/.test(words[id]) ? 1 : 0;
  const freq = p => p !== undefined && PH.n[0][p] >= MIN;
  const p2 = (a, b) => K[2].get(a * V + b);
  const p3 = (a, b, c) => { const x = p2(a, b); return x === undefined ? undefined : K[3].get(x * V + c); };
  const pidOf = tk => (tk.length === 2 ? p2(tk[0], tk[1]) : tk.length === 3 ? p3(tk[0], tk[1], tk[2]) : undefined);
  for (let n = 2; n <= 4; n++) {
    let q = 0, g = msgG[0], cs = 0;          // cs: start of the current clause
    for (let x = 0; x < len; x++) {
      if ((x & 0xFFF) === 0xFFF && performance.now() - t0 > 24) {
        pct(86 + Math.round(((n - 2) + x / len) / 3 * 13));
        await yieldToUI();
        if (gen !== dataGen()) return null;
        t0 = performance.now();
      }
      const v = stream[x];
      if (v === -2) { g = msgG[++q]; cs = x + 1; continue; }
      if (v === -1) { cs = x + 1; continue; }
      if (x - cs + 1 < n) continue;
      let good = true;
      for (let k = x - n + 1; k <= x; k++) if (!tokGood[stream[k]]) { good = false; break; }
      if (!good) continue;
      let key;
      if (n === 2) key = stream[x - 1] * V + v;
      else if (n === 3) {
        const ab = p2(stream[x - 2], stream[x - 1]);
        if (!freq(ab) || !freq(p2(stream[x - 1], v))) continue;
        key = ab * V + v;
      } else {
        const abc = p3(stream[x - 3], stream[x - 2], stream[x - 1]);
        if (!freq(abc) || !freq(p3(stream[x - 2], stream[x - 1], v))) continue;
        key = abc * V + v;
      }
      let p = K[n].get(key);
      if (p === undefined) {
        p = PH.toks.length; K[n].set(key, p); PH.toks.push(Array.from(stream.subarray(x - n + 1, x + 1)));
        if (p === PH.last.length) {
          const grow = a => { const y = new Int32Array(a.length * 2); y.set(a); return y; };
          PH.last = grow(PH.last); PH.n = PH.n.map(grow);
        }
        PH.last[p] = -1;
      }
      if (PH.last[p] !== q) { PH.last[p] = q; PH.n[0][p]++; if (g >= 0) PH.n[g + 1][p]++; }
    }
    if (gen !== dataGen()) return null;
    await yieldToUI();
    t0 = performance.now();
  }
  stream = null;
  const phraseOk = toks => {
    if (_WS_START_EDGE.has(words[toks[0]]) || _WS_END_EDGE.has(words[toks[toks.length - 1]])) return false;
    if (toks.length === 2) return toks.some(v => !isStop[v]);
    return toks.some(v => !isFunc[v]);
  };
  // Only the phrases that can be shown are kept (the rest, and the key maps,
  // are let go): each with its counts and, for 3–4 words, the two shorter
  // phrases inside it (as indexes into the kept list, −1 when not kept).
  const keep = new Int32Array(PH.toks.length).fill(-1), ph = [];
  for (let p = 0; p < PH.toks.length; p++) if (PH.n[0][p] >= MIN && phraseOk(PH.toks[p])) { keep[p] = ph.length; ph.push({ toks: PH.toks[p], n: [PH.n[0][p], PH.n[1][p], PH.n[2][p], PH.n[3][p]], l: -1, r: -1 }); }
  for (const x of ph) {
    if (x.toks.length < 3) continue;
    const l = pidOf(x.toks.slice(0, -1)), r = pidOf(x.toks.slice(1));
    if (l !== undefined) x.l = keep[l];
    if (r !== undefined) x.r = keep[r];
  }
  _mem.wsPct = 100;
  return { V, words, ids, cnt, okWord, ph, shown, sent, emoji, combos, laughs, laughN, repeats, stretched, particles, MIN };
}

/* The lists, with the words the reader left out (✕) taken away: words,
   phrases holding one, and any list line that is one. O(V log V + c·L). */
function _wsBoards(raw, hidden) {
  const { V, words, ids, cnt, okWord, ph, shown, sent, emoji, combos, laughs, laughN, repeats, stretched, particles, MIN } = raw;
  const hidId = new Uint8Array(V);
  for (const w of hidden) { const id = ids.get(w); if (id !== undefined) hidId[id] = 1; }
  const skip = k => hidden.has(k);
  const phraseText = toks => _wsJoin(toks.map(v => words[v]));
  const ok = ph.map(x => !x.toks.some(v => hidId[v]) && !hidden.has(phraseText(x.toks)));
  // A shorter phrase living ≥ 75 % inside a longer one gives way to it: O(c).
  const inside = new Uint8Array(ph.length);
  ph.forEach((x, p) => {
    if (!ok[p]) return;
    for (const sub of [x.l, x.r]) if (sub >= 0 && x.n[0] >= 0.75 * ph[sub].n[0]) inside[sub] = 1;
  });
  const board = (gi) => {
    const c = cnt[gi];
    const w = [];
    for (let id = 0; id < V; id++) if (okWord[id] && !hidId[id] && c[id] >= (gi ? 2 : MIN)) w.push(id);
    w.sort((a, b) => c[b] - c[a]);
    const weight = p => ph[p].n[gi] * (1 + 0.25 * (ph[p].toks.length - 2));
    const ranked = [];
    for (let p = 0; p < ph.length; p++) if (ok[p] && !inside[p] && ph[p].n[gi] >= MIN) ranked.push(p);
    ranked.sort((a, b) => weight(b) - weight(a));
    // Two phrases sharing all but one word ("我们去老地方" / "去老地方吧") are
    // one phrase said two ways: the one ranked first speaks for both. O(k²·L), k ≤ 15.
    const top = [];
    const shares = (x, y) => {
      const need = Math.min(x.length, y.length) - 1;
      if (need < 2) return false;
      for (let i = 0; i + need <= x.length; i++) {
        const sub = ',' + x.slice(i, i + need).join(',') + ',';
        if ((',' + y.join(',') + ',').includes(sub)) return true;
      }
      return false;
    };
    for (const p of ranked) { if (top.length >= 15) break; if (!top.some(q => shares(ph[p].toks, ph[q].toks))) top.push(p); }
    const sm = gi ? sent.by[gi - 1] : sent.all;
    const pick = ctr => (gi ? ctr.by[gi - 1] : ctr.all);
    return {
      words: w.slice(0, gi ? 15 : 80).map(id => [words[id], c[id]]),   // 80: the word cloud below uses them too
      phrases: top.map(p => [phraseText(ph[p].toks), ph[p].n[gi]]),
      sent: _wsTop(sm, 15, MIN, skip),
      emoji: _wsTop(pick(emoji), 24, 1, skip).map(([k, n]) => [_wsEmojiShow(k), n]),
      combos: _wsTop(pick(combos), 8, 2),
      laughs: { n: laughN[gi], top: _wsTop(pick(laughs), 6) },
      repeats: _wsTop(pick(repeats), 8, 2, skip),
      stretched: _wsTop(pick(stretched), 8, 2, skip),
      particles: _wsTop(pick(particles), 8, MIN, skip),
    };
  };
  return { all: board(0), by: shown.map((name, g) => ({ name, b: board(g + 1) })) };
}

/* ---- The card on the Numbers page -------------------------------------- */
const _WS_TABS = ['words', 'phrases', 'sent', 'emoji', 'expr'];
function _wsList(list, opts = {}) {
  if (!list.length) return '';
  const max = list[0][1] || 1;
  return `<ol class="st-rank${opts.cls ? ' ' + opts.cls : ''}">` + list.map(([w, n]) => {
    const pct = Math.max(4, Math.round(n / max * 100));
    const show = truncateText(w, 40);
    return `<li><button type="button" class="mem-phrase" data-mem-search="${_ME(w)}" title="${_ME(t('mem.words.searchIt'))}">${_ME(show)}</button>` +
      `<span class="st-bar" aria-hidden="true"><i style="width:${pct}%"></i></span><span class="st-n">${n.toLocaleString()}</span>` +
      (opts.hide === false ? '' : memHideBtn('data-mem-hide-word', w, 'mem.words.hide')) + '</li>';
  }).join('') + '</ol>';
}
function _wsBody(b, tab) {
  const none = `<p class="mem-dim">${_ME(t('st.say.none'))}</p>`;
  if (tab === 'words') return _wsList(b.words.slice(0, 15)) || none;
  if (tab === 'phrases') return _wsList(b.phrases) || none;
  if (tab === 'sent') return _wsList(b.sent) || none;
  if (tab === 'emoji') {
    if (!b.emoji.length) return none;
    return '<div class="st-emoji">' + b.emoji.map(([e, n]) => `<button type="button" class="st-e" data-mem-search="${_ME(e)}" title="${_ME(t('analytics.wordTitle', { n: n.toLocaleString() }))}"><span class="st-e-g">${_ME(e)}</span><span class="mem-dim">${n.toLocaleString()}</span></button>`).join('') + '</div>' +
      (b.combos.length ? `<h4 class="st-sub">${_ME(t('st.say.combos'))}</h4>` + _wsList(b.combos, { cls: 'st-rank-emoji', hide: false }) : '');
  }
  let h = '';
  if (b.laughs.n) h += `<h4 class="st-sub">${_ME(t('st.say.laughs', { n: b.laughs.n.toLocaleString() }))}</h4>` + _wsList(b.laughs.top, { hide: false });
  if (b.repeats.length) h += `<h4 class="st-sub">${_ME(t('st.say.repeats'))}</h4>` + _wsList(b.repeats);
  if (b.stretched.length) h += `<h4 class="st-sub">${_ME(t('st.say.stretched'))}</h4>` + _wsList(b.stretched);
  if (b.particles.length) h += `<h4 class="st-sub">${_ME(t('st.say.particles'))}</h4>` + _wsList(b.particles);
  return h || none;
}
function statsSayInner() {
  const r = wordStatsReady();
  if (!r) return `<p class="mem-dim" id="st-say-pct" role="status">${_ME(t('st.say.reading', { pct: _mem.wsPct || 0 }))}</p>`;
  const tab = _WS_TABS.includes(_mem.stTab) ? _mem.stTab : 'words';
  const who = _mem.stWho >= 0 && _mem.stWho < r.by.length ? _mem.stWho : -1;
  const labels = { words: 'st.say.words', phrases: 'st.say.phrases', sent: 'st.say.sent', emoji: 'st.say.emoji', expr: 'st.say.expr' };
  let h = `<div class="mem-tabs st-tabs" role="tablist" aria-label="${_ME(t('st.say.title'))}">` + _WS_TABS.map(k =>
    `<button type="button" role="tab" class="mem-tab${k === tab ? ' on' : ''}" aria-selected="${k === tab}" data-st-tab="${k}">${_ME(t(labels[k]))}</button>`).join('') + '</div>';
  if (r.by.length) h += '<div class="mem-chips st-who">' + [-1, ...r.by.map((_, g) => g)].map(g =>
    `<button type="button" class="mem-chip${g === who ? ' on' : ''}" aria-pressed="${g === who}" data-st-who="${g}">${_ME(g < 0 ? t('mem.words.tabAll') : _stName(r.by[g].name))}</button>`).join('') + '</div>';
  return h + `<div class="st-say-body" role="tabpanel">${_wsBody(who < 0 ? r.all : r.by[who].b, tab)}</div>`;
}
/* The card; starts the reading when it is not done yet, and fills itself in
   when it is (if the Numbers page is still the one open). */
function statsSay() {
  if (!wordStatsReady()) wordStats().then(r => {
    const el = document.getElementById('st-say');
    if (el) el.innerHTML = r ? statsSayInner() : `<p class="mem-dim">${_ME(t('st.say.none'))}</p>`;   // a failed reading says so
    // The word cloud lower on the page: the engine's words, or (if the
    // reading failed) the plain count.
    const cloud = document.getElementById('an-cloud');
    if (cloud && !cloud.firstChild) cloud.innerHTML = anWordCloud(r ? r.all.words.slice(0, 80) : computeTopWords(80));
  });
  return `<h3 class="mem-h3">${_ME(t('st.say.title'))}</h3><p class="mem-lead">${_ME(t('st.say.lead'))}</p><div class="an-card st-say" id="st-say">${statsSayInner()}</div>`;
}
$('an-body').addEventListener('click', e => {
  const el = e.target.closest('[data-st-tab],[data-st-who]');
  if (!el) return;
  if (el.dataset.stTab) _mem.stTab = el.dataset.stTab;
  if (el.dataset.stWho !== undefined) _mem.stWho = parseInt(el.dataset.stWho, 10);
  const box = document.getElementById('st-say');
  if (!box) return;
  box.innerHTML = statsSayInner();
  const again = box.querySelector(el.dataset.stTab ? `[data-st-tab="${el.dataset.stTab}"]` : `[data-st-who="${el.dataset.stWho}"]`);
  if (again) again.focus();
});
