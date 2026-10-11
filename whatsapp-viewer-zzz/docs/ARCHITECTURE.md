# Architecture — whatsapp_viewer.html

One file, three blocks: `<style>` (≈ lines 9–4640), markup (≈ 4641–5232),
`<script>` (≈ 5233–14370). Vanilla JS, no framework, no build. Line numbers are
as of 2026-10-10 and drift — search for the banner comments instead.

## Script sections (search for these banners / names)

| Area | Where to look | Notes |
|---|---|---|
| i18n | `const STRINGS = {` (`en`, `zh`), `t()`, `applyTranslations()` | `data-i18n`, `-html`, `-title` (auto-mirrors to aria-label), `-placeholder` |
| State | `const state = {` | single global object; `loadGen` bumps on every chat reset |
| Persistence | `DB_NAME = 'wa-viewer-v1'`, `dbGet/dbPut/dbGetAll` | IndexedDB, per-chat meta only (names, avatars, bookmarks, myName, customBg). No delete APIs by design |
| Settings | `SETTINGS_KEY`, `loadSettings/applySettings`, `sanitizeSettings`, `syncSettingsUI`, `FONT_STACKS` | localStorage; themes `bright` (default) / `dark` / `light`, 10 accents; fonts `system` / `serif` (system stacks only). Every value is validated on load and import |
| Untrusted images | `safeImageSrc`, `cssUrl`, `sanitizeChatMeta` | only `data:image/*;base64` or `blob:` may reach an `<img src>` / CSS `url()` (L-11). Static check fails on any other `src="${…}"` / `url(${…})` |
| Groups | `GROUP CHAT HELPERS`, `SENDER_COLORS`, `switchActiveUser` | FNV-1a sender → 16-colour palette |
| Recent chats | `refreshRecentChats`, `buildRecentChatCard` | landing page library |
| Profile modal | `openProfileModal`, `removeSenderAsParticipant` | 1-on-1 vs group modes |
| Focus / Esc | `FOCUS TRAP`, `CENTRAL ESCAPE-KEY DISPATCHER` (`OVERLAY_PRIORITY`) | one trap at a time; topmost overlay closes |
| Gallery | `openGallery`, `renderGallery`, `_hydrateGallery`, `_galDownloadSelectedAsZip` | lazy HTML per item; zip-backed tiles get `data-lazy` and are filled by an IntersectionObserver; "Download selected" → `buildStoreZip` |
| Bookmarks | `toggleBookmark`, `openBookmarks`, export/import JSON | keyed by msg index + content match on import |
| Analytics | `renderAnalytics` (fused single pass), `buildRewindBodyHTML`, `#an-export-btn` | Rewind cache persists until Shuffle. Export = print keepsake: sets `body.print-analytics`, fills `#an-print-header`, `window.print()`; `@media print` rules live next to `.ov-body` |
| Loading | `handleDataTransfer`, `handleFileList`, `openExportNodes`, `discoverChatSources`, `openChatSource`, `openChatChooser`, `readTextWithEncoding` | everything dropped/picked becomes nodes `{path, ref}`; zips are expanded (≤ 3 levels); each folder with a chat .txt is a source; 1 source opens, several open the "Which chat?" chooser (`#chat-chooser`, top-bar `#switch-chat-btn`, `chatSources` in memory until reload). BOM/UTF-16 detection |
| ZIP (built in) | `readZipDirectory`, `zipEntryBlob`, `buildStoreZip`, `crc32OfBlob`, `ZipError`, `zipStats` | EOCD → (ZIP64) → central directory; names UTF-8 flag / 0x7075 / strict UTF-8 / CP437; STORE = `Blob.slice`, DEFLATE = `DecompressionStream('deflate-raw')`; entry cached on first extraction. `zipStats.extracted` is what the tests assert laziness with |
| Media lookup | `hasMedia`, `getMediaUrl` (sync, may be null for an unextracted zip entry), `getMediaUrlAsync`, `getMediaBlob` | `state.fileMap` values are a File/Blob or a zip entry; every viewer (bubble, album, lightbox, player, bookmarks, gallery, downloads) resolves through these |
| Parser | `RE_IOS/RE_AND/…` built from `_DATE/_TIME`, `SYSTEM_PATTERNS`, `DELETED_PATTERNS`, `parseAndRender` | passes: lines → post-process → group-name leak demotion → reactions → replies |
| Indexes | `buildIndices` (trigram index, date index, gallery list, **all rows built** — L-03), `buildWordIndex` (idle) | trigram posting lists, rarest-first intersection |
| Search panel | `SEARCH RESULTS SIDE PANEL`, `doSearch`, `searchCandidates` | lazy cards via IntersectionObserver |
| Bundles | `computeBundles` → `state.bundles` `{firstIdx,lastIdx,count}` | 3+ consecutive captionless photos, same sender/date |
| **DOM queue** | `UNIFIED DOM-OPERATION QUEUE`: `enqueueDomOp`, `isDomBusy`, `navigateTo` | the single mutator — every window change goes here |
| **Scrubber** | `buildScrubModel`, `scrubIdxForTime`, `syncTimelineSliderToScroll`, `jumpToTimelinePct` | time-anchored, both directions |
| **Render window** | `RENDER WINDOW MANAGER` banner: `renderAllMessages`, `renderWindowAround` (atomic), `ensureRendered`, `loadOlderChunk/NewerChunk`, `trimStart/End`, `scrollMsgIntoView` | constants `INITIAL_RENDER 800`, `MAX_RENDERED 4500`, `JUMP_WINDOW 1000` |
| Message DOM | `buildMessageEl`, `buildAlbumEl`, `buildReactionsCluster`, `buildMediaPlaceholder`, `mountMedia` | media mounted by IntersectionObserver |
| Lightbox / player | `openLightboxFor` (return-to overlay stack), `openMediaPlayer` | |

## The render window in one paragraph

`state.messages` (all N messages) is never mutated by rendering. The DOM holds
only `[renderStartIdx, renderEndIdx)`. Two kinds of change exist: **jumps**
(scrubber, search, date picker, bookmarks, Rewind) go `navigateTo/jumpToTimelinePct →
ensureRendered → renderWindowAround`, which builds the whole new window into a
detached fragment and swaps it in with one `replaceChildren`; **organic scroll**
enqueues `loadOlderChunk/loadNewerChunk`, which prepend/append a chunk and trim
the far side back to `MAX_RENDERED`. Both kinds go through `enqueueDomOp`, so
they can never interleave. After every op, the position strip and slider are
re-synced from the same time model.

## Test harness

`tests/e2e/harness.mjs` opens the file in Playwright Chromium, blocks and records
all network requests, loads a fixture through the real folder input (`loadFixture`),
the ZIP picker (`loadZip`) or a scripted drop (`dropFiles` / `dropFolder` — the
only way a second chat arrives, since the pickers live on the landing page), and exposes
`windowState()` (what the user sees + invariant counters) and `dragSlider()`
(pointerdown → input×n → change → pointerup, like a real drag). Page globals
(`state`, `navigateTo`, …) are reachable from `page.evaluate` because the app is
a classic script.

Suites: `smoke.mjs` (incl. `regressions.mjs`, one scenario per Phase 1 fix —
also runnable alone via `regressions-run.mjs`), `zip.mjs` (archives written by
`tests/zip-writer.mjs`, which shares no code with the viewer; the gallery's own
zip output is verified with Python's `zipfile`), `scrubber.mjs`, `corpus.mjs`,
`bench.mjs` (folder **and** zip load).
