#!/usr/bin/env node
/* ============================================================
   Which viewer functions does no test ever run?

   Runs every browser suite with WA_COVERAGE set (the harness then
   records V8 precise coverage per page), merges the runs — a function
   counts as covered if any page ever called it — and writes
   tests/out/coverage.txt: overall function coverage plus every named
   function no suite executed, with its line number.

   A function on that list is either untested (write a test) or dead
   (remove it after checking it is not reachable from the UI). It is a
   to-do list for a person, not something to delete automatically.

   Usage: npm run coverage            (≈ 45 min; every suite but the
                                       slow real-mouse / stress / bench ones)
          node tests/coverage-report.mjs --report-only   (merge existing runs)
   ============================================================ */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const DIR = 'tests/out/coverage';
// Every browser suite in package.json except test:glitch, test:stress and
// bench (slow, and they only repeat what scrubber and scroll-steady already
// run). Read from package.json, so a new suite is covered without editing
// this file (2026-12-04 scan: a hand-kept list had missed five suites).
const SKIP = new Set(['scrub-glitch', 'stress', 'bench']);
const SUITES = [...new Set(Object.values(JSON.parse(fs.readFileSync('package.json', 'utf8')).scripts)
  .map(v => (v.match(/^node tests\/e2e\/([\w-]+)\.mjs/) || [])[1]).filter(n => n && !SKIP.has(n)))];

if (!process.argv.includes('--report-only')) {
  fs.rmSync(DIR, { recursive: true, force: true });
  for (const s of SUITES) {
    console.log(`coverage: running ${s}…`);
    try { execFileSync('node', [`tests/e2e/${s}.mjs`], { stdio: 'ignore', env: { ...process.env, WA_COVERAGE: DIR } }); }
    catch (_) { console.log(`  (${s} reported failures — coverage still recorded)`); }
  }
}

// Merge: key = start offset of the function's outer range in the main
// inline script (the longest one; a page may also run small inline scripts).
const entries = [];
for (const f of fs.readdirSync(DIR).filter(n => n.endsWith('.json'))) entries.push(...JSON.parse(fs.readFileSync(path.join(DIR, f), 'utf8')));
const source = entries.reduce((a, e) => (e.source && e.source.length > a.length ? e.source : a), '');
const fns = new Map();
for (const entry of entries) {
  if (entry.source !== source) continue;
  for (const fn of entry.functions) {
    const r = fn.ranges[0];
    const prev = fns.get(r.startOffset);
    fns.set(r.startOffset, { name: fn.functionName, start: r.startOffset, count: (prev ? prev.count : 0) + r.count });
  }
}
// Line numbers in whatsapp_viewer.html: find the inline script inside the file.
const html = fs.readFileSync('whatsapp_viewer.html', 'utf8');
const scriptStart = Math.max(0, html.indexOf(source.slice(0, 200)));
const lineOf = off => html.slice(0, scriptStart + off).split('\n').length;

const named = [...fns.values()].filter(f => f.name);
const missed = named.filter(f => f.count === 0).sort((a, b) => a.start - b.start);
const pct = (100 * (named.length - missed.length) / Math.max(1, named.length)).toFixed(1);
const lines = [
  `Function coverage of whatsapp_viewer.html across ${SUITES.join(', ')}`,
  `${named.length - missed.length}/${named.length} named functions executed (${pct} %)`,
  '',
  'Never executed by any suite (untested or dead — check each by hand):',
  ...missed.map(f => `  ${String(lineOf(f.start)).padStart(6)}  ${f.name}`),
];
fs.writeFileSync('tests/out/coverage.txt', lines.join('\n') + '\n');
console.log(lines.slice(0, 2).join('\n') + `\n→ tests/out/coverage.txt (${missed.length} functions listed)`);
