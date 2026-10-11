# Decisions (and approaches that failed)

Read this before redesigning anything — most "obvious" improvements here were
already tried. Newest first.

| Date | Decision | Why / what happened |
|---|---|---|
| 2026-10-11 | Repository flattened to the root; the 9 files the GitHub web upload had dropped (`.claude/`, `.github/`, `开始这里.md`) restored from the uploaded zip, which was then removed (still in git history) | Lai: "professional and elegant". Web upload silently skips dot-folders — use GitHub Desktop or git |
| 2026-10-11 | Emoji styles = **offline style packs** dropped in once (Noto, Twemoji, Fluent, OpenMoji); no online fetching; proprietary sets (Apple, Samsung, WhatsApp) not bundled | Lai's choice. Keeps rule 1 and a small main file; licences allow only the free sets |
| 2026-10-11 | Next phases: 3 Corrections → 4 Memories → 5 Phones + redesign → 6 Emoji & characters → 7 Release | Lai's order: memories rely on correct kinds/senders/dates, so corrections first |
| 2026-10-11 | Kept `docs/design/zzz_styles.html` although Lai approved deleting it | my question called it an "old mockup"; it is the Phase 5 theme chooser that THEMES.md and the roadmap depend on — retraction reported to Lai |
| 2026-10-11 | Line kinds come from **WhatsApp's own UI strings** (104 languages, iOS + Android) embedded as a 48 KB deflated lexicon, checked *after* a hand-written EN/ZH `LINE_RULES` table | Lai: "as many variations as possible… everyone sees differently". Guessing wording per language never converges; the app's string tables are the closest thing to a spec. Each table rule carries `source` + `verified`; unverified rules are **strict** (need WhatsApp's U+200E marker or extra detail) so a person typing "Voice call" is never turned into a call chip. EDGE_CASES.md §4 |
| 2026-10-11 | Lexicon matched with one **Aho–Corasick** automaton (edges in one `Map` keyed `node·65536+char`, dictionary suffix links) | one pass per line, O(line length + matches), independent of the 2,798 patterns; a loop of regexes would be O(patterns × length) per line × 123k lines. Placeholders (`{}`/`%@`) split a template into literal pieces that must appear in order |
| 2026-10-11 | Search index = **CSR trigram index** in typed arrays (`ids`/`off`/`post`), built in idle slices **after** first paint; scan fallback until ready | the old index (arrays of arrays) was built inside load. Two passes (count, then scatter) with a `lastSeen` stamp per trigram give exact-size arrays, O(total characters); queries take the rarest trigram list and **gallop** through the others, O(k·log(n/k)). Bench: search 1.6 ms once ready (765 ms after paint), 43 ms by scan before that |
| 2026-10-11 | Rows built **lazily** (L-03): `messageEls` is a sparse array; only the window exists | 123k rows held in memory → 800; app load 8.7 s → 1.5 s on the same VM. The render-window invariant is now true and asserted by the scrubber suite after every scenario |
| 2026-10-11 | `loadMs` = the app's own time (User Timing `wa:load-start` → `wa:chat-shown`, local only); harness wall time kept as `wallMs` | Lai (decision 2). Playwright's hand-over of 7,458 files costs ~1.7 s that no user pays twice; history before Phase 2 is wall time |
| 2026-10-11 | L-14 prefetch: velocity EMA → look ahead `LOOKAHEAD_MS` (700 ms) of travel; urgent loads skip the 180 ms settle; still one queue (`_prefetchGen` = generation of the queued op) | flicking no longer waits for a pause. **Retracted** in the same session: growing the chunk size with velocity — bigger chunks made the worst frame gaps longer and did not read further back (S8 measurements) |
| 2026-10-11 | Location cards: drawn pin, no map tiles; the maps link stays, with an "opens outside the viewer" hint | Lai (decision 3). Tiles would be network use; the link is the user's choice to leave |
| 2026-10-11 | Search finds what people *said*, incl. poll, location and contact text; calls, notices, pins and other events are not searchable | Lai (decision 4), matches WhatsApp's own search |
| 2026-10-11 | `isGroupChat()` = group-created/name line **or** ≥ 3 human senders; businesses and notice-only senders are not participants | a bank or a Meta notice made 1-on-1 chats flip into group mode |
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
