#!/usr/bin/env node
/* ============================================================
   Build and embed the compact EN + ZH background frequency prior
   for MemCore L4 (salience vs. everyday language).

   Source: Hermit Dave FrequencyWords (OpenSubtitles 2018 spoken/dialogue
   corpus; the word lists are CC BY-SA 4.0 (the repository's code is MIT) —
   see docs/licences/CC-BY-SA-4.0-FrequencyWords.txt):
     - tools/prior/en_top6k.txt  → top 5,000 English unigrams
     - tools/prior/zh_top8k.txt  → top 5,000 Simplified Chinese unigrams
       (Traditional entries folded via tools/opencc/TSCharacters.txt)
     - Compact everyday conversational phrase prior (EN + ZH, ~300 phrases)
       for common multi-word expressions whose unigram independence product
       underestimates their true everyday conversational rate.

   Encoding (bucket-grouped by 1-byte quantized log10 probability):
     q = clamp(round((log10(p) - LOG_MIN) / (LOG_MAX - LOG_MIN) * 255), 0, 255)
     where LOG_MIN = -7.5, LOG_MAX = -1.0 (precision ≈ 0.0255 dex).
     Payload format:
       Section 0 (EN words):  "<q>:<w1> <w2> ...\n"
       "\x01"
       Section 1 (ZH words):  "<q>:<w1> <w2> ...\n"
       "\x01"
       Section 2 (phrases):   "<q>:<p1>|<p2>|...\n"
     Compressed with deflate-raw (level 9) → base64 between
     /* @memprior:begin * / and /* @memprior:end * / in src/scripts/45-mem-core.js.

   Usage: node tools/prior/embed.mjs [--dry-run]
   ============================================================ */
import fs from 'node:fs';
import zlib from 'node:zlib';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, '..', '..');
const scripts = path.join(root, 'src', 'scripts');
const dryRun = process.argv.includes('--dry-run');

const LOG_MIN = -7.5;
const LOG_MAX = -1.0;
const quant = p => {
  const lp = Math.log10(Math.max(1e-8, p));
  return Math.max(0, Math.min(255, Math.round(((lp - LOG_MIN) / (LOG_MAX - LOG_MIN)) * 255)));
};

/* Load OpenCC 1-to-1 T→S map so ZH prior keys are 100% Simplified (matching L0). */
function loadT2S() {
  const raw = fs.readFileSync(path.join(root, 'tools', 'opencc', 'TSCharacters.txt'), 'utf8');
  const map = new Map();
  for (const line of raw.split(/\r?\n/)) {
    const s = line.trim();
    if (!s || s.startsWith('#') || s.includes('@tofu-risk')) continue;
    const parts = s.split('\t');
    if (parts.length < 2) continue;
    const t = parts[0].trim(), v = parts[1].trim().split(/\s+/)[0];
    if (t.length === 1 && v.length === 1 && t !== v && !map.has(t)) map.set(t, v);
  }
  return s => {
    let out = '';
    for (const ch of s) out += map.get(ch) || ch;
    return out;
  };
}

function parseFreqFile(filePath, filterFn, transformFn, maxItems) {
  const raw = fs.readFileSync(filePath, 'utf8');
  const counts = new Map();
  let total = 0;
  for (const line of raw.split(/\r?\n/)) {
    if (!line) continue;
    const sp = line.lastIndexOf(' ');
    if (sp <= 0) continue;
    let w = line.slice(0, sp).trim().toLowerCase();
    const c = parseInt(line.slice(sp + 1), 10);
    if (!w || !(c > 0)) continue;
    if (transformFn) w = transformFn(w);
    if (!filterFn(w)) continue;
    counts.set(w, (counts.get(w) || 0) + c);
    total += c;
  }
  // OpenSubtitles top-6k accounts for ~85% of full corpus tokens; scale total accordingly
  const fullTotal = total / 0.85;
  const sorted = [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, maxItems);
  return { sorted, fullTotal };
}

/* Everyday conversational phrases (EN + ZH), written by hand, each with a
   hand-set per-message probability (1e-4 to 3e-3). Neither the list nor the
   numbers were measured from a corpus (2026-12-12 review): MemCore uses them
   only to rank phrases, never as a "× more than everyday" number, and the
   reader's other kept chats are the measured comparison (45, R4). */
