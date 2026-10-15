#!/usr/bin/env node
/* ============================================================
   Property-based tests with fast-check (open-source, MIT; dev only).
   Instead of hand-picked examples, fast-check generates hundreds of random
   inputs per rule — and, when one fails, shrinks it to the smallest input
   that still fails, which is what gets reported. Each input runs in the
   real viewer in Chromium.

     Q1  truncateText / graphemeCut: never longer than asked, always a
         prefix of the input, never cuts a character (emoji, flags, CJK
         Extension B, combining marks) in half
     Q2  the parser never throws, whatever the lines look like (random
         dates, times, names, bodies, U+200E marks, CRLF, Chinese times)
     Q3  sanitizeCorrections: never throws on any JSON; cleaning twice
         gives the same as cleaning once; no prototype key survives
     Q4  sanitizeChatMeta: never throws; an image that survives is always
         a data:image/…;base64 or blob: URL (L-11)
     Q5  formatTime never shows seconds; memTokens/memJoin never throw
     Q6  doodleTile and mascotSVG produce well-formed SVG for every theme,
         skin, accent and pattern setting; no pattern without a skin
     Q7  regressions found by the other suites (sender colours with no
         participants yet; theme colours read from the stylesheet = the
         browser's own)

   Usage: node tests/props.mjs [--runs 200]     (exit 1 on any failure)
   ============================================================ */
import fc from 'fast-check';
import { openViewer, makeChecker } from './e2e/harness.mjs';

const runs = +(process.argv[process.argv.indexOf('--runs') + 1] || 200) || 200;
const { results, check } = makeChecker();
const { browser, page, errors, net } = await openViewer();
await page.waitForFunction(() => typeof truncateText === 'function');

async function prop(name, arb, fnInPage, n = runs) {
  try {
    await fc.assert(fc.asyncProperty(arb, async x => {
      const r = await page.evaluate(fnInPage, x);
      if (r !== true) throw new Error(String(r));
    }), { numRuns: n });
    check(name, true, `${n} random inputs`);
  } catch (e) {
    check(name, false, String(e.message || e).split('\n').slice(0, 6).join(' | '));
  }
}

const CLUSTERS = ['👨‍👩‍👧', '🐷', '🏳️‍🌈', '🇸🇬', '👍🏽', '1️⃣', 'é', '𠀀', '🏴󠁧󠁢󠁳󠁣󠁴󠁿', '❤️', '🧑🏾‍💻', 'a', ' ', '好', 'ب'];
const richText = fc.array(fc.oneof(fc.constantFrom(...CLUSTERS), fc.string({ unit: 'grapheme', maxLength: 6 })), { maxLength: 60 }).map(a => a.join(''));

console.log('\nQ1  shortening text');
await prop('Q1 truncateText/graphemeCut: within limit, a prefix, whole characters', fc.tuple(richText, fc.integer({ min: 0, max: 80 })), ([s, n]) => {
  const seg = new Intl.Segmenter(undefined, { granularity: 'grapheme' });
  const bounds = new Set([0, s.length]);
  for (const { index } of seg.segment(s)) bounds.add(index);
  const g = graphemeCut(s, n);
  if (g.length > Math.max(0, n)) return `graphemeCut too long: ${JSON.stringify(s)} ${n} → ${JSON.stringify(g)}`;
  if (!s.startsWith(g)) return `graphemeCut not a prefix: ${JSON.stringify(s)} ${n}`;
  if (!bounds.has(g.length)) return `graphemeCut split a character: ${JSON.stringify(s)} ${n} → ${JSON.stringify(g)}`;
  const t = truncateText(s, n);
  const body = t.endsWith('…') && t !== s ? t.slice(0, -1) : t;
  if (!s.startsWith(body)) return `truncateText not a prefix: ${JSON.stringify(s)} ${n} → ${JSON.stringify(t)}`;
  if (!bounds.has(body.length)) return `truncateText split a character: ${JSON.stringify(s)} ${n} → ${JSON.stringify(t)}`;
  return true;
});

console.log('\nQ2  the parser');
const two = n => String(n).padStart(2, '0');
const date = fc.tuple(fc.integer({ min: 1, max: 31 }), fc.integer({ min: 1, max: 13 }), fc.integer({ min: 0, max: 2099 }), fc.constantFrom('/', '.', '-'), fc.boolean())
  .map(([d, m, y, sep, ymd]) => ymd ? `${y}${sep}${m}${sep}${d}` : `${d}${sep}${m}${sep}${y}`);
const time = fc.tuple(fc.integer({ min: 0, max: 25 }), fc.integer({ min: 0, max: 61 }), fc.constantFrom('', ':07'), fc.constantFrom('', ' am', ' PM', ' p. m.', '下午', '凌晨', '半夜'))
  .map(([h, m, s, ap]) => /[一-鿿]/.test(ap) ? `${ap}${h}:${two(m)}` : `${h}:${two(m)}${s}${ap}`);
