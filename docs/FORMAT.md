# Formats — so this can be read in 30 years

Lai (2026-11-24): "whatever exists in 10, 20 or 30 years, there must be a way
to open this." No program is certain to run that long; plain, documented
files are. This page describes every file this project reads or writes, in
plain words, so that a future person or program can read them — or rebuild
the viewer — without this code.

## 1. What WhatsApp exports (read, never changed)

A folder or a `.zip` with one chat text file and the media files.

- **The chat text** — `_chat.txt` (iPhone), `WhatsApp Chat with NAME.txt` /
  `与NAME的 WhatsApp 聊天.txt` (Android) or similar. UTF-8 (sometimes
  UTF-16 with a byte-order mark). One message per line; a message's further
  lines follow without a date:
  - iPhone: `[05/01/2025, 09:00:00] Name: text`
  - Android: `05/01/2025, 09:00 - Name: text` (day/month order, 12/24 h,
    2- or 4-digit years and the date separator follow the phone's settings)
  - Lines without `Name:` are notices (someone joined, the encryption notice).
  - Attachments: `<attached: 00000012-PHOTO-2025-01-05-09-00-00.jpg>` (iPhone,
    after a U+200E mark) or `IMG-20250105-WA0001.jpg (file attached)` /
    `(文件附件)` (Android). Media WhatsApp left out read `image omitted`,
    `<Media omitted>`, `<省略多媒体文件>` …
  - Every wording this viewer knows, in 104 languages: `docs/EDGE_CASES.md`
    and `tools/lexicon/wa-lexicon.json`.
- **The media** — the photos, videos, voice notes (`.opus`), stickers
  (`.webp`), documents and contact cards (`.vcf`) the text names.

## 2. What this viewer keeps (in the browser on this device)

- **Settings** — `localStorage["wa-viewer-settings-v1"]`: a JSON object (font
  size, theme, skin, accent, …; `sanitizeSettings` lists every field).
- **One record per chat** — IndexedDB `wa-viewer-v1`, store `chats`, keyed by
  `chatId` = the sorted participant names joined by `||`, then `@@`, then
  the first message's date. Fields: `displayNames`, `avatars` (data: image
  URLs), `myName`, `bookmarks` (keyed `f<fingerprint>`, each with the
  message's text and the reader's `note`), `corrections`, `keepsake`,
  `story`, `sample` / `linkedTo` / `notSameAs` (another export of the same
  chat), counts and dates. A message's **fingerprint** is cyrb53 of
  `date \u0001 time \u0001 sender \u0001 text \u0001 attachment` (base 36), with
  `#n` for the n-th repeat — so saved things find their message in any
  export that contains it.
- **Small photo previews** — IndexedDB `wa-viewer-previews-v1`; forgotten
  after 30 days unopened; never in a backup.
- **Backup** (Settings → Your data) — one `.json` file: `{ settings, chats:
  [record, …] }`.

## 3. The archive copy (⚙ → Save an archive copy…)

One `.zip` (stored, not compressed — any unzip tool, even a very old one):

| Path | What it is |
|---|---|
| `chat/` | the export as WhatsApp wrote it: the chat text byte for byte and every media file it holds |
| `chat.html` | the conversation as a page with no script (HTML + CSS only; images, videos and audio point into `chat/`) |
| `chat.txt` | plain text, one message per line: `YYYY-MM-DD HH:MM  Name: text` (notices: `YYYY-MM-DD HH:MM  — text`) with the reader's names and corrections |
| `notes/bookmarks.txt` | bookmarks and notes, oldest first |
| `notes/my-data.json` | this chat's record (§2) |
| `README.txt` | what each file is, in English and Chinese |

## 4. The viewer itself

`whatsapp_viewer.html` is one file: HTML, CSS and JavaScript with no
framework, no build step needed to run it and no network requests. It is
built from `src/` by plain concatenation (`tools/build.mjs`). With
JavaScript turned off it says so and points to the plain files above.
