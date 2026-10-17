#!/usr/bin/env node
/* ============================================================
   Builds src/styles/14-noto-emoji.css: Google's Noto Color Emoji, built
   into the viewer (Lai, 2026-10-17: "the emoji just uses the Noto one";
   chose "built in, Chrome/Firefox").

   The font is the COLRv1 version from github.com/googlefonts/noto-emoji
   (2D/fonts/Noto-COLRv1.ttf), made WOFF2 with fontTools and embedded as a
   data: URL, so nothing is ever fetched. Its src carries tech(color-COLRv1):
   Chrome, Edge and Firefox draw it; a browser that cannot (Safari, iPhone)
   skips it and shows its own emoji. unicode-range keeps it to emoji (from
   U+2000 up), so letters, digits, #, *, ©, ® and CJK stay in the text font.

   Licence: SIL Open Font License 1.1 (docs/licences/OFL-Noto-Color-Emoji.txt).
   Needs git and Python 3 with fontTools + brotli (pip install fonttools
   brotli). Run only to take a newer Noto: node tools/noto-emoji.mjs
   ============================================================ */
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { execFileSync } from 'node:child_process';

const OUT = 'src/styles/14-noto-emoji.css';
const LICENCE = 'docs/licences/OFL-Noto-Color-Emoji.txt';
const RANGE = 'U+200D, U+203C, U+2049, U+20E3, U+2139, U+2194-2199, U+21A9-21AA, U+231A-23FF, U+24C2, U+25AA-27BF, U+2934-2935, U+2B05-2B55, U+3030, U+303D, U+3297, U+3299, U+FE0F, U+1F000-1FAFF, U+E0020-E007F';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'noto-emoji-'));
const repo = path.join(tmp, 'noto-emoji');
const run = (cmd, args, opts = {}) => execFileSync(cmd, args, { maxBuffer: 1 << 30, ...opts });
run('git', ['clone', '-q', '--depth', '1', '--filter=blob:none', '--no-checkout', 'https://github.com/googlefonts/noto-emoji', repo]);
const commit = run('git', ['rev-parse', '--short=12', 'HEAD'], { cwd: repo }).toString().trim();
const ttf = path.join(tmp, 'Noto-COLRv1.ttf'), woff2 = path.join(tmp, 'Noto-COLRv1.woff2');
fs.writeFileSync(ttf, run('git', ['show', 'HEAD:2D/fonts/Noto-COLRv1.ttf'], { cwd: repo }));
fs.mkdirSync(path.dirname(LICENCE), { recursive: true });
fs.writeFileSync(LICENCE, run('git', ['show', 'HEAD:LICENSE'], { cwd: repo }));
run('python3', ['-c', `from fontTools.ttLib import TTFont\nf = TTFont(${JSON.stringify(ttf)})\nf.flavor = 'woff2'\nf.save(${JSON.stringify(woff2)})`]);
const b64 = fs.readFileSync(woff2).toString('base64');
fs.writeFileSync(OUT, `  /* ---------- Emoji: Noto Color Emoji, built in (tools/noto-emoji.mjs) ----------
     Google's Noto Color Emoji (COLRv1, github.com/googlefonts/noto-emoji
     @ ${commit}), © Google LLC, SIL Open Font License 1.1 — see
     docs/licences/OFL-Noto-Color-Emoji.txt. Embedded, never fetched. Drawn by
     Chrome, Edge and Firefox; Safari skips it (tech) and keeps its own emoji.
     Emoji code points only (unicode-range), first in every font stack. */
  @font-face {
    font-family: "WV Noto Emoji";
    font-display: block;
    unicode-range: ${RANGE};
    src: url(data:font/woff2;base64,${b64}) format("woff2") tech(color-COLRv1);
  }
`);
fs.rmSync(tmp, { recursive: true, force: true });
console.log(`${OUT}: Noto @ ${commit}, ${(b64.length / 1048576).toFixed(2)} MB (base64)`);
