#!/usr/bin/env node
/* ============================================================
   Builds the installable offline app into site/ (git-ignored):
     site/index.html            = whatsapp_viewer.html, byte for byte
     site/sw.js                 = app/sw.js with the cache version set to
                                  a hash of index.html (a new viewer
                                  replaces the old cached copy)
     site/manifest.webmanifest, icon.svg, icon-192.png, icon-512.png
   Nothing else is added: the app IS the single file. The GitHub Pages
   workflow (.github/workflows/pages.yml) runs this and publishes site/.
   Run: npm run app:build
   ============================================================ */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const OUT = 'site';
fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(OUT);
const html = fs.readFileSync('whatsapp_viewer.html');
fs.writeFileSync(path.join(OUT, 'index.html'), html);
const hash = crypto.createHash('sha256').update(html).digest('hex').slice(0, 12);
const sw = fs.readFileSync('app/sw.js', 'utf8').replace(/const VERSION = '[^']*';/, `const VERSION = 'zzz-shell-${hash}';`);
fs.writeFileSync(path.join(OUT, 'sw.js'), sw);
for (const f of ['manifest.webmanifest', 'icon.svg', 'icon-192.png', 'icon-512.png']) fs.copyFileSync(path.join('app', f), path.join(OUT, f));
console.log(`app → ${OUT}/ (shell ${hash})`);