const name = fc.oneof(fc.constantFrom('Mei Ling', 'Alex Tan', '阿杰', '', '~ Lai', '+65 9123 4567', 'a: b'), fc.string({ maxLength: 12 }));
const body = fc.oneof(richText, fc.constantFrom('‎image omitted', '‎<attached: 00000001-PHOTO-2026-01-01-10-00-00.jpg>', 'IMG-20260101-WA0001.jpg (file attached)', '‎Missed voice call', 'This message was deleted', 'POLL:\nQ?\nOPTION: a (2 votes)', 'Location: https://maps.google.com/?q=1,2', '> quoted\nreply', '*bold* _it_ ~s~ ```m```', 'null', '‎'));
const line = fc.oneof(
  fc.tuple(date, time, name, body).map(([d, t, n, b]) => `[${d}, ${t}] ${n}: ${b}`),
  fc.tuple(date, time, name, body).map(([d, t, n, b]) => `${d}, ${t} - ${n}: ${b}`),
  fc.tuple(date, time, body).map(([d, t, b]) => `${d} ${t} - ${b}`),
  richText,
);
await prop('Q2 the parser never throws on random export lines', fc.array(line, { minLength: 1, maxLength: 30 }).map(ls => ls.join(Math.random() < 0.5 ? '\n' : '\r\n')), async text => {
  try { const r = await parseChatText(text); return Array.isArray(r.messages) || `no messages array for ${JSON.stringify(text).slice(0, 200)}`; }
  catch (e) { return `threw ${e.message} on ${JSON.stringify(text).slice(0, 300)}`; }
}, Math.min(runs, 150));

console.log('\nQ3  corrections from storage / backups');
await prop('Q3 sanitizeCorrections: never throws, idempotent, no prototype keys', fc.anything({ withObjectString: true, withNullPrototype: true, maxDepth: 4 }).map(x => JSON.parse(JSON.stringify({ c: x }) || '{}').c ?? null), x => {
  try {
    const a = sanitizeCorrections(x, () => {});
    if (a === undefined) return true;
    const b = sanitizeCorrections(JSON.parse(JSON.stringify(a)), () => {});
    if (JSON.stringify(a) !== JSON.stringify(b)) return `not idempotent: ${JSON.stringify(x).slice(0, 200)}`;
    for (const k of ['msgs', 'rules', 'aliases', 'chat', 'words', 'unpair', 'days']) if (a[k] && Object.prototype.hasOwnProperty.call(a[k], '__proto__')) return `__proto__ survived in ${k}`;
    return true;
  } catch (e) { return `threw ${e.message} on ${JSON.stringify(x).slice(0, 200)}`; }
});
const evilSrc = fc.constantFrom('javascript:alert(1)', 'https://evil.example/p.png', '" onerror="alert(1)', 'data:image/svg+xml,<svg onload=alert(1)>', 'data:image/png;base64,iVBORw0KGgo=', 'blob:abc', '');
await prop('Q4 sanitizeChatMeta: never throws, only safe images survive', fc.record({
  chatId: fc.oneof(fc.string({ minLength: 1 }), fc.constant(5)),
  avatars: fc.dictionary(fc.string({ maxLength: 8 }), evilSrc),
  customBg: evilSrc, groupPhoto: evilSrc,
  displayNames: fc.dictionary(fc.string({ maxLength: 8 }), fc.oneof(fc.string(), fc.integer())),
  keepsake: fc.oneof(fc.record({ title: fc.oneof(fc.string({ maxLength: 200 }), fc.integer()), note: fc.string({ maxLength: 1200 }) }), fc.string(), fc.constant(null)),
  bookmarks: fc.oneof(fc.dictionary(fc.string({ maxLength: 4 }), fc.object()), fc.string()),
}, { requiredKeys: ['chatId'] }), x => {
  try {
    const o = sanitizeChatMeta(x, {});
    if (!o) return true;
    const ok = v => v == null || /^data:image\/[a-z0-9.+-]+;base64,[A-Za-z0-9+/]*={0,2}$/i.test(v) || /^blob:/.test(v);
    for (const v of [o.customBg, o.groupPhoto, ...Object.values(o.avatars || {})]) if (!ok(v)) return `unsafe image survived: ${v}`;
    if (o.keepsake && (typeof o.keepsake.title === 'number' || (o.keepsake.title || '').length > 120 || (o.keepsake.note || '').length > 1000)) return 'bad keepsake survived';
    return true;
  } catch (e) { return `threw ${e.message}`; }
});

