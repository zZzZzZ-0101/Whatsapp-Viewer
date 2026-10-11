#!/usr/bin/env node
/* ============================================================
   Synthetic WhatsApp export generator.

   Produces a folder that looks exactly like a real WhatsApp
   "Export chat" (a _chat.txt + media files), filled with FAKE
   people and FAKE messages. Use it for every test and benchmark —
   real chat exports must never enter this repository.

   Deterministic: same flags → byte-identical output (seeded PRNG).

   Usage:
     node tests/gen-fixture.mjs --out tests/out/fx-ios --messages 3000
     node tests/gen-fixture.mjs --out tests/out/fx-zh --format android-zh --group
     node tests/gen-fixture.mjs --out tests/out/fx-big --messages 120000 --media 4000

   Flags:
     --out <dir>          output folder (created; existing _chat.txt overwritten)
     --messages <n>       approx message count            (default 3000)
     --days <n>           calendar span in days            (default 377)
     --format <f>         ios-en | android-zh              (default ios-en)
     --group              5 participants instead of 2
     --media <n>          approx media files to write      (default messages/40)
     --seed <n>           PRNG seed                        (default 42)

   Every feature the parser handles appears at least once:
   system lines, albums (3+ consecutive photos), stickers, voice
   notes, missing media, deleted (EN + 你/您 variants), edited
   trailers, reactions, "> " replies, URLs, multi-line messages,
   CJK text, emoji, and (in --group) a group-created line.
   ============================================================ */
import fs from 'node:fs';
import path from 'node:path';

const args = Object.fromEntries(
  process.argv.slice(2).reduce((acc, a, i, arr) => {
    if (a.startsWith('--')) acc.push([a.slice(2), arr[i + 1] && !arr[i + 1].startsWith('--') ? arr[i + 1] : true]);
    return acc;
  }, [])
);
const OUT = args.out || 'tests/out/fixture';
const N = parseInt(args.messages || '3000', 10);
const DAYS = parseInt(args.days || '377', 10);
const FORMAT = args.format || 'ios-en';
const GROUP = !!args.group;
const MEDIA = parseInt(args.media || String(Math.max(20, Math.floor(N / 40))), 10);
let seed = parseInt(args.seed || '42', 10) >>> 0;

