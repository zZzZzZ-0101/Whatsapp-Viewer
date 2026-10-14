#!/usr/bin/env node
/* ============================================================
   Build whatsapp_viewer.html from src/.

   The viewer is ONE self-contained file for the people who use it (open
   it, no install, no network). For the people who work on it, the code is
   kept in src/ by section, and this joins it back together:

     src/index.html           the page skeleton and the table of contents:
                              each `<!-- @include path -->` line is replaced
                              by that file, exactly (no transforms)
     src/styles/*.css         the stylesheet, by area
     src/markup/*.html        the page's HTML, by screen
     src/scripts/*.js         the script, by section (one shared scope, in
                              the order index.html lists them)

   Plain concatenation, so the built file is byte-for-byte the sources: no
   bundler, no minifier, nothing that could change behaviour.

   Usage:
     node tools/build.mjs            write whatsapp_viewer.html
     node tools/build.mjs --check    exit 1 if whatsapp_viewer.html is not
                                     exactly what src/ builds (CI, `npm run check`)
     node tools/build.mjs --where N  which src file and line is line N of
                                     the built file
   ============================================================ */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SRC = path.join(ROOT, 'src');
export const OUT = path.join(ROOT, 'whatsapp_viewer.html');
const INCLUDE = /^<!-- @include (\S+) -->$/;

/* → { html, map }. map: one entry per piece, [first built line, src file,
   first line in that file]. O(total size). */
export function build() {
  const lines = fs.readFileSync(path.join(SRC, 'index.html'), 'utf8').split('\n');
  let html = '', at = 1;
  const map = [];
  lines.forEach((line, i) => {
    const m = INCLUDE.exec(line);
    if (m) {
      const file = path.join(SRC, m[1]);
      if (!file.startsWith(SRC + path.sep) || !fs.existsSync(file)) throw new Error(`src/index.html:${i + 1}: no such file ${m[1]}`);
      const body = fs.readFileSync(file, 'utf8');
      if (body && !body.endsWith('\n')) throw new Error(`src/${m[1]} must end with a newline`);
      map.push([at, 'src/' + m[1], 1]);
      html += body;
      at += body.split('\n').length - 1;
    } else {
      map.push([at, 'src/index.html', i + 1]);
      html += line + (i < lines.length - 1 ? '\n' : '');
      at += 1;
    }
  });
  return { html, map };
}

/* Built line → "src/file:line" (for lint and check messages). O(log P). */
export function whereIs(map, n) {
  let lo = 0, hi = map.length - 1;
  while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (map[mid][0] <= n) lo = mid; else hi = mid - 1; }
  const [start, file, first] = map[lo];
  return `${file}:${first + (n - start)}`;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { html, map } = build();
  const arg = process.argv[2];
  if (arg === '--check') {
    const now = fs.existsSync(OUT) ? fs.readFileSync(OUT, 'utf8') : '';
    if (now !== html) {
      const a = now.split('\n'), b = html.split('\n');
      let k = 0;
      while (k < a.length && k < b.length && a[k] === b[k]) k++;
      console.error(`whatsapp_viewer.html is not what src/ builds (first difference at line ${k + 1}, ${whereIs(map, k + 1)}).\nEdit src/, then run: npm run build`);
      process.exit(1);
    }
    console.log(`build: whatsapp_viewer.html matches src/ (${map.filter(e => e[1] !== 'src/index.html').length} files)`);
  } else if (arg === '--where') {
    console.log(whereIs(map, parseInt(process.argv[3], 10)));
  } else {
    fs.writeFileSync(OUT, html);
    console.log(`build: wrote whatsapp_viewer.html (${(html.length / 1024).toFixed(0)} KB, ${html.split('\n').length} lines) from ${map.filter(e => e[1] !== 'src/index.html').length} files`);
  }
}
