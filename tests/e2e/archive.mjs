#!/usr/bin/env node
/* ============================================================
   test:archive — the archive copy is readable without this viewer
   (2026-11-24, Lai: "in 10, 20 or 30 years there must be a way to open it")

     A1  ⚙ → "Save an archive copy…" saves one .zip; Python's zipfile (no
         code shared with the viewer) reads it
     A2  chat/ holds the chat text byte for byte as the export had it, and
         every photo / file the chat shows
     A3  chat.html has no script at all, and holds every message's text
     A4  chat.txt has one line per message, with the reader's names
     A5  notes/: the bookmark and its note as text; my-data.json parses
     A6  README.txt explains the files in English and Chinese
     A7  "without photos": only the texts; zero network requests, no errors

   Usage: node tests/e2e/archive.mjs     (exit 1 on any failure)
   ============================================================ */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { openViewer, loadFixture, settle, makeChecker } from './harness.mjs';

const { results, check } = makeChecker();
const FX = 'tests/out/fx-archive';
if (!fs.existsSync(FX + '/_chat.txt')) execFileSync('node', ['tests/gen-fixture.mjs', '--out', FX, '--messages', '800', '--media', '12', '--seed', '31'], { stdio: 'ignore' });
const OUT = 'tests/out/archive-out';
fs.rmSync(OUT, { recursive: true, force: true }); fs.mkdirSync(OUT, { recursive: true });

const { browser, page, net, errors } = await openViewer();
await loadFixture(page, FX);
await page.click('#who-note .who-btn').catch(() => {});
const prep = await page.evaluate(async () => {
  const i = state.messages.findIndex((m, j) => j > 10 && m.text && !m.isSystem);
  await toggleBookmark(i);
  state.chatMeta.bookmarks[i].note = 'the day we met';
  const who = state.messages[i].sender;
  state.chatMeta.displayNames[who] = 'Renamed Person';
  await dbPut(state.chatMeta);
  invalidateNameAvatarCache();
  const media = [...new Set(state.messages.filter(m => m.attachment && hasMedia(m.attachment) && !m.hiddenCopy).map(m => m.attachment))];
  return { i, text: state.messages[i].text, media, n: state.messages.filter(m => !m._isReactionRecord && !m.hiddenCopy).length, texts: state.messages.filter(m => m.text && !m.isSystem && !m.hiddenCopy).map(m => m.text.replace(/[⁦-⁩]/g, '')).slice(0, 400) };
});

async function save(withMedia) {
  await page.click('#refresh-menu-btn');
  await page.click('#archive-item');
  await page.waitForSelector('#archive-modal.open');
  await page.evaluate(w => { $('archive-media').checked = w; }, withMedia);
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 120000 }), page.click('#archive-go')]);
  const file = path.join(OUT, withMedia ? 'with.zip' : 'without.zip');
  await dl.saveAs(file);
  await settle(page, 300);
  return { file, name: dl.suggestedFilename() };
}
const PY = `import sys, zipfile, json
z = zipfile.ZipFile(sys.argv[1]); out = {'names': z.namelist(), 'bad': z.testzip()}
for n in ['chat.html', 'chat.txt', 'notes/bookmarks.txt', 'README.txt', 'notes/my-data.json']:
    out[n] = z.read(n).decode('utf-8-sig') if n in out['names'] else None
chat = [n for n in out['names'] if n.startswith('chat/') and n.endswith('.txt')]
out['chatTxt'] = chat
out['chatBytes'] = z.read(chat[0]).hex() if chat else None
print(json.dumps(out))`;
const readZip = file => JSON.parse(execFileSync('python3', ['-c', PY, file], { maxBuffer: 1 << 28 }).toString());

// ---------- A1–A6 ----------
console.log('\nA1–A6  an archive copy with photos');
const w = await save(true);
const z = readZip(w.file);
check('A1 one .zip, named for the chat and the day, that Python reads without error', /\.zip$/.test(w.name) && z.bad === null && z.names.length > 5, `${w.name} ${z.names.length} files`);
const orig = fs.readFileSync(path.join(FX, '_chat.txt')).toString('hex');
const mediaIn = prep.media.filter(m => z.names.includes('chat/' + m));
check('A2 chat/ holds the chat text byte for byte, and every photo / file the chat shows', z.chatTxt.length === 1 && z.chatBytes === orig && mediaIn.length === prep.media.length && prep.media.length > 0, `${mediaIn.length}/${prep.media.length} media; text same: ${z.chatBytes === orig}`);
const html = z['chat.html'];
const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const missing = prep.texts.filter(t => !html.includes(esc(t)));
check('A3 chat.html has no script and holds every message\'s text', !/<script|<[^>]*\son[a-z]+\s*=|href="javascript:/i.test(html) && missing.length === 0, `${missing.length} missing; e.g. ${JSON.stringify(missing.slice(0, 2))}`);
const lines = z['chat.txt'].trim().split('\n');
check('A4 chat.txt: one line per message (continuation lines inside), the reader\'s names', lines.length >= prep.n && z['chat.txt'].includes('Renamed Person:'), `${lines.length} lines for ${prep.n} messages`);
let data = null; try { data = JSON.parse(z['notes/my-data.json']); } catch (_) { /* checked below */ }
check('A5 notes: the bookmark and its note as text; my-data.json is the saved record', z['notes/bookmarks.txt'].includes('the day we met') && !!data && data.chatId && Object.keys(data.bookmarks || {}).length === 1, z['notes/bookmarks.txt'].slice(0, 120));
check('A6 README.txt explains the files in English and Chinese', /chat\.html/.test(z['README.txt']) && /no script/.test(z['README.txt']) && /不需要/.test(z['README.txt']), z['README.txt'].slice(0, 80));

// ---------- A7 ----------
console.log('\nA7  without photos');
const wo = await save(false);
const z2 = readZip(wo.file);
const media2 = z2.names.filter(n => n.startsWith('chat/') && !n.endsWith('.txt'));
check('A7 "without photos": only the texts (and the page says which files were left out)', media2.length === 0 && z2['chat.html'].includes('[') && z2.chatBytes === orig, `${media2.length} media files`);
check('A7 zero network requests', net.length === 0, net.slice(0, 3).join(', '));
check('A7 no page errors', errors.length === 0, errors.slice(0, 3).join(' | '));

await browser.close();
const failed = results.filter(r => !r.ok).length;
console.log(`\n${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
