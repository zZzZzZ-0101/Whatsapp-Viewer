# WhatsApp Viewer-Zzz

Bring a lost WhatsApp conversation back — privately.

`whatsapp_viewer.html` is a single file. Open it in a browser, drop in a WhatsApp
**Export chat** (.zip or folder), and the conversation comes back looking and
feeling like WhatsApp: bubbles, photos and albums, voice notes, stickers,
replies, reactions, deleted/edited markers, group chats with every participant,
search, a timeline you can scrub across years, bookmarks with notes, a media
gallery, analytics and "Rewind" memories. English and 简体中文.

**Nothing leaves your device.** No account, no server, no upload — and the page
makes zero outside requests (no web fonts, no CDN; the ZIP reader is built in).
The test suite blocks and records every network request to prove it.

## Use it

1. In WhatsApp, open a chat → contact/group name → **Export chat** → *Include media*.
2. Save the .zip to your computer.
3. Double-click `whatsapp_viewer.html` and drag the .zip (or the unzipped folder) onto it.
   Several exports at once (or a zip of zips) work too — you'll be asked which chat to open.

Phones: see `docs/ROADMAP.md` Phase 3.

## For whoever works on this next

Setting this up from zero (中文): [`开始这里.md`](开始这里.md).
Start with [`CLAUDE.md`](CLAUDE.md), then [`docs/HANDOVER.md`](docs/HANDOVER.md).
The plan is [`docs/ROADMAP.md`](docs/ROADMAP.md); known problems are in
[`docs/LEGACY_ISSUES.md`](docs/LEGACY_ISSUES.md).

```bash
npm run check        # 1 s static checks (offline rule, i18n, syntax, personal data)
npm run test:smoke   # real Chromium (+ Phase 1 regression scenarios)
npm run test:zip     # built-in ZIP reader/writer, several chats per drop
npm run test:scrub   # timeline / navigation regression scenarios
npm run test:corpus  # edge-case lines vs. how WhatsApp renders them
npm run bench        # 123k-message benchmark → tests/bench-history.jsonl
```

Tests only ever use synthetic chats (`tests/gen-fixture.mjs`). Never commit a real export.

~ Lai
