#!/usr/bin/env node
/* ============================================================
   Static checks for whatsapp_viewer.html — no browser needed, ~1 s.

   Hard failures (exit 1):
     • JS syntax error in the inline <script>
     • ANY network dependency (KNOWN_EXTERNAL is empty since Phase 1)
     • an i18n key that the code uses but EN or ZH is missing
     • a hard-coded user-facing string (alert/confirm/showLoading/showError/
       .title/.textContent literals) that bypasses t()          (L-09)
     • an image src / CSS url() interpolated without a safety check (L-11)
     • removed features coming back: JSZip, html2canvas, web fonts,
       wallpaper presets (.wp-tile), activity logs              (L-04/10/12)
     • personal data patterns (real phone numbers / e-mails) in the file

   Warnings (reported, never fail):
     • EN/ZH dictionary drift
     • duplicate top-level function names, `transition: all` count

   Usage: node tests/static-checks.mjs [path/to/viewer.html] [--json]
   ============================================================ */
import fs from 'node:fs';
import vm from 'node:vm';
import zlib from 'node:zlib';
import crypto from 'node:crypto';
import path from 'node:path';

const file = process.argv.find(a => a.endsWith('.html')) || 'whatsapp_viewer.html';
const asJson = process.argv.includes('--json');
const src = fs.readFileSync(file, 'utf8');
const errors = [], warnings = [], info = {};

// Every outside request the file is ALLOWED to make today. The North Star is
// an empty list (fully offline). Remove entries as phases eliminate them;
// never add one without Lai's explicit approval.
const KNOWN_EXTERNAL = [];   // emptied in Phase 1 (L-04) — keep it that way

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

