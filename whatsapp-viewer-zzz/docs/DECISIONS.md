# Decisions (and approaches that failed)

Read this before redesigning anything — most "obvious" improvements here were
already tried. Newest first.

| Date | Decision | Why / what happened |
|---|---|---|
| 2026-10-11 | Built-in ZIP reader (central directory + `DecompressionStream('deflate-raw')`), media extracted **on first view** | JSZip came from a CDN (broke offline) and inflated every photo/video into RAM before the chat appeared. Load is now O(entries + chat text); a 61k-message / 1,500-media zip opens extracting 1 entry |
| 2026-10-11 | Gallery "Download selected" writes a **STORE** zip natively (ZIP64 when needed) | photos/videos are already compressed — deflate costs CPU for ~0 % gain; output Blob references the inputs, no copy |
| 2026-10-11 | Several chats in one drop → **"Which chat?" chooser**, reopenable (🗂) until reload; nothing stored | Lai's choice (D). Sources = chat .txt + media in its folder; zips nest up to 3 levels |
| 2026-10-11 | Fonts: **system stacks only**; Font Family = System / Serif | Lai approved (A). No web fonts (offline rule); SC fonts before generic families so Chinese never gets Japanese glyphs. "Rounded" rejected — exists only on Apple |
| 2026-10-11 | Analytics export = **print → Save as PDF** keepsake (`body.print-analytics` + `@media print`) | Lai approved (B). html2canvas never shipped; SVG-foreignObject→canvas is unreliable (Safari taints it). Print gives vector text, correct CJK/emoji, page breaks, offline everywhere |
| 2026-10-11 | **Activity logs removed**, old log key deleted once at startup | Lai's choice (C-1). A comfort tool shouldn't record which chat was opened and for how long; contradicted "no tracking" |
| 2026-10-11 | Every image src / CSS url() goes through `safeImageSrc` / `cssUrl`; backups and stored settings are validated (`sanitizeSettings`, `sanitizeChatMeta`) | L-11: a crafted backup could run script (avatar `onerror`) and make outside requests (CSS in `bubbleWidth`). `escapeHtml` alone still allowed remote URLs (tracking pixels) |
| 2026-10-11 | Chat chrome wired **once** (`wireChatChromeOnce`); only per-chat state (date-picker range) is set per load | L-06: every dropped chat added another copy of every toolbar listener |
| 2026-10-10 | Real-browser test suites (Playwright) are the verification gate for anything UI/scroll related | Node DOM stubs proved the logic but missed every real-layout bug; the album crash (L-01) hid behind a swallowed error for months |
| 2026-10-10 | Product scope: pure WhatsApp viewer, comfort-first, fully offline, desktop + phone | Lai's direction; game and easter eggs permanently out |
| 2026-10-10 | Edge cases are a test corpus of anonymised real lines, not a list in code | WhatsApp's export wording is undocumented and changes; real lines are the only source of truth |
| 2026-08-08 | Game (`block_world_3d.html`) detached from all builds | Lai's decision |
| 2026-08-08 | Never silently remove a dependency or behaviour; flag it | honest-findings principle |
| 2026-06-02 | Scrubber is **time-anchored** in both directions (`state.scrub`) | two coordinate spaces (global index vs window pixels) made the thumb teleport |
| 2026-06-02 | `overflow-anchor: none` + deterministic `scrollMsgIntoView` | browser scroll anchoring corrupted `scrollTop` across `replaceChildren` |
| 2026-06-02 | `content-visibility: auto` on rows — **reverted** | offscreen rows collapsed to the estimate; blank placeholders during jumps |
| 2026-05-30 | Fenwick / pixel-height scrubber model — **reverted** | O(n) offsetTop scans on scroll frames starved the main thread; slider became non-draggable; pixel-exact tracking is impossible when 95 % of rows aren't in the DOM |
| 2026-05-30 | One serialized `domOpQueue` for every window change | separate navQueue + scrubChain raced and wiped each other's DOM (blank screen) |
| 2026-05-30 | Retracted: urlCache LRU, analytics Web Worker, underscore cleanup | cost > benefit at the time |
| 2026-05-25 | Voice transcription removed | Lai's request |
| 2026-05-23 | Trigram inverted index for search; word index in idle time | 100–1000× faster search; responsive load |
| 2026-05-23 | No delete/forget/clear-all functions — removed from source | "the program has no right to modify or delete my data" |
| 2026-05-23 | Per-chat (not global) custom backgrounds; no wallpaper presets | Lai preferred simplicity |
