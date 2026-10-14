#!/usr/bin/env node
/* Write tools/lexicon/wa-lexicon.json into the viewer's source (the
   src/scripts/ file holding the @lexicon markers) as a deflate-raw + base64
   string (≈ 3.5× smaller than the JSON; the viewer inflates it once with
   DecompressionStream), then rebuild whatsapp_viewer.html.
   `npm run check` verifies the embedded copy matches this JSON.
   Usage: node tools/lexicon/embed.mjs */
import fs from 'node:fs';
import zlib from 'node:zlib';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const scripts = path.join(here, '..', '..', 'src', 'scripts');
const json = JSON.stringify(JSON.parse(fs.readFileSync(path.join(here, 'wa-lexicon.json'), 'utf8')));
const b64 = zlib.deflateRawSync(Buffer.from(json, 'utf8'), { level: 9 }).toString('base64');
const re = /(\/\* @lexicon:begin \*\/)[\s\S]*?(\/\* @lexicon:end \*\/)/;
const viewer = fs.readdirSync(scripts).map(f => path.join(scripts, f)).find(f => re.test(fs.readFileSync(f, 'utf8')));
if (!viewer) { console.error('markers /* @lexicon:begin */ … /* @lexicon:end */ not found in src/scripts/'); process.exit(1); }
const src = fs.readFileSync(viewer, 'utf8');
fs.writeFileSync(viewer, src.replace(re, `$1'${b64}'$2`));
const { build, OUT } = await import('../build.mjs');
fs.writeFileSync(OUT, build().html);
console.log(`embedded ${json.length} chars of JSON as ${b64.length} chars of base64`);
