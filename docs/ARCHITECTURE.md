# Architecture — whatsapp_viewer.html

One file for people who use it: `<style>`, markup, `<script>`. Vanilla JS, no
framework. Since 2026-10-14 it is **built from `src/`** (`npm run build`,
plain concatenation): `src/styles/` (cascade order), `src/markup/`,
`src/scripts/` (one shared scope, load order) — the file-by-file map is
`src/README.md`. The table below says which function/banner to look for;
`grep -rn` it in `src/scripts/`. `node tools/build.mjs --where N` turns a
built-file line (from a stack trace) into `src/file:line`.

## Script sections (search for these banners / names)

| Area | Where to look | Notes |
|---|---|---|
| i18n | `const STRINGS = {` (`en`, `zh`), `t()`, `applyTranslations()` | `data-i18n`, `-html`, `-title` (auto-mirrors to aria-label), `-placeholder` |
| State | `const state = {` | single global object; `loadGen` bumps on every chat reset |
| Persistence | Cached previews (27-preview-cache.js): `PREVIEW_DB = 'wa-viewer-previews-v1'` (stores `pics` {k: chat+name+size, blob ≤ 320 px, w, h, g, ar, size} and `chats` {chat, used}), `getPreviewUrl`, `previewsOpenChat`, `forgetPreviews`, `previewStats` — never in backups. Chat data: `DB_NAME = 'wa-viewer-v1'`, `dbGet/dbPut/dbGetAll`, `dbUpdate(chatId, change)` (read + write in ONE transaction — use it for any change to a record the code did not just load, L-46) | IndexedDB, per-chat meta only (names, avatars, bookmarks, myName, customBg). No delete APIs by design |
| Settings | `SETTINGS_KEY`, `loadSettings/applySettings`, `sanitizeSettings`, `syncSettingsUI`, `FONT_STACKS` | localStorage; themes `bright` (default) / `dark` / `light` / `clean` (= `theme-light` + `theme-clean`), 10 accents; fonts `system` / `serif` (system stacks only). Every value is validated on load and import |
| Untrusted images | `safeImageSrc`, `cssUrl`, `sanitizeChatMeta` | only `data:image/*;base64` or `blob:` may reach an `<img src>` / CSS `url()` (L-11). Static check fails on any other `src="${…}"` / `url(${…})` |
| Groups | `GROUP CHAT HELPERS`, `SENDER_COLORS`, `switchActiveUser`, `GROUP_ICON_SVG`, `setGroupDefaultAvatar` | FNV-1a sender → 16-colour palette; a group without a photo shows the default two-person icon (`.group-default`) |
| Recent chats | `refreshRecentChats`, `buildRecentChatCard` | landing page library |
| Profile modal | `openProfileModal`, `removeSenderAsParticipant` | 1-on-1 vs group modes |
| Focus / Esc | `FOCUS TRAP`, `CENTRAL ESCAPE-KEY DISPATCHER` (`OVERLAY_PRIORITY`) | one trap at a time; topmost overlay closes |
| Gallery | `openGallery`, `renderGallery`, `_hydrateGallery`, `_galDownloadSelectedAsZip` | lazy HTML per item; zip-backed tiles get `data-lazy` and are filled by an IntersectionObserver; "Download selected" → `buildStoreZip` |
| Bookmarks | `toggleBookmark`, `openBookmarks`, export/import JSON | keyed by msg index + content match on import |
| **Memories** | `MEMORIES (Phase 4)` banner: `memModel` (day index, firsts, milestones, months, people; cached by `dataGen()`), `memBursts` (Kleinberg), `memOnThisDay`, `memDayItems`, `memWords` / `_memBuildWords` (sliced; G²), `memTokens` (`Intl.Segmenter` for Han); UI: `openAnalytics(page)`, `renderMemNav`, `renderMemPage`, `memPageToday/Story/Words/Days/Collections/People/Keepsake`, `memStoryPicks` / `memTogglePin` (the Story's daily moment per month: `mon.quotePool` / `mon.photoPool` from `memModel`, seeded `_mulberry32(cyrb53(chat|date|month))`, `chatMeta.story {day, shown, seen ≤ 2000, pins}`, `settings.storyChanges`), `memHydrate` (lazy photos), `memGoTo` (+ "Back to Memories" pill), `printMemories`, `wireMemories` (one delegated handler) | the overlay is still `#analytics` / `#an-body` (+ `#mem-nav`, `#mem-sub`); `_mem` holds the page, scroll, tabs; `resetMemories()` on every chat reset. Numbers page = `renderAnalytics()` (fused single pass; no mood card, no calendar). Keepsake = bookmarks (`book: false` = left out) + `chatMeta.keepsake {title, note}`. Print: `body.print-analytics`, `.mem-noprint` / `.mem-out` hidden |
| Load timing | `markLoadStart`, `markChatShown` | User Timing `wa:load-start` → `wa:chat-shown`, measure `wa:load` (local only; `bench.mjs` reads it as `loadMs`) |
| Loading | `handleDataTransfer`, `handleFileList`, `openExportNodes`, `discoverChatSources`, `openChatSource`, `openChatChooser`, `readTextWithEncoding` | everything dropped/picked becomes nodes `{path, ref}`; zips are expanded (≤ 3 levels); each folder with a chat .txt is a source; 1 source opens, several open the "Which chat?" chooser (`#chat-chooser`, top-bar `#switch-chat-btn`, `chatSources` in memory until reload). BOM/UTF-16 detection |
| ZIP (built in) | `readZipDirectory`, `zipEntryBlob`, `buildStoreZip`, `crc32OfBlob`, `ZipError`, `zipStats` | EOCD → (ZIP64) → central directory; names UTF-8 flag / 0x7075 / strict UTF-8 / CP437; STORE = `Blob.slice`, DEFLATE = `DecompressionStream('deflate-raw')`; entry cached on first extraction. `zipStats.extracted` is what the tests assert laziness with |
| Media lookup | `hasMedia`, `getMediaUrl` (sync, may be null for an unextracted zip entry), `getMediaUrlAsync`, `getMediaBlob` | `state.fileMap` values are a File/Blob or a zip entry; every viewer (bubble, album, lightbox, player, bookmarks, gallery, downloads) resolves through these |
| Parser | `RE_IOS/RE_AND/…` built from `_DATE/_TIME`, `SYSTEM_PATTERNS`, `DELETED_PATTERNS`, `parseAndRender` | passes: lines (each line → `classifyLine`) → `inferDateOrder` → post-process (`finalizeKind`) → group-name leak demotion → reactions → replies. `parseAndRender` awaits `lexiconReady` |
| **Line kinds** | `LINE KINDS` banner: `EVENT_KINDS`, `isEventKind`, `WA_LEXICON_DATA` (between `/* @lexicon:begin */` and `/* @lexicon:end */`, written by `npm run lexicon:embed`), `AhoCorasick`, `lexiconMatch`, `LINE_RULES`, `classifyLine`, `finalizeKind`, `detectBusiness`, `parsePoll`, `parseLocation`, `emojiOnlyCount`, `inferDateOrder`, `dateParts`, `showMediaNote` | every message gets `kind` + `meta` (EDGE_CASES.md §1). Order: hand table (EN/ZH, strict rules need U+200E or detail) → lexicon (104 languages) → structural (poll, location) → text. Event kinds never count as speech: analytics, word cloud, Rewind, `state.saidCount` and search all filter with `isEventKind` / `isSearchable` |
| Kind components | `KIND COMPONENTS` banner: `buildKindContent`, `buildPollCard`, `buildLocationCard`, `parseVCards`, `buildContactCard`, `noticeIcon`, `kindPreview` | rows carry `data-kind`; notices render as `notice-row notice-<kind>` pills; emoji-only text gets `jumbo-emoji jumbo-N`; header `#biz-badge` for business chats |
| Indexes | `buildIndices` (date index, gallery list, timeline labels, scrub model; `messageEls` = sparse array), `buildSearchIndex` / `scheduleSearchIndex` (idle, after first paint), `buildWordIndex` (idle) | CSR trigram index `{ids, off, post}`, rarest-first galloping intersection (`gallopIntersect`); `searchCandidates` returns null until ready → scan |
| Search panel | `SEARCH RESULTS SIDE PANEL`, `doSearch`, `searchCandidates`, `isSearchable` | lazy cards via IntersectionObserver |
| Bundles | `computeBundles` → `state.bundles` `{firstIdx,lastIdx,count}` | 3+ consecutive captionless photos, same sender/date |
| **DOM queue** | `UNIFIED DOM-OPERATION QUEUE`: `enqueueDomOp`, `isDomBusy`, `navigateTo` | the single mutator — every window change goes here |
| **Scrubber** | `buildScrubModel`, `scrubIdxForTime`, `syncTimelineSliderToScroll`, in `wireToolbar`: `jumpToTimelinePct`, `requestScrubRender`, `beginScrub` / `finishScrub`; `PREVIEW_WINDOW`, `_thumbHold` | time-anchored, both directions. One drag = one session: renders run one at a time, always of the newest thumb position, into a small 80-row preview window (a 1,000-row jump took 165–300 ms to paint); the session ends when the release's render has landed; the thumb then stays where it was let go until the user scrolls to other messages. Targets go to the top of the chat (the reference the thumb and date strip read). Lazy loads are `background` ops: they never cancel a jump (`enqueueDomOp` opts) |
| **Render window** | `RENDER WINDOW MANAGER` banner: `renderAllMessages`, `renderWindowAround` (atomic), `ensureRendered`, `loadOlderChunk/NewerChunk`, `trimStart/End`, `scrollMsgIntoView`, `forEachRenderedRow` (O(window) loops), `sampleScrollVelocity` / `prefetchPlan` (L-14) | constants `INITIAL_RENDER 800`, `MAX_RENDERED 4500`, `JUMP_WINDOW 1000`, `LOOKAHEAD_MS 700`, `MAX_LOOKAHEAD_PX 9000`. Rows exist only inside the window (invariant asserted by `scrubber.mjs`) |
| Message DOM | `buildMessageEl`, `buildAlbumEl`, `buildReactionsCluster`, `buildMediaPlaceholder`, `mountMedia` | media mounted by IntersectionObserver |
| Lightbox / player | `openLightboxFor` (return-to overlay stack), `openMediaPlayer` | |
| **Combine exports** | `COMBINE EXPORTS` banner: `timeOfDayMs`, `wallMs`, `combineParsed`, `readSourceText`, `openCombinedSources`, `currentSources`, `addExportToCurrent`, `showWhoNote` / `setWhoAmI` | `parseAndRender` = `parseChatText` (one export → messages) + `renderParsedChat` (show them; `opts.chatId`). Combined: each export parsed and fingerprinted alone, merged, dates normalised to year-first, `state.combineReport`. Entry: chooser "combine" button, profile "Add another export of this chat" |
| **Corrections** | `CORRECTIONS` banner: `cyrb53`, `assignFingerprints`, `fpOf`, `corrStore`, `corrChat`, `resolveAlias`, `applyCorrections`, `deriveChatModel`, `commitCorrections`, `sanitizeCorrections`; `CORRECTIONS UI`: `openMsgMenu`, `openCorrSheet` / `saveCorrSheet`, `openCorrModal` / `renderCorrModal`, `changeCorrections` (undo snapshot + toast), `setRewindHidden`, `_anonScrubber` (names → Person A/B…, shared), `anonymisedLine`; `COPY FOR AI` (26-copy-for-ai.js): `aiLine`, `aiExcerpt` (≤ 2,000 msgs / 200,000 chars), `aiAround`, `aiDay`, `openAiCopy` / `closeAiCopy` (`#ai-modal`, from the message menu, Memories → On this day, `#sp-ai`); `PHOTO COPIES` (25-photo-copies.js): `findPhotoCopies`, `scanPhotoCopiesOnce`, `showCopyNote`, `hidePhotoCopies`, `setCopyHidden`, `renderCopiesSection` | data `chatMeta.corrections = { msgs: {fp: {kind, sender, quote, album, rewind, copy}}, rules: {wording: {kind}}, aliases: {name: {to}}, chat: {group, business, dateOrder}, words, periods, days }` (`days` = dates not shown as a memory). Applied at load right after `removedSenders`; analytics, word cloud, reply network and Rewind honour hidden periods/words/memories; `isGroupChat()` and `state.business` honour the chat overrides. `copy: 'hidden'` sets `m.hiddenCopy`: a ghost row, skipped by albums (`bundle.members`), gallery, media count, lightbox list and Memories; `chatMeta.copyScan = {at, n}` = asked once |
| **Appearance: theme · skin · accent** | `PANDA & PIG` banner: `ACCENT_PALETTES` (14 accents; the four colour families carry doodle colours and `tint`), `SKIN_FACES`, `OLD_COMBINED_THEMES`, `accentColours`, `mascotLook`, `DOODLE_MOTIFS` / `DOODLE_SETS`, `doodleTile`, `mascotSVG(look, size, zzz)`, `applySkin`; `migrateSettings` (v5, v6), `applyAccentSurfaces`, `syncAppearanceUI` | `<body>`: `theme-bright/light/clean/dark` (surfaces), `has-skin` (pattern), `tint-<family>` only with Light/Dark (CSS `body.theme-light.tint-bamboo` … = the old themes' exact tokens), `accent-surface` (other accents' header/bubble tint, one generated rule `#accent-surface`); tiles in `--doodle-tile*` on `<html>`; settings `theme`, `skin`, `accent`, `doodle*`, `settingsVersion` 6 |
| **Icons** | `#icon-sprite` (first thing in `<body>`: one `<symbol id="i-…">` per icon), `icon(name)`, `iconEl(name)`, `svg.ic` CSS | our own line icons, 24-unit grid, 1.8 stroke, `currentColor`; static markup uses `<svg class="ic"><use href="#i-…"/></svg>`. Plain-text previews (position strip, search cards) still use emoji — text can't hold SVG |
| **Readable colours** | `applyReadableColors()` (end of `applySettings`), `_themeToken` (reads `:root` / `body.theme-…` rules from the stylesheet, no forced restyle), `_nudgeColor`, `contrastRatio` | sets `--hero-bg` / `--hero-text-dim` on `<body>` and `--accent-fill` / `--accent-ink` on `<html>` only when a theme/accent colour falls short of 4.5:1 (L-32). Use `--accent-ink` for accent-coloured text, `--accent-fill` behind white text |
| **Phone header** | `@media (max-width: 600px)` after `.refresh-dropdown`; `body.chat-open`; `#refresh-dropdown [data-proxy]` items | three buttons + ⋮ (items click the hidden real buttons and hide when their button is unavailable), counts hidden, timeline full width (L-24) |
| **Installed app** | `installedApp()` (https/localhost only), `app/sw.js`, `app/manifest.webmanifest`, `tools/build-app.mjs` → `site/`, `.github/workflows/pages.yml` | the app is the same file served as `index.html`; the worker caches only the shell; Android share target → local cache → `?shared=N` → opened and deleted; desktop `launchQueue`. On file:// nothing of this runs |
| Text utilities | `graphemeCut`, `truncateText`, `graphemeFloor`, `graphemeCeil` (next to `renderRichText`) | every display shortening of user text goes through these (L-23); `Intl.Segmenter` graphemes, O(cut length) |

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

Suites: `characters.mjs` (C1 grapheme-safe cutting, C2 no broken character on any surface that shortens text), `parser.mjs` (A: one scenario per kind/format edge case, incl. dates, emoji, vCard, false positives; B: exclusions from stats/search/groups, components, banner), `smoke.mjs` (incl. `regressions.mjs`, one scenario per Phase 1 fix —
also runnable alone via `regressions-run.mjs`), `zip.mjs` (archives written by
`tests/zip-writer.mjs`, which shares no code with the viewer; the gallery's own
zip output is verified with Python's `zipfile`), `scrubber.mjs` (S1–S8 incl. 200 random ops and a fast flick; render-window invariant after every scenario), `corpus.mjs` (`--strict` is a gate),
`bench.mjs` (folder **and** zip load). With `WA_COVERAGE=<dir>` the harness records V8 function coverage per page; `tests/coverage-report.mjs` (`npm run coverage`) merges it into `tests/out/coverage.txt`.
