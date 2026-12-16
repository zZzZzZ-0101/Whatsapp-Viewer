#!/usr/bin/env node
/* ============================================================
   Broken and strange exports for the fuzz suite (tests/e2e/fuzz.mjs).

   Starts from small valid synthetic exports (iPhone and Android, English
   and Chinese system language, Chinese + English text — FAKE people and
   messages only, CLAUDE.md rule 4) and breaks them on purpose: truncated
   and bit-flipped files, other encodings, mixed line ends, impossible and
   switching dates, odd senders, odd zips (nested, junk, two chats, no
   chat, a bomb, a PDF, encrypted, empty), very long lines and files.

   Deterministic: every case comes from a seeded PRNG, so a failure is the
   same failure on the next run. `buildCases({ long })` returns
   [{ name, files: [{ name, data: Buffer }], expect, sameAs?, minCount?,
      budgetMs?, memPages?, lang? }]:
     expect  'chat'    a chat must open (and its Memories build)
             'error'   a plain message must say why it cannot open
             'chooser' "which chat?" must open
             'any'     either a chat or a plain message — never a crash
     sameAs  the name of a case whose message count this one must equal
             (an encoding or line-end change loses no message)
     msgKey  the i18n key of the message that must be shown (expect 'error')
     maxTaskMs  the longest main-thread task allowed (default 5,000 ms: a hang)
   Cases named "regress:" are minimised failures found by this fuzzer; they
   stay as named regression checks.
   ============================================================ */
import zlib from 'node:zlib';
import { spawnSync } from 'node:child_process';
import { writeZip } from './zip-writer.mjs';

