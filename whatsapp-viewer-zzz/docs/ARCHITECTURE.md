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
| Settings | `SETTINGS_KEY`, `loadSettings/applySettings` | localStorage; themes `bright` (default) / `dark` / `light`, 10 accents |
| Groups | `GROUP CHAT HELPERS`, `SENDER_COLORS`, `switchActiveUser` | FNV-1a sender → 16-colour palette |
| Recent chats | `refreshRecentChats`, `buildRecentChatCard` | landing page library |
| Profile modal | `openProfileModal`, `removeSenderAsParticipant` | 1-on-1 vs group modes |
| Focus / Esc | `FOCUS TRAP`, `CENTRAL ESCAPE-KEY DISPATCHER` (`OVERLAY_PRIORITY`) | one trap at a time; topmost overlay closes |
| Gallery | `openGallery`, `renderGallery`, `_galDownloadSelectedAsZip` | lazy HTML per item |
| Bookmarks | `toggleBookmark`, `openBookmarks`, export/import JSON | keyed by msg index + content match on import |
| Analytics | `renderAnalytics` (fused single pass), `buildRewindBodyHTML` | Rewind cache persists until Shuffle |
| Loading | `handleDataTransfer`, `handleFileList`, `handleZip`, `readTextWithEncoding` | BOM/UTF-16 detection |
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
all network requests, loads a fixture through the real folder input, and exposes
`windowState()` (what the user sees + invariant counters) and `dragSlider()`
(pointerdown → input×n → change → pointerup, like a real drag). Page globals
(`state`, `navigateTo`, …) are reachable from `page.evaluate` because the app is
a classic script.
