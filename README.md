# WhatsApp Viewer-Zzz

**Bring a lost WhatsApp conversation back — privately, on your own device.**

One HTML file. Open it in a browser, drop in a WhatsApp **Export chat** (.zip or
folder), and the conversation comes back looking and feeling like WhatsApp — then
lets you look back on it in ways WhatsApp never could.

<p align="center">
  <img src="docs/images/chat.png" alt="A restored chat with a photo album" width="49%">
  <img src="docs/images/chat-dark.png" alt="Dark theme: call, poll, reply and location cards" width="49%">
</p>

## Why

People lose chats: a broken phone, a missing backup, an account that is gone, or
someone who is gone. WhatsApp's export is a plain text file and a folder of
photos. This viewer turns it back into the conversation, and keeps working long
after the app itself might not.

## What it does

| | |
|---|---|
| **Faithful** | Bubbles, photos and albums, videos, voice notes, stickers, replies, reactions, deleted and edited markers, group chats. Calls, polls, locations, contact cards, business and security notices render as WhatsApp shows them — recognised in **104 languages** from WhatsApp's own wording, iOS and Android. |
| **Whole again** | Lost your history? Combine a friend's export (the years you lost) with your own (since you reinstalled): one timeline, no duplicates, your photos filled in — iPhone and Android, English and Chinese, even when the phones' clocks differ. |
| **Correctable** | Right-click (long-press on a phone) anything the viewer guessed — a call that was really a message, the wrong sender, two names for one person, the wrong reply, an album, day/month order, a business — and fix it. Your corrections are notes on top of the export, each one undoable, kept in your backups. |
| **Memories** | **On this day** in earlier years, firsts and milestones, the chat as a **story** month by month, **our words** (the phrases that are yours, English and Chinese), every **day** on a calendar with the ones that mattered, collections of photos, voice messages, places and links, people in groups, the numbers — and a **keepsake** book from your bookmarks to print or save as PDF. Gentle by default: nothing pops up, anything can be hidden. |
| **Remember** | Search across years (Chinese and Japanese too), a timeline you can scrub, jump to any date, bookmarks with notes, a media gallery — and **save the chat, or the days you choose, as a PDF**. |
| **Private** | No account, no server, no upload. The page makes **zero network requests** — no web fonts, no CDN, the ZIP reader is built in. Your export is never modified. |
| **Looks like home** | Three separate choices: a theme (Bright, Light, Clean, Dark), a skin (none, Lai's panda or pig with line-doodle wallpapers) and an accent colour (14, including the bamboo, ink, sakura and peach families); one set of hand-drawn line icons. All 168 combinations pass WCAG 2.1 AA contrast (checked with axe-core and `test:appearance`). |
| **Fast** | A 123,000-message chat opens in about 2–3 s in the benchmark (a shared cloud machine); only what is on screen is drawn. |
| **Emoji** | Google's Noto Color Emoji is built into the file, so every emoji looks the same on any computer (Chrome, Edge, Firefox); Safari and iPhone keep Apple's own. |
| **Bilingual** | English and 简体中文 throughout. |

<p align="center">
  <img src="docs/images/memories.png" alt="Memories: on this day, firsts, milestones" width="66%">
  <img src="docs/images/phone.png" alt="On a phone" width="24%">
</p>

## Use it

1. In WhatsApp, open the chat → contact or group name → **Export chat** → *Include media*.
2. Save the .zip to your computer.
3. Double-click `whatsapp_viewer.html` and drag the .zip (or the unzipped folder) onto it.
   Several exports at once (or a zip of zips) work too — you choose which chat to open.

The user manual — what the viewer will never do, how it works, every function,
what to do when something goes wrong — is [`docs/MANUAL.md`](docs/MANUAL.md)
(中文：[`docs/使用手册.md`](docs/使用手册.md)).

Made for current Chrome, Edge, Safari and Firefox (the automated tests run in
Chromium). Phones: the same file is also an installable offline app (`app/`,
published with GitHub Pages once the owner turns Pages on — see the top of
`.github/workflows/pages.yml`): open it once, add it to the home screen, and it
works with no network from then on. Save the export to Files, then open it
from the app. Chats are never uploaded (there is deliberately no "Share →
app": on Android a share is delivered as an upload, see docs/DECISIONS.md).

## Repository

```
whatsapp_viewer.html   the product — one self-contained file (built from src/; open this one)
src/                   the same code by section: styles/, markup/, scripts/ — edit here (src/README.md)
app/                   the installable offline phone app around the same file
docs/                  roadmap, architecture, decisions, edge cases, issue ledger, handover log
tests/                 static checks, fixture generator, real-browser suites, edge-case corpus
tools/                 lexicon builder (WhatsApp's own wording), README screenshots
.claude/               project skills, hooks and reviewer agent for Claude Code
开始这里.md             setup guide (中文)
```

## Develop

Needs Node ≥ 20 and Playwright's Chromium (tests only — the viewer has no dependencies).

```bash
npm test              # everything below except bench, in order
npm run build         # src/ → whatsapp_viewer.html (byte-for-byte concatenation)
npm run check         # built file matches src/; static checks: syntax, offline, i18n, personal data
npm run test:smoke    # real Chromium: open, albums, search, offline, groups, Chinese
npm run test:zip      # built-in ZIP reader/writer, several chats per drop
npm run test:parser   # message kinds in 104 languages, dates, emoji, vCards, statistics
npm run test:chars    # no broken characters or emoji anywhere text is shortened
npm run test:corrections  # every correction type, undo, re-open, backups, touch
npm run test:combine  # two exports of one chat → one timeline
npm run test:memories # On this day, bursts, Our words, Story, keepsake
npm run test:scrub    # timeline and navigation scenarios, render-window invariant
npm run test:media    # every photo shown exactly as often as the export lists it
npm run test:app      # the installable app: offline, nothing uploaded
npm run test:phone    # 390 / 360 px phones
npm run test:a11y     # axe-core accessibility audit, every theme
npm run lint          # ESLint on the viewer's script
npm run test:props    # fast-check property tests
npm run test:glitch   # the timeline with the real mouse: fast drags, after other pages, search panel open
npm run test:steady   # the real wheel through photos of real shapes: the chat never jumps under the reader
npm run test:copies   # photos the export holds twice: found, asked once, hidden as a correction
npm run test:torture  # the hardest text WhatsApp can export, through every surface
npm run test:personas # five kinds of users with real input: nothing breaks
npm run test:appearance # theme · skin · accent: 168 combinations readable
npm run test:truth    # what the screen and the manual promise, the viewer does
npm run test:ai       # Copy for AI: nothing identifying, exactly what is previewed
npm run test:story    # Memories → Story: one moment a day, pins, ✕ for good
npm run test:cache    # cached previews: a second visit unpacks nothing for grids
npm run test:audit    # the outside audit: album position, bookmarks, Tab in panels, PDF, 2-character search
npm run test:emoji    # the built-in Noto emoji: emoji only, text untouched
npm run test:newer    # a newer export of the same chat finds what you saved there
npm run test:features # features no other suite runs: notes, photos, backgrounds, gallery keys, folder drops
npm run test:walk     # what five imagined readers ran into: phone Back, phone search, undo, dark mode
npm run test:spacing  # nothing overlaps or touches; every dialog's Save reachable at six screen sizes
npm run test:fidelity # WhatsApp formatting, lists, quotes, @mentions, round video notes
npm run test:archive  # the archive copy is readable without this viewer
npm run test:library  # the chat list beside the chat; a kept chat opens with one click
npm run test:stress   # 500 real drags / searches / jumps on 500k messages (~1 h)
npm run test:corpus -- --strict   # every edge-case line renders as WhatsApp would
npm run bench         # 123k-message benchmark → tests/bench-history.jsonl
npm run coverage      # which viewer functions no test runs → tests/out/coverage.txt
npm run screenshots   # regenerate docs/images from a synthetic chat
```

Start with [`CLAUDE.md`](CLAUDE.md) (the rules), then the newest entry in
[`docs/HANDOVER.md`](docs/HANDOVER.md). The plan is [`docs/ROADMAP.md`](docs/ROADMAP.md);
every known problem is in [`docs/LEGACY_ISSUES.md`](docs/LEGACY_ISSUES.md).

Tests only ever use synthetic chats. **Never commit a real export.**

---

Not affiliated with WhatsApp or Meta. ~ Lai
