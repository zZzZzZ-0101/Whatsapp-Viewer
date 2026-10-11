#!/usr/bin/env node
/* ============================================================
   Static checks for whatsapp_viewer.html — no browser needed, ~1 s.

   Hard failures (exit 1):
     • JS syntax error in the inline <script>
     • a NEW network dependency (anything not in KNOWN_EXTERNAL below)
     • an i18n key that the code uses but EN or ZH is missing
     • personal data patterns (real phone numbers / e-mails) in the file

   Warnings (reported, never fail):
     • known external dependencies still present (Phase 1 removes them)
     • EN/ZH dictionary drift, likely-untranslated literals
     • duplicate top-level function names, `transition: all` count

   Usage: node tests/static-checks.mjs [path/to/viewer.html] [--json]
   ============================================================ */
import fs from 'node:fs';
import vm from 'node:vm';

const file = process.argv.find(a => a.endsWith('.html')) || 'whatsapp_viewer.html';
const asJson = process.argv.includes('--json');
const src = fs.readFileSync(file, 'utf8');
const errors = [], warnings = [], info = {};

// Every outside request the file is ALLOWED to make today. The North Star is
// an empty list (fully offline). Remove entries as phases eliminate them;
// never add one without Lai's explicit approval.
const KNOWN_EXTERNAL = [
  'https://fonts.googleapis.com/',                     // display fonts (Phase 1: remove)
  'https://cdnjs.cloudflare.com/ajax/libs/jszip/',     // ZIP reader (Phase 1: native DecompressionStream)
  'html2canvas.min.js',                                // analytics PNG export (Phase 1: remove or native)
];

// ---- 1. JS syntax ------------------------------------------------------
const scripts = [...src.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g)].map(m => m[1]);
info.inlineScripts = scripts.length;
scripts.forEach((code, i) => {
  try { new vm.Script(code, { filename: `inline-script-${i}.js` }); }
  catch (e) { errors.push(`JS syntax error in inline script #${i}: ${e.message}`); }
});