const COMMON_PHRASES_EN = [
  ['on my way', 0.0022], ['see you', 0.0030], ['good morning', 0.0030], ['good night', 0.0028],
  ['sounds good', 0.0024], ['let me know', 0.0026], ['how are you', 0.0025], ['makes sense', 0.0018],
  ['no worries', 0.0022], ['right now', 0.0028], ['by the way', 0.0022], ['thank you', 0.0035],
  ['no problem', 0.0024], ['of course', 0.0022], ['take care', 0.0018], ['never mind', 0.0018],
  ['to be honest', 0.0016], ['for real', 0.0014], ['just kidding', 0.0012], ['be right back', 0.0012],
  ['got to go', 0.0014], ['talk to you later', 0.0014], ['how about you', 0.0016], ['what about you', 0.0016],
  ['what do you mean', 0.0020], ['what do you think', 0.0018], ['i don\'t know', 0.0030], ['i love you', 0.0022],
  ['happy birthday', 0.0018], ['happy new year', 0.0014], ['good luck', 0.0018], ['good job', 0.0016],
  ['well done', 0.0014], ['all good', 0.0020], ['so good', 0.0016], ['too bad', 0.0014],
  ['not bad', 0.0016], ['pretty good', 0.0016], ['very good', 0.0016], ['not yet', 0.0022],
  ['almost there', 0.0018], ['on the way', 0.0020], ['just got home', 0.0015], ['got home', 0.0014],
  ['going home', 0.0014], ['heading home', 0.0012], ['at home', 0.0018], ['at work', 0.0018],
  ['next week', 0.0018], ['last week', 0.0016], ['this week', 0.0018], ['next time', 0.0018],
  ['last time', 0.0016], ['this morning', 0.0018], ['this evening', 0.0014], ['last night', 0.0020],
  ['later tonight', 0.0012], ['tomorrow morning', 0.0014], ['this weekend', 0.0016], ['next month', 0.0012],
  ['a bit', 0.0022], ['a lot', 0.0025], ['a little', 0.0022], ['kind of', 0.0020], ['sort of', 0.0016],
  ['in a bit', 0.0014], ['in a min', 0.0014], ['one sec', 0.0016], ['just a sec', 0.0015],
  ['wait a sec', 0.0015], ['hold on', 0.0018], ['hang on', 0.0014], ['come on', 0.0022],
  ['go ahead', 0.0016], ['no way', 0.0020], ['for sure', 0.0020], ['not sure', 0.0022],
  ['my bad', 0.0016], ['so sorry', 0.0018], ['thank goodness', 0.0010], ['oh my god', 0.0022],
  ['what happened', 0.0020], ['are you ok', 0.0016], ['are you okay', 0.0016], ['are you free', 0.0016],
  ['are you ready', 0.0016], ['where are you', 0.0022], ['who is this', 0.0012], ['what time', 0.0020],
  ['how much', 0.0018], ['how long', 0.0018], ['how many', 0.0016], ['too late', 0.0016],
  ['too much', 0.0018], ['so much', 0.0022], ['as well', 0.0018], ['at least', 0.0016],
  ['in fact', 0.0014], ['by the time', 0.0012], ['at the moment', 0.0012], ['don\'t worry', 0.0022],
  ['never heard', 0.0010], ['i guess', 0.0020], ['i think', 0.0028], ['i mean', 0.0024],
  ['you know', 0.0028], ['i know', 0.0026], ['i see', 0.0024], ['i hope', 0.0018],
  ['i wish', 0.0014], ['i feel', 0.0018], ['i need', 0.0020], ['i want', 0.0022],
  ['looks good', 0.0018], ['looks great', 0.0014], ['sounds great', 0.0016], ['feel better', 0.0014],
  ['get well', 0.0012], ['safe flight', 0.0010], ['safe trip', 0.0010], ['have fun', 0.0018],
  ['enjoy your', 0.0012], ['miss you', 0.0020], ['love you', 0.0024], ['call you', 0.0018],
  ['text you', 0.0014], ['tell me', 0.0020], ['excuse me', 0.0016], ['pardon me', 0.0010],
  ['see you later', 0.0020], ['see you soon', 0.0018], ['see you tomorrow', 0.0020], ['see you tonight', 0.0014],
  ['call you later', 0.0016], ['talk later', 0.0015], ['running late', 0.0014], ['bit late', 0.0012],
  ['your day', 0.0012], ['lunch later', 0.0010], ['dinner later', 0.0010], ['wake up', 0.0016],
  ['sleep well', 0.0014], ['sweet dreams', 0.0012], ['going to sleep', 0.0014], ['going to bed', 0.0014],
  ['long time', 0.0016], ['first time', 0.0016], ['every day', 0.0016], ['every time', 0.0014],
  ['other day', 0.0012], ['same here', 0.0016], ['me too', 0.0022], ['not really', 0.0018],
  ['why not', 0.0018], ['up to you', 0.0016], ['fine by me', 0.0012], ['works for me', 0.0014],
];

