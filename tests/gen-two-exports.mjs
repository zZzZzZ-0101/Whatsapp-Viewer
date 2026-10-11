#!/usr/bin/env node
/* ============================================================
   One synthetic chat, exported twice — the "friend exports for me" case
   (Phase 3.5, combine exports). Names, texts and photos are invented.

   Export A — the friend's phone: iPhone, English, 24 h with seconds,
     the whole history; the user is saved as "Li Lai"; photos older than
     the media cap read "image omitted".
   Export B — the user's own phone after reinstalling: Android, Chinese,
     dd/mm/yy, minutes only, starts at the reinstall date with the Chinese
     encryption notice; the user's own name is "Lai Li"; every photo since
     the reinstall is a real file (Android file names); the phone clock is
     OFFSET_MIN ahead (travel / another time zone).
   Plus the cases that must still pair up: a message deleted in A but not in
   B, many identical "ok"s, a photo with a caption, a reply quote.

   Usage: node tests/gen-two-exports.mjs --out tests/out/fx-two --messages 3000
   Writes <out>/A/ and <out>/B/ (chat .txt + media) and <out>/truth.json.
   ============================================================ */
import fs from 'node:fs';
import path from 'node:path';

const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const OUT = arg('out', 'tests/out/fx-two');
const N = parseInt(arg('messages', '3000'), 10);
const OFFSET_MIN = parseInt(arg('offset', '60'), 10);
const BFMT = arg('bfmt', 'dmy24');   // 'dmy24' "18/05/26 15:23" · 'zh12' "2026/5/18 下午3:23" 

// Deterministic PRNG (mulberry32) so every run writes the same exports.
let seed = 20260518;
const rnd = () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const pick = a => a[Math.floor(rnd() * a.length)];

const FRIEND = 'Chung Chen', ME_IN_A = 'Li Lai', ME_IN_B = 'Lai Li';
const START = Date.UTC(2024, 9, 1, 8, 0, 0);
const REINSTALL = Date.UTC(2026, 4, 18, 14, 23, 0);
const END = Date.UTC(2026, 9, 9, 22, 0, 0);
const WORDS = ['lunch', 'library', 'bus', 'tutorial', 'homework', 'movie', 'rain', 'coffee', 'exam', 'project', 'weekend', 'gym', 'notes', 'train', 'birthday', 'concert', 'beach', 'dinner'];
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');

// The master chat (truth).
const msgs = [];
let t = START;
const step = (END - START) / N;
for (let i = 0; i < N; i++) {
  t += Math.floor(step * (0.2 + rnd() * 1.6));
  if (t > END) t = END - (N - i) * 1000;
  const who = rnd() < 0.5 ? 'F' : 'M';
  const r = rnd();
  let m;
  if (r < 0.08) m = { kind: 'photo', caption: rnd() < 0.3 ? `look at this ${pick(WORDS)} ${i}` : '' };
  else if (r < 0.16) m = { kind: 'text', text: 'ok' };
  else m = { kind: 'text', text: `${pick(['about the', 'see you at', 'did you finish the', 'thinking of the', 'remember the'])} ${pick(WORDS)} ${pick(WORDS)} #${i}` };
  msgs.push({ ...m, i, who, ts: t });
}
// A burst: three identical "ok"s in the same minute from the same person.
const burst = msgs[Math.floor(N * 0.8)];
for (let k = 1; k <= 3; k++) msgs.splice(burst.i + k, 0, { kind: 'text', text: 'ok', who: burst.who, ts: burst.ts + k * 1000, i: N + k });
msgs.forEach((m, k) => { m.i = k; });
// Deleted in A only (the friend deleted it later; the user's export kept it).
const del = msgs.find(m => m.ts > REINSTALL + 86400000 && m.kind === 'text' && m.text !== 'ok');
del.deletedInA = true;
// A reply quote, after the reinstall, in both exports.
const quoted = msgs.find(m => m.ts > REINSTALL + 2 * 86400000 && m.kind === 'text' && m.text !== 'ok');
const reply = msgs.find(m => m.ts > quoted.ts + 60000 && m.kind === 'text' && m.text !== 'ok' && m.who !== quoted.who);
reply.quote = quoted.text;