// ---- 2. Network dependencies -------------------------------------------
const deps = new Set();
for (const m of src.matchAll(/<script[^>]*\bsrc=["']([^"']+)["']/g)) deps.add(m[1]);
for (const m of src.matchAll(/<link[^>]*\bhref=["'](https?:[^"']+)["']/g)) deps.add(m[1]);
for (const m of src.matchAll(/\.src\s*=\s*['"`](https?:[^'"`]+)['"`]/g)) deps.add(m[1]);
for (const m of src.matchAll(/\b(?:fetch|importScripts)\(\s*['"`](https?:[^'"`]+)/g)) deps.add(m[1]);
for (const m of src.matchAll(/@import\s+url\(\s*['"]?(https?:[^'")]+)/g)) deps.add(m[1]);
info.externalDependencies = [...deps];
for (const d of deps) {
  const known = KNOWN_EXTERNAL.find(k => d.startsWith(k) || d === k);
  if (known) warnings.push(`known external dependency still present: ${d}`);
  else errors.push(`NEW external dependency (offline rule): ${d}`);
}

// ---- 3. i18n parity ----------------------------------------------------
const start = src.indexOf('const STRINGS = {');
let dict = null;
if (start < 0) errors.push('STRINGS dictionary not found');
else {
  let depth = 0, i = src.indexOf('{', start), end = -1, inStr = null;
  for (; i < src.length; i++) {
    const c = src[i];
    if (inStr) { if (c === '\\') { i++; continue; } if (c === inStr) inStr = null; continue; }
    if (c === '"' || c === "'" || c === '`') { inStr = c; continue; }
    if (c === '{') depth++;
    else if (c === '}') { depth--; if (depth === 0) { end = i; break; } }
  }
  try { dict = vm.runInNewContext('(' + src.slice(src.indexOf('{', start), end + 1) + ')'); }
  catch (e) { errors.push('could not evaluate STRINGS: ' + e.message); }
}
if (dict) {
  const en = new Set(Object.keys(dict.en || {})), zh = new Set(Object.keys(dict.zh || {}));
  info.i18n = { en: en.size, zh: zh.size };
  const used = new Set();
  for (const m of src.matchAll(/data-i18n(?:-html|-title|-placeholder)?=["']([^"']+)["']/g)) used.add(m[1]);
  for (const m of src.matchAll(/\bt\(\s*['"]([a-zA-Z0-9_.]+)['"]/g)) used.add(m[1]);
  for (const k of used) {
    if (!en.has(k)) errors.push(`i18n key used but missing in EN: ${k}`);
    if (!zh.has(k)) errors.push(`i18n key used but missing in ZH: ${k}`);
  }
  const onlyEn = [...en].filter(k => !zh.has(k)), onlyZh = [...zh].filter(k => !en.has(k));
  if (onlyEn.length) warnings.push(`EN-only keys (${onlyEn.length}): ${onlyEn.join(', ')}`);
  if (onlyZh.length) warnings.push(`ZH-only keys (${onlyZh.length}): ${onlyZh.join(', ')}`);
  info.i18n.used = used.size;
}
// Likely-untranslated user-facing literals (heuristic, warning only)
const literals = [];
const code = scripts.join('\n');
for (const m of code.matchAll(/\b(alert|confirm)\(\s*['"`]([^'"`]{4,})['"`]/g)) literals.push(`${m[1]}("${m[2].slice(0, 50)}")`);
for (const m of code.matchAll(/\.(textContent|title)\s*=\s*['"`]([A-Z][a-z][^'"`${}]{3,})['"`]/g)) literals.push(`.${m[1]} = "${m[2].slice(0, 50)}"`);
info.untranslatedLiterals = literals.length;
if (literals.length) warnings.push(`${literals.length} hard-coded user-facing strings bypass i18n, e.g. ${literals.slice(0, 6).join(' · ')}`);

// ---- 4. Personal data guard --------------------------------------------
const phone = src.match(/\+\d{2,3}[\s-]?\d{4}[\s-]?\d{4}\b/g) || [];
const email = (src.match(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[a-z]{2,}/g) || []).filter(e => !/example\.(com|org)$/.test(e));
if (phone.length) errors.push(`possible phone numbers in file: ${phone.slice(0, 3).join(', ')}`);
if (email.length) errors.push(`possible e-mail addresses in file: ${email.slice(0, 3).join(', ')}`);

// ---- 5. Hygiene --------------------------------------------------------
const fnNames = [...code.matchAll(/^(?:async\s+)?function\s+([A-Za-z_$][\w$]*)/gm)].map(m => m[1]);
const dup = fnNames.filter((n, i) => fnNames.indexOf(n) !== i);
if (dup.length) warnings.push(`duplicate top-level function declarations: ${[...new Set(dup)].join(', ')}`);
info.transitionAll = (src.match(/transition:\s*all/g) || []).length;
info.backdropFilter = (src.match(/backdrop-filter/g) || []).length;
info.bytes = Buffer.byteLength(src);
info.lines = src.split('\n').length;

// ---- report ------------------------------------------------------------
if (asJson) { console.log(JSON.stringify({ file, errors, warnings, info }, null, 2)); }
else {
  console.log(`static-checks: ${file}  (${info.lines} lines, ${(info.bytes / 1024).toFixed(0)} KB)`);
  for (const e of errors) console.log('  ✗ ' + e);
  for (const w of warnings) console.log('  ! ' + w);
  console.log(`  i18n: ${JSON.stringify(info.i18n)}  external: ${info.externalDependencies.length}  transition:all=${info.transitionAll}  backdrop-filter=${info.backdropFilter}`);
  console.log(errors.length ? `FAILED (${errors.length} error${errors.length > 1 ? 's' : ''})` : 'OK');
}
process.exit(errors.length ? 1 : 0);