const COMMON_PHRASES_ZH = [
  ['等一下', 0.0032], ['什么意思', 0.0028], ['真的假的', 0.0026], ['不好意思', 0.0030],
  ['没关系', 0.0030], ['你在干嘛', 0.0024], ['先这样吧', 0.0022], ['好久不见', 0.0022],
  ['明天再说', 0.0022], ['吃饭了吗', 0.0024], ['吃了吗', 0.0022], ['怎么了', 0.0030],
  ['可以吗', 0.0026], ['知道了', 0.0030], ['好的呀', 0.0024], ['快到了', 0.0024],
  ['在哪里', 0.0026], ['什么时候', 0.0028], ['为什么', 0.0032], ['差不多', 0.0026],
  ['无所谓', 0.0020], ['算了吧', 0.0022], ['没问题', 0.0030], ['谢谢你', 0.0028],
  ['对不起', 0.0028], ['早点睡', 0.0024], ['辛苦了', 0.0026], ['注意安全', 0.0020],
  ['好好休息', 0.0022], ['改天见', 0.0018], ['回头聊', 0.0020], ['一会儿见', 0.0020],
  ['等会聊', 0.0020], ['别客气', 0.0018], ['不客气', 0.0020], ['没啥事', 0.0020],
  ['刚到家', 0.0022], ['在路上', 0.0024], ['马上到', 0.0024], ['马上来', 0.0020],
  ['我快到了', 0.0022], ['我也觉得', 0.0024], ['我也是', 0.0024], ['我也想', 0.0020],
  ['不确定', 0.0020], ['不知道', 0.0032], ['没收到', 0.0018], ['看到了', 0.0024],
  ['收到了', 0.0024], ['太好了', 0.0026], ['太棒了', 0.0020], ['太难了', 0.0020],
  ['太累了', 0.0022], ['太晚了', 0.0020], ['没事吧', 0.0022], ['还好吗', 0.0022],
  ['还好吧', 0.0022], ['还行吧', 0.0022], ['还可以', 0.0026], ['差不多吧', 0.0020],
  ['有可能', 0.0022], ['不可能', 0.0024], ['说不定', 0.0020], ['不一定', 0.0022],
  ['来不及', 0.0020], ['来得及', 0.0018], ['慢点走', 0.0018], ['早点休息', 0.0022],
  ['生日快乐', 0.0020], ['新年快乐', 0.0018], ['恭喜你', 0.0018], ['加油呀', 0.0018],
  ['等一会', 0.0024], ['等会儿', 0.0024], ['等下聊', 0.0020], ['一会儿', 0.0026],
  ['明天见', 0.0024], ['拜拜啦', 0.0020], ['睡着了', 0.0020], ['起床了', 0.0020],
  ['刚起床', 0.0020], ['刚下班', 0.0022], ['在下班', 0.0016], ['去吃饭', 0.0022],
  ['吃什么', 0.0024], ['干嘛呢', 0.0022], ['干什么', 0.0024], ['说什么', 0.0022],
  ['怎么样', 0.0030], ['怎么办', 0.0028], ['怎么回事', 0.0022], ['啥意思', 0.0022],
  ['有什么', 0.0024], ['有没有', 0.0028], ['是不是', 0.0030], ['要不要', 0.0026],
  ['好不好', 0.0024], ['行不行', 0.0022], ['对不对', 0.0024], ['真的吗', 0.0026],
  ['不会吧', 0.0024], ['不是吧', 0.0024], ['当然啦', 0.0020], ['肯定啊', 0.0020],
  ['没必要', 0.0020], ['别担心', 0.0022], ['慢慢来', 0.0022], ['没关系啦', 0.0020],
  ['先忙吧', 0.0020], ['你先忙', 0.0020], ['我去忙', 0.0018], ['有空吗', 0.0022],
  ['有时间', 0.0022], ['没时间', 0.0022], ['挺好的', 0.0026], ['挺不错', 0.0022],
  ['还可以吧', 0.0020], ['这么快', 0.0020], ['这么晚', 0.0020], ['这么多', 0.0022],
  ['下班了', 0.0022], ['上班了', 0.0020], ['开会呢', 0.0018], ['在开会', 0.0020],
  ['打电话', 0.0022], ['发给你', 0.0024], ['发我一下', 0.0020], ['看一眼', 0.0018],
  ['看一下', 0.0026], ['想一下', 0.0022], ['问一下', 0.0024], ['说一下', 0.0024],
  ['聊一下', 0.0020], ['休息一下', 0.0020], ['等我一下', 0.0022], ['帮我一下', 0.0020],
];

