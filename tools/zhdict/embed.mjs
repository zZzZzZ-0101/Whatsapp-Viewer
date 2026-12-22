#!/usr/bin/env node
/* ============================================================
   Build and embed the Chinese dictionary MemCore cuts Chinese with
   (2026-12-15, Lai: "哪怕这个是 20 MB，对我来说也是可以接受的").

   Source: jieba 0.42.1 (PyPI, MIT, © 2013 Sun Junyi — see
   docs/licences/MIT-jieba.txt), jieba/dict.txt: 349,046 words with a
   frequency and a part-of-speech tag. Kept: every word of ≤ 4 characters
   (341,996 — MemCore's words are ≤ 4 characters).

   Why (scratchpad A1 measurement, MemCore's real _memCoreRun in Node):
   F1 against independent gold segmentations — Weibo (NLPCC-2016, social
   media) 0.723 → 0.822, MSR (SIGHAN-2005) 0.805 → 0.873 (People's Daily
   0.749 → 0.864, not independent: jieba's frequencies came partly from it);
   the 31-sentence chat Lai was shown passes; 16/16 names, 7/7 words in 会.

   Encoding: one line per group "k:w1 w2 …" (words sorted), k = q·2 + n,
     q = f            when f < 10 (exact: the rare-entry rule reads f < 10)
     q = 10 + round(ln(f / 10) · 18)   otherwise (≈ 5.7 % steps; capped 255)
     n = 1 when jieba tags the word nominal (n…, z, j) — the compound rule.
   Quantising changed no measured result. Compressed with deflate-raw
   (level 9) → base64 between /* @memzhdict:begin * / and
   /* @memzhdict:end * / in src/scripts/46-mem-zhdict.js (≈ 2.2 MB).

   Usage: node tools/zhdict/embed.mjs [--dict path/to/dict.txt] [--dry-run]
          (without --dict it downloads jieba-0.42.1.tar.gz from PyPI and
           checks its SHA-256; the viewer itself never goes online)
   ============================================================ */
import fs from 'node:fs';
import zlib from 'node:zlib';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, '..', '..');
const target = path.join(root, 'src', 'scripts', '46-mem-zhdict.js');
const dryRun = process.argv.includes('--dry-run');
const di = process.argv.indexOf('--dict');
const SDIST = 'https://files.pythonhosted.org/packages/c6/cb/18eeb235f833b726522d7ebed54f2278ce28ba9438e3135ab0278d9792a2/jieba-0.42.1.tar.gz';
const SDIST_SHA256 = '055ca12f62674fafed09427f176506079bc135638a14e23e25be909131928db2';
const DICT_SHA256 = '7197c3211ddd98962b036cdf40324d1ea2bfaa12bd028e68faa70111a88e12a8';

// one file out of a .tar (512-byte headers; name at 0, octal size at 124)
function untarOne(buf, wanted) {
  for (let off = 0; off + 512 <= buf.length;) {
    const name = buf.toString('utf8', off, off + 100).replace(/\0.*$/s, '');
    if (!name) break;
    const size = parseInt(buf.toString('ascii', off + 124, off + 136).replace(/\0.*$/s, '').trim(), 8) || 0;
    const prefix = buf.toString('utf8', off + 345, off + 500).replace(/\0.*$/s, '');
    const full = prefix ? prefix + '/' + name : name;
    if (full.endsWith(wanted)) return buf.subarray(off + 512, off + 512 + size);
    off += 512 + Math.ceil(size / 512) * 512;
  }
  return null;
}

async function loadDict() {
  if (di > 0) return fs.readFileSync(process.argv[di + 1]);
  const res = await fetch(SDIST);
  if (!res.ok) throw new Error(`download failed: ${res.status}`);
  const gz = Buffer.from(await res.arrayBuffer());
  const sha = crypto.createHash('sha256').update(gz).digest('hex');
  if (sha !== SDIST_SHA256) throw new Error(`jieba sdist SHA-256 mismatch: ${sha}`);
  const txt = untarOne(zlib.gunzipSync(gz), 'jieba/dict.txt');
  if (!txt) throw new Error('jieba/dict.txt not found in the sdist');
  return txt;
}

export const qOf = f => (f < 10 ? f : Math.min(255, 10 + Math.round((Math.log(f) - Math.log(10)) * 18)));
const NOM = p => p[0] === 'n' || p === 'z' || p === 'j';

export function encode(dictTxt) {
  const groups = new Map();
  let kept = 0;
  for (const l of dictTxt.split('\n')) {
    const [w, f, p = ''] = l.trim().split(' ');
    if (!w || !(+f > 0) || [...w].length > 4) continue;
    const k = qOf(+f) * 2 + (NOM(p) ? 1 : 0);
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(w);
    kept++;
  }
  const text = [...groups.keys()].sort((a, b) => a - b).map(k => k + ':' + groups.get(k).sort().join(' ')).join('\n');
  return { text, kept };
}

const raw = await loadDict();
const sha = crypto.createHash('sha256').update(raw).digest('hex');
if (sha !== DICT_SHA256) throw new Error(`jieba dict.txt SHA-256 mismatch: ${sha} (expected jieba 0.42.1)`);
const { text, kept } = encode(raw.toString('utf8'));
const b64 = zlib.deflateRawSync(Buffer.from(text, 'utf8'), { level: 9 }).toString('base64');
console.log(`zhdict: ${kept} words of ≤ 4 characters, ${(Buffer.byteLength(text) / 1e6).toFixed(2)} MB encoded, ${Math.round(b64.length / 1024)} KB base64`);
// tests/static-checks.mjs pins this hash of the encoded text (ZHDICT_TEXT_SHA256).
console.log(`zhdict: text SHA-256 ${crypto.createHash('sha256').update(text).digest('hex')}`);
if (dryRun) process.exit(0);

const body = `/* ============================================================
   MemCore's Chinese dictionary (2026-12-15): jieba 0.42.1 dict.txt
   (MIT, © 2013 Sun Junyi — docs/licences/MIT-jieba.txt), the ${kept}
   words of ≤ 4 characters with a quantised frequency and a nominal bit.
   Written by tools/zhdict/embed.mjs (npm run zhdict:embed) — do not edit;
   read by memZhDictReady() in 45-mem-core.js; the format is described
   in the tool. Offline: the data is in this file, nothing is fetched.
   ============================================================ */
const MEM_ZHDICT_DATA = /* @memzhdict:begin */'${b64}'/* @memzhdict:end */;
`;
fs.writeFileSync(target, body);
console.log(`wrote ${path.relative(root, target)}`);
