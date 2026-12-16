#!/usr/bin/env node
/* ============================================================
   Build and embed the AGID check of MemCore's English suffix rules
   (INFL_VETO in src/scripts/45-mem-core.js, 2026-12-15).

   MemCore groups English forms by suffix rules (ruleCands) and a table of
   irregular forms (IRREG), joining a form only onto a form the chat itself
   says. A rule can pick a real word that is not the stem: changed → chang,
   teasing → teas → tea, earring → ear, shoes → sho. This tool asks AGID which
   rule candidates really are the word of each form, and keeps only the words
   whose candidates include another real word AGID does not vouch for:
       "w"        w joins nothing
       "w:a,b"    w joins only a or b
   (rows separated by spaces) between /* @meminfl:begin * / and
   /* @meminfl:end * / in src/scripts/45-mem-core.js.

   Sources, fetched at build time (nothing downloaded is committed; the
   viewer never makes a network request):
     - AGID 2016.01.19, Kevin Atkinson's Automatically Generated Inflection
       Database (SCOWL), infl.txt — permission notices (Atkinson, WordNet 1.6,
       Moby, ENABLE, UKACD) in docs/licences/AGID.txt. Entries of variant level
       ≤ 1.5; tags ! ? ~ and guessed parts of speech skipped; nouns and verbs
       only (comparatives stay apart by design).
     - FrequencyWords en_50k (Hermit Dave, OpenSubtitles 2018, CC BY-SA 4.0 —
       docs/licences/CC-BY-SA-4.0-FrequencyWords.txt): which 50,000 words a
       chat may say. Only used to choose the rows; no frequency is embedded.

   The rules themselves (KEEP_APART, IRREG, ruleCands, CLOSED_EN) are read
   from the source, so the check always matches what ships. Measured by A2
   (pairwise merges against lemminflect, precision / recall %): top 5k
   99.1 / 95.0 → 99.1 / 96.7, top 20k 95.3 / 95.8 → 95.8 / 97.8, top 50k
   91.3 / 95.7 → 92.1 / 97.2 (with IRREG's 73 added forms).

   Usage: node tools/infl/embed.mjs [--dry-run] [--agid <infl.txt or .tar.gz>] [--freq <en_50k.txt>]
   ============================================================ */
import fs from 'node:fs';
import zlib from 'node:zlib';
import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, '..', '..');
const SRC = path.join(root, 'src', 'scripts', '45-mem-core.js');
const args = process.argv.slice(2);
const dryRun = args.includes('--dry-run');
const opt = name => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : null; };

const AGID_URL = 'https://sourceforge.net/projects/wordlist/files/AGID/2016.01.19/agid-2016.01.19.tar.gz/download';
const FREQ_URL = 'https://raw.githubusercontent.com/hermitdave/FrequencyWords/master/content/2018/en/en_50k.txt';
const MAX_LEVEL = 1.5, VOCAB = 50000;
/* The exact files the shipped veto list was measured on (2026-12-15). FrequencyWords is
   read from its default branch, so a change there must fail here, not silently change
   the list (independent review, 2026-12-16). */
const AGID_SHA256 = '15d2d792d309d2dc838bf75d8abcd3feb36708c219dc5158d4fff70b89e601d1';
const FREQ_SHA256 = '5351ff405b1126ef555791dd4d9798a48e3e9a501a9fc481a9da957752cfb458';
function pinned(buf, want, what) {
  const sha = crypto.createHash('sha256').update(buf).digest('hex');
  if (sha !== want) throw new Error(`${what}: SHA-256 ${sha} ≠ the pinned ${want} — the source changed; re-measure before updating the pin`);
  return buf;
}

async function fetchBuf(url) {
  const res = await fetch(url, { redirect: 'follow' });
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
  return Buffer.from(await res.arrayBuffer());
}

/* infl.txt out of the AGID tarball (a plain ustar reader: 512-byte headers). */
function inflFromTar(gz) {
  const tar = zlib.gunzipSync(gz);
  for (let o = 0; o + 512 <= tar.length;) {
    const name = tar.toString('latin1', o, o + 100).replace(/\0.*$/s, '');
    if (!name) break;
    const size = parseInt(tar.toString('latin1', o + 124, o + 136).replace(/\0.*$/s, '').trim() || '0', 8);
    if (name.endsWith('/infl.txt') || name === 'infl.txt') return tar.toString('latin1', o + 512, o + 512 + size);
    o += 512 + Math.ceil(size / 512) * 512;
  }
  throw new Error('infl.txt not found in the AGID archive');
}

async function loadInfl() {
  const p = opt('--agid');
  if (p) { const b = fs.readFileSync(p); return p.endsWith('.txt') ? b.toString('latin1') : inflFromTar(pinned(b, AGID_SHA256, p)); }
  return inflFromTar(pinned(await fetchBuf(AGID_URL), AGID_SHA256, 'AGID 2016.01.19'));
}