const pad = n => String(n).padStart(2, '0');
const d = ms => new Date(ms);
const fmtA = ms => `[${pad(d(ms).getUTCDate())}/${pad(d(ms).getUTCMonth() + 1)}/${d(ms).getUTCFullYear()}, ${pad(d(ms).getUTCHours())}:${pad(d(ms).getUTCMinutes())}:${pad(d(ms).getUTCSeconds())}]`;
const fmtB = ms => {
  const x = d(ms);
  if (BFMT === 'zh12') {
    const h = x.getUTCHours(), part = h < 6 ? '凌晨' : h < 12 ? '上午' : h < 18 ? '下午' : '晚上';
    return `${x.getUTCFullYear()}/${x.getUTCMonth() + 1}/${x.getUTCDate()} ${part}${h % 12 === 0 ? 12 : h % 12}:${pad(x.getUTCMinutes())}`;
  }
  return `${pad(x.getUTCDate())}/${pad(x.getUTCMonth() + 1)}/${String(x.getUTCFullYear()).slice(2)} ${pad(x.getUTCHours())}:${pad(x.getUTCMinutes())}`;
};
const capFrom = msgs[Math.floor(msgs.length * 0.9)].ts;      // A carries files only for the last ~10 %

fs.rmSync(OUT, { recursive: true, force: true });
for (const s of ['A', 'B']) fs.mkdirSync(path.join(OUT, s), { recursive: true });
const A = [`${fmtA(START - 60000)} ${FRIEND}: ‎Messages and calls are end-to-end encrypted. Only people in this chat can read, listen to, or share them.`];
const B = [`${fmtB(REINSTALL + OFFSET_MIN * 60000)} - 消息和通话已进行端到端加密。只有此聊天中的成员可以查看、收听或分享。*了解更多*`];
let seqA = 0, seqB = 0;
const onlyB = msgs.find(m => m.ts > REINSTALL + 3 * 86400000 && m.kind === 'text' && m.text !== 'ok' && m !== del && m !== quoted && m !== reply);
onlyB.onlyInB = true;
const truth = { onlyInB: onlyB.text, messages: msgs.length, sinceReinstall: 0, photosSinceReinstall: 0, photosWithFileInA: 0, offsetMin: OFFSET_MIN, deleted: del.text, quoted: quoted.text, reply: reply.text };
for (const m of msgs) {
  const nameA = m.who === 'F' ? FRIEND : ME_IN_A, nameB = m.who === 'F' ? FRIEND : ME_IN_B;
  const quoteLine = m.quote ? `> ${m.quote}\n` : '';
  // A (iOS, English)
  if (m.onlyInB) { /* removed from the friend's phone ("delete for me") */ }
  else if (m.kind === 'photo') {
    if (m.ts >= capFrom) {
      const f = `${String(++seqA).padStart(8, '0')}-PHOTO-${d(m.ts).toISOString().slice(0, 10)}-${pad(d(m.ts).getUTCHours())}-${pad(d(m.ts).getUTCMinutes())}-${pad(d(m.ts).getUTCSeconds())}.jpg`;
      fs.writeFileSync(path.join(OUT, 'A', f), PNG);
      A.push(`${fmtA(m.ts)} ${nameA}: ‎<attached: ${f}>${m.caption ? ' ' + m.caption : ''}`);
      truth.photosWithFileInA++;
    } else A.push(`${fmtA(m.ts)} ${nameA}: ‎image omitted`);
  } else if (m.deletedInA) A.push(`${fmtA(m.ts)} ${nameA}: ‎This message was deleted.`);
  else A.push(`${fmtA(m.ts)} ${nameA}: ${quoteLine}${m.text}`);
  // B (Android, Chinese) — only since the reinstall, clock OFFSET_MIN ahead
  if (m.ts < REINSTALL) continue;
  truth.sinceReinstall++;
  const tb = m.ts + OFFSET_MIN * 60000;
  if (m.kind === 'photo') {
    const f = `IMG-${d(tb).toISOString().slice(0, 10).replace(/-/g, '')}-WA${String(++seqB).padStart(4, '0')}.jpg`;
    fs.writeFileSync(path.join(OUT, 'B', f), PNG);
    B.push(`${fmtB(tb)} - ${nameB}: ‎${f} (文件附件)${m.caption ? '\n' + m.caption : ''}`);
    truth.photosSinceReinstall++;
  } else B.push(`${fmtB(tb)} - ${nameB}: ${quoteLine}${m.text}`);
}
fs.writeFileSync(path.join(OUT, 'A', '_chat.txt'), A.join('\n') + '\n');
fs.writeFileSync(path.join(OUT, 'B', '与Chung Chen的 WhatsApp 聊天.txt'), B.join('\n') + '\n');
fs.writeFileSync(path.join(OUT, 'truth.json'), JSON.stringify(truth, null, 1));
console.log(`two exports → ${OUT}: A ${A.length} lines, B ${B.length} lines`, JSON.stringify(truth));