function bucketLines(entries, sep) {
  const buckets = new Map();
  for (const [w, q] of entries) {
    let arr = buckets.get(q);
    if (!arr) { arr = []; buckets.set(q, arr); }
    arr.push(w);
  }
  const qs = [...buckets.keys()].sort((a, b) => b - a);
  return qs.map(q => `${q}:${buckets.get(q).join(sep)}`).join('\n');
}

const foldT2S = loadT2S();
const en = parseFreqFile(
  path.join(here, 'en_top6k.txt'),
  w => /^[a-z][a-z']{0,22}$/.test(w) && !w.startsWith("'"),
  null,
  5000
);
const zh = parseFreqFile(
  path.join(here, 'zh_top8k.txt'),
  w => /^\p{Script=Han}{1,6}$/u.test(w),
  foldT2S,
  5000
);

const enEntries = en.sorted.map(([w, c]) => [w, quant(c / en.fullTotal)]);
const zhEntries = zh.sorted.map(([w, c]) => [w, quant(c / zh.fullTotal)]);
const phraseEntries = [...COMMON_PHRASES_EN, ...COMMON_PHRASES_ZH].map(([p, prob]) => [p, quant(prob)]);

const payload = [
  bucketLines(enEntries, ' '),
  bucketLines(zhEntries, ' '),
  bucketLines(phraseEntries, '|'),
].join('\x01');

const compressed = zlib.deflateRawSync(Buffer.from(payload, 'utf8'), { level: 9 });
const b64 = compressed.toString('base64');

console.log(`memprior: EN=${enEntries.length} words, ZH=${zhEntries.length} words, phrases=${phraseEntries.length}`);
console.log(`memprior: raw=${Buffer.byteLength(payload)} B → deflate=${compressed.length} B → base64=${b64.length} B (${(b64.length / 1024).toFixed(1)} KB)`);

if (dryRun) process.exit(0);

const re = /(\/\* @memprior:begin \*\/)[\s\S]*?(\/\* @memprior:end \*\/)/;
const target = fs.readdirSync(scripts).map(f => path.join(scripts, f)).find(f => re.test(fs.readFileSync(f, 'utf8')));
if (!target) {
  console.log('memprior: markers not yet in src/scripts/ (skipped injection)');
  process.exit(0);
}
const src = fs.readFileSync(target, 'utf8');
fs.writeFileSync(target, src.replace(re, `$1'${b64}'$2`));
const { build, OUT } = await import('../build.mjs');
fs.writeFileSync(OUT, build().html);
console.log(`memprior: embedded into ${path.basename(target)} and rebuilt ${path.basename(OUT)}`);
