/* ============================================================
   WHAT YOU SAY MOST (2026-12-04). Lai: "your most commonly used word is too
   simple … it doesn't recognise the most used word, the most used emoji, or
   the most used 'bla bla bla' … in a real chat the most used words are not
   so simple." Then, the same day: "in reality the text and phrases may not
   be as simple as they seem … your algorithm may be too simple to cover all
   of them." Then: "I only care about Chinese and English … the other
   languages just the default one … but Chinese and English you need to take
   extra care." So English and Chinese (Simplified, Traditional, Cantonese,
   and the English of Malaysia and Singapore) have their own rules below;
   any other language is read by the general ones only (Unicode words,
   stretched letters, document frequency, phrases, emoji).

   A real chat is not a book: people laugh in many spellings (haha, lol,
   lmao, hhh, 哈哈哈, 嘻嘻, 233333, 笑死, xswl), write one word many ways (tmr,
   tmrw, tomorrow; thx, tks, tq; 謝謝 / 谢谢; cat / cats; definately), stretch
   words (sooo), repeat them (bla bla bla, 好好好), paste or forward long
   texts, say whole messages again and again, write Chinese without spaces
   (and in words no dictionary has: 么么哒, 有木有, 唔该), mix both languages in
   one line ("我今天很busy啦"), type in full-width letters (ｏｋ), and put skin
   tones, flags and joined emoji (👨‍👩‍👧) that are several code points but one
   picture.

   One sliced pass over the messages, then counting on integer ids:
     tokens     — full-width letters and digits to ASCII; clauses (split at
                  punctuation, Chinese punctuation included) of lower-cased
                  NFC tokens; Han and kana text through Intl.Segmenter
                  (dictionary word breaks) after Traditional → Simplified
                  folding (OpenCC table of the search; one character for one,
                  so the reader's own spelling is read back at the same
                  place), everything else a Unicode word pattern. Then the
                  segmenter's pieces are put back together where they are one
                  chat word it does not know (a dictionary of ~150 colloquial,
                  internet and Cantonese words: 没事, 么么哒, 有木有, 酱紫, 唔该,
                  而家…, longest first, O(T·4)). Links, bare domains, e-mail
                  addresses and @mentions are not words; #hashtags are kept
                  whole; times and amounts (5pm, 10am, 2nd, $20, rm50) are not
                  words.
     one word   — every token has a key: case, Traditional/Simplified, stretched
                  letters, then a chat-slang lexicon (English: tmr → tomorrow,
                  tq → thanks, gm → good morning, ily → i love you, omw → on my
                  way, gtg → got to go, walau / wah lau → walao…; Chinese:
                  3q → 谢谢, 掰掰 → 拜拜, dbq → 对不起…). Then, only where the
                  chat itself writes both forms: plurals (cats → cat, -ies →
                  -y), accents (cafe / café), the same word written together
                  or apart (good night / goodnight), misspellings (≥ 5 letters,
                  one swap of neighbours, one doubled letter or one vowel
                  apart, the right one ≥ 5× more common), and — Chinese — two
                  characters the segmenter keeps apart that the chat keeps
                  together (a two-character pair in ≥ 3 messages, cohesion
                  NPMI ≥ 0.5, not two function characters: the chat's own new
                  words, like 新词发现). Every merge is listed with the word
                  ("tomorrow · tmr · tmrw"), a tap searches all of them, and
                  "≠ Not the same word" undoes one (a correction, `apart`).
     laughs     — recognised by their pattern before anything else (haha,
                  hehe, hihi, hoho, ahaha, bwahaha, hiahia, xixi, heihei, hhh,
                  lol, lmao, rofl, xd, xswl, 233…, 哈哈 / 呵呵 / 嘻嘻 / 嘿嘿 /
                  嘎嘎, 笑死, a message that is only 草, 笑 or 噗) and counted as
                  one family with their spellings; they never become "words".
                  555 / 呜呜 is crying in Chinese, not a laugh. A keyboard smash
                  (asdfghjkl: ≥ 6 letters walking along one keyboard row, or
                  home-row letters only) is an expression of its own.
     stretched  — a letter run of 3+ folds to 2 ("soooo" → "soo"), and to the
                  plain spelling where the chat writes it; listed on their own.
     words      — counted once per MESSAGE (document frequency: a pasted or
                  forwarded text counts once, not 60 times); English and
                  Chinese stop words (and Cantonese ones), the little
                  particles (lah, leh, lor, 啦, 吧, 嘅…: listed on their own),
                  numbers and single Han characters left out.
     phrases    — 2–4 words in a row inside one clause, once per message,
                  Apriori-pruned (a 3-word phrase only where both of its 2-word
                  halves occur in ≥ 3 messages, a 4-word phrase only where both
                  3-word halves do). Ranked by messages × cohesion (normalised
                  PMI over messages: "good morning" beats "i think"). A shorter
                  phrase gives way when a longer one holds ≥ 75 % of it;
                  phrases that differ only in their last word are one family
                  ("see you … tomorrow · later · soon"); a phrase that is
                  nearly always the whole message is under Sent most only.
     sent most  — whole short messages (≤ 30 characters) by their keys
                  ("Good morning!!", "good morning", "gm" are one).
     emoji      — Intl.Segmenter graphemes: 👍🏽, 🇸🇬, 👨‍👩‍👧, 1️⃣ count as the one
                  picture they are (variation selectors ignored), at most 3 a
                  message; emoji next to each other are counted as combinations.
     repeats    — the same word 2+ times in a row ("bye bye", "no no no"),
                  one word repeating its own syllable ("blablabla"), the
                  same Han character 3+ times ("好好好"; 2 is ordinary word
                  formation: 妈妈, 谢谢).
   Everything for the whole chat and for each of the three people who said
   most. What is never counted: events (calls, notices…), deleted messages,
   hidden copies, hidden periods, files' names; the reader's hidden words
   (✕) are out of every list.

   Cost: O(T) for T tokens (a few Map lookups per token, then integer keys),
   O(V·L) for the merges over the V distinct words, O(B + B₃) for the bigram
   and Apriori-pruned trigram/4-gram tables, then O(k log k) to rank the k
   candidates. Memory: two Int32 streams and the tables, dropped when the
   reading is done. Runs in slices of ~25 ms (the page stays responsive) and
   only when the Numbers page asks; cached per chat and corrections. The
   reader's ✕ is applied afterwards, when the lists are made (_wsBoards), so
   it takes a line away at once without reading the chat again.
   ============================================================ */
const _WS_SEGSCRIPT = /[฀-໿က-႟ក-៿぀-ヿ㐀-鿿豈-﫿]/;
const _WS_ONECHAR = /^[฀-໿က-႟ក-៿぀-ヿ㐀-鿿豈-﫿]$/;
const _WS_NOISE = /https?:\/\/\S+|www\.\S+|\S+@\S+\.\S+|@⁨[^⁩]*⁩|@[\p{L}\p{N}_.+-]+|⁨|⁩/giu;
/* A bare domain ("google.com", "shopee.sg/abc"): top-level names that are not
   also chat words (no .me / .in / .it / .my — "done.it was fun"). */