export function rng(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const pad2 = n => String(n).padStart(2, '0');

/* ---------- valid base chats ---------- */
const BODIES = ['早安胖胖', 'good morning', '今天去 gym 了', 'finished my work 👍', '谢谢你🙏', '红糖姜茶煮好了',
  'see you at 3:30pm', '哈哈哈哈哈', 'https://example.org/x?y=1', '不好意思我迟到了', 'coffee later?', 'ok',
  '晚安胖胖', 'did you see the 🐱 video', '我们周末去爬山吧', 'sooo tired lol', '你在干嘛', 'brb',
  '明天再说', 'love you ❤️', '👨‍👩‍👧‍👦🇸🇬', 'הלו שלום', '好久不见', 'noted, thanks!'];
const PHOTO = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');

/* flavour: 'ios-en' | 'ios-zh' | 'android-en' | 'android-zh'. Returns
   { text, people, photos: [names] }. One message every few minutes from
   2023-03-01 (UTC arithmetic: no time zone enters a fixture). */
export function baseChat(flavour = 'ios-en', n = 300, seed = 1) {
  const R = rng(seed), pick = a => a[Math.floor(R() * a.length)];
  const people = flavour.endsWith('zh') ? ['小明', 'Lily Tan'] : ['Alex Tan', 'Mei Lin'];
  let t = Date.UTC(2023, 2, 1, 8, 0, 0);
  const lines = [], photos = [];
  const stamp = (d, who, body) => {
    const y = d.getUTCFullYear(), mo = d.getUTCMonth() + 1, da = d.getUTCDate(), h = d.getUTCHours(), mi = pad2(d.getUTCMinutes()), s = pad2(d.getUTCSeconds());
    const h12 = ((h + 11) % 12) + 1;
    const zhAp = h < 6 ? '凌晨' : h < 12 ? '上午' : h < 18 ? '下午' : '晚上';
    const pre = flavour === 'ios-en' ? `[${da}/${mo}/${y}, ${h12}:${mi}:${s} ${h < 12 ? 'am' : 'pm'}]`
      : flavour === 'ios-zh' ? `[${y}/${mo}/${da} ${zhAp}${h12}:${mi}:${s}]`
      : flavour === 'android-en' ? `${da}/${mo}/${String(y).slice(2)}, ${pad2(h)}:${mi} -`
      : `${y}/${mo}/${da} ${zhAp}${h12}:${mi} -`;
    return who ? `${pre} ${who}: ${body}` : `${pre} ${body}`;
  };
  const ios = flavour.startsWith('ios');
  lines.push(stamp(new Date(t), ios ? people[0] : null, ios ? '‎Messages and calls are end-to-end encrypted. No one outside of this chat can read or listen to them.' : (flavour.endsWith('zh') ? '消息和通话已进行端到端加密。' : 'Messages and calls are end-to-end encrypted. No one outside of this chat can read or listen to them.')));
  for (let i = 0; i < n; i++) {
    t += Math.floor(1 + R() * 300) * 60000;
    const who = people[i % 2 === 0 ? 0 : 1], d = new Date(t);
    const r = R();
    if (r < 0.04) {
      const name = `${String(i).padStart(8, '0')}-PHOTO-${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())}-${pad2(d.getUTCHours())}-${pad2(d.getUTCMinutes())}-00.jpg`;
      photos.push(name);
      lines.push(stamp(d, who, ios ? `‎<attached: ${name}>` : `${name} (${flavour.endsWith('zh') ? '文件附件' : 'file attached'})`));
    } else if (r < 0.07) {
      lines.push(stamp(d, who, pick(BODIES)) + '\n' + pick(BODIES));      // a message of two lines
    } else {
      lines.push(stamp(d, who, pick(BODIES) + (R() < 0.3 ? ' ' + pick(BODIES) : '')));
    }
  }
  return { text: lines.join('\n') + '\n', people, photos };
}

/* ---------- byte helpers ---------- */
const utf8 = s => Buffer.from(s, 'utf8');
const utf16le = s => Buffer.from(s, 'utf16le');
const utf16be = s => { const b = Buffer.from(s, 'utf16le'); return b.swap16(); };
const withBom = (bom, b) => Buffer.concat([Buffer.from(bom), b]);
function pyEncode(text, codec) {
  const r = spawnSync('python3', ['-I', '-c', `import sys; sys.stdout.buffer.write(sys.stdin.buffer.read().decode('utf-8').encode('${codec}', 'replace'))`], { input: utf8(text), maxBuffer: 1 << 28 });
  return r.status === 0 ? r.stdout : null;
}
function mutateBytes(buf, R, k) {
  let b = Buffer.from(buf);
  for (let j = 0; j < k; j++) {
    const op = R(), at = Math.floor(R() * b.length);
    if (op < 0.4) b[at] ^= 1 << Math.floor(R() * 8);
    else if (op < 0.7) b = Buffer.concat([b.subarray(0, at), Buffer.from([Math.floor(R() * 256)]), b.subarray(at)]);
    else b = Buffer.concat([b.subarray(0, at), b.subarray(at + 1)]);
  }
  return b;
}
const chatZip = (text, photos = [], extra = []) => writeZip([{ name: '_chat.txt', data: Buffer.isBuffer(text) ? text : utf8(text) },
  ...photos.map(p => ({ name: p, data: PHOTO, method: 'store' })), ...extra]);

/* A deflate stream of `mb` MiB of zero bytes. */
function deflateZeros(mb) {
  return zlib.deflateRawSync(Buffer.alloc(mb * 1048576), { level: 9 });
}
/* A zip whose one entry is given already compressed (method 8), with the
   sizes the header should claim (a bomb may tell the truth or lie). */
function rawDeflateZip(name, comp, usize, crc) {
  const nb = Buffer.from(name);
  const u16 = v => { const b = Buffer.alloc(2); b.writeUInt16LE(v); return b; };
  const u32 = v => { const b = Buffer.alloc(4); b.writeUInt32LE(v >>> 0); return b; };
  const local = Buffer.concat([u32(0x04034b50), u16(20), u16(0), u16(8), u16(0), u16(0), u32(crc), u32(comp.length), u32(usize), u16(nb.length), u16(0), nb]);
  const cd = Buffer.concat([u32(0x02014b50), u16(20), u16(20), u16(0), u16(8), u16(0), u16(0), u32(crc), u32(comp.length), u32(usize), u16(nb.length), u16(0), u16(0), u16(0), u16(0), u32(0), u32(0), nb]);
  const eocd = Buffer.concat([u32(0x06054b50), u16(0), u16(0), u16(1), u16(1), u32(cd.length), u32(local.length + comp.length), u16(0)]);
  return Buffer.concat([local, comp, cd, eocd]);
}

/* ---------- the cases ---------- */
export function buildCases({ long = false, seeds = long ? 6 : 2 } = {}) {
  const cases = [];
  const add = c => cases.push({ expect: 'chat', ...c });
  const B = {};
  for (const f of ['ios-en', 'ios-zh', 'android-en', 'android-zh']) {
    B[f] = baseChat(f, 300, f.length);
    add({ name: `base:${f}`, files: [{ name: `WhatsApp Chat - ${f}.zip`, data: chatZip(B[f].text, B[f].photos) }], memPages: true, lang: f.endsWith('zh') ? 'zh' : 'en' });
  }
  const en = B['ios-en'], zh = B['android-zh'];

  /* encodings: nothing may be lost */
  add({ name: 'enc:utf8-bom', files: [{ name: '_chat.txt', data: withBom([0xEF, 0xBB, 0xBF], utf8(en.text)) }], sameAs: 'base:ios-en' });
  add({ name: 'enc:utf16le-bom', files: [{ name: '_chat.txt', data: withBom([0xFF, 0xFE], utf16le(en.text)) }], sameAs: 'base:ios-en' });
  add({ name: 'enc:utf16be-bom', files: [{ name: '_chat.txt', data: withBom([0xFE, 0xFF], utf16be(en.text)) }], sameAs: 'base:ios-en' });
  add({ name: 'enc:utf16le-nobom', files: [{ name: '_chat.txt', data: utf16le(zh.text) }], sameAs: 'base:android-zh', lang: 'zh' });
  add({ name: 'enc:utf16be-nobom', files: [{ name: '_chat.txt', data: utf16be(zh.text) }], sameAs: 'base:android-zh' });
  add({ name: 'enc:utf16le-bom-in-zip', files: [{ name: 'x.zip', data: chatZip(withBom([0xFF, 0xFE], utf16le(zh.text))) }], sameAs: 'base:android-zh' });
  const gbk = pyEncode(zh.text, 'gbk'), big5 = pyEncode(zh.text, 'big5');
  if (gbk) add({ name: 'enc:gbk', files: [{ name: '_chat.txt', data: gbk }], sameAs: 'base:android-zh' });
  if (big5) add({ name: 'enc:big5', files: [{ name: '_chat.txt', data: big5 }], sameAs: 'base:android-zh' });
  const latinText = en.text.replace(/[^\x00-\xff]/g, 'é');
  add({ name: 'enc:latin1', files: [{ name: '_chat.txt', data: Buffer.from(latinText, 'latin1') }], sameAs: 'base:ios-en' });
  {
    const R = rng(11); const b = Buffer.from(utf8(en.text));
    for (let i = 0; i < 60; i++) b[Math.floor(R() * b.length)] = 0x80 + Math.floor(R() * 0x40);   // stray continuation bytes
    add({ name: 'enc:invalid-utf8', files: [{ name: '_chat.txt', data: b }] });
  }
  {
    // UTF-16 with lone surrogates written into message text.
    const s = zh.text.replace(/好/g, '\uD83D').replace(/安/g, '\uDE00');
    const b = Buffer.alloc(s.length * 2); for (let i = 0; i < s.length; i++) b.writeUInt16LE(s.charCodeAt(i), i * 2);
    add({ name: 'enc:utf16-lone-surrogates', files: [{ name: '_chat.txt', data: withBom([0xFF, 0xFE], b) }], sameAs: 'base:android-zh' });
  }
  {
    // NUL bytes in a UTF-8 file: one right after a line break, others inside messages.
    const b = utf8(en.text), out = [];
    let nl = 0;
    for (let i = 0; i < b.length; i++) { out.push(b[i]); if (b[i] === 0x0A && (nl++ % 40 === 7)) out.push(0); }
    add({ name: 'enc:nul-bytes-utf8', files: [{ name: '_chat.txt', data: Buffer.from(out) }], sameAs: 'base:ios-en' });
  }

  /* line ends */
  add({ name: 'eol:crlf', files: [{ name: '_chat.txt', data: utf8(en.text.replace(/\n/g, '\r\n')) }], sameAs: 'base:ios-en' });
  add({ name: 'eol:cr-only', files: [{ name: '_chat.txt', data: utf8(en.text.replace(/\n/g, '\r')) }], sameAs: 'base:ios-en' });
  {
    const R = rng(5); let k = 0;
    const s = zh.text.replace(/\n/g, () => { const r = R(); k++; return r < 0.3 ? '\r\n' : r < 0.5 ? '\r' : '\n'; });
    add({ name: 'eol:mixed-cr-crlf-lf', files: [{ name: '_chat.txt', data: utf8(s) }], sameAs: 'base:android-zh' });
  }
  add({ name: 'eol:ls-ps-inside', files: [{ name: '_chat.txt', data: utf8(en.text.replace(/good morning/g, 'good morning').replace(/ok\n/g, 'ok \n')) }], sameAs: 'base:ios-en' });

  /* dates and times */
  {
    const L = en.text.split('\n'), half = L.length >> 1;
    // Second half written month/day/year (with days > 12, so the two disagree).
    const s = L.map((l, i) => i < half ? l : l.replace(/^\[(\d+)\/(\d+)\/(\d+),/, (_, d, m, y) => `[${m}/${d}/${y},`)).join('\n');
    add({ name: 'date:dmy-then-mdy', files: [{ name: '_chat.txt', data: utf8(s) }], minCount: 100 });
    const s2 = L.map((l, i) => i < half ? l : l.replace(/^\[([^,]+), (\d+):(\d+):(\d+) (am|pm)\]/, (_, dt, h, mi, se, ap) => `[${dt}, ${pad2((+h % 12) + (ap === 'pm' ? 12 : 0))}:${mi}:${se}]`)).join('\n');
    add({ name: 'date:12h-then-24h', files: [{ name: '_chat.txt', data: utf8(s2) }], minCount: 100 });
    const s3 = L.map((l, i) => i % 3 ? l : l.replace(/^\[(\d+)\/(\d+)\/(\d+),/, (_, d, m, y) => `[${y}年${m}月${d}日,`)).join('\n');
    add({ name: 'date:年月日-every-third', files: [{ name: '_chat.txt', data: utf8(s3) }], expect: 'any' });
    const ar = '٠١٢٣٤٥٦٧٨٩', fa = '۰۱۲۳۴۵۶۷۸۹';
    add({ name: 'date:arabic-digits', files: [{ name: '_chat.txt', data: utf8(L.map(l => l.replace(/^\[[^\]]+\]/, m => m.replace(/\d/g, x => ar[x]))).join('\n')) }], expect: 'any' });
    add({ name: 'date:persian-digits', files: [{ name: '_chat.txt', data: utf8(L.map(l => l.replace(/^\[[^\]]+\]/, m => m.replace(/\d/g, x => fa[x]))).join('\n')) }], expect: 'any' });
    const imp = L.map((l, i) => i % 25 === 3 ? l.replace(/^\[\d+\/\d+\//, '[31/2/') : i % 25 === 9 ? l.replace(/, \d+:\d+:\d+ (am|pm)\]/, ', 25:61:99 $1]') : l).join('\n');
    add({ name: 'date:impossible-31feb-2561', files: [{ name: '_chat.txt', data: utf8(imp) }], minCount: 100 });
    const yrs = L.map((l, i) => i === 5 ? l.replace(/\/20\d\d,/, '/1970,') : i === L.length - 3 ? l.replace(/\/20\d\d,/, '/2099,') : l).join('\n');
    add({ name: 'date:years-1970-2099', files: [{ name: '_chat.txt', data: utf8(yrs) }], minCount: 250, memPages: true, maxTaskMs: 2000 });
    const back = L.slice(0, 1).concat(L.slice(1).reverse()).join('\n');
    add({ name: 'date:backwards', files: [{ name: '_chat.txt', data: utf8(back) }], minCount: 250, memPages: true });
  }

  /* senders */
  {
    const mk = (who, other = 'Mei Lin') => { const out = []; for (let i = 0; i < 40; i++) out.push(`[${1 + (i >> 3)}/2/2026, ${8 + (i % 8)}:${pad2(i)}:00 am] ${i % 2 ? other : who}: ${BODIES[i % BODIES.length]}`); return out.join('\n') + '\n'; };
    add({ name: 'sender:empty', files: [{ name: '_chat.txt', data: utf8(mk('')) }], expect: 'any' });
    add({ name: 'sender:500-chars', files: [{ name: '_chat.txt', data: utf8(mk('名'.repeat(250) + 'x'.repeat(250))) }], minCount: 30, memPages: true });
    add({ name: 'sender:emoji-only', files: [{ name: '_chat.txt', data: utf8(mk('🐼🐼👨‍👩‍👧')) }], minCount: 30, memPages: true });
    add({ name: 'sender:rtl-only', files: [{ name: '_chat.txt', data: utf8(mk('‮محمد علي')) }], minCount: 30, memPages: true });
    add({ name: 'sender:contains-colon', files: [{ name: '_chat.txt', data: utf8(mk('Dr: Who')) }], minCount: 30 });
    add({ name: 'sender:looks-like-time', files: [{ name: '_chat.txt', data: utf8(mk('12:30')) }], minCount: 30 });
    add({ name: 'sender:html-like', files: [{ name: '_chat.txt', data: utf8(mk('<img src=x onerror=alert(1)>')) }], minCount: 30, memPages: true });
  }

  /* random damage, several seeds */
  for (let s = 0; s < seeds; s++) {
    const R = rng(100 + s);
    for (const [label, base] of [['en', en], ['zh', zh]]) {
      const tb = utf8(base.text);
      const cut = Math.floor(R() * tb.length);
      add({ name: `trunc-txt:${label}:${s}`, files: [{ name: '_chat.txt', data: tb.subarray(0, cut) }], expect: cut > 400 ? 'chat' : 'any' });
      add({ name: `flip-txt:${label}:${s}`, files: [{ name: '_chat.txt', data: mutateBytes(tb, R, 40 + Math.floor(R() * 400)) }], expect: 'any' });
      const zb = chatZip(base.text, base.photos);
      add({ name: `trunc-zip:${label}:${s}`, files: [{ name: 'chat.zip', data: zb.subarray(0, Math.floor(R() * zb.length)) }], expect: 'error' });
      add({ name: `flip-zip:${label}:${s}`, files: [{ name: 'chat.zip', data: mutateBytes(zb, R, 1 + Math.floor(R() * 30)) }], expect: 'any' });
    }
  }

  /* zips */
  add({ name: 'zip:nested-folders', files: [{ name: 'Export.zip', data: writeZip([{ name: 'a/b/WhatsApp Chat - Mei/_chat.txt', data: utf8(en.text) }, ...en.photos.map(p => ({ name: 'a/b/WhatsApp Chat - Mei/' + p, data: PHOTO, method: 'store' }))]) }], sameAs: 'base:ios-en' });
  add({ name: 'zip:two-chats', files: [{ name: 'two.zip', data: writeZip([{ name: 'one/_chat.txt', data: utf8(en.text) }, { name: 'two/_chat.txt', data: utf8(zh.text) }]) }], expect: 'chooser' });
  add({ name: 'zip:no-txt', files: [{ name: 'photos.zip', data: writeZip(en.photos.slice(0, 5).map(p => ({ name: p, data: PHOTO, method: 'store' }))) }], expect: 'error' });
  add({ name: 'zip:macosx-junk', files: [{ name: 'mac.zip', data: writeZip([{ name: '__MACOSX/._chat.txt', data: Buffer.from([0, 5, 22, 7, 0, 2]) }, { name: '._chat.txt', data: Buffer.from([0, 5, 22, 7]) }, { name: '_chat.txt', data: utf8(en.text) }, { name: '__MACOSX/x/._IMG.jpg', data: Buffer.from([0, 5]) }]) }], sameAs: 'base:ios-en' });
  add({ name: 'zip:odd-names', files: [{ name: 'odd.zip', data: writeZip([{ name: '../../_chat.txt', data: utf8(en.text) }, { name: '‮gpj.exe', data: PHOTO, method: 'store' }, { name: '🐼 photo.jpg', data: PHOTO, method: 'store' }, { name: 'dir/../../../etc/passwd', data: utf8('x') }]) }], sameAs: 'base:ios-en' });
  {
    const nMedia = long ? 10000 : 2000;
    const ents = [{ name: '_chat.txt', data: utf8(en.text) }];
    for (let i = 0; i < nMedia; i++) ents.push({ name: `IMG-2023${pad2(1 + (i % 12))}01-WA${String(i).padStart(4, '0')}.jpg`, data: PHOTO, method: 'store' });
    add({ name: `zip:${nMedia}-media`, files: [{ name: 'many.zip', data: writeZip(ents) }], sameAs: 'base:ios-en', budgetMs: long ? 90000 : 40000 });
  }
  add({ name: 'zip:duplicate-entries', files: [{ name: 'dup.zip', data: writeZip([{ name: '_chat.txt', data: utf8(en.text) }, { name: '_chat.txt', data: utf8(en.text) }, { name: en.photos[0], data: PHOTO, method: 'store' }, { name: en.photos[0], data: PHOTO, method: 'store' }]) }], expect: 'any' });
  {
    // A bomb: a chat text that inflates over 1,000 times its size. Honest header, then a lying one.
    const mb = long ? 1024 : 160;
    const comp = deflateZeros(mb), crc = zlib.crc32(Buffer.alloc(mb * 1048576)) >>> 0;
    add({ name: `zip:bomb-honest-${mb}MB`, files: [{ name: 'bomb.zip', data: rawDeflateZip('_chat.txt', comp, Math.min(mb * 1048576, 0xFFFFFFFE), crc) }], expect: 'error', msgKey: 'zip.bomb', budgetMs: 30000 });
    add({ name: `zip:bomb-lying-${mb}MB`, files: [{ name: 'bomb2.zip', data: rawDeflateZip('_chat.txt', comp, 1000, crc) }], expect: 'error', msgKey: 'zip.bomb', budgetMs: 30000 });
    // A bomb among the photos of a good export: the chat opens; the bomb is never unpacked whole.
    add({ name: `zip:bomb-photo-${mb}MB`, files: [{ name: 'photos-bomb.zip', data: writeZip([{ name: '_chat.txt', data: utf8(en.text) }, ...en.photos.slice(0, 3).map(p => ({ name: p, data: PHOTO, method: 'store' })), { name: en.photos[3], data: Buffer.alloc(mb * 1048576) }]) }], sameAs: 'base:ios-en', budgetMs: 40000 });
  }
  add({ name: 'zip:really-a-pdf', files: [{ name: 'chat.zip', data: Buffer.from('%PDF-1.4\n1 0 obj << /Type /Catalog >> endobj\ntrailer << /Root 1 0 R >>\n%%EOF\n') }], expect: 'error' });
  add({ name: 'zip:empty', files: [{ name: 'empty.zip', data: writeZip([]) }], expect: 'error' });
  add({ name: 'zip:encrypted', files: [{ name: 'locked.zip', data: (() => { const z = chatZip(en.text); /* set bit 0 in both headers */ const b = Buffer.from(z); for (let i = 0; i < b.length - 4; i++) { const sig = b.readUInt32LE(i); if (sig === 0x04034b50) b.writeUInt16LE(b.readUInt16LE(i + 6) | 1, i + 6); if (sig === 0x02014b50) b.writeUInt16LE(b.readUInt16LE(i + 8) | 1, i + 8); } return b; })() }], expect: 'error' });
  add({ name: 'txt:really-a-pdf', files: [{ name: '_chat.txt', data: Buffer.from('%PDF-1.4\n%âãÏÓ\n1 0 obj\n<< /Length 44 >>\nstream\nBT /F1 12 Tf 72 712 Td (Hello) Tj ET\nendstream\n') }], expect: 'error' });
  add({ name: 'txt:empty', files: [{ name: '_chat.txt', data: Buffer.alloc(0) }], expect: 'error' });
  add({ name: 'txt:only-whitespace', files: [{ name: '_chat.txt', data: utf8('\n\n   \r\n\t\n') }], expect: 'error' });

  /* Minimised failures (delta debugging on the random cases above), kept by name. */
  {
    // flip-txt:en:1 → two damaged years (202, 3023): a 2,800-year calendar. The
    // engine's chapters took 156 s (PELT over 150k weeks, 256 MB of day vectors),
    // Story drew 33,600 month cards, the lunar search ran 180,000 times.
    const L = en.text.split('\n');
    L[40] = L[40].replace(/\/20\d\d,/, '/202,');
    L[L.length - 30] = L[L.length - 30].replace(/\/20\d\d,/, '/3023,');
    add({ name: 'regress:years-202-and-3023', files: [{ name: '_chat.txt', data: utf8(L.join('\n')) }], sameAs: 'base:ios-en', memPages: true, maxTaskMs: 2000 });
  }

  /* size */
  {
    const head = '[1/3/2023, 9:00:00 am] Alex Tan: ';
    const big = long ? 5 : 1;
    add({ name: `size:${big}MB-single-line`, files: [{ name: '_chat.txt', data: utf8(en.text + head + '哈'.repeat(Math.floor(big * 1048576 / 3)) + '\n') }], minCount: 250, budgetMs: 60000 });
    const nl = long ? 1000000 : 200000;
    add({ name: `size:${nl}-continuation-lines`, files: [{ name: '_chat.txt', data: utf8(head + 'start\n' + 'a\n'.repeat(nl) + en.text) }], minCount: 250, budgetMs: 90000 });
    const same = long ? 50000 : 10000;
    const L = []; for (let i = 0; i < same; i++) L.push(`[1/3/2023, 9:00:00 am] ${i % 2 ? 'Alex Tan' : 'Mei Lin'}: ${BODIES[i % BODIES.length]} ${i}`);
    add({ name: `size:${same}-same-timestamp`, files: [{ name: '_chat.txt', data: utf8(L.join('\n') + '\n') }], minCount: same, budgetMs: 90000, memPages: true });
  }
  return cases;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const cs = buildCases({ long: process.argv.includes('--long') });
  for (const c of cs) console.log(c.name.padEnd(36), c.expect.padEnd(7), c.files.map(f => `${f.name} ${(f.data.length / 1024).toFixed(1)} KB`).join(', '));
  console.log(cs.length, 'cases');
}
