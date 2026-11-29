#!/usr/bin/env node
/* Embed OpenCC's 1-to-1 Traditional → Simplified BMP character map
   (tools/opencc/TSCharacters.txt, Apache-2.0) into src/scripts/ between
   /* @opencc:begin * / and /* @opencc:end * / as deflate-raw + base64,
   then rebuild whatsapp_viewer.html.
   1-to-1 BMP mapping keeps foldedRanges() offsets exact in searchFold().
   Usage: node tools/opencc/embed.mjs */
import fs from 'node:fs';
import zlib from 'node:zlib';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const scripts = path.join(here, '..', '..', 'src', 'scripts');
const raw = fs.readFileSync(path.join(here, 'TSCharacters.txt'), 'utf8');

let trad = '', simp = '';
const seen = new Set();
for (const line of raw.split(/\r?\n/)) {
  const s = line.trim();
  if (!s || s.startsWith('#') || s.includes('@tofu-risk')) continue;
  const parts = s.split('\t');
  if (parts.length < 2) continue;
  const t = parts[0].trim();
  const cands = parts[1].trim().split(/\s+/);
  const v = cands[0];
  // 1-to-1 BMP characters only so folded text length matches source 1:1.
  if (!t || !v || t.length !== 1 || v.length !== 1 || t === v) continue;
  const tc = t.charCodeAt(0), vc = v.charCodeAt(0);
  if (tc < 0x3400 || vc < 0x3400 || seen.has(tc)) continue;
  seen.add(tc);
  trad += t;
  simp += v;
}

const payload = trad + '\n' + simp;
const b64 = zlib.deflateRawSync(Buffer.from(payload, 'utf8'), { level: 9 }).toString('base64');

const re = /(\/\* @opencc:begin \*\/)[\s\S]*?(\/\* @opencc:end \*\/)/;
const viewer = fs.readdirSync(scripts).map(f => path.join(scripts, f)).find(f => re.test(fs.readFileSync(f, 'utf8')));
if (!viewer) {
  console.log(`parsed ${trad.length} pairs (${payload.length} UTF-16 units) → ${b64.length} chars base64 (markers not yet in src/scripts/)`);
  process.exit(0);
}
const src = fs.readFileSync(viewer, 'utf8');
fs.writeFileSync(viewer, src.replace(re, `$1'${b64}'$2`));
const { build, OUT } = await import('../build.mjs');
fs.writeFileSync(OUT, build().html);
console.log(`embedded ${trad.length} OpenCC T→S pairs as ${b64.length} chars of base64`);