function rand() { // mulberry32
  seed = (seed + 0x6D2B79F5) >>> 0;
  let t = seed;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const pick = a => a[Math.floor(rand() * a.length)];

const PEOPLE = GROUP
  ? ['Alex Tan', 'Mei Ling', 'Jordan', 'Priya', 'Sam']
  : (FORMAT === 'android-zh' ? ['小明', 'Lily'] : ['Alex Tan', 'Mei Ling']);
const GROUP_NAME = 'Weekend Crew';

const EN = ['ok see you later', 'haha that is so true', 'did you eat yet?', 'running late, 10 min',
  'check this https://example.com/article?id=42', 'good morning!', 'lol', 'sounds good 👍',
  'can you send the notes', 'miss you guys', 'the slider bug again 😅', 'thank you so much',
  'where are we meeting', 'I love this song', 'nope', 'wait what', 'see www.example.org later'];
const ZH = ['好的', '哈哈哈哈', '你吃饭了吗', '明天见', '谢谢你', '我到了', '等我一下',
  '这个太好笑了 😂', '晚安', '周末去哪里玩', '收到', '真的假的'];
const pool = FORMAT === 'android-zh' ? ZH.concat(EN.slice(0, 6)) : EN.concat(ZH.slice(0, 3));

// ---- date / time formatting per export flavour -------------------------
function fmtStamp(d) {
  const day = d.getDate(), mon = d.getMonth() + 1, yr = d.getFullYear();
  const h24 = d.getHours(), mi = String(d.getMinutes()).padStart(2, '0'), se = String(d.getSeconds()).padStart(2, '0');
  if (FORMAT === 'android-zh') {
    const prefix = h24 < 6 ? '凌晨' : h24 < 12 ? '上午' : h24 < 18 ? '下午' : '晚上';
    const h12 = ((h24 + 11) % 12) + 1;
    return { line: (who, body) => `${yr}/${mon}/${day} ${prefix}${h12}:${mi} - ${who}: ${body}`,
             sys: body => `${yr}/${mon}/${day} ${prefix}${h12}:${mi} - ${body}` };
  }
  const h12 = ((h24 + 11) % 12) + 1, ap = h24 < 12 ? 'am' : 'pm';
  const stamp = `[${day}/${mon}/${yr}, ${h12}:${mi}:${se} ${ap}]`;
  return { line: (who, body) => `${stamp} ${who}: ${body}`, sys: body => `${stamp} ${body}` };
}
function attachLine(name) {
  return FORMAT === 'android-zh' ? `${name} (文件附件)` : `‎<attached: ${name}>`;
}

// 1×1 PNG (decodes fine even when the file is named .jpg — browsers sniff).
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
// Minimal valid OGG/opus is not needed — browsers just fail to play; the viewer
// only needs the file to exist so it renders an <audio> element.
const OPUS = Buffer.from('OggS fake voice note for tests');

fs.mkdirSync(OUT, { recursive: true });
const lines = [];
const start = new Date(2025, 0, 6, 8, 0, 0).getTime();
const span = DAYS * 86400000;
let mediaWritten = 0, seq = 0;

// Header system lines
{
  const f = fmtStamp(new Date(start));
  lines.push(f.sys(FORMAT === 'android-zh' ? '消息和通话已进行端到端加密。' : 'Messages and calls are end-to-end encrypted.'));
  if (GROUP) lines.push(f.sys(`${PEOPLE[0]} created group "${GROUP_NAME}"`));
}

let lastText = 'hello';
let prevT = start;
for (let i = 0; i < N; i++) {
  // Bursty timeline: mostly forward drift, with occasional multi-day gaps.
  const frac = i / N;
  const jitter = (rand() - 0.5) * 0.002;
  const t = start + Math.max(0, Math.min(1, frac + jitter)) * span;
  prevT = Math.max(prevT + 1000, t);           // strictly monotonic, like a real export
  const d = new Date(prevT);
  const f = fmtStamp(d);
  const who = pick(PEOPLE);
  const r = rand();

  if (mediaWritten < MEDIA && r < 0.012) {
    // Album: 4 photos in a row from the same sender on the same date.
    for (let k = 0; k < 4; k++) {
      const name = `${String(++seq).padStart(8, '0')}-PHOTO-album.jpg`;
      fs.writeFileSync(path.join(OUT, name), PNG); mediaWritten++;
      lines.push(f.line(who, attachLine(name)));
    }
    continue;
  }
  if (mediaWritten < MEDIA && r < 0.025) {
    const kind = pick(['PHOTO', 'PHOTO', 'STICKER', 'AUDIO']);
    const ext = kind === 'AUDIO' ? 'opus' : kind === 'STICKER' ? 'webp' : 'jpg';
    const name = `${String(++seq).padStart(8, '0')}-${kind}.${ext}`;
    fs.writeFileSync(path.join(OUT, name), kind === 'AUDIO' ? OPUS : PNG); mediaWritten++;
    const cap = rand() < 0.3 ? ' ' + pick(pool) : '';
    lines.push(f.line(who, attachLine(name) + cap));
    continue;
  }
  // zh: WhatsApp's own string is <省略多媒体文件>; <媒体已省略> is an older/other variant we still accept.
  if (r < 0.03) { lines.push(f.line(who, FORMAT === 'android-zh' ? pick(['<省略多媒体文件>', '<媒体已省略>']) : '<Media omitted>')); continue; }
  if (r < 0.035) {
    const del = FORMAT === 'android-zh' ? pick(['您已删除这条消息。', '这条消息已被删除。', '你已删除这条消息。', '此消息已被删除']) : pick(['This message was deleted', 'You deleted this message']);
    lines.push(f.line(who, del)); continue;
  }
  if (r < 0.04) { lines.push(f.line(who, `${pick(pool)} <This message was edited>`)); continue; }
  if (r < 0.045) { lines.push(f.line(who, `Reacted ❤️ to "${lastText.slice(0, 20)}"`)); continue; }
  if (r < 0.05) { lines.push(f.line(who, `> ${lastText}`)); lines.push(pick(pool)); continue; }
  if (r < 0.055) { lines.push(f.line(who, pick(pool))); lines.push(pick(pool)); lines.push(pick(pool)); continue; }
  // Unique searchable token every 500 messages: "needle0", "needle1", …
  const body = (i % 500 === 0) ? `needle${i / 500} ${pick(pool)}` : pick(pool);
  lastText = body;
  lines.push(f.line(who, body));
}

fs.writeFileSync(path.join(OUT, '_chat.txt'), lines.join('\n') + '\n', 'utf8');
console.log(JSON.stringify({ out: OUT, lines: lines.length, media: mediaWritten, format: FORMAT, group: GROUP, people: PEOPLE.length }));