console.log('\nQ5  small helpers');
await prop('Q5 formatTime never shows seconds; memTokens/memJoin never throw', fc.tuple(time, richText), ([tm, txt]) => {
  try {
    const f = formatTime(tm);
    if (/\d{1,2}:\d{2}:\d{2}/.test(f)) return `seconds shown: ${tm} → ${f}`;
    const toks = memTokens(txt);
    for (const c of toks) memJoin(c);
    return true;
  } catch (e) { return `threw ${e.message} on ${JSON.stringify([tm, txt])}`; }
});

console.log('\nQ6  themes');
await prop('Q6 doodle tiles and mascots are well-formed SVG for every theme, skin, accent and pattern setting', fc.tuple(
  fc.constantFrom('bright', 'light', 'clean', 'dark'), fc.constantFrom('none', 'panda', 'pig'),
  fc.constantFrom('default', 'cyan', 'blue', 'indigo', 'violet', 'pink', 'rose', 'orange', 'amber', 'teal', 'bamboo', 'ink', 'sakura', 'peach'),
  fc.constantFrom('sparse', 'medium', 'dense'), fc.constantFrom('thin', 'medium', 'thick'), fc.constantFrom('light', 'medium', 'strong'), fc.integer({ min: 16, max: 200 }), fc.boolean()),
([theme, skin, accent, d, l, s, size, zzz]) => {
  const p = new DOMParser();
  const set = { ...settings, theme, skin, accent, doodleDensity: d, doodleLine: l, doodleStrength: s };
  const m = mascotSVG(mascotLook(set), size, zzz);
  if (p.parseFromString(m, 'image/svg+xml').querySelector('parsererror')) return `mascot ${theme}/${skin}/${accent} not well-formed`;
  applySkin(set);
  for (const k of ['--doodle-tile', '--doodle-tile-hero']) {
    const u = document.documentElement.style.getPropertyValue(k);
    if (skin === 'none') { if (u) return `${k} set without a skin`; continue; }
    const svg = decodeURIComponent(u.slice('url("data:image/svg+xml,'.length, -2));
    if (p.parseFromString(svg, 'image/svg+xml').querySelector('parsererror')) return `doodle ${theme}/${skin}/${accent} not well-formed`;
  }
  return true;
}, 60);

console.log('\nQ7  regressions');
{
  // A chat with no participants yet (the app's share path hit it): colours
  // were looked up in a map that was still null.
  const r = await page.evaluate(() => {
    const keep = state.senders;
    try { state.senders = []; const c = getSenderColors('Mei Ling'); return !!(c && c.bg); }
    catch (e) { return String(e.message); } finally { state.senders = keep; }
  });
  check('Q7 sender colours before anyone is known never throw', r === true, String(r));
}

{
  // Readable colours read the theme's tokens from the stylesheet (no forced
  // restyle); they must equal what the browser computes, in every theme
  // and accent.
  const r = await page.evaluate(() => {
    const bad = [];
    const NAMES = ['--card-bg', '--panel-2', '--hero-bg', '--hero-text', '--hero-text-dim', '--hero-info-bg', '--accent', '--accent-2'];
    for (const th of ['bright', 'dark', 'light', 'clean', 'bamboo', 'ink', 'nightbamboo', 'sakura', 'peach', 'strawberrynight'])
      for (const ac of ['default', 'amber', 'violet']) {
        settings.theme = th; settings.accent = ac; applySettings(settings);
        const keep = [document.body.style.getPropertyValue('--hero-bg'), document.body.style.getPropertyValue('--hero-text-dim')];
        document.body.style.removeProperty('--hero-bg'); document.body.style.removeProperty('--hero-text-dim');
        const cs = getComputedStyle(document.body);
        for (const n of NAMES) {
          const a = _cssRgba(cs.getPropertyValue(n)), b = _cssRgba(_themeToken(n));
          if (JSON.stringify(a) !== JSON.stringify(b)) bad.push(`${th}/${ac} ${n}: computed ${cs.getPropertyValue(n)} vs rules ${_themeToken(n)}`);
        }
        if (keep[0]) document.body.style.setProperty('--hero-bg', keep[0]);
        if (keep[1]) document.body.style.setProperty('--hero-text-dim', keep[1]);
      }
    settings.theme = 'bamboo'; settings.accent = 'default'; applySettings(settings);
    return bad.length ? bad.slice(0, 4).join(' | ') : true;
  });
  check('Q7 theme colours read from the stylesheet equal the computed ones (10 themes × 3 accents)', r === true, String(r));
}

check('Q zero network requests, no page errors', net.length === 0 && errors.length === 0, net.concat(errors).slice(0, 3).join(' | '));
await browser.close();
const failed = results.filter(r => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} passed`);
process.exit(failed.length ? 1 : 0);
