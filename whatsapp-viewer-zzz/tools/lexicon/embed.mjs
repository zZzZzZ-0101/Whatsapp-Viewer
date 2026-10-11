#!/usr/bin/env node
/* Write tools/lexicon/wa-lexicon.json into whatsapp_viewer.html as a
   deflate-raw + base64 string between the @lexicon markers (≈ 3.5× smaller
   than the JSON; the viewer inflates it once with DecompressionStream).
   `npm run check` verifies the embedded copy matches this JSON.
   Usage: node tools/lexicon/embed.mjs */
import fs from 'node:fs';
import zlib from 'node:zlib';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const viewer = path.join(here, '..', '..', 'whatsapp_viewer.html');
const json = JSON.stringify(JSON.parse(fs.readFileSync(path.join(here, 'wa-lexicon.json'), 'utf8')));
const b64 = zlib.deflateRawSync(Buffer.from(json, 'utf8'), { level: 9 }).toString('base64');
const src = fs.readFileSync(viewer, 'utf8');
const re = /(\/\* @lexicon:begin \*\/)[\s\S]*?(\/\* @lexicon:end \*\/)/;
if (!re.test(src)) { console.error('markers /* @lexicon:begin */ … /* @lexicon:end */ not found'); process.exit(1); }
fs.writeFileSync(viewer, src.replace(re, `$1'${b64}'$2`));
console.log(`embedded ${json.length} chars of JSON as ${b64.length} chars of base64`);