const _WS_DOMAIN = /[\p{L}\p{N}-]+(?:\.[\p{L}\p{N}-]+)*\.(?:com|net|org|edu|gov|io|app|ly|gl|tv|info|biz|xyz|ai|dev|sg|ph|vn|cn|hk|tw|jp|kr|uk|au|nz|nl|br|mx|ru)(?![\p{L}\p{N}])(?:\/\S*)?/giu;
const _WS_EMOJI_ALL = /[\p{Extended_Pictographic}\p{Regional_Indicator}️⃣‍\u{1F3FB}-\u{1F3FF}]/gu;
const _WS_HIRA = /^[぀-ゟー]+$/;
const _WS_CLAUSE = /[.,!?;:，。！？；：、…"“”‘()（）\[\]【】「」『』〈〉〔〕{}<>《》\n\r\t|\/\\*_=+~～·•—–]+/;
/* Full-width letters, digits and signs (ｏｋ, ３点) as their ASCII selves; the
   ideographic space as a space. */
const _WS_FULLWIDTH = /[\uFF01-\uFF5E\u3000]/g;
const _wsHalf = c => (c === '\u3000' ? ' ' : String.fromCharCode(c.charCodeAt(0) - 0xFEE0));
const _WS_WORD = /#?[\p{L}\p{N}][\p{L}\p{M}\p{N}']*/gu;
/* Laughs, by their pattern (English and Chinese; other languages' laughs
   are words like any other): ha / he / hi / ho runs with an optional
   leading a / bw / mw (haha, hehe, hihi, ahaha, bwahaha, hiahia, heihei),
   ahah, hhh (Chinese chats' "哈哈哈"), xixi (嘻嘻 in pinyin), lol / lolol /
   lols, lmao / lmfao, rofl, xd, xswl (笑死我了), 2333…; 哈哈 / 呵呵 / 嘻嘻 /
   嘿嘿 / 嘎嘎, 笑死 / 笑哭 in Han text; a message that is only 草, 笑 or 噗.
   Not "huhu" (crying) and not 555 / 呜呜 (crying in Chinese). */
const _WS_LAUGH = /^(?:(?:bw|mw|mu)?a?(?:h+[aeio]+){2,}h*|(?:a+h+){2,}a*|h{3,}|(?:x+i+){2,}|l+o+l+(?:o+l+)*[sz]*|lmf?a+o+|rofl+(?:mao)?|x+d+|xswl|23{3,})$/u;
const _WS_HANLAUGH = /[哈呵嘻嘿]{2,}|嘎{2,}|笑死|笑哭/g;
const _WS_WHOLELAUGH = /^[\s(（]*[草笑噗]{1,3}[\s)）!！。.~～]*$/;   // a message that is only 草 / 笑 / 噗
/* Crying, by its pattern: TT / T_T / QAQ / QwQ, 555 and 呜呜 / 嘤嘤 (Chinese),
   huhu (Malay). An expression of its own, never a word. */
const _WS_CRY = /^(?:t+_*t+|qaq|qwq|5{3,}|(?:hu){2,}h?)$/u;
const _WS_HANCRY = /[呜嘤]{2,}/g;
const _WS_LAUGHMOJI = /\u{1F602}|\u{1F923}|\u{1F606}|\u{1F639}/gu;      // 😂 🤣 😆 😹
/* Laughs in one message, by the same rules as the word engine (the Laughs
   tile and the side-by-side table use it, so the numbers agree). O(length). */
function wsLaughCount(tx) {
  let s = tx.toLowerCase();
  if (s.indexOf('\u3000') >= 0 || /[\uFF01-\uFF5E]/.test(s)) s = s.replace(_WS_FULLWIDTH, _wsHalf);
  if (_WS_WHOLELAUGH.test(s)) return 1;
  let n = (s.match(_WS_HANLAUGH) || []).length + (s.match(_WS_LAUGHMOJI) || []).length;
  _WS_WORD.lastIndex = 0;
  let w;
  while ((w = _WS_WORD.exec(s))) if (_WS_LAUGH.test(w[0].replace(/'+$/, ''))) n++;
  return n;
}
/* A keyboard smash: ≥ 6 letters walking along one keyboard row (asdf, hjkl,
   qwer, zxcv… either way; none of these 4-key walks is in an English word),
   or home-row letters only with ≥ 5 different ones ("ajskdhal"; not "salads"). */
const _WS_SMASH_WALK = /qwer|wert|rtyu|tyui|yuio|uiop|asdf|sdfg|dfgh|fghj|ghjk|hjkl|zxcv|xcvb|cvbn|vbnm|rewq|ytre|uytr|iuyt|oiuy|poiu|fdsa|gfds|hgfd|jhgf|kjhg|lkjh|vcxz|bvcx|nbvc|mnbv/;
function _wsSmash(w) {
  if (w.length < 6 || !/^[a-z]+$/.test(w)) return false;
  return _WS_SMASH_WALK.test(w) || (/^[asdfghjkl]+$/.test(w) && new Set(w).size >= 5);
}
/* Times, amounts, ordinals and counts are not words: 5pm, 10.30am, 2nd, 3x,
   20k, 5km, rm50, $20 (→ "20"), #1. Words with digits in them stay (covid19). */
const _WS_NUMISH = /^(?:#?[\d']+|\d+(?:[.,:]\d+)*(?:am|pm|st|nd|rd|th|s|k|m|h|hr|hrs|min|mins|sec|secs|x|kg|km|cm|mm|g|ml|l|gb|mb|tb|rm|rmb|myr|sgd|usd|hkd|twd|cny|eur|yuan|yo|yr|yrs|pcs|pax|ish)|(?:rm|rmb|myr|sgd|usd|hkd|twd|eur|hk|nt)\d+(?:[.,]\d+)*k?)$/;
/* Little words that colour a sentence: the English of Malaysia and Singapore
   (lah, leh, lor…) and Chinese, Cantonese included (啦, 吧, 嘅, 咩…). */
const _WS_PARTICLES = new Set(['lah', 'leh', 'lor', 'loh', 'meh', 'sia', 'hor', 'liao', 'mah', 'wor', 'nia', 'bah', 'ah',
  '啦', '嘛', '咯', '喔', '哦', '呀', '啊', '吧', '呢', '噢', '哇', '嘞', '喇', '啰', '咧', '哟', '呐', '嗯', '嘅', '咩', '囖', '哒', '咯', '噻', '咋', '嗷', '哈', '诶', '欸', '哎', '唉', '喂']);
/* Stop words beyond WORD_STOP (10-numbers-albums.js): English contractions and
   chat filler, then Chinese — the function words of everyday chat that the
   segmenter returns as words (就是, 然后, 那个…), and Cantonese (我哋, 系咪,
   而家…). Keys are Simplified (Traditional text is folded before it is cut).
   Other languages have none: their most common words show as they are. */
const _WS_STOP = new Set(('i\'m im i\'ve i\'ll i\'d you\'re you\'ve you\'ll it\'s that\'s there\'s what\'s don\'t doesn\'t didn\'t can\'t won\'t isn\'t aren\'t wasn\'t haven\'t let\'s ' +
  'youre thats theres whats doesnt didnt cant wont isnt arent wasnt havent couldn\'t shouldn\'t wouldn\'t they\'re ' +
  'ha ok okk oki okie okies okey kk k would could there here because cause cos coz gonna wanna gotta like oh ah eh uh um hmm hmmm mm u ur r ya yah yea yeh ' +
  'something anything nothing much many every ever may might must shall while yet would\'ve got min mins sec secs hr hrs am pm ' +
  'yup yep ye yo also too let me ' +
  // Chinese: the closed classes only (pronouns with 的, demonstratives and
  // measure words, conjunctions, modal verbs, question words, the replies
  // that are only "yes / ok"). Every open word — and the generic ones like
  // 也是, 事情, 感觉 — is judged by the model (43-word-model.js, L4), not here.
  '我的 你的 他的 她的 我们的 就是 还是 没有 不是 然后 已经 这样 那样 一样 的话 不要 不会 可能 应该 可以 还有 其实 而且 或者 只是 只有 是不是 有没有 要不要 ' +
  '这些 那些 这里 那里 这边 那边 这个 那个 哪个 这样子 那样子 怎么 什么 怎么样 什么样 为什么 一直 一定 可是 不过 但是 因为 所以 所以说 如果 虽然 那就 一个 一些 有些 有个 一次 这种 那种 自己 大家 别人 ' +
  '嗯嗯 哦哦 好吧 对啊 是啊 对呀 是的 对的 好呀 好啊 行吧 是吗 对吗 好不好 ' +
  '我哋 你哋 佢哋 系咪 唔系 咁样 而家 嘅话 点解 乜嘢 边度 边个 咁多 啲嘢 有冇 系唔系 唔使 唔好').split(' '));
/* Words WORD_STOP leaves out that are what a chat is about here: 谢谢 counts
   as "thanks" does, 明天 as "tomorrow". */
const _WS_KEEP = new Set(['谢谢', '今天', '明天', '昨天', '不客气']);
/* Words that make a phrase hollow when they are all it has ("what are you"). */
const _WS_FUNC = new Set(('i you he she it we they me him her us them my your his its our their a an the and or but of to in on at for with from by ' +
  'is are was were be been am do does did have has had will would can could should this that these those what which who how when where why ' +
  'so not no if then just there here it\'s i\'m don\'t u ur as all any ' +
  '的 了 是 在 我 你 他 她 它 们 和 也 就 都 不 有 这 那 吗 呢 吧 啊 我们 你们 他们').split(' '));
const _WS_START_EDGE = new Set(['the', 'a', 'an', 'and', 'or', 'but', 'of', 'that', 'which', 'is', 'are', 'was', 'were', '的', '和']);
const _WS_END_EDGE = new Set(['the', 'a', 'an', 'and', 'or', 'but', 'of', 'to', 'in', 'on', 'at', 'by', 'for', 'with', 'from', 'my', 'your', 'his', 'her', 'our', 'their', 'is', 'are', 'was', 'were', 'be', 'i', 'if', 'that', 'so', 'the', '的', '和', '在', '是']);
const _WS_SKIP_KINDS = new Set(['location', 'omitted', 'pending', 'view-once', 'deleted', 'poll', 'contact', 'vcard']);
const _WS_EMOJI_TEST = /[\p{Extended_Pictographic}\p{Regional_Indicator}⃣]/u;
const _WS_ISEMOJI = /\p{Extended_Pictographic}|\p{Regional_Indicator}|⃣/u;
const _WS_PUNCT_ENDS = /^[\s.!?~,。！？～…'"]+|[\s.!?~,。！？～…'"]+$/g;

let _wsGraph;
function _wsGraphemes() {
  if (_wsGraph === undefined) { try { _wsGraph = new Intl.Segmenter(undefined, { granularity: 'grapheme' }); } catch (_) { _wsGraph = null; } }
  return _wsGraph;
}

/* The chat-slang lexicon: "what it means:spellings,…" rows. A spelling with a
   space is a two-word form ("c u"); a meaning with spaces is a phrase ("gm" →
   good morning). Only spellings whose meaning is not in doubt in a chat; the
   reader can still say "not the same word" (corrections, `apart`). */
const _WS_LEX_SRC = 'tomorrow:tmr,tmrw,tmrow,tmrrw,tmro,tmoro,tomoro,tomorow,tommorow,tommorrow,tomorrw,2moro,2morow,2morrow,2mrw,2mr|' +
  'today:tdy,2day,tday|tonight:tonite,2nite,2night,tnite,tnight|yesterday:yday,ystd,ytd,ystrdy,yest|' +
  'thanks:thx,thnx,thanx,thnks,thks,tks,tq,thanq,thankz,tx|thank you:ty,thankyou,thanku,thnku,thnk u,tku,10q|' +
  'thank you so much:tysm|thank you very much:tyvm,tqvm|please:pls,plz,plss,plzz,pleas,plis,pliss,plox,pleez,plez,pleaz|' +
  'you:u,yu|your:ur|are:r|because:bc,bcs,bcz,bcoz,bcuz,cuz,coz,cos,becoz,bcause|before:b4,bfr|great:gr8|later:l8r,ltr,l8er|' +
  'message:msg|people:ppl|probably:prob,prolly,probs,probly|' +
  'definitely:def,defo,deffo,defs,definately,definatly,defintely,definetly,definitly,defenitely|obviously:obv,obvs,obvi|' +
  'really:rly,rlly,realy|seriously:srsly|whatever:wtv,whatev,watever|about:abt|though:tho|through:thru|' +
  'ok:k,kk,okk,okie,oki,okey,okay,oky,okeh,oke|yeah:yea,yeh,yah|yes:yess,yas,yesh|sorry:sry,sorri,sori,soz,srry,sowwy|' +
  'birthday:bday,bdy|happy birthday:hbd|happy new year:hny|good morning:gm,gmorning,goodmorning|' +
  'good night:gn,gnite,goodnite,gnight,goodnight,gdnight|good:gd,gud,gewd|morning:mrng,mornin,morng|night:nite,nyt|' +
  'love:luv,lub,lov,lurve,wuv|i love you:ily,ilu|i love you so much:ilysm|on my way:omw|on the way:otw|by the way:btw|' +
  'i don\'t know:idk,dunno,dno|talk to you later:ttyl|see you:cya,cu,seeya,c u,c ya,see ya|no problem:np,nps,noprob,no prob|' +
  'never mind:nvm,nvmd,nevermind|oh my god:omg,ohmygod|what do you mean:wdym|how are you:hru,howru|i know right:ikr|' +
  'to be honest:tbh|in my opinion:imo,imho|not gonna lie:ngl|right now:rn|just kidding:jk,jks,jkjk|of course:ofc,ofcourse,ofcos|' +
  'for real:fr,frfr|let me know:lmk|be right back:brb|good luck:gl,goodluck|congrats:congratz,congratulations,grats,congrat,congratulation|' +
  'don\'t:dont|can\'t:cant|didn\'t:didnt|doesn\'t:doesnt|isn\'t:isnt|wasn\'t:wasnt|aren\'t:arent|haven\'t:havent|' +
  'couldn\'t:couldnt|shouldn\'t:shouldnt|wouldn\'t:wouldnt|that\'s:thats|what\'s:whats|you\'re:youre|they\'re:theyre|i\'m:im|i\'ve:ive|' +
  'appointment:appt|got to go:gtg,g2g|how about you:hbu|what about you:wbu|take care:tc|hit me up:hmu|' +
  'for your information:fyi|christmas:xmas|something:sth,smth,smthg|nothing:nth,nthg|what:wat,wut,wht|why:y|' +
  'let me:lemme|give me:gimme|kiss:muah,mwah,mwa|' +
  // Malaysia and Singapore
  'walao:walau,walaoeh,walaueh,wah lau,wa lau,wah lao,wa lao,walao eh|like that:liddat,lidat|jialat:jialut,jia lat|' +
  'tapau:dabao,tabao,da bao,ta pau|makan:mkn,mkan|shiok:syiok|bojio:bo jio|paiseh:paisey,pai seh|' +
  // Chinese (keys in Simplified: Traditional text is folded first)
  '谢谢:3q|拜拜:掰掰|对不起:dbq|不好意思:bhys|牛逼:nb,niubi,牛b,牛批,牛哔|没问题:冇问题|没有:木有|有没有:有木有|' +
  '什么:神马|怎么:肿么|这样子:酱紫|同学:童鞋|非常:灰常|好的:好滴,好哒|是的:是滴|么么哒:么么,么么么|哈喽:哈罗,哈啰|亲爱的:亲爱哒,亲爱滴';
let _wsLex = null;
function _wsLexMap() {
  if (_wsLex) return _wsLex;
  const one = new Map(), two = new Map(), first = new Set();
  for (const row of _WS_LEX_SRC.split('|')) {
    const c = row.indexOf(':'), to = row.slice(0, c).split(' ');
    for (const f of row.slice(c + 1).split(',')) {
      if (f.indexOf(' ') > 0) { two.set(f, to); first.add(f.slice(0, f.indexOf(' '))); }
      else one.set(f, to);
    }
  }
  return (_wsLex = { one, two, first });
}
/* The words a (stretch-folded) token stands for in the lexicon, or null. A
   stretched token is also looked up with its doubled letters singled
   ("plzz" → "plz"). The reader's "not the same word" wins. O(length). */
function _wsLexKeys(LX, w, stretched, apart) {
  if (apart.has(w)) return null;
  let k = LX.one.get(w);
  if (!k && stretched) { const s1 = w.replace(/(\p{L})\1/gu, '$1'); if (!apart.has(s1)) k = LX.one.get(s1); }
  return k || null;
}
/* A word as the lists key it: Traditional → Simplified, case, stretch, lexicon
   (single words only). Used to find the reader's ✕ among the keys. */
function _wsKeyOfWord(w) {
  const f = _wsFold(_foldT2S(String(w).toLowerCase()));
  const k = _wsLexMap().one.get(f);
  return k && k.length === 1 ? k[0] : f;
}

/* "soooo" → "soo": a letter run of 3+ folds to 2, in scripts that stretch
   (Latin, Greek, Cyrillic; not digits — 555 is a laugh — and not Han, where
   好好好 is a repeat). The merges then decide "soo" → "so" when the chat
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
/* Plural → singular candidates, only for words a chat writes both ways
   (cats / cat, boxes / box, stories / story). Not words whose -s is not a
   plural. */
const _WS_NOT_PLURAL = new Set('news always perhaps sometimes besides thanks series species physics maths lens chaos christmas alas atlas canvas yes this his its was has does goes plus bus gas us thus minus bonus status virus campus versus whereas towards afterwards anyways'.split(' '));
function _wsSingular(w) {
  if (w.length < 4 || !/^[a-z]+$/.test(w) || _WS_NOT_PLURAL.has(w) || /(?:ss|us|is)$/.test(w)) return [];
  if (w.endsWith('ies') && w.length > 4) return [w.slice(0, -3) + 'y'];
  const out = [];
  if (/(?:s|x|z|ch|sh)es$/.test(w)) out.push(w.slice(0, -2));
  if (w.endsWith('s')) out.push(w.slice(0, -1));
  return out;
}
/* Two spellings one typing slip apart: neighbours swapped (teh / the), one
   letter doubled or not (untill / until), or one vowel for another after the
   first letter (definately / definitely). O(length). */
function _wsSlip(a, b) {
  if (a.length === b.length) {
    let i = 0;
    while (i < a.length && a[i] === b[i]) i++;
    if (i === a.length) return false;
    if (a.slice(i + 1) === b.slice(i + 1)) return i > 0 && /[aeiouy]/.test(a[i]) && /[aeiouy]/.test(b[i]);
    return a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2);
  }
  const [L, S] = a.length > b.length ? [a, b] : [b, a];
  if (L.length !== S.length + 1) return false;
  let i = 0;
  while (i < S.length && L[i] === S[i]) i++;
  return L.slice(i + 1) === S.slice(i) && (L[i] === L[i - 1] || L[i] === L[i + 1]);
}
/* An emoji as it should be drawn: without variation selectors as a key,
   with U+FE0F back on a lone character that would otherwise be text (❤). */
function _wsEmojiShow(k) {
  if (k.indexOf('⃣') > 0) return k.replace('⃣', '️⃣');           // keycaps
  return [...k].length === 1 && !/\p{Emoji_Presentation}/u.test(k) ? k + '️' : k;
}
/* Words joined back: no space next to Han, kana, Thai… (they are written without). */
function _wsJoin(ws) {
  let s = '';
  // No space between two Chinese words; a space where Chinese meets English
  // ("我今天很 busy", "我们 makan 先"), as mixed writing is read.
  for (const w of ws) if (w) s += (s && !(_WS_SEGSCRIPT.test(s[s.length - 1]) && _WS_SEGSCRIPT.test(w[0])) ? ' ' : '') + w;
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
/* Other spellings of one key: surface → [uses, type, apart]. Types: 'T' the
   same word in another script form (謝謝 / 谢谢: never "apart"), 'L' a lexicon
   spelling (tmr), 'M' a merge the chat suggested (cats, café, definately,
   보고 싶어). `apart` is what "not the same word" stores ('|'-separated). */
function _wsVar(map, key, surface, n, type, apart) {
  let m = map.get(key);
  if (!m) map.set(key, m = new Map());
  const v = m.get(surface);
  if (v) v[0] += n; else m.set(surface, [n, type, apart]);
}
/* What to show for a key: the key itself when the chat writes it, or the
   other spelling written most (not a short form unless the chat writes
   nothing else); the other spellings (≤ 4) and the ones that can be set
   apart. O(s log s) for s spellings. */
function _wsHead(key, plain, vs) {
  if (!vs || !vs.size) return { head: key, vars: null, apart: null };
  const all = [];
  for (const [s, v] of vs) if (v[0] > 0) all.push([s, v[0], v[1], v[2]]);
  let head = key, hn = plain;
  for (const v of all) if (v[2] !== 'L' && v[1] > hn) { head = v[0]; hn = v[1]; }
  if (hn <= 0) for (const v of all) if (v[1] > hn) { head = v[0]; hn = v[1]; }
  const vars = all.filter(v => v[0] !== head);
  if (head !== key && plain > 0) vars.push([key, plain, 'T', '']);
  vars.sort((a, b) => b[1] - a[1]);
  const apart = all.filter(v => v[3]).map(v => [v[0], v[3]]);
  return { head, vars: vars.length ? vars.slice(0, 4) : null, apart: apart.length ? apart : null };
}
/* A tap searches every spelling (Search 2.0 OR); one- and two-letter short
   forms ("u", "ty") are left out of the search, they would find everything. */
function _wsQuery(head, vars) {
  // Chinese and English in one line: the words, all of them, wherever the
  // spaces were ("我们 makan 先" finds "我们makan先" too).
  if (_WS_SEGSCRIPT.test(head) && /[a-z0-9]/i.test(head) && head.indexOf(' ') > 0) return head;
  const qs = [head];
  for (const v of vars || []) {
    const s = v[0];
    if (!qs.includes(s) && ([...s].length >= 3 || (_WS_SEGSCRIPT.test(s) && s.length >= 2))) qs.push(s);
  }
  return qs.length > 1 ? qs.map(s => `"${s.replace(/"/g, '')}"`).join(' OR ') : head;
}

/* The reading depends on the chat and its corrections, but not on the words
   the reader left out (✕): those are applied when the lists are made
   (_wsBoards, O(V + phrases)), so a ✕ takes a line away at once instead of
   reading the chat again. The key: this chat + its corrections without
   `words` (hashed, O(size of the corrections)). "Not the same word"
   (`apart`) is part of the key: it changes what is counted together. */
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
  if (typeof t2sReady !== 'undefined') { try { await t2sReady; } catch (_) { /* no table: Traditional stays as written */ } }
  const model = memModel();
  const msgs = state.messages, N = msgs.length;
  const seg = _memSegmenter(), graph = _wsGraphemes(), LX = _wsLexMap();
  const cc = corrStore(false);
  const apart = new Set(cc && cc.apart ? Object.keys(cc.apart) : []);
  const pct = p => { _mem.wsPct = p; const el = document.getElementById('st-say-pct'); if (el) el.textContent = t('st.say.reading', { pct: p }); };
  let t0 = performance.now();
  const slice = async (p) => {
    if (performance.now() - t0 <= 24) return true;
    if (p >= 0) pct(p);
    await yieldToUI();
    if (gen !== dataGen()) return false;
    t0 = performance.now();
    return true;
  };
  const ok = i => {
    const m = msgs[i];
    if (!_memSaid(m) || m.isDeleted || _WS_SKIP_KINDS.has(m.kind)) return '';
    const k = model.msgDay[i] - model.d0;
    if (k < 0 || k >= model.D || model.hid[k]) return '';
    return memOwnText(m);
  };
  // The three people who said most (by counted messages): O(n).
  const per = new Map();
  for (let i = 0; i < N; i++) {
    if ((i & 4095) === 4095 && !(await slice(0))) return null;
    if (ok(i)) per.set(msgs[i].sender, (per.get(msgs[i].sender) || 0) + 1);
  }
  const people = [...per.entries()].sort((a, b) => b[1] - a[1]).map(x => x[0]);
  const shown = people.length > 1 ? people.slice(0, 3) : [];
  const groupOf = new Map(shown.map((p, g) => [p, g]));

  // ---- The chat's own word model (43-word-model.js): first read every
  // Chinese run the way the counting below will see it (no laughs, no
  // repeats, Simplified), and learn its words from them. ----
  let wm = null;
  {
    const runs = [];
    let chars = 0;
    for (let i = 0; i < N && chars < 4e6; i++) {
      if ((i & 255) === 255 && !(await slice(Math.round(i / N * 15)))) return null;
      const raw = ok(i);
      if (!raw || !_WS_SEGSCRIPT.test(raw)) continue;
      let s = raw.normalize('NFC');
      if (s.indexOf('\u3000') >= 0 || /[\uFF01-\uFF5E]/.test(s)) s = s.replace(_WS_FULLWIDTH, _wsHalf);
      if (_WS_WHOLELAUGH.test(s)) continue;
      s = _foldT2S(s.toLowerCase().replace(_WS_HANLAUGH, ' , ').replace(/(\p{Script=Han})\1{2,}/gu, ' , '));
      for (const part of s.split(_WS_CLAUSE)) { _WM_HANRUN.lastIndex = 0; let m; while ((m = _WM_HANRUN.exec(part))) { runs.push(m[0]); chars += m[0].length; } }
    }
    wm = await wmLearn(runs, seg, () => slice(-1));
    if (gen !== dataGen()) return null;
  }

  const laughs = _wsCtr(), smash = _wsCtr(), repeats = _wsCtr(), stretched = _wsCtr(), particles = _wsCtr(), emoji = _wsCtr(), combos = _wsCtr();
  const laughN = [0, 0, 0, 0], smashN = [0, 0, 0, 0], cryN = [0, 0, 0, 0];   // all, then per person
  const cries = _wsCtr();
  const cryAt = (g, k) => { _wsAdd(cries, g, k); cryN[0]++; if (g >= 0) cryN[g + 1]++; };
  const laughAt = (g, k) => { _wsAdd(laughs, g, k); laughN[0]++; if (g >= 0) laughN[g + 1]++; };
  const wordStretched = new Set();
  // @mentions by name ("@Mei Ling"): the names of this chat, longest first.
  const names = [...new Set(state.senders.concat(state.senders.map(n => getResolvedDisplayName(n) || n)))].filter(Boolean).map(n => '@' + n.toLowerCase()).sort((a, b) => b.length - a.length);
  const ids = new Map(), words = [];
  const idOf = w => { let id = ids.get(w); if (id === undefined) { id = words.length; ids.set(w, id); words.push(w); } return id; };
  // Two parallel streams: the word ids, and how each token was written when
  // that is not its key (−1: as the key; sid ≥ 0: another spelling of this
  // one word; −10−sid: a short form that stands for several words, on the
  // first of them; −3: the rest of those words).
  let stream = new Int32Array(1 << 16), sstream = new Int32Array(1 << 16), len = 0;
  const push = (v, sv) => {
    if (len === stream.length) { const x = new Int32Array(len * 2), y = new Int32Array(len * 2); x.set(stream); y.set(sstream); stream = x; sstream = y; }
    stream[len] = v; sstream[len++] = sv;
  };
  const sids = new Map(), sStr = [], sType = [];
  // sType: 0 the same word in another script form (謝謝), 1 a lexicon short form (tmr), 2 a word the chat's own merges took in (cats).
  const sidOf = (s, type) => { let k = sids.get(s); if (k === undefined) { k = sStr.length; sids.set(s, k); sStr.push(s); sType.push(type); } return k; };
  const msgG = [], msgDayOf = [];            // group of each tokenised message (−1: someone else), its day
  const sentRec = [];                        // short messages: [g, ids, how each was written, emoji]

  for (let i = 0; i < N; i++) {
    if ((i & 63) === 63 && !(await slice(15 + Math.round(i / N * 65)))) return null;   // slices of ~25 ms, whatever the text
    const raw = ok(i);
    if (!raw) continue;
    const g = groupOf.has(msgs[i].sender) ? groupOf.get(msgs[i].sender) : -1;
    let s = raw.normalize('NFC');
    if (s.indexOf('\u3000') >= 0 || /[\uFF01-\uFF5E]/.test(s)) s = s.replace(_WS_FULLWIDTH, _wsHalf);
    if (_WS_WHOLELAUGH.test(s)) { laughAt(g, s.trim()); continue; }          // 草 / 笑, the whole message
    // Emoji, as pictures (graphemes), at most 3 of one kind a message, and the ones sent side by side.
    let emo = '';
    if (graph && _WS_EMOJI_TEST.test(s)) {
      let run = [];
      const seen = new Map();
      const flush = () => {
        if (run.length >= 2) {
          const same = run.every(e => e === run[0]);
          if (same) _wsAdd(combos, g, run[0].repeat(Math.min(3, run.length)));
          else if (run.length <= 4) _wsAdd(combos, g, run.join(''));
        }
        run = [];
      };
      for (const { segment: gr } of graph.segment(s)) {
        if (_WS_ISEMOJI.test(gr) && !/^[0-9#*©®™]$/.test(gr)) {   // © ® ™ written as text are not emoji
          const k = gr.replace(/️/g, '');
          const c = (seen.get(k) || 0) + 1;
          seen.set(k, c);
          if (c <= 3) _wsAdd(emoji, g, k);
          if (_WS_LAUGHMOJI.test(k)) laughAt(g, k);
          _WS_LAUGHMOJI.lastIndex = 0;
          run.push(_wsEmojiShow(k));
          if (emo.length < 40) emo += k;
        } else if (!/^\s$/.test(gr)) flush();
      }
      flush();
    }
    const short = s.length <= 30 && !/https?:|www\./i.test(s);
    s = s.toLowerCase();
    if (s.indexOf('@') >= 0) for (const nm of names) if (s.indexOf(nm) >= 0) s = s.split(nm).join(' ');
    if (graph && _WS_EMOJI_TEST.test(s)) s = s.replace(_WS_EMOJI_ALL, ' ');
    if (s.indexOf('@') >= 0 || s.indexOf('http') >= 0 || s.indexOf('www.') >= 0 || s.indexOf('⁨') >= 0) s = s.replace(_WS_NOISE, ' ');
    if (s.indexOf('.') > 0) s = s.replace(_WS_DOMAIN, ' ');
    if (s.indexOf('’') >= 0) s = s.replace(/’/g, "'");
    // Han laughs (哈哈哈, 笑死) and repeats (好好好) before the segmenter splits them.
    let sT = s;
    if (_WS_SEGSCRIPT.test(s)) {
      s = s.replace(_WS_HANLAUGH, m => { laughAt(g, m); return ' , '; });
      s = s.replace(_WS_HANCRY, m => { cryAt(g, m); return ' , '; });
      s = s.replace(/(\p{Script=Han})\1{2,}/gu, (m, c) => { _wsAdd(repeats, g, c + c + c); return ' , '; });
      sT = _foldT2S(s);                      // one character for one: the reader's spelling is at the same place
    }
    msgG.push(g); msgDayOf.push(model.msgDay[i]);
    const sIds = short ? [] : null, sSf = short ? [] : null;
    let sWords = 0;
    const partsO = s.split(_WS_CLAUSE), partsT = sT === s ? partsO : sT.split(_WS_CLAUSE);
    const same = partsT.length === partsO.length;
    for (let pi = 0; pi < partsT.length; pi++) {
      const pt = partsT[pi], po = same ? partsO[pi] : pt;
      if (!pt.trim()) continue;
      const tk = [], sf = [];                // the key's basis (folded) and the reader's spelling
      if (seg && _WS_SEGSCRIPT.test(pt)) {
        // Chinese by the chat's own model (its learnt words, then Viterbi);
        // without enough Chinese to learn from, the browser's dictionary.
        const at = [];
        if (wm && /\p{Script=Han}/u.test(pt)) { for (const x of wmSegment(wm, seg, pt)) { tk.push(x.segment); at.push(x.index); } }
        else for (const x of seg.segment(pt)) if (x.isWordLike) { tk.push(x.segment); at.push(x.index); }
        for (let k = 0; k < tk.length; k++) sf.push(po.substr(at[k], tk[k].length));
      } else {
        _WS_WORD.lastIndex = 0;
        let w;
        while ((w = _WS_WORD.exec(pt))) { const v = w[0].replace(/^'+|'+$/g, ''); tk.push(v); sf.push(po === pt ? v : po.substr(w.index, w[0].length).replace(/^'+|'+$/g, '')); }
      }
      let prev = '', reps = 1;
      const endRun = () => {
        if (reps >= 2 && prev && !_WS_NUMISH.test(prev)) _wsAdd(repeats, g, Array(Math.min(3, reps)).fill(prev).join(' '));
      };
      for (let ti = 0; ti < tk.length; ti++) {
        const w0 = tk[ti];
        if (!w0) continue;
        if (_WS_LAUGH.test(w0) || _WS_CRY.test(w0.toLowerCase()) || (w0.length >= 6 && _wsSmash(w0))) {
          if (_WS_LAUGH.test(w0)) laughAt(g, w0);
          else if (_WS_CRY.test(w0.toLowerCase())) cryAt(g, w0.toLowerCase());
          else { _wsAdd(smash, g, w0); smashN[0]++; if (g >= 0) smashN[g + 1]++; }
          if (sIds) { sIds.push(idOf(_wsFold(w0))); sSf.push(null); }
          endRun(); prev = ''; reps = 1; push(-1, -1); continue;     // a laugh ends a phrase
        }
        const f0 = _wsFold(w0), w = /^6{4,}$/.test(w0) ? '666' : f0, sw = sf[ti] === w0 ? w : _wsFold(sf[ti]);   // 6666 is 666 ("awesome")
        if (f0 !== w0) { wordStretched.add(w); _wsAdd(stretched, g, w0); }
        // What it stands for: a two-word short form ("c u"), else a one-word one.
        let keys = null, lexS = '';
        if (ti + 1 < tk.length && LX.first.has(w)) {
          const two = w + ' ' + _wsFold(tk[ti + 1]), k2 = LX.two.get(two);
          if (k2 && !apart.has(two)) { keys = k2; lexS = two; ti++; }
        }
        if (!keys) { keys = _wsLexKeys(LX, w, w !== w0, apart); if (keys) lexS = w; }
        if (sIds) {
          sWords++;
          if (keys) keys.forEach((k, j) => { sIds.push(idOf(k)); sSf.push(j ? '' : '\u0001' + lexS); });   // \u0001: a short form
          else { sIds.push(idOf(w)); sSf.push(sw !== w ? sw : null); }
        }
        if (_WS_PARTICLES.has(w)) _wsAdd(particles, g, w);
        else if (/^(\p{L}{2,4})\1{2,}$/u.test(w)) _wsAdd(repeats, g, w);   // blablabla, nonono
        if (w === prev) { reps++; continue; }              // "bla bla bla" is one "bla" (and a repeat)
        endRun(); prev = w; reps = 1;
        if (!keys) push(idOf(w), sw !== w ? sidOf(sw, 0) : -1);
        else if (keys.length === 1) push(idOf(keys[0]), sidOf(lexS, 1));
        else { push(idOf(keys[0]), -10 - sidOf(lexS, 1)); for (let j = 1; j < keys.length; j++) push(idOf(keys[j]), -3); }
      }
      endRun();
      push(-1, -1);
    }
    push(-2, -1);
    if (sIds && sWords) sentRec.push([g, sIds, sSf, emo]);
  }
  const V = words.length, M = Math.max(1, msgG.length);
  if (!(await slice(81))) return null;

  // ---- One word, many spellings: merges, as a union of ids (O(V·L)) ----
  const uses0 = new Int32Array(V);
  for (let x = 0; x < len; x++) {
    if ((x & 0x3FFFF) === 0x3FFFF && !(await slice(-1))) return null;   // every pass over the stream in pieces
    if (stream[x] >= 0) uses0[stream[x]]++;
  }
  if (!(await slice(-1))) return null;
  const up = new Int32Array(V), quiet = new Uint8Array(V);
  for (let id = 0; id < V; id++) up[id] = id;
  const root = id => { while (up[id] !== id) { up[id] = up[up[id]]; id = up[id]; } return id; };
  const usesR = Int32Array.from(uses0);
  const join = (x, y, q) => {                // the one written more is the key
    const a = root(x), b = root(y);
    if (a === b) return;
    const [from, to] = usesR[a] > usesR[b] || (usesR[a] === usesR[b] && words[a].length <= words[b].length) ? [b, a] : [a, b];
    up[from] = to; usesR[to] += usesR[from];
    if (q) quiet[from] = 1;
  };
  const stopW = w => (WORD_STOP.has(w) || _WS_STOP.has(w)) && !_WS_KEEP.has(w);
  const free = w => !apart.has(w);
  // Stretched spellings ("soo" → "so", "pleasee" → "please"), quietly: they have their own list.
  for (const w of wordStretched) {
    const id = ids.get(w);
    if (id === undefined) continue;
    let best = -1, bn = 0;
    for (const c of _wsSingles(w)) { const j = ids.get(c); if (j !== undefined && uses0[j] > bn) { bn = uses0[j]; best = j; } }
    if (best >= 0) { up[id] = best; usesR[best] += usesR[id]; quiet[id] = 1; }
  }
  if (!(await slice(-1))) return null;
  for (let id = 0; id < V; id++) {
    if ((id & 1023) === 1023 && !(await slice(-1))) return null;
    const w = words[id];
    if (!uses0[id] || !free(w)) continue;
    // Accents, where the chat writes both (cafe / café, manana / mañana).
    if (/[^\x00-\x7f]/.test(w) && /^[\p{Script=Latin}']+$/u.test(w) && !/[äöü]/.test(w)) {
      const f = _foldAccents(w), j = ids.get(f);
      if (f !== w && j !== undefined && uses0[j] && free(f) && !stopW(w) && !stopW(f)) join(id, j);
    }
    // Plurals (cats / cat).
    for (const c of _wsSingular(w)) { const j = ids.get(c); if (j !== undefined && uses0[j] && free(c) && !stopW(c) && !stopW(w)) { join(id, j); break; } }
  }
  // Misspellings: SymSpell deletion keys of the words written ≥ 5 times, then
  // for each word written ≥ 5× less, its own deletions — O(V·L).
  {
    const latin = w => w.length >= 5 && w.length <= 20 && /^[a-z]+$/.test(w);
    const del = new Map();
    for (let id = 0; id < V; id++) {
      const r = root(id);
      if (r !== id || usesR[id] < 5 || !latin(words[id])) continue;
      const w = words[id];
      for (let k = 0; k < w.length; k++) { const d = w.slice(0, k) + w.slice(k + 1); const a = del.get(d); if (a) { if (a.length < 4) a.push(id); } else del.set(d, [id]); }
    }
    for (let id = 0; id < V; id++) {
      if ((id & 1023) === 1023 && !(await slice(-1))) return null;
      if (root(id) !== id || !uses0[id]) continue;
      const w = words[id];
      if (!latin(w) || !free(w) || stopW(w)) continue;
      const cand = new Set(del.get(w) || []);
      for (let k = 0; k < w.length; k++) {
        const d = w.slice(0, k) + w.slice(k + 1), j = ids.get(d);
        if (j !== undefined && root(j) === j) cand.add(j);
        for (const c of del.get(d) || []) cand.add(c);
      }
      for (const c of cand) {
        const cw = words[c];
        if (c === id || root(c) !== c || usesR[c] < 5 * usesR[id] || Math.max(w.length, cw.length) < 6 || stopW(cw) || !_wsSlip(w, cw)) continue;
        join(id, c);
        break;
      }
    }
  }
  // Every token points at its key, in the stream too; a word a merge took in
  // is remembered as how that token was written ("cats are weird").
  for (let id = 0; id < V; id++) up[id] = root(id);
  for (let x = 0; x < len; x++) {
    if ((x & 0x3FFFF) === 0x3FFFF && !(await slice(-1))) return null;
    const o = stream[x];
    if (o < 0 || up[o] === o) continue;
    if (!quiet[o] && sstream[x] === -1) sstream[x] = sidOf(words[o], 2);
    stream[x] = up[o];
  }
  if (!(await slice(-1))) return null;
  // The other spellings of each key.
  const TY = ['T', 'L', 'M'];
  const wVar = new Map();
  for (let x = 0; x < len; x++) {
    if ((x & 0x3FFFF) === 0x3FFFF && !(await slice(-1))) return null;
    const sv = sstream[x];
    if (sv >= 0) _wsVar(wVar, stream[x], sStr[sv], 1, TY[sType[sv]], sType[sv] ? sStr[sv] : '');
  }
  if (!(await slice(84))) return null;

  // Words: messages that say them (document frequency), everyone and each person.
  const df = [new Int32Array(V), new Int32Array(V), new Int32Array(V), new Int32Array(V)];
  {
    const lastQ = new Int32Array(V).fill(-1);
    let q = 0, g = msgG[0];
    for (let x = 0; x < len; x++) {
      if ((x & 0x3FFFF) === 0x3FFFF && !(await slice(-1))) return null;
      const v = stream[x];
      if (v === -2) { g = msgG[++q]; continue; }
      if (v < 0 || lastQ[v] === q) continue;
      lastQ[v] = q;
      df[0][v]++;
      if (g >= 0) df[g + 1][v]++;
    }
  }
  if (!(await slice(-1))) return null;
  const isStop = new Uint8Array(V), isFunc = new Uint8Array(V), okWord = new Uint8Array(V);
  for (let id = 0; id < V; id++) {
    if (up[id] !== id) continue;
    const w = words[id];
    const stop = stopW(w);
    isStop[id] = stop ? 1 : 0;
    isFunc[id] = _WS_FUNC.has(w) || _MEM_EDGE_STOP.has(w) ? 1 : 0;
    okWord[id] = !stop && !_WS_PARTICLES.has(w) && (!_WS_NUMISH.test(w) || w === '666') && !_WS_ONECHAR.test(w) && !_WS_HIRA.test(w) && [...w].length >= 2 ? 1 : 0;
  }
  if (!(await slice(-1))) return null;
  // ---- L4 (43-word-model.js): little words, learnt — no information about
  // when they are said, and never said alone — and L6: how evenly each word
  // is spread over the chat (1 − DP). For the W ≤ 4,000 words said most, over
  // B ≤ 400 periods of equal length: O(T + W·B). ----
  const even = new Float32Array(V).fill(1), learntLittle = new Uint8Array(V);
  {
    const cand = [];
    for (let id = 0; id < V; id++) if (up[id] === id && df[0][id] >= 5 && !isStop[id]) cand.push(id);
    cand.sort((a, b) => df[0][b] - df[0][a]);
    cand.length = Math.min(cand.length, 4000);
    const W = cand.length, slot = new Int32Array(V).fill(-1);
    cand.forEach((id, k) => { slot[id] = k; });
    const span = Math.max(1, model.D), B = Math.max(1, Math.min(400, span));
    const gram = new Uint8Array(V);
    for (let id = 0; id < V; id++) if (_WS_ONECHAR.test(words[id]) && wmClosed(words[id])) gram[id] = 1;
    const counts = new Float64Array(W * B), tot = new Float64Array(B), alone = new Int32Array(W), dfw = new Int32Array(W);
    const lastQ = new Int32Array(W).fill(-1), aloneQ = new Int32Array(W).fill(-1);
    let q = 0, b = Math.min(B - 1, Math.floor((msgDayOf[0] - model.d0) * B / span)), inClause = 0, only = -1;
    // …and how often it ends a clause: grammar leads into something (觉得 …,
    // 知道 …), a thing is where a sentence stops (想吃火锅).
    const occK = new Int32Array(W), endK = new Int32Array(W);
    const endClause = () => { if (inClause === 1 && only >= 0 && aloneQ[only] !== q) { aloneQ[only] = q; alone[only]++; } if (only >= 0) endK[only]++; inClause = 0; only = -1; };
    for (let x = 0; x < len; x++) {
      if ((x & 0x3FFFF) === 0x3FFFF && !(await slice(-1))) return null;
      const v = stream[x];
      if (v === -2) { endClause(); q++; if (q < msgDayOf.length) b = Math.min(B - 1, Math.floor((msgDayOf[q] - model.d0) * B / span)); continue; }
      if (v === -1) { endClause(); continue; }
      tot[b]++;
      const k = slot[v];
      // Grammar characters (吧, 了, 吗…) do not stop a word being said on its
      // own: 太好了吧 and 睡了吗 are 太好了 and 睡了 alone.
      if (!gram[v]) { inClause++; only = k; if (k >= 0) occK[k]++; }
      if (k < 0 || lastQ[k] === q) continue;
      lastQ[k] = q; dfw[k]++;
      counts[k * B + b]++;
    }
    const lw = wmLittleWords(counts, tot, alone, dfw, B);
    // The spread test judges Chinese dictionary words only: English grammar
    // is the closed class above, and a word this chat coined (the model
    // learnt it: 阿胖, 我们俩) or a person's name is its own by definition.
    const coined = new Set(wm ? wm.found.map(x => x[0]) : []);
    const nameish = new Set(state.senders.flatMap(n => [n, getResolvedDisplayName(n) || n]).map(n => String(n).toLowerCase()));
    for (let k = 0; k < W; k++) {
      const id = cand[k], w = words[id];
      even[id] = lw.even[k];
      // AA reduplication of an open character (胖胖, 宝宝) is how Chinese makes
      // a pet name or a fond word: never grammar.
      const little = wmClosed(w) || (lw.little[k] && endK[k] < 0.1 * occK[k] && /^\p{Script=Han}+$/u.test(w) && !coined.has(w) && !nameish.has(w) && !/^(\p{Script=Han})\1$/u.test(w));
      if (little && !_WS_KEEP.has(w)) { learntLittle[id] = 1; okWord[id] = 0; isFunc[id] = 1; }
    }
  }
  if (!(await slice(86))) return null;

  // Phrases: document frequency (once per message), Apriori-pruned. Keys
  // are integers: a 2-word phrase a·V+b, a 3-word one (its first two words'
  // phrase)·V+c, a 4-word one (its first three's)·V+d — no strings built.
  const MIN = 3;
  const K = [null, null, new Map(), new Map(), new Map()];
  const PH = { toks: [], n: [new Int32Array(1024), new Int32Array(1024), new Int32Array(1024), new Int32Array(1024)], last: new Int32Array(1024), vars: new Map() };
  const tokGood = new Uint8Array(V);
  for (let id = 0; id < V; id++) tokGood[id] = df[0][id] >= MIN && (!_WS_NUMISH.test(words[id]) || words[id] === '666') ? 1 : 0;
  const freq = p => p !== undefined && PH.n[0][p] >= MIN;
  const p2 = (a, b) => K[2].get(a * V + b);
  const p3 = (a, b, c) => { const x = p2(a, b); return x === undefined ? undefined : K[3].get(x * V + c); };
  const pidOf = tk => (tk.length === 2 ? p2(tk[0], tk[1]) : tk.length === 3 ? p3(tk[0], tk[1], tk[2]) : undefined);
  // How a phrase was written where any of its words was written another way
  // ("see you tmr", "gm"); a window that cuts a short form in two is skipped.
  const phraseVar = (p, a, b) => {
    if (sstream[a] === -3 || (b + 1 < len && sstream[b + 1] === -3)) return;
    let any = false;
    for (let k = a; k <= b; k++) if (sstream[k] !== -1) { any = true; break; }
    if (!any) return;
    const parts = [], aS = [];
    let ty = 0;
    for (let k = a; k <= b; k++) {
      const sv = sstream[k];
      if (sv >= 0) { parts.push(sStr[sv]); if (sType[sv]) { ty = Math.max(ty, sType[sv] === 1 ? 2 : 1); aS.push(sStr[sv]); } }
      else if (sv <= -10) { parts.push(sStr[-10 - sv]); ty = 2; aS.push(sStr[-10 - sv]); }
      else if (sv !== -3) parts.push(words[stream[k]]);
    }
    _wsVar(PH.vars, p, _wsJoin(parts), 1, ['T', 'M', 'L'][ty], aS.join('|'));
  };
  for (let n = 2; n <= 4; n++) {
    let q = 0, g = msgG[0], cs = 0;          // cs: start of the current clause
    for (let x = 0; x < len; x++) {
      if ((x & 0xFFF) === 0xFFF && !(await slice(86 + Math.round(((n - 2) + x / len) / 3 * 13)))) return null;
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
      phraseVar(p, x - n + 1, x);
    }
    if (!(await slice(-1))) return null;
  }
  // L5 (43-word-model.js): freedom at both ends. A phrase that is a piece
  // of a longer one has the same word beside it nearly every time ("我 还" —
  // always 以为 after it): the entropy of its left and right neighbours, a
  // clause edge counting as a new neighbour each time. One more pass, only
  // for the phrases seen in ≥ MIN messages: O(T · 3).
  const nbL = new Map(), nbR = new Map(), occN = new Map(), wholeN = new Map();
  // …and how often each word ends a clause: a phrase is a whole thing to say,
  // so it cannot end on a word that (almost) never ends one — 阿胖已经, 我们俩有点
  // are the start of something, not a phrase. Learnt from this chat, O(T).
  const tokN = new Int32Array(V), endN = new Int32Array(V), startN = new Int32Array(V), partic = new Uint8Array(V);
  for (let id = 0; id < V; id++) if (_WS_PARTICLES.has(words[id])) partic[id] = 1;
  {
    let edge = 0;
    const note = (m, p, v) => { let x = m.get(p); if (!x) m.set(p, (x = new Map())); x.set(v, (x.get(v) || 0) + 1); };
    let cs = 0;
    for (let x = 0; x < len; x++) {
      if ((x & 0xFFFF) === 0xFFFF && !(await slice(-1))) return null;
      const v = stream[x];
      if (v < 0) { cs = x + 1; continue; }
      tokN[v]++;
      if (x + 1 >= len || stream[x + 1] < 0 || partic[stream[x + 1]]) endN[v]++;
      if (x === cs) startN[v]++;
      for (let n = 2; n <= 4 && x - cs + 1 >= n; n++) {
        let p;
        if (n === 2) p = p2(stream[x - 1], v);
        else if (n === 3) { const ab = p2(stream[x - 2], stream[x - 1]); p = ab === undefined ? undefined : K[3].get(ab * V + v); }
        else { const abc = p3(stream[x - 3], stream[x - 2], stream[x - 1]); p = abc === undefined ? undefined : K[4].get(abc * V + v); }
        if (p === undefined) break;
        if (PH.n[0][p] < MIN) continue;
        // A sentence particle after it (…吃饭吧, …busy啦) closes the clause: an edge.
        const lE = x - n < cs, rE = !(x + 1 < len && stream[x + 1] >= 0) || partic[stream[x + 1]] === 1;
        note(nbL, p, lE ? -(++edge) : stream[x - n]);
        note(nbR, p, rE ? -(++edge) : stream[x + 1]);
        occN.set(p, (occN.get(p) || 0) + 1);
        if (lE && rE) wholeN.set(p, (wholeN.get(p) || 0) + 1);
      }
    }
  }
  const entropy = m => { if (!m) return 0; let t = 0, h = 0; for (const c of m.values()) t += c; for (const c of m.values()) h -= c / t * Math.log(c / t); return h; };
  stream = null; sstream = null;
  // A phrase holds at least one open word (not grammar, not a little word
  // the model learnt) and does not end on a particle (图书馆吧 is 图书馆).
  const phraseOk = (toks, p) => {
    const last = words[toks[toks.length - 1]];
    if (toks.length === 2 && words[toks[0]].length > 1 && last.length === 1 && wmClosed(last)) return false;   // 加班了 is 加班
    // A whole clause most times it is said (我也是, 事情太多了, me too) is a set
    // expression, whatever words it is made of.
    if (!_WS_PARTICLES.has(last) && (wholeN.get(p) || 0) >= 0.5 * (occN.get(p) || 1) && (occN.get(p) || 0) >= MIN) return true;
    if (_WS_START_EDGE.has(words[toks[0]]) || _WS_END_EDGE.has(last) || _WS_PARTICLES.has(last)) return false;
    const z = toks[toks.length - 1];
    if (/\p{Script=Han}$/u.test(last) && tokN[z] >= 20 && endN[z] < 0.03 * tokN[z]) return false;
    // …nor start on one that never starts one (哦 / 了 / 啦 + what follows).
    const a = toks[0], first = words[a];
    if (/^\p{Script=Han}/u.test(first) && tokN[a] >= 20 && startN[a] < 0.03 * tokN[a]) return false;
    return toks.some(v => !isFunc[v] && !isStop[v] && !wmClosed(words[v]));
  };
  // Only the phrases that can be shown are kept (the rest, and the key maps,
  // are let go): each with its counts, cohesion and, for 3–4 words, the two
  // shorter phrases inside it (as indexes into the kept list, −1 when not kept).
  const keep = new Int32Array(PH.toks.length).fill(-1), ph = [];
  for (let p = 0; p < PH.toks.length; p++) {
    if ((p & 4095) === 4095 && !(await slice(-1))) return null;
    if (PH.n[0][p] < MIN || !phraseOk(PH.toks[p], p)) continue;
    const toks = PH.toks[p], n0 = PH.n[0][p];
    // Normalised PMI over messages: log(p(phrase) / Π p(word)) / ((n−1)·−log p(phrase)), in [0, 1].
    let lp = Math.log(n0 / M), li = 0;
    for (const v of toks) li += Math.log(Math.max(df[0][v], n0) / M);
    const coh = lp < 0 ? Math.max(0, Math.min(1, (lp - li) / ((toks.length - 1) * -lp))) : 1;
    // Said more often than chance would put its parts together: the t-score
    // of a collocation (Church & Hanks 1991), (observed − expected) / √observed
    // ≥ 1.96 (p < 0.05, as Our words), against the split that explains it best — the
    // phrase cut in two halves meeting independently, E = max over cuts of
    // n(left)·n(right)/M (the same minimum split as the word model's L2).
    // A sentence pattern filled with every noun (阿胖想 + 加班) or two set
    // phrases in a row (为啥 + 事情太多了) is no more than its halves.
    const nOf = tk => { if (tk.length === 1) return df[0][tk[0]]; const q = pidOf(tk); return q === undefined ? 0 : PH.n[0][q]; };
    let E = 0;
    for (let k = 1; k < toks.length; k++) E = Math.max(E, nOf(toks.slice(0, k)) * nOf(toks.slice(k)) / M);
    // …and its words hold together (normalised PMI ≥ 0.15): a sentence frame
    // filled from a few thousand combinations can pass a test at 5 % by
    // chance alone; its words barely attract each other (NPMI ≈ 0.05).
    const sig = (n0 - E) / Math.sqrt(n0) >= 1.96 && coh >= 0.15;
    keep[p] = ph.length;
    // Two Han characters the segmenter keeps apart but the chat keeps
    // together, again and again (a pet name, 没事, 唔该…): a word of the chat's
    // own, listed under Words, not Phrases. Cohesion is what tells a word
    // from two words that happen to meet (新词发现). Only without the word
    // model (too little Chinese to learn from): the model has already cut.
    const zw = !wm && toks.length === 2 && _WS_ONECHAR.test(words[toks[0]]) && _WS_ONECHAR.test(words[toks[1]]) && /\p{Script=Han}/u.test(words[toks[0]] + words[toks[1]]) &&
      coh >= 0.5 && !(isFunc[toks[0]] && isFunc[toks[1]]) && !stopW(words[toks[0]] + words[toks[1]]) && !_WS_PARTICLES.has(words[toks[1]]);
    const free = Math.min(entropy(nbL.get(p)), entropy(nbR.get(p)));
    ph.push({ toks, n: [n0, PH.n[1][p], PH.n[2][p], PH.n[3][p]], l: -1, r: -1, coh, free, cut: free < Math.min(0.9, 0.45 * Math.log(Math.max(2, n0))), sig, vs: PH.vars.get(p) || null, gone: false, zw });
  }
  for (const x of ph) {
    if (x.toks.length < 3) continue;
    const l = pidOf(x.toks.slice(0, -1)), r = pidOf(x.toks.slice(1));
    if (l !== undefined) x.l = keep[l];
    if (r !== undefined) x.r = keep[r];
  }
  // One word written together or apart (goodnight / good night), or — in
  // Chinese, which has no spaces — the same characters cut differently by the
  // segmenter in different sentences (好想你 / 好想 你): the form written in
  // more messages takes the other in.
  for (const x of ph) {
    if (x.toks.length !== 2) continue;
    const a = words[x.toks[0]], b = words[x.toks[1]];
    const han = /^\p{Script=Han}+$/u.test(a) && /^\p{Script=Han}+$/u.test(b), latin = /^[a-z]+$/.test(a) && /^[a-z]+$/.test(b);
    if (!han && !latin) continue;
    const j = ids.get(a + b), text = _wsJoin([a, b]);
    if (j === undefined || up[j] !== j || !df[0][j] || !okWord[j] || apart.has(a + b) || apart.has(text)) continue;
    if (df[0][j] >= x.n[0]) {
      for (let gi = 0; gi < 4; gi++) df[gi][j] += x.n[gi];
      usesR[j] += x.n[0];
      _wsVar(wVar, j, text, x.n[0], 'M', text);
      x.gone = true;
    } else {
      for (let gi = 0; gi < 4; gi++) x.n[gi] += df[gi][j];
      if (!x.vs) x.vs = new Map();
      const v = x.vs.get(a + b);
      if (v) v[0] += df[0][j]; else x.vs.set(a + b, [df[0][j], 'M', a + b]);
      okWord[j] = 0;
    }
  }
  if (!(await slice(99))) return null;

  if (!(await slice(-1))) return null;
  // What each word is shown as, and its other spellings.
  const wShow = new Map();
  for (const [id, vs] of wVar) {
    if (!okWord[id] || df[0][id] < 2) continue;
    let other = 0;
    for (const v of vs.values()) other += v[0];
    wShow.set(id, _wsHead(words[id], usesR[id] - other, vs));
  }
  for (const x of ph) {
    const key = _wsJoin(x.toks.map(v => words[v]));
    let other = 0;
    if (x.vs) for (const v of x.vs.values()) other += v[0];
    x.key = key;
    x.show = _wsHead(key, x.n[0] - other, x.vs);
  }
  // Whole messages by their keys ("Good morning!!", "good morning", "gm").
  const sent = _wsCtr(), sVar = new Map();
  for (let r = 0; r < sentRec.length; r++) {
    if ((r & 2047) === 2047 && !(await slice(-1))) return null;
    const [g, sIds, sSf, emo] = sentRec[r];
    const key = _wsJoin(sIds.map(id => words[up[id]])) + (emo ? ' ' + emo : '');
    _wsAdd(sent, g, key);
    // As the reader wrote it: short forms, the other script form, and the
    // words a merge took in ("cats are weird"); stretched letters stay folded.
    const parts = [], aS = [];
    let ty = 0;
    sSf.forEach((x, j) => {
      const id = sIds[j];
      if (x === null) {
        if (up[id] !== id && !quiet[id]) { parts.push(words[id]); ty = Math.max(ty, 1); aS.push(words[id]); }
        else parts.push(words[up[id]]);
      } else if (x[0] === '\u0001') { parts.push(x.slice(1)); ty = 2; aS.push(x.slice(1)); }
      else if (x) parts.push(x);
    });
    const surf = _wsJoin(parts) + (emo ? ' ' + emo : '');
    if (surf !== key) _wsVar(sVar, key, surf, 1, ['T', 'M', 'L'][ty], aS.join('|'));
  }
  const sShow = new Map();
  for (const [key, vs] of sVar) {
    let other = 0;
    for (const v of vs.values()) other += v[0];
    sShow.set(key, _wsHead(key, (sent.all.get(key) || 0) - other, vs));
  }
  _mem.wsPct = 100;
  return { V, words, ids, up, df, okWord, wShow, ph, shown, sent, sShow, emoji, combos, laughs, laughN, smash, smashN, cries, cryN, repeats, stretched, particles, MIN,
    even, learntLittle, learnt: wm ? wm.found.slice(0, 200) : [] };
}

/* The lists, with the words the reader left out (✕) taken away: words,
   phrases holding one, and any list line that is one. Each line is
   [shown, count, {q: what a tap searches, vars, apart, fam, hide}].
   O(V log V + c·L). */
function _wsBoards(raw, hidden) {
  const { V, words, ids, up, df, okWord, wShow, ph, shown, sent, sShow, emoji, combos, laughs, laughN, smash, smashN, cries, cryN, repeats, stretched, particles, MIN } = raw;
  const hidId = new Uint8Array(V);
  for (const w of hidden) for (const k of [w, _wsKeyOfWord(w)]) { const id = ids.get(k); if (id !== undefined) hidId[up[id]] = 1; }
  const skip = k => hidden.has(k);
  const line = (key, n, sh, extra) => {
    const head = sh ? sh.head : key;
    return [head, n, Object.assign({ q: _wsQuery(head, sh && sh.vars), vars: sh && sh.vars, apart: sh && sh.apart, hide: head, key }, extra)];
  };
  const ok = ph.map(x => !x.gone && !x.toks.some(v => hidId[v]) && !hidden.has(x.key) && !hidden.has(x.show.head));
  // A shorter phrase living ≥ 75 % inside a longer one gives way to it: O(c).
  const inside = new Uint8Array(ph.length);
  ph.forEach((x, p) => {
    if (!ok[p]) return;
    for (const sub of [x.l, x.r]) if (sub >= 0 && x.n[0] >= 0.75 * ph[sub].n[0]) inside[sub] = 1;
  });
  // A Chinese word said ≥ 75 % of the time inside one phrase that is shown
  // (说得 in 你说得对, 吃饭 in 吃饭了吗) is a piece of that phrase, where the
  // segmenter's cut is a guess; a word written with spaces round it is the
  // writer's own word, and stays (shiok in "wah so shiok"): O(c·L).
  const wordIn = new Uint8Array(V);
  ph.forEach((x, p) => {
    if (!ok[p] || inside[p] || x.zw || x.cut || !x.sig || x.n[0] < MIN) return;
    for (const v of x.toks) if (x.n[0] >= 0.75 * df[0][v] && /^\p{Script=Han}+$/u.test(words[v])) wordIn[v] = 1;
  });
  const byKey = new Map(ph.map((x, p) => [x.toks.join(','), p]));
  const sentLine = (gi, [k, n]) => line(k, n, sShow.get(k));
  const board = (gi) => {
    const c = df[gi];
    const w = [];
    for (let id = 0; id < V; id++) {
      if (!okWord[id] || hidId[id] || wordIn[id] || c[id] < (gi ? 2 : MIN)) continue;
      const sh = wShow.get(id);
      if (sh && hidden.has(sh.head)) continue;
      w.push(id);
    }
    // L6: messages × √(evenness over time) — a word said for years before one
    // pasted on a single day; the count shown stays the messages.
    const rk = id => c[id] * Math.sqrt(Math.max(0.05, raw.even[id]));
    w.sort((a, b) => rk(b) - rk(a) || (words[a] < words[b] ? -1 : 1));
    // The chat's own Chinese words (two characters the dictionary keeps
    // apart), in their place by count: O(c + k log k).
    const wl = w.slice(0, gi ? 15 : 80).map(id => [rk(id), line(words[id], c[id], wShow.get(id))]);
    for (let p = 0; p < ph.length; p++) if (ph[p].zw && ok[p] && ph[p].n[gi] >= (gi ? 2 : MIN)) wl.push([ph[p].n[gi], line(ph[p].key, ph[p].n[gi], ph[p].show)]);
    wl.sort((a, b) => b[0] - a[0]);
    const sm = gi ? sent.by[gi - 1] : sent.all;
    const sentTop = _wsTop(sm, 15, MIN, k => skip(k) || (sShow.has(k) && skip(sShow.get(k).head)));
    const sentKeys = new Set(sentTop.map(x => x[0]));
    // Phrases by messages × cohesion (longer ones a little ahead).
    const weight = p => ph[p].n[gi] * (1 + 0.25 * (ph[p].toks.length - 2)) * (0.35 + ph[p].coh);
    const ranked = [];
    for (let p = 0; p < ph.length; p++) if (ok[p] && !inside[p] && !ph[p].zw && !ph[p].cut && ph[p].sig && ph[p].n[gi] >= MIN) ranked.push(p);
    ranked.sort((a, b) => weight(b) - weight(a));
    // Families: phrases that differ only in their last word ("see you
    // tomorrow / later / soon") are one line, "see you …", with each ending.
    const fams = new Map();
    for (const p of ranked.slice(0, 120)) {
      const t = ph[p].toks;
      if (t.length < 3) continue;
      const k = t.slice(0, -1).join(',');
      if (!fams.has(k)) fams.set(k, []);
      fams.get(k).push(p);
    }
    const inFam = new Set(), items = [];
    for (const [k, members] of fams) {
      if (members.length < 2) continue;
      const hp = byKey.get(k), sum = members.reduce((s, p) => s + ph[p].n[gi], 0);
      const pre = ph[members[0]].toks.slice(0, -1), preText = _wsJoin(pre.map(v => words[v]));
      if (hidden.has(preText)) continue;
      // In Chinese the shared start must be a phrase in its own right (it
      // passed the tests above: an open word, ends where a clause can end) —
      // 她等 … / 我们俩已经 … are the start of a sentence, not a family.
      if (hp === undefined && /\p{Script=Han}/u.test(preText)) continue;
      members.forEach(p => inFam.add(p));
      if (hp !== undefined) inFam.add(hp);
      const n = Math.max(sum, hp !== undefined ? ph[hp].n[gi] : 0);
      // Each ending as the chat writes it ("see you … tmr").
      const fam = members.slice(0, 5).map(p => { const x = ph[p], head = x.show.head; return [head.startsWith(preText) && head.length > preText.length ? head.slice(preText.length).trim() : words[x.toks[x.toks.length - 1]], x.n[gi], _wsQuery(head, x.show.vars), head]; });
      items.push({ w: members.reduce((s, p) => s + weight(p), 0), l: line(preText, n, null, { fam, hide: preText, q: preText }) });
    }
    // One phrase seen through two windows of the same longer one, one word
    // apart ("我们去老地方" / "去老地方吧"), with about the same count: one line.
    const shifted = (x, y) => x.length === y.length && (x.slice(1).join(',') === y.slice(0, -1).join(',') || y.slice(1).join(',') === x.slice(0, -1).join(','));
    const picked = [];
    for (const p of ranked) {
      if (picked.length >= 20) break;
      if (inFam.has(p)) continue;
      const x = ph[p];
      if (picked.some(q => shifted(x.toks, ph[q].toks) && Math.min(x.n[gi], ph[q].n[gi]) >= 0.6 * Math.max(x.n[gi], ph[q].n[gi]))) continue;
      // Nearly always the whole message: it is under Sent most.
      if (sentKeys.has(x.key) && (sm.get(x.key) || 0) >= 0.8 * x.n[gi]) continue;
      picked.push(p);
      items.push({ w: weight(p), l: line(x.key, x.n[gi], x.show) });
    }
    items.sort((a, b) => b.w - a.w);
    const pick = ctr => (gi ? ctr.by[gi - 1] : ctr.all);
    return {
      words: wl.slice(0, gi ? 15 : 80).map(x => x[1]),   // 80: the word cloud below uses them too
      phrases: items.slice(0, 15).map(x => x.l),
      sent: sentTop.map(x => sentLine(gi, x)),
      emoji: _wsTop(pick(emoji), 24, 1, skip).map(([k, n]) => [_wsEmojiShow(k), n]),
      combos: _wsTop(pick(combos), 8, 2),
      laughs: { n: laughN[gi], top: _wsTop(pick(laughs), 6) },
      smash: { n: smashN[gi], top: _wsTop(pick(smash), 3) },
      cries: { n: cryN[gi], top: _wsTop(pick(cries), 4) },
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
  const anyApart = list.some(x => x[2] && x[2].apart);         // then every line keeps the ≠ place, so the bars line up
  return `<ol class="st-rank${opts.cls ? ' ' + opts.cls : ''}">` + list.map(([w, n, x]) => {
    const pct = Math.max(4, Math.round(n / max * 100));
    const show = truncateText(w, 40) + (x && x.fam ? ' …' : '');
    const vars = x && x.vars ? `<span class="st-vars">${x.vars.map(v => _ME(truncateText(v[0], 24))).join(' · ')}</span>` : '';
    const open = x && x.apart && _mem.stApart === x.key;
    let h = `<li${x && (x.fam || open) ? ' class="st-more"' : ''}><button type="button" class="mem-phrase" data-mem-search="${_ME(x ? x.q : w)}" title="${_ME(t(x && x.vars ? 'st.say.searchAll' : 'mem.words.searchIt'))}">${_ME(show)}${vars}</button>` +
      `<span class="st-bar" aria-hidden="true"><i style="width:${pct}%"></i></span><span class="st-n">${n.toLocaleString()}</span>`;
    if (x && x.apart) h += `<button type="button" class="mem-x st-apart-btn" data-ws-apart-open="${_ME(x.key)}" aria-expanded="${open ? 'true' : 'false'}" title="${_ME(t('st.say.apartQ'))}" aria-label="${_ME(t('st.say.apartQ'))}">≠</button>`;
    else if (anyApart) h += '<span class="st-apart-btn" aria-hidden="true"></span>';
    if (opts.hide !== false) h += memHideBtn('data-mem-hide-word', x ? x.hide : w, 'mem.words.hide');
    if (x && x.fam) h += '<div class="st-fam mem-chips">' + x.fam.map(([tail, fn, q]) => `<button type="button" class="mem-chip" data-mem-search="${_ME(q)}">${_ME(truncateText(tail, 24))} <span class="mem-dim">${fn.toLocaleString()}</span></button>`).join('') + '</div>';
    if (open) h += `<div class="st-apart mem-chips"><span class="mem-dim">${_ME(t('st.say.apartLead'))}</span>` + x.apart.map(([s, a]) => `<button type="button" class="mem-chip" data-ws-apart="${_ME(a)}">${_ME(truncateText(s, 24))}</button>`).join('') + '</div>';
    return h + '</li>';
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
  if (b.cries.n) h += `<h4 class="st-sub">${_ME(t('st.say.cries', { n: b.cries.n.toLocaleString() }))}</h4>` + _wsList(b.cries.top, { hide: false });
  if (b.smash.n) h += `<h4 class="st-sub">${_ME(t('st.say.smash', { n: b.smash.n.toLocaleString() }))}</h4>` + _wsList(b.smash.top, { hide: false });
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
  const el = e.target.closest('[data-st-tab],[data-st-who],[data-ws-apart-open],[data-ws-apart]');
  if (!el) return;
  const box = document.getElementById('st-say');
  // "Not the same word": these spellings are counted on their own from now on
  // (a correction, with Undo; My corrections lists it). The chat is read again.
  if (el.dataset.wsApart !== undefined) {
    const parts = el.dataset.wsApart.split('|').filter(Boolean);
    _mem.stApart = null;
    changeCorrections(c => { if (!c.apart) c.apart = Object.create(null); for (const p of parts) c.apart[p] = Date.now(); }, t('st.say.apartSaved', { w: parts.join(', ') }));
    return;
  }
  if (el.dataset.wsApartOpen !== undefined) _mem.stApart = _mem.stApart === el.dataset.wsApartOpen ? null : el.dataset.wsApartOpen;
  if (el.dataset.stTab) _mem.stTab = el.dataset.stTab;
  if (el.dataset.stWho !== undefined) _mem.stWho = parseInt(el.dataset.stWho, 10);
  if (!box) return;
  box.innerHTML = statsSayInner();
  const sel = el.dataset.stTab ? `[data-st-tab="${el.dataset.stTab}"]` : el.dataset.stWho !== undefined ? `[data-st-who="${el.dataset.stWho}"]` : `[data-ws-apart-open="${CSS.escape(el.dataset.wsApartOpen)}"]`;
  const again = box.querySelector(sel);
  if (again) again.focus();
});
