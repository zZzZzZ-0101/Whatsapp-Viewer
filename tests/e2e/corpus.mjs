#!/usr/bin/env node
/* ============================================================
   Edge-case corpus: "does every line render the way WhatsApp
   itself would render it?"

   Each folder in tests/corpus/ is a tiny export (_chat.txt) plus
   expected.json: for every parsed message, the KIND it should be.

   Kinds (the target model — see docs/EDGE_CASES.md):
     text | media | sticker | deleted | call | system |
     business-notice | security-notice | poll | location |
     contact | view-once | omitted | pending | pinned | event

   Since Phase 2 the parser gives every message m.kind, and
   `npm test` runs this with --strict (any mismatch fails). Each
   folder's expected.json says where its wording comes from:
   "RESEARCH" folders use WhatsApp's own UI strings and public
   real exports with synthetic names; real anonymised lines from
   Lai's phones are the final authority when they arrive.

   Adding a case: paste an anonymised real line into a corpus
   _chat.txt (swap names/numbers, keep the exact wording and the
   invisible U+200E marks), add the expected kind, run.
   ============================================================ */
import fs from 'node:fs';
import path from 'node:path';
import { openViewer, loadFixture, makeChecker } from './harness.mjs';

const strict = process.argv.includes('--strict');
const root = 'tests/corpus';
const { results, check } = makeChecker();

for (const name of fs.readdirSync(root)) {
  const dir = path.join(root, name);
  const expFile = path.join(dir, 'expected.json');
  if (!fs.existsSync(expFile)) continue;
  const exp = JSON.parse(fs.readFileSync(expFile, 'utf8'));
  console.log(`\n${name}  (${exp.source || 'unknown source'})`);
  const { browser, page } = await openViewer();
  await loadFixture(page, dir);
  // Prefer the parser's own m.kind (added in Phase 2); fall back to a
  // derivation from today's flags so the suite runs on the old parser too.
  const got = await page.evaluate(() => state.messages.map(m => {
    if (m.kind) return { kind: m.kind, sender: m.sender || null };
    let kind = m.isDeleted ? 'deleted' : m.isSystem ? 'system'
      : m.attachment ? (/STICKER|\.webp$/i.test(m.attachment) ? 'sticker' : 'media')
      : m.attachmentMissing ? 'omitted' : 'text';
    return { kind, sender: m.sender || null };
  }));
  const senders = await page.evaluate(() => state.senders.slice().sort());
  exp.messages.forEach((e, i) => {
    const g = got[i] || { kind: '(missing)' };
    check(`#${String(i).padStart(2)} ${e.kind.padEnd(16)} ${e.line.slice(0, 48)}`, g.kind === e.kind, g.kind === e.kind ? '' : `got ${g.kind}`);
  });
  if (exp.participants) check('participants exclude businesses/system', JSON.stringify(senders) === JSON.stringify(exp.participants.slice().sort()), `got ${JSON.stringify(senders)}`);
  await browser.close();
}
const failed = results.filter(r => !r.ok);
console.log(`\ncorpus: ${results.length - failed.length}/${results.length} rendered as WhatsApp would${strict ? '' : '  (report-only; use --strict to enforce)'}`);
process.exit(strict && failed.length ? 1 : 0);