// ---- 2b. The browser enforces it: Content-Security-Policy ----------------
// The policy is exactly this. Widening it (a host, https:, 'self' for
// connect/img/script, * …) needs Lai's explicit approval, like KNOWN_EXTERNAL.
// `worker-src 'self' blob:` (approved 2026-11-29) enables inline Blob Workers
// for off-thread indexing; workers inherit `connect-src 'none'`.
const CSP_EXPECTED = "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; media-src data: blob:; font-src data:; manifest-src 'self'; worker-src 'self' blob:; connect-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'";
{
  const m = /<meta http-equiv="Content-Security-Policy" content="([^"]*)">/.exec(src);
  const firstScript = src.search(/<script\b/), firstStyle = src.search(/<style\b/);
  if (!m) errors.push('Content-Security-Policy <meta> missing (offline rule, enforced by the browser)');
  else {
    info.csp = 'ok';
    if (m[1] !== CSP_EXPECTED) errors.push(`Content-Security-Policy changed (needs Lai's approval): ${m[1]}`);
    if (m.index > firstScript || m.index > firstStyle) errors.push('Content-Security-Policy <meta> must come before every <style> and <script>');
  }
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
  for (const m of src.matchAll(/data-i18n(?:-html|-title|-placeholder|-aria)?=["']([^"']+)["']/g)) used.add(m[1]);
  for (const m of src.matchAll(/\bt\(\s*['"]([a-zA-Z0-9_.]+)['"]/g)) used.add(m[1]);
  for (const k of used) {
    if (!en.has(k)) errors.push(`i18n key used but missing in EN: ${k}`);
    if (!zh.has(k)) errors.push(`i18n key used but missing in ZH: ${k}`);
  }
  const onlyEn = [...en].filter(k => !zh.has(k)), onlyZh = [...zh].filter(k => !en.has(k));
  if (onlyEn.length) warnings.push(`EN-only keys (${onlyEn.length}): ${onlyEn.join(', ')}`);
  if (onlyZh.length) warnings.push(`ZH-only keys (${onlyZh.length}): ${onlyZh.join(', ')}`);
  info.i18n.used = used.size;
  // Chinese text uses Chinese punctuation (2026-11-23 walk-through: 57 strings
  // had "设置(字体、壁纸)", "导出失败:{msg}"…). Tags, {placeholders} and
  // <code> are ignored; digits keep their commas.
  const CJK = '[\\u4e00-\\u9fff]';
  const halfWidth = new RegExp(`${CJK}[,:;?!(]|[,;?!)]${CJK}|${CJK}</(?:strong|b|em)>[,:;?!]`);
  for (const [k, v] of Object.entries(dict.zh || {})) {
    const text = String(v).replace(/<code>[\s\S]*?<\/code>|\{[a-zA-Z0-9_]+\}/g, ' ');
    if (halfWidth.test(text)) errors.push(`ZH punctuation: use full-width (，：；？！（）) next to Chinese in ${k}`);
  }
}
// Hard-coded user-facing literals (L-09: a failure since Phase 1)
const literals = [];
const code = scripts.join('\n');
for (const m of code.matchAll(/\b(alert|confirm|showLoading|showError|showLoadingProgress)\(\s*['"`]([^'"`]{4,})['"`]/g)) literals.push(`${m[1]}("${m[2].slice(0, 50)}")`);
for (const m of code.matchAll(/\.(textContent|title)\s*=\s*['"`]([A-Z][a-z][^'"`${}]{3,})['"`]/g)) literals.push(`.${m[1]} = "${m[2].slice(0, 50)}"`);
// Template literals that splice English words around values, e.g.
// `${n} messages`, assigned to visible text.
for (const m of code.matchAll(/\.(textContent|title)\s*=\s*`([^`]*\$\{[^`]*)`/g)) {
  if (/(^|\}\s*|\s)[A-Za-z]{3,}(\s|$)/.test(m[2].replace(/\$\{[^}]*\}/g, ' '))) literals.push(`.${m[1]} = \`${m[2].slice(0, 50)}\``);
}
// Markup: a title= / aria-label= in English needs a data-i18n-title /
// data-i18n-aria on the same tag (the English text stays as the fallback).
for (const m of src.matchAll(/<[a-z][^>]*\b(title|aria-label)="([A-Z][^"]{2,})"[^>]*>/g)) {
  const tag = m[0];
  const ok = m[1] === 'title' ? /data-i18n-title=/.test(tag) : /data-i18n-(aria|title)=/.test(tag);
  if (!ok) literals.push(`${m[1]}="${m[2].slice(0, 40)}"`);
}
info.untranslatedLiterals = literals.length;
if (literals.length) errors.push(`${literals.length} hard-coded user-facing strings bypass i18n: ${literals.slice(0, 8).join(' · ')}`);

// ---- 3b. Injection guard (L-11) ------------------------------------------
// Image sources and CSS url()s built from data must go through escapeHtml
// (attribute context) or safeImageSrc / cssUrl (validated data:/blob: URLs).
const unsafeSinks = [];
for (const m of code.matchAll(/src="\$\{(?!escapeHtml\(|safeImageSrc\()([^}]+)\}"/g)) unsafeSinks.push(`src="\${${m[1]}}"`);
for (const m of code.matchAll(/url\(['"]?\$\{(?!cssUrl\()([^}]+)\}/g)) unsafeSinks.push(`url(\${${m[1]}})`);
if (unsafeSinks.length) errors.push(`unescaped image/CSS url sinks (L-11): ${unsafeSinks.slice(0, 6).join(' · ')}`);

// ---- 3c. Removed features stay removed ---------------------------------------
const banned = [
  [/\bJSZip\b|jszip/, 'JSZip (native ZIP reader replaced it, L-04)'],
  [/html2canvas/, 'html2canvas (print keepsake replaced it, L-04)'],
  [/fonts\.(googleapis|gstatic)\.com/, 'web fonts (system stack replaced them, L-04)'],
  [/\.wp-tile\b|dataset\.wp\b/, 'wallpaper presets (removed May 2026, L-12)'],
  [/\blogActivity\(|\binitSession\(|logs-modal/, 'activity logs (removed at Lai\'s request, L-10)'],
];
for (const [re, what] of banned) if (re.test(src)) errors.push(`removed feature is back: ${what}`);
// The info modal must tell the truth about the network: zero requests.
for (const lang of ['en', 'zh']) {
  const net = (dict && dict[lang] && dict[lang]['info.network']) || '';
  if (!/<strong>(zero|零)<\/strong>/.test(net) || /Google|CDN|cdnjs/i.test(net)) errors.push(`info modal (${lang}) must say it makes zero outside requests (info.network)`);
}

// ---- 3d. Embedded lexicon == tools/lexicon/wa-lexicon.json -----------------
{
  const lm = src.match(/\/\* @lexicon:begin \*\/'([A-Za-z0-9+/=]*)'\/\* @lexicon:end \*\//);
  const jsonPath = path.join(path.dirname(file), 'tools', 'lexicon', 'wa-lexicon.json');
  if (!lm || !lm[1]) errors.push('WhatsApp lexicon not embedded (run: node tools/lexicon/embed.mjs)');
  else if (fs.existsSync(jsonPath)) {
    let embedded = null;
    try { embedded = JSON.parse(zlib.inflateRawSync(Buffer.from(lm[1], 'base64')).toString('utf8')); }
    catch (e) { errors.push('embedded lexicon does not inflate: ' + e.message); }
    if (embedded && JSON.stringify(embedded) !== JSON.stringify(JSON.parse(fs.readFileSync(jsonPath, 'utf8'))))
      errors.push('embedded lexicon is stale (run: node tools/lexicon/embed.mjs)');
    if (embedded) info.lexicon = Object.fromEntries(Object.entries({ ...embedded.full, ...embedded.anchor }).map(([k, v]) => [k, v.length]));
  }
}

// ---- 3e. Embedded MemCore L4 background prior (@memprior) ------------------
{
  const pm = src.match(/\/\* @memprior:begin \*\/'([A-Za-z0-9+/=]*)'\/\* @memprior:end \*\//);
  if (!pm || !pm[1]) errors.push('MemCore background prior not embedded (run: npm run prior:embed)');
  else {
    try {
      const raw = zlib.inflateRawSync(Buffer.from(pm[1], 'base64')).toString('utf8');
      const parts = raw.split('\x01');
      if (parts.length !== 3) errors.push(`embedded @memprior must have 3 sections, got ${parts.length}`);
      else {
        const countWords = (s, sep) => s.split('\n').reduce((acc, l) => { const c = l.indexOf(':'); return c > 0 ? acc + l.slice(c + 1).split(sep).filter(Boolean).length : acc; }, 0);
        const enN = countWords(parts[0], ' '), zhN = countWords(parts[1], ' '), phN = countWords(parts[2], '|');
        if (enN < 4000 || zhN < 4000 || phN < 200) errors.push(`embedded @memprior too small (EN=${enN}, ZH=${zhN}, phrases=${phN})`);
        info.memPrior = { en: enN, zh: zhN, phrases: phN, b64Bytes: pm[1].length };
      }
    } catch (e) { errors.push('embedded @memprior does not inflate: ' + e.message); }
  }
}

// ---- 3f. Embedded MemCore Chinese dictionary (@memzhdict, 2026-12-15) --------
// A truncated or altered string only logs a warning at runtime and the engine quietly
// falls back to cutting Chinese without it, so check it here (independent review, 2026-12-16).
// The hash is of the decoded text that tools/zhdict/embed.mjs writes (it prints it);
// update ZHDICT_TEXT_SHA256 only together with a re-run of `npm run zhdict:embed`.
{
  const ZHDICT_TEXT_SHA256 = 'fb54023de917c9eca24bee7b986c6ff02344c1ade01057609d356b4781a0c8e7';
  const dm = src.match(/\/\* @memzhdict:begin \*\/'([A-Za-z0-9+/=]*)'\/\* @memzhdict:end \*\//);
  if (!dm || !dm[1]) errors.push('MemCore Chinese dictionary not embedded (run: npm run zhdict:embed)');
  else {
    try {
      const raw = zlib.inflateRawSync(Buffer.from(dm[1], 'base64')).toString('utf8');
      let words = 0;
      for (const l of raw.split('\n')) { const c = l.indexOf(':'); if (c > 0) words += l.slice(c + 1).split(' ').filter(Boolean).length; }
      const sha = crypto.createHash('sha256').update(raw).digest('hex');
      if (words < 340000) errors.push(`embedded @memzhdict too small (${words} words)`);
      if (sha !== ZHDICT_TEXT_SHA256) errors.push(`embedded @memzhdict changed (SHA-256 ${sha.slice(0, 12)}…; re-run npm run zhdict:embed and update the hash)`);
      info.memZhDict = { words, b64Bytes: dm[1].length };
    } catch (e) { errors.push('embedded @memzhdict does not inflate: ' + e.message); }
  }
}

// ---- 4. Personal data guard --------------------------------------------
const phone = src.match(/\+\d{2,3}[\s-]?\d{4}[\s-]?\d{4}\b/g) || [];
const email = (src.match(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[a-z]{2,}/g) || []).filter(e => !/example\.(com|org)$/.test(e));
if (phone.length) errors.push(`possible phone numbers in file: ${phone.slice(0, 3).join(', ')}`);
if (email.length) errors.push(`possible e-mail addresses in file: ${email.slice(0, 3).join(', ')}`);

// ---- 5. Hygiene --------------------------------------------------------
const fnNames = [...code.matchAll(/^(?:async\s+)?function\s+([A-Za-z_$][\w$]*)/gm)].map(m => m[1]);
const dup = fnNames.filter((n, i) => fnNames.indexOf(n) !== i);
if (dup.length) warnings.push(`duplicate top-level function declarations: ${[...new Set(dup)].join(', ')}`);
// A merge that leaves its conflict markers behind (v2.2.0 shipped three docs with them).
{
  const { execFileSync } = await import('node:child_process');
  let hits = '';
  try { hits = execFileSync('git', ['grep', '-nE', '^(<<<<<<<|>>>>>>>) ', '--', '*.md', '*.html', '*.js', '*.css', '*.mjs', '*.json'], { encoding: 'utf8' }); } catch { /* exit 1 = none; no git = skip */ }
  if (hits.trim()) errors.push('merge conflict markers left in: ' + [...new Set(hits.trim().split('\n').map(l => l.split(':')[0]))].join(', '));
}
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