/* AGID → { forms: form → Set(word), bases: word → Set(part of speech) } */
function parseAgid(txt) {
  const forms = new Map(), bases = new Map();
  for (const line of txt.split('\n')) {
    const m = line.match(/^([A-Za-z']+) ([VNA])(\??): (.*)$/);
    if (!m) continue;
    const [, lemma, pos, q, rest] = m;
    if (/[A-Z]/.test(lemma)) continue;                      // names and other capitals
    if (!q) { let s = bases.get(lemma); if (!s) bases.set(lemma, (s = new Set())); s.add(pos); }
    if (q || pos === 'A') continue;                         // guessed part of speech; comparatives
    const slots = rest.split(' | ');
    if (pos === 'V' && slots.length > 4) continue;          // be / wit: closed class anyway
    for (const sl of slots) {
      for (const ent of sl.split(', ')) {
        const em = ent.match(/^([A-Za-z']+)([~<!?]*)(?:\s+([\d.]+))?(?:\s+\{[^}]*\})?$/);
        if (!em) continue;
        const [, f, tags, lev] = em;
        if (/[!?~]/.test(tags) || (lev ? +lev : 0) > MAX_LEVEL || /[A-Z]/.test(f) || f === lemma) continue;
        let s = forms.get(f); if (!s) forms.set(f, (s = new Set())); s.add(lemma);
      }
    }
  }
  return { forms, bases };
}

async function loadVocab() {
  const p = opt('--freq');
  const txt = pinned(p ? fs.readFileSync(p) : await fetchBuf(FREQ_URL), FREQ_SHA256, p || 'FrequencyWords en_50k').toString('utf8');
  const out = new Set();
  for (const line of txt.split('\n')) {
    const sp = line.lastIndexOf(' ');
    if (sp <= 0) continue;
    const w = line.slice(0, sp).trim().toLowerCase();
    if (/^[a-z][a-z']{0,22}$/.test(w)) out.add(w);
    if (out.size >= VOCAB) break;
  }
  return out;
}

/* The shipped rules, read from the source (the block from KEEP_APART to the AGID check). */
function shippedRules(src) {
  const between = (a, b) => { const i = src.indexOf(a), j = src.indexOf(b, i); if (i < 0 || j < 0) throw new Error(`source block not found: ${a}`); return src.slice(i, j); };
  const CLOSED_EN = new Function(between('const CLOSED_EN = new Set((', '// Minimal finite discourse particles') + '; return CLOSED_EN;')();
  const infl = between('const KEEP_APART = new Set((', '// ---- The suffix rules checked by AGID');
  return { CLOSED_EN, ...new Function(infl + '; return { KEEP_APART, IRREG, ruleCands };')() };
}

const src = fs.readFileSync(SRC, 'utf8');
const { CLOSED_EN, KEEP_APART, IRREG, ruleCands } = shippedRules(src);
const T = parseAgid(await loadInfl());
const vocab = await loadVocab();

// A word is kept only when a rule candidate it does not vouch for is another word a chat may say.
const rows = [];
for (const w of vocab) {
  if (!/^[a-z][a-z']*$/.test(w) || CLOSED_EN.has(w) || KEEP_APART.has(w) || IRREG.has(w)) continue;
  const rc = ruleCands(w);
  if (!rc.length) continue;
  let allow = null;
  const ok = T.forms.get(w);
  if (ok && ok.size) allow = rc.filter(c => ok.has(c));
  else if (T.bases.has(w)) allow = rc.filter(c => (w === c + 's' || w === c + 'es') && T.bases.has(c) && T.bases.get(c).has('N')); // dumplings
  if (!allow) continue;
  if (rc.some(c => !allow.includes(c) && vocab.has(c))) rows.push(allow.length ? `${w}:${allow.join(',')}` : w);
}
rows.sort();
const payload = rows.join(' ');
const b64 = Buffer.from(zlib.deflateRawSync(Buffer.from(payload), { level: 9 })).toString('base64');
console.log(`AGID check: ${rows.length} words (${rows.filter(r => !r.includes(':')).length} join nothing), ${(payload.length / 1024).toFixed(1)} KB as text (${(b64.length / 1024).toFixed(1)} KB if deflated + base64)`);

const re = /\/\* @meminfl:begin \*\/'[^']*'\/\* @meminfl:end \*\//;
if (!re.test(src)) throw new Error('@meminfl markers not found in ' + SRC);
const next = src.replace(re, `/* @meminfl:begin */'${payload}'/* @meminfl:end */`);
if (dryRun) console.log(next === src ? 'unchanged' : 'would change src/scripts/45-mem-core.js');
else if (next !== src) { fs.writeFileSync(SRC, next); console.log('wrote src/scripts/45-mem-core.js — run npm run build'); }
else console.log('src/scripts/45-mem-core.js already up to date');
