# Legacy issue ledger

Every problem raised across the project's history (claude.ai chats, May–Oct 2026),
re-checked on 2026-10-10 in a **real Chromium** with the suites in `tests/`.
Earlier sessions could not run a browser; several "fixed" items were only ever
verified by reading code or by Node DOM stubs.

Status: **FIXED** (verified by a test) · **OPEN** · **NEEDS-LAI** (needs a
decision or a check on the real chat) · **RETRACTED** (deliberately not doing).

Source chats (claude.ai project "Whatsapp Viewer"):
[original build](https://claude.ai/chat/8dc795c0-6881-4d95-98e2-389cc0f1e674) ·
[i18n + windowing](https://claude.ai/chat/8288eb1b-8bdc-4606-8092-8cd504c3a3a4) ·
[search panel](https://claude.ai/chat/22cf1984-3ad2-4f04-afe5-710396615d19) ·
[groups + trigram](https://claude.ai/chat/bfdeec1f-1c63-4fc2-a3b0-84558ca0b42c) ·
[parser research + redesign](https://claude.ai/chat/fb1d6db5-aa4d-490b-9852-9a144511882f) ·
[search panel / navQueue](https://claude.ai/chat/3c3f6a15-99bc-4cf0-8881-c347f384996d) ·
[scrubber race + 16-item review](https://claude.ai/chat/429b4271-2274-474b-ab1d-f5a0fe646ab2) ·
[Fenwick attempt](https://claude.ai/chat/31863eb2-df8c-492b-be09-081505b6ba21) ·
[time-anchored scrubber](https://claude.ai/chat/f0ba5f12-65cb-4b53-a4d2-8f38d5be7c6b) ·
[game + Bobby build](https://claude.ai/chat/107f98ae-b532-4b2e-b004-8e411c56bd08)

---

## L-01 Photo albums invisible; jumps silently abort — **FIXED 2026-10-10**

**Symptom (as Lai described it, May–June):** "after a few rounds of scrolling back
and forth I can't jump back"; "if I go back then go in front the whole thing
collapses and nothing loads". Also: every run of 3+ consecutive photos never
appeared in the chat at all (nobody noticed — albums just weren't there).

**Root cause:** `buildAlbumEl` iterated `bundle.members`, which does not exist
(bundles are `{firstIdx, lastIdx, count}`). It threw for *every* album. At load
the error was swallowed by `buildIndices`' try/catch (albums replaced with hidden
placeholders). Later, whenever a jump rebuilt a window containing an album whose
cached row had been trimmed, `renderWindowAround` threw, `enqueueDomOp` caught
it, and the jump was abandoned without a word — the chat stayed where it was.
It worked "at first" because the first visit reused pre-built rows.

**Evidence:** `tests/e2e/scrubber.mjs` S4 fails on the baseline commit and passes
after the fix; `tests/e2e/smoke.mjs` "no message fails to render" likewise.
Likely introduced with the reactions feature (May 25).

**Fix:** iterate `firstIdx..lastIdx`. One line. Regression tests in place.

## L-02 Timeline scrubber collapse — **NEEDS-LAI (likely resolved)**

Reported 4 times, ~8 fix attempts (dual queues → unified `domOpQueue`; atomic
`replaceChildren`; time-anchored model; `overflow-anchor: none`; deterministic
`scrollMsgIntoView`; Fenwick model tried and reverted; `content-visibility` tried
and reverted). On 2026-10-10 all six real-browser scenarios in
`tests/e2e/scrubber.mjs` pass on a 60k-message chat (Rewind→drag, search→scrub,
10 rapid drags, date jump, interrupted drags, soft refresh). The residual
"can't jump" behaviour is explained by L-01.
**Lai:** please run the exact old repro on the real 123k chat once (Analytics →
Rewind → click a memory → drag both ways; search far back → scrub to newest).

## L-03 Every message row is built up front — **FIXED 2026-10-11**

`buildIndices` called `buildMessageEl` for all N messages (127,453 rows in
memory for 800 on screen). Now `state.messageEls` starts empty and rows are
built only when they enter the window; full-N loops over rows (me/them toggle,
avatar refresh, sender labels) became `forEachRenderedRow`, O(window). The
search index moved out of load into idle time (DECISIONS). **Evidence:** bench
on the same VM, "phase-2-before" → "phase-2": rowsInMemory 127,453 → 800, app
load 8.7 s → 1.5 s (wall 10.9 s → 3.1 s), zip 5.7 s → 1.4 s. The render-window
invariant (`messageEls[i]` non-null ⟺ inside the window, attached, no stale
refs) is asserted at start and after every scrubber scenario incl. 200 random
operations (scrubber 38/38).

## L-04 Three outside dependencies, one of them broken — **FIXED 2026-10-11**

1. Google Fonts `<link>` → removed. System stacks only (`FONT_STACKS`: System /
   Serif, SC fonts before generic families). Stored Outfit/Inter/Roboto migrate.
2. JSZip from cdnjs → replaced by a built-in reader (`readZipDirectory`,
   `zipEntryBlob`): central directory, ZIP64, UTF-8/unflagged-UTF-8/CP437 names,
   STORE + DEFLATE via `DecompressionStream('deflate-raw')`, nested zips (≤ 3
   levels), several chats per drop ("Which chat?" chooser). **Media is extracted
   on first view**: a 61k-message / 1,500-media zip opens having extracted 1
   entry (was: every file inflated into RAM before the chat appeared).
   Gallery "Download selected" writes a STORE zip natively (`buildStoreZip`).
3. `html2canvas.min.js` → removed; "Export analytics" is now a print → Save as
   PDF keepsake (`body.print-analytics`, `@media print`).
Info modal (EN + ZH) now says **zero** outside requests. `KNOWN_EXTERNAL` and
`ALLOWED_ATTEMPTS` are empty: any request fails `npm run check` and every
browser suite.
**Evidence:** `tests/e2e/zip.mjs` Z1–Z12 (archives from `tests/zip-writer.mjs`,
gallery output checked by Python `zipfile`); smoke R-L04a/R-L04b; static checks
(external: 0, banned-feature rules).

## L-05 Event lines rendered as if someone said them — **FIXED 2026-10-11**

Every message now has `kind` + `meta` (EDGE_CASES.md §1, §4): call chips on the
caller's side, notice pills (business / security / encryption / disappearing /
pinned) with a business badge in the header, poll / location / contact cards,
view-once and pending placeholders, `null` → omitted. Event kinds are excluded
from every statistic, search, word cloud and Rewind, and never flip a chat into
group mode. Wording: WhatsApp's own strings in 104 languages + an EN/ZH table
whose unverified rules need WhatsApp's U+200E marker. **Evidence:** corpus
`--strict` 92/92 (was 8/23), parser suite 31/31 (A1: all 2,798 templates;
A3: 41 ordinary sentences stay text; B1: analytics identical with and without
event lines; B2: group detection matrix). Corpus lines are still research
lines, not real exports — see "Not verified" in HANDOVER.

## L-06 Second chat via drag-and-drop duplicates event handlers — **FIXED 2026-10-11**

Reproduced once drops could be scripted: after two more chats, `#search-input`
had 12 listeners instead of 4 and one keystroke ran 3 searches. Also stacked:
the document click listener, soft-refresh, date picker, slider. Fix:
`wireChatChromeOnce()` (guarded) + `setDatePickerBounds()` per chat.
**Evidence:** smoke R-L06 (CDP `getEventListeners` counts equal after 3 chats;
1 search per keystroke).

## L-07 Response-time card prints "125m 3s" — **FIXED 2026-10-11**

Now `humaniseDuration` ("2h 5m"). The old formatter was only used by the
activity logs, which are gone (L-10). **Evidence:** smoke R-L07 (replies exactly
2 h 5 min 3 s apart → "2h 5m"; failed on the old file with "125m 3s").

## L-08 Paint cost — **CLOSED 2026-11-27 (measured: no difference)**

15 `transition: all`, 41 `backdrop-filter` declarations (stacked blurred bars),
`refreshMessageTopCache` re-reads up to ~4,500 `offsetTop`s per invalidation.
Flagged June 2, never done.
**2026-11-23 scan:** `transition: all` is down to **0** (`npm run check` counts
them as `transition:all`); the 41 `backdrop-filter`s and the `offsetTop`
re-reads remain. No measured slowdown has been reported; leave it until one is.
**2026-11-27, measured** (390 px phone, CPU slowed 4×, real wheel through a
3,000-message chat, 3 runs × light/dark): frames over 50 ms — 21 on average
with the blurs, 22 without; same medians. The blurs stay. The slow frames on a
slowed phone are the browser drawing new rows (software raster in this
emulation exaggerates it); our script is < 2 ms a frame. A real phone's GPU
could still differ — re-measure there if a reader reports a stutter.

## L-09 Strings that bypass i18n — **FIXED 2026-10-11**

All alerts/confirms/loading/error messages, element titles, `aria-label`s
(new `data-i18n-aria`), gallery/lightbox/bookmark labels and the "nothing
parsed" diagnostic panel go through `t()` with EN + ZH. Dead `wp.default`
removed. `npm run check` now **fails** on an English literal in
`alert/confirm/showLoading/showError/showLoadingProgress`, `.title =`,
`.textContent =`, or a markup `title=`/`aria-label=` without a translation key.
**Evidence:** static check; smoke R-L09 (Chinese UI: load error, gallery count,
import alert). Not covered by the static rule: English inside other template
literals (e.g. analytics card internals) — spot-check when touching them.

## L-10 Activity logs — **FIXED 2026-10-11 (removed, Lai's choice)**

Logging was on for everyone (chat name, duration, search/gallery counts kept 14
days in localStorage; viewable only via Settings). Removed entirely: UI, code,
strings, `logRetention` setting; the old `wa-viewer-activity-logs` key is
deleted on startup (the app's own usage record, not the user's memories).
**Evidence:** smoke R-L10; static check bans `logActivity(` / `initSession(`.

## L-11 Imported backups can inject HTML — **FIXED 2026-10-11 (security)**

Worse than recorded: a crafted backup **ran script** (avatar `x" onerror=…`
reached `<img src>` in the header and profile modal) and **made outside
requests** (`bubbleWidth` / `fontFamily` / `globalBg` went into CSS; even
`escapeHtml`'d `src` allowed a remote URL = tracking pixel). Fix:
`safeImageSrc` / `cssUrl` (only `data:image/*;base64` or `blob:`) at all 20
image/CSS sinks; `sanitizeSettings` (whitelist + ranges) on load and import;
`sanitizeChatMeta` on import and on every chat load; import reports skipped
items. **Evidence:** smoke R-L11 — two crafted imports; with the sanitizers
disabled the same test records `__pwned = "avatar"` and a request to the
attacker host; static check fails on any unchecked `src="${…}"` / `url(${…})`.

## L-12 Dead code from removed features — **FIXED 2026-10-11**

Import touched `.wp-tile` (now theme tiles), so after an import the Settings
dialog kept showing the old theme. Removed `.wp-tile` CSS, unused
`body.wp-pattern`, `wp.default`; import now calls `syncSettingsUI()`.
**Evidence:** smoke R-L12 (theme + accent tiles reflect the import).

## L-13 Phones — **DONE (Phase 5, 2026-10-14; status corrected 2026-11-27)**

There was no tested way to open the viewer on a phone. Phase 5 shipped the
installable offline app (`app/`, `test:app`) and the phone layout (`test:phone`,
`test:walk`). Still open: a real iPhone has not been tried, and the app needs
GitHub Pages turned on (see `.github/workflows/pages.yml`).

## L-14 Fast-flick lazy loading lags — **FIXED 2026-10-11**

The scroll handler now keeps a velocity estimate (EMA) and loads the next chunk
when the edge is within `LOOKAHEAD_MS` (700 ms) of travel (capped at 9,000 px);
an urgent load skips the 180 ms settle. Still one queue: `_prefetchGen` is the
generation of the queued op, so a superseded op can never leave the flag stuck.
**Evidence:** scrubber S8 (wheel −3000 px every 16 ms for 4 s): blank frames 0,
frames stuck at the top edge 0/181, read back 3,030 messages; the pre-L-14 file
on the same flick had 2 starved frames and read back less (2,400 vs 3,600 px
travelled). Chunk-size scaling was tried and **retracted** (DECISIONS).

## L-15 Name/avatar memo never cleared on chat load — **FIXED 2026-10-11**

Found while testing L-11. `invalidateNameAvatarCache()` ran only after a profile
save although its comment said "chat load": after opening another chat (now
routine with the chooser) or importing a backup, the previous chat's display
names and photos could show. Now cleared in `resetState` and after `chatMeta`
loads. **Evidence:** smoke R-L11 "imported name shown … not a stale cached name".

## L-16 Drops without file-system entries opened nothing — **FIXED 2026-10-11**

`handleDataTransfer` used `webkitGetAsEntry()` and, when it returned `null`
(some browsers, scripted drops), silently dropped every file. Now falls back to
`dataTransfer.files`. **Evidence:** every scripted drop in smoke/zip suites.

## L-17 Group chats (4–5 people) are messy and confusing — **DONE 2026-11-27 (Lai: "proceed with all candidates")**

Lai: "opening a group chat … is messy and right now the UI is extremely bad and
confusing." Not in the roadmap before; added to Phase 5 (item 6; the roadmap was renumbered on 2026-10-11). Review of
six concrete problems + a proposal: HANDOVER 2026-10-11; screenshots in
`docs/design/group-chat-review/` (screenshots of the old interface, removed 2026-11-25; in git history). Waiting for Lai's approval of a plan.
**2026-11-27, re-checked on today's build** (a five-person group at 1280 and
390 px): five of the six October problems had been fixed on the way —
"Which one are you?" is asked in groups (with "just reading"); one colour per
person (no repeats, names ≥ 5 : 1 on their bubbles); the header shows the group
and "Alex, Jordan, Sam, Mei, You"; no avatar on your own bubbles; the media
count says "86 media (38 in this export)"; the phone header fits; removing a
participant has an icon, asks first and can be undone. The sixth — three words
for one choice ("Swap which side is 'me'", "View chat as…", "Set as me") — is
now one: **Which one is me / This is me** (哪一个是我 / 这是我), in ⚙, the
picker and Group info. `test:review` V13 keeps all of it.

## L-18 Hygiene noticed in Phase 1 — **FIXED 2026-10-11**

`.modal-backdrop` was defined three times; the first block was fully overridden
by the second (removed — same rendering), the third adds the open animation
(kept). Of the "22 unused" keys, 6 (`call.*`) are used through template keys;
the other 14 EN/ZH pairs were removed. Also removed: 3 functions nothing
called (`isNavBusy`, `isScrubLocked` — "legacy shims" with no callers left —
and `toggleSearchPanel`) and 3 CSS rules for classes nothing uses. Method:
static reference count over the script (comments excluded) and markup, then
each candidate read by hand. `npm run coverage` (new) lists functions no
test executes — a to-do list of untested paths, not a delete list.

## L-19 Analytics "Total messages" counted system lines — **FIXED 2026-10-11**

Found by parser B1: the analytics total used `state.messages.length`, which
includes "X added Y", security notices etc. (and the header used it too). Now
`state.saidCount` (non-system, non-event messages) everywhere.

## L-20 Position strip showed ": text" for lines without a sender — **FIXED 2026-10-11**

Found on screenshots while checking notices. `kindPreview` omits the sender
and colon when there is none.

## L-21 Chinese test fixture covered only one omitted-media wording — **FIXED 2026-10-11**

`tests/gen-fixture.mjs` wrote `<媒体已省略>`, which is not in WhatsApp's zh
string tables (WhatsApp's own string is `<省略多媒体文件>`), and two of the
deleted-message wordings. It now mixes both omitted forms and four deleted
forms, so the ZH smoke run exercises the wording real exports use.

## L-22 Search right after opening scans until the index is ready — **NOTED (by design)**

The trigram index builds in idle time after first paint (~0.8 s at 123k on
the cloud VM). A search typed before that scans everything: 43 ms at 123k,
then 1.6 ms. Bench records `searchColdMs`, `indexReadyMs`, `searchMs`.

## L-23 Emoji cut in half become boxes (□) — **FIXED 2026-10-11**

Reported by Lai ("some words … become an empty box, or a box with a cross").
Ten places shortened text with `.slice(0, n)`, which counts UTF-16 units: a
cut inside 🐷 (2 units), 👨‍👩‍👧 (8) or 🇸🇬 (4) left half a character. Affected:
position strip, reply quotes, search result context and snippet window,
bookmark list and stored previews, bookmark export, Rewind cards and context,
reply-network labels. Now `graphemeCut` / `truncateText` / `graphemeFloor` /
`graphemeCeil` cut on user-perceived characters (`Intl.Segmenter`).
**Evidence:** `npm run test:chars` — failed on all four surface groups before
the fix (lone surrogates, dangling ZWJ, single flag letters), passes after;
C1 checks 1,350 cuts. Boxes caused by **missing fonts** (newer emoji on older
systems, rare CJK) are a different cause → Phase 6 (offline emoji/font packs).

## L-24 Seen in the README screenshots — **FIXED 2026-10-14**

Times show seconds ("19:02:00"; WhatsApp shows 19:02). On a 390 px phone the
header has no chat name and is crowded; the ↓ button covers a jumbo emoji.
Screenshots: `docs/images/` (`npm run screenshots`).
**Fix:** `formatTime` drops seconds (Phase 4). Phones: the name had **0 px**
— the counts' inline `display:flex` beat the phone rule and the buttons had
no `flex-shrink: 0` (squashed to 20 px). Now the counts hide (they are in
Memories → Numbers), gallery / Memories / bookmarks stay at 40×40, Settings,
"which side is me" and "switch chat" move into ⋮ (which only offers what is
available), the timeline gets the full width with its dates below. The ↓
button only appears 100 px above the end, so it never sits on the last
message. **Evidence:** `tests/e2e/phone.mjs` 30/30 (was 16/24 — H2 name
0 px, H3 buttons 20×38 and off screen, H4 slider 150 px).

## L-25 Bookmarks are keyed by message index — **FIXED 2026-10-11**

Became urgent with combined chats (review of Phase 3.5): positions shift, so
bookmarks showed on the wrong messages and starring in a combined chat wrote
combined positions into the friend's export. Now stored as "f<fingerprint>"
(translated to positions on load, back on save; index keys from older
versions migrated; bookmarks on messages an export lacks kept aside).
**Evidence:** combine RC1. Original note:

Found while building corrections. `chatMeta.bookmarks[msgIdx]` breaks when a
newer export of the same chat has more or fewer lines before the bookmarked
one. Corrections use fingerprints for exactly this reason; bookmarks could be
re-keyed the same way (with a one-time migration).

## L-26 A chat's saved data is found by participants + first date — **FIXED 2026-11-23 (asks; the reader links)**

`computeChatId(senders, firstDate)`: a newer export whose first line differs
(older messages trimmed, someone joined) does not find its names, photos,
bookmarks or corrections. A fallback match on fingerprints of the overlapping
messages would fix it. Pre-existing; affects every per-chat setting.

**Fix (2026-11-23, Lai: "go with your recommendation" — ask, combined chats
left out):** every single-export save keeps `sample` (64 message
fingerprints spread through it). Opening an export that is not linked looks
for a saved chat whose sample (or, for records from before, whose bookmark
and correction fingerprints) is ≥ 3 and ≥ ¼ in this export, with something the
reader saved, and asks (`#link-note`). "Use it" sets `linkedTo` on this
export's own record (a pointer — nothing deleted), carries bookmarks made
meanwhile, reopens; loading follows the link (`followChatLink`); Recent
chats hides pointer records; "Not the same chat" in My corrections undoes it;
"It's a different chat" → `notSameAs`. O(N + Σ sample) once per open.
**Evidence:** `test:newer` N1–N10 (fails on the build before the fix).

## L-27 Android attachments with spaces or brackets in the name were text — **FIXED 2026-10-11**

Found on Lai's real export (Android, Chinese): `… (Statistics).pdf (文件附件)`
showed as a message with no file — the Android pattern allowed no spaces.
Now recognised through WhatsApp's own "(file attached)" wording in 58
languages; the repeated document name under it is dropped. **Evidence:**
parser A12, B6; the real export now links its PDF.

## L-28 WhatsApp formatting shown as raw symbols — **FIXED 2026-10-11**

`*bold*`, `_italic_`, `~strike~`, ` ```mono``` ` were shown with their markers
(e.g. the encryption notice's `*了解更多*`). **Evidence:** parser A11 (12
cases incl. snake_case, 2*3*4, URLs, HTML-looking text), B6.

## L-29 The mood card scored grief as "negative" — **FIXED 2026-10-12**

The analytics "positivity" card used fixed word lists: "miss", "dead",
"never", "sorry" counted as negative, so "I miss you" lowered a person's
score. **Removed** with Lai's approval (Phase 4 plan). **Evidence:**
memories T18.

## L-30 Default group avatar: an initials collage with white seams — **FIXED 2026-10-12**

Lai: "too ugly… what are those lines in between?". Replaced by a two-person
icon after WhatsApp's own. Also found: `#topbar #avatar` overrode every
avatar background in the header. **Evidence:** memories T16; screenshots in
all four themes.

## L-31 Days calendar weekday letters were English only — **FIXED 2026-10-12**

"M / W / F" in the Chinese UI → `Intl.DateTimeFormat` weekdays (周一…).

## L-32 Text too faint to read in several themes — **FIXED 2026-10-14**

axe-core (WCAG 2.1 AA, 4.5:1) found 300 places: white on the Bright header
(#25D366, 2:1) and on Sakura's (2.8:1), "faint" grey labels in every theme
(3.0–3.6:1), times on "me" bubbles, accent-coloured text on light cards.
**Fix:** `applyReadableColors()` checks each colour that carries text after
a theme/accent change and, only if short, moves it toward black/white by the
least amount that passes (bisection, O(1)) — the header keeps its hue, just
deeper; `--text-faint` per theme and the time colours were set to pass.
**Evidence:** `tests/e2e/a11y.mjs` (10 themes, 3 loud accents, every screen
in a light and a dark theme): 0 critical/serious (was 307).

## L-33 "edited" was invisible on light "me" bubbles — **FIXED 2026-10-14**

`.me .edited-label` used the dark theme's white (1.01:1 on pale green). Now it
takes the time's colour. Found by the same audit.

## L-34 Sender colours crashed before anyone was known — **FIXED 2026-10-14**

`_chatColorIndex` kept its map `null` while the people list was empty, so a
chat with no participants yet (the phone app's Share path hit it) threw
"Cannot read properties of null". **Evidence:** `tests/props.mjs` Q7 (failed
before the fix), `tests/e2e/app.mjs` P4.

## L-35 Search results said "Deleted message" in English only — **FIXED 2026-10-14**

Hard-coded string in the result card; now the same `msg.deleted*` wording
as the chat, in both languages.

## L-36 "The same photo is shown twice" (Lai, 2026-10-14) — **ANSWERED: the export has them twice; handled in L-42**

Could not be reproduced as a viewer bug. `tests/e2e/media-once.mjs` (21
checks) builds iPhone and Android exports of one chat (captions on the same
line and on the next, albums of 3 and 5, video, voice, sticker, PDF), the two
opened together as one chat, and a 6,000-line generated chat; then scrolls to
the top and back, jumps, drags the timeline and opens the gallery: every file
is attached by one message and shown by one row, the gallery lists it once,
the full-screen viewer's list is built once per message.
What remains: the export itself lists the picture twice (sent again /
forwarded / re-shared — two lines, two file names), or a case the synthetic
exports don't cover. **How Lai can tell:** tap each copy — the full-screen
viewer shows the file name at the bottom. Two different names → the export
has it twice; the same name twice → the viewer, please note the date.

## L-37 A fast flick reads ~12 % fewer messages than in Phase 4 — **EXPLAINED 2026-10-14 (not a loader regression)**

`test:scrub` S8 (wheel 3,000 px every 16 ms for 4 s) asks for > 2,000 messages
read back. Same VM, alternating runs: Phase 4 file ~104 frames / 2,270–2,570
messages; this file ~90 frames / 1,920–2,170 — so S8 now passes or fails by
a hair. No blank frames, never stuck at the top edge (the user-facing part of
L-14 holds), and the 500-op stress test passes. Ruled out by measurement:
theme and doodle wallpaper (all themes equal), row height (identical), the
per-row bookmark icon (now a CSS mask anyway: −800 nodes), readable colours,
hot-path JS (unchanged), styling new rows (same cost), compositor layers
(same count), wheel/scroll listeners (identical). A devtools trace shows the
same total main-thread work. Side find, fixed: the ~30 rows animated in at
open kept their finished animation (and a compositor layer) forever. The S8
bar was **not** lowered. Next: a per-frame trace of both files side by side
(input → frame latency), on a quieter machine.
**Explained:** per rendered frame the two files read the same — Phase 4
22.8–22.9 messages/frame, now 23.0–24.9. The machine drew fewer frames in the
4 s; the absolute "> 2,000" bar measured the machine (a fresh clone failed it
at 1,968, a CI runner would too). S8 now asks for ≥ 18 messages per rendered
frame and ≥ 1,000 in all, next to "never blank" and "never stuck at the top".
**Retracted in part (2026-10-15):** per frame was noisy too — the same build
read the same 2,827 messages in 119–161 frames (17.6–24.2 per frame) and
failed once at 17.6 on a fast-drawing run. S8 now passes on ≥ 2,000 messages
OR ≥ 18 per frame (with ≥ 1,000): a real regression lowers both.

## L-38 The timeline glitched on fast drags, after other pages, with the search panel open — **FIXED 2026-10-14**

Lai: "glitches every time I drag at high frequency, or jump from another page,
or the search panel is open". The suites never saw it: their drag helper sent
synthetic events with `change` BEFORE `pointerup` (a real browser does the
opposite) and only checked the end state. Measured with the real mouse
(`tests/e2e/scrub-glitch.mjs`) on the old file: the chat showed the thumb's
place in only 36–45 % of frames while dragging, frames froze 233–383 ms, the
chat was rebuilt only 6–7 times per drag (a 120 ms debounce, then a full
1,000-row jump costing 165–300 ms to paint). Causes found in the code:
(1) the debounce kept the chat still during a continuous drag; (2) each live
render rebuilt 1,000 rows; (3) `pointerup` ended the drag before the release's
render landed, so an older render finishing afterwards moved the thumb;
(4) a lazy load queued after a jump took a newer generation and cancelled
the jump (the release landed nowhere); (5) a jump centred its target while
the thumb reads the top message — the thumb moved after release (by half a
screen, or a whole silent month).
**Fix:** one scrub session per drag: latest-position-wins renders into an
80-row preview window; the session ends when the release's render lands; the
thumb stays where it was let go until the user scrolls to other messages;
lazy loads are `background` queue ops that never cancel a jump; jump targets
go to the top. **Evidence:** `test:glitch` old file 37/47 → 47/47 at 123k
and at 500k (100 % of frames follow the thumb; longest frame 50–83 ms at
123k, ≤ 150 ms at 500k; 117–226 renders per drag); `test:scrub` S9 (a lazy
load can't cancel a jump); stress 10/10 on 500k messages.

## L-39 "Share → app" could upload the chat — **FIXED (removed) 2026-10-14**

Found by the Phase 5 review: Android delivers a share to an installed web app
as a POST to its address; only the service worker keeps it on the device. If
the worker is gone (cleared site data, evicted storage) the chat .zip would
go to the web server. Removed (manifest, worker, page); leftover files from
old shares are deleted. **Evidence:** `test:app` P3.

## L-40 Review findings, Phase 5 — **FIXED 2026-10-14**

The landing icon's class read `icic-xl` (a solid black bubble in every theme);
"Which side is me" from ⋮ on a phone opened the participant list off screen in
groups (anchored to the hidden button), and showed when there was nobody to
swap with; "Our words" compared comma-joined word ids as substrings ("12,34"
contained "2,3"), dropping or relabelling phrases; sender colours joined every
participant name on every row build. **Evidence:** `test:phone` H1 (icon) and
H6 (popover on screen). The "Our words" fix has no scenario: the clash needs
specific internal word ids that a synthetic chat can't target — fixed by
reading the code, noted honestly. Not changed (noted): `installedApp()` runs
on any https host (gating it needs a marker that would make the app file
differ from the single file); the worker's "Offline" text is English.

## L-41 The chat "flinched" while scrolling — **FIXED 2026-10-14**

Lai: "if you scroll, the contents keep flinching … looks unstable". No suite
could see it: every fixture used 1×1 pictures, which never change size.
`tests/e2e/scroll-steady.mjs` uses photos of real shapes (3:4, 9:16, 16:9,
1:1), scrolls with the real wheel and checks every frame that the message in
the middle moved exactly as far as the wheel scrolled. Old file, scrolling
up: 38 lasting jumps, worst 509 px, 36 of them a photo finishing loading.
**Causes:** (1) a photo's 4:3 placeholder was swapped for an image whose size
was unknown until it loaded — the row collapsed, then grew: two jumps;
(2) the chat turns the browser's scroll anchoring off (it fought the window
swaps), so a row above the reader that changed height pushed everything.
**Fix:** photos are decoded before they replace the placeholder (one size
change, straight to the real shape; videos wait for their metadata);
`keepReaderPlace` scrolls by exactly the size change in the same frame when
the row lies wholly above the middle of the chat. **Evidence:**
`test:steady`: 0 jumps up and down at 120 and 400 px per wheel step.
**Open:** at 800 px per step (~50 screens a second, beyond a real flick) 2
jumps in ~180 frames remain.
**2026-10-15, CI red on PR #3** (`test:steady` at 400 px: one 400 px jump,
scrolling down). Two more causes, both reproduced locally:
(3) rows leave the render window and are rebuilt when scrolled back to — a
rebuilt row restarted at the 4:3 placeholder, so every photo already seen
jumped a SECOND time (F5 on the old file: placeholder vs photo differs by
45–434 px); (4) a photo straddling the middle grew downward when it finished
decoding after scrolling into view (434 px). The test also anchored on the
row AT the middle, whose own top rightly moves when keepReaderPlace keeps the
middle still (a false 292 px "jump"); it now anchors on the first message
below the middle. **Fix:** each picture's real size is remembered on first
decode (`_mediaShape`, per chat) and a rebuilt placeholder takes exactly that
box; media starts loading 1,200 px ahead instead of 400. **Evidence:** F5
height differences 0 px (old 45–434); 7/7 runs at 120 and 400 px pass.
On CI, once more at 400 px scrolling down: one "jump" of exactly one wheel
step (400 px) — the wheel turned and the chat didn't move for that step
(the end of the loaded messages, a frame before the next ones were added, on
a slower runner at ~24,000 px/s). Nothing moved under the reader: the test
now counts such **stalls** apart (≤ 2 per direction) and keeps jumps at 0.

## L-42 Photos the export contains twice — **HANDLED 2026-10-14 (find, ask once, hide as a correction)**

Lai's own unzipped export (L-36) holds two files per photo, ~2 s apart,
although the photo was sent once (sending in HD is a likely cause — not
proven). The viewer showed what the export says. Lai chose "find and ask
once", plus a manual way. **Done:** `25-photo-copies.js`. Once per chat, when
idle, photos from the same person ≤ 60 s and ≤ 6 messages apart — the later
one with no caption or reactions of its own — are compared as 16×16 grey
thumbnails (decoded 128 px wide, area-averaged) plus the aspect ratio:
**identical** = byte for byte the same file; **sure** = mean difference < 3
and no cell ≥ 30; **maybe** = mean < 6 and no cell ≥ 60. Matches form groups
(union–find); each group keeps its **sharper copy** — the larger file, the
earlier one on a tie (Lai's choice, 2026-10-14) — and never hides a copy
with a caption or reactions of its own. A note floating over the chat (it moves nothing) asks "Show each
once" (sure pairs only) / "Let me check" / "Not now"; My corrections finds
pairs again (side by side, sure ones ticked, look-alikes not) and shows all
again; every photo's menu has "Hide this copy" (on an album only the tile
under the pointer). A hidden copy is the user's correction `copy: 'hidden'` —
the export is untouched, backups carry it, undo works; it is a ghost row like
an album member, and albums, gallery, search, counts, Numbers, Rewind, the
full-screen list, the keepsake and Memories skip it; neighbours' avatars and
tails step over it. Photos read for comparing are never kept (`zipEntryBlob
(…, { keep: false })`).
**Measured (synthetic):** HD copy mean 0.4 / cell 1; textured 3000 px vs
1200 px copy 0.7 / 2 (sampling 16×16 points instead of averaging: 9.8 —
missed); burst of a moving scene 27.8 / 57; **a still scene where one thing
moved: mean 2.3 but one cell 79** — a mean-only rule would have hidden a real,
different photo; the per-cell cap rejects it.
**Independent review** (3 must-fix, 10 should-fix, all fixed): the
full-screen list was not rebuilt after a correction; the note pushed the chat
down when the scan ended late; "Find" could store one chat's pairs for
another; search, Numbers, Rewind and the keepsake still showed copies; the
kept photo lost its avatar/tail; a copy's caption or reactions could be
hidden; mean-only matching; a correction aborted the scan; a hidden first
message could be jumped to; the menu could hide the wrong album photo or a
sticker; the pairs list extracted every picture at once.
**Evidence:** `test:copies` 10/10 (kept: the HD copy over the small one,
the 3000 px over the 1200 px; identical album files marked identical) (5 copies found, all sure; negatives: burst,
still scene, captioned copy, other sender, 5 min apart; the note moves the
chat < 2 px; gallery/count/lightbox/search drop the copies; kept photo ends
its run; reopen not asked again; show all; tick/untick; menu on a tile and
off a tile; the same from a .zip with nothing kept extracted).
**Found by smoke R-L11:** the background scan wrote back the chat record it
started with, undoing anything saved meanwhile (an imported backup); it now
re-reads the stored record and adds only its mark.
**Open:** JPEG re-encoding was not measured on real HD/normal pairs
(synthetic PNGs only) — if Lai's real pairs come out "maybe", the thresholds
can move with evidence. Hiding an album's first photo by hand moves the
album's first message (a split or bookmark keyed to it then refers to the
hidden copy); a day whose only message is a hidden copy still shows its date
divider.

## L-43 Where the screen and the code disagree — **FIXED 2026-10-15** (found the same day)

Found while listing every feature for the user manual (each with file:line
in the inventory). To fix before the manual is written, so the manual can
be true:
1. The ★ button "shows everything you've saved across all chats" (`info.save`)
   — it lists only the open chat's bookmarks.
2. Recent chats' empty state: a chat appears "after you set a name or profile
   photo" — every chat is saved on first open.
3. The ⓘ panel opens only from the landing page; once a chat is open it can't
   be reached until another chat is loaded.
4. "Auto-locate image in chat when opened" acts when the full-screen view is
   **closed**, and only if it was opened from a bubble.
5. The search panel's toggle and × are always hidden: it closes only by
   clearing the search or via Settings.
6. The header language button is never shown (only Settings changes language).
7. The **B** shortcut (bookmark) isn't in the ⓘ panel, ignores open overlays,
   and can bookmark a system line.
8. Not translated: "+ N more" (links), the Back pill's "Back", "System" in the
   player title; date dividers always show English month names; the
   full-screen title shows the export's raw name, not the name the reader set.
9. Clicking a word in Numbers searches but leaves Memories open over the chat
   (the right-click "Search for" closes it first).
10. "Chat files are never stored" (`info.backup`, `settings.dataHint`) is true
    of the files, but bookmarked messages' text, correction snippets and names
    are stored in IndexedDB and go into backups — the wording must say so.
11. A photo set for a person, "you", the group or a participant can be replaced
    but never removed.
12. The global wallpaper has no size limit and is saved in localStorage (about
    5 MB per site): a large photo can silently fail to be kept.
13. The ⓘ panel's "Keyboard shortcuts" lists Ctrl/Cmd+F, Esc, the gallery and
    lightbox keys only — not B, Enter / Shift+Enter in search, the note keys
    or Memories' Enter/Space (CLAUDE.md rule 6).
By design, not to "fix" (the manual must say it): the search panel closes by
clearing the search or with the Settings switch (its × was removed on
purpose, see the comment by `showSearchPanel`); the language is changed in
Settings (the header button stays hidden).

**Fixed (2026-10-15).** 1, 2, 10: the wording now says what is true
(`info.save`: the ★ lists this chat's bookmarks, with B and long-press;
`library.emptyDetail`: every opened chat is listed, files are picked again;
`info.backup` / `settings.dataHint`: bookmarked messages' text, corrections
and names are kept and go into backups). 3: "How this viewer works" in the ⋮
menu (`#about-item`). 4: the setting is named for what it does ("Jump to the
photo in the chat when I close it"). 7: B ignores Ctrl/⌘/Alt, select boxes
and editable text, does nothing while any overlay in `OVERLAY_PRIORITY` is
open, and only picks rows someone said (no system line, no hidden copy).
8: `pill.back`, `analytics.moreLinks`, `lightbox.system` translated;
`formatDate` writes 2025年1月10日 in Chinese (cached per language) and the
dividers are relabelled on a language change; the full-screen title uses
`getResolvedDisplayName`. 9: a word-cloud click closes Memories first.
11: "Remove photo" under the contact / you / group photo and in each
participant's row, shown only when there is a photo; Save forgets it (the
reader's own annotation, like a bookmark — rule 3 is about the export).
12: the global wallpaper is checked (8 MB), scaled to ≤ 1600 px JPEG like a
chat's own background (shared `scaledJpeg`), and if localStorage can't keep
it the reader is told (`alert.wallpaperNotKept`). 13: `info.keys` lists B,
Enter / Shift+Enter in search, Esc, the note keys, Memories' Enter/Space and
Tab. 5, 6: by design, see above.
Evidence: `npm run test:truth` (T1–T8, 15 checks) — every fix above that
changes behaviour has a check. Reproduced before fixing by reading the code
paths with file:line in the manual inventory; the suite itself was written
after the fixes (honest note: no failing run on the old build was recorded).

## L-44 Five kinds of users, and the torture text — **FIXED 2026-10-15 (first runs)**

Lai: "the tests we do are generally conducted under ideal conditions …
imagine four or five different types of users … what glitches might occur".
`tests/e2e/personas.mjs`: the grieving reader (phone, slow, reloads), the
impatient tapper (no pauses, mashing, a second chat while one loads), the
archivist (500k messages), the first-timer (small phone, wrong files first,
biggest text, accidental long presses), the multilingual switcher (Chinese
Android group, language switched back and forth). Seeded, real mouse / touch
/ keyboard, every action followed by checks (no error, no network, queue
settles within 6 s, a frame within 1 s, never blank, render window intact);
each persona must really do ≥ 60 % of its actions.
**Found (first runs):** every "couldn't open this" message was 1.6:1 contrast
on the light themes (fixed pink meant for dark) — unreadable in the default
theme; an empty chat file and a text file that isn't a chat got no plain
message (the diagnostic page used fixed dark-theme greys and had no way back).
Fixed: readable colours per theme (5.6:1), a plain sentence for an empty
file, a "try again" button. The other four kinds of users broke nothing.
`tests/e2e/torture.mjs` (Phase 6 step 1), first run 8/13, now 13/13: direction
marks inside Hebrew/Arabic words kept (fingerprints ignore them); search
highlight exact where lower-casing changes length (İstanbul) and never half an
emoji; 3 of the longest emoji shown large; avatar letters never half a
character (`initialOf`, 15 places); UTF-16 without a byte-order mark opens.
Also fixed (the grieving reader's run, both reproduced on the old file): the
app now asks the browser once to keep its storage (`askToKeepStorage`, on the
first save) — "best-effort" storage can be cleared silently when a phone runs
low on space, taking bookmarks and notes with it; and the chat's opening
slide-in / fade are skipped when the device asks for reduced motion.
The multilingual switcher never switched language in the first runs (the
header button is hidden, L-43 #6): it now uses Settings.

## L-45 Theme, skin and accent overlapped — **FIXED 2026-10-15**

Lai (with a screenshot of Settings): "the 3 different blocks must have
distinct functions … each block chooses 1, and together 3 decisions handle
3 separate things". Before: one "theme" list mixed surfaces, decoration and
colour (竹林 = light surfaces + panda + green tint); the accent block then
overrode part of it, and the Light theme's header stayed pastel green under a
pink accent. Now: **Theme** = surfaces (bright / light / clean / dark),
**Skin** = decoration (none / panda / pig: pattern behind the chat and the
mascot; it never changes a colour), **Accent** = colour (14: green, ten
colours, and the four colour families, which on Light and Dark also tint the
surfaces exactly as the old themes did). Settings v6 migrates every old
choice (竹林 → Light + Panda + Bamboo …; an accent picked next to an old theme
is kept), stored settings and imported backups alike.
**Evidence:** `test:appearance` 21/21 — the ten old looks reproduced token for
token (every colour, the pattern and its colour, against
`tests/appearance-reference.json` captured from the file before the split);
the skin changes no colour, the theme no skin or accent, the accent no theme
or skin; all 168 mixes ≥ 4.5:1 for header, chat, bubbles and accent text;
each Settings click changes only its own choice; Chinese names. `test:a11y`
over 14 looks (the ten old + four new mixes): 0 critical/serious.

## L-46 A save could undo a backup import — **FIXED 2026-10-15**

Smoke R-L11 failed 1 run in 2 after the L-43 changes (and could on any
build): the photo-copies scan read the stored record (`dbGet`), a backup
import was saved, then the scan wrote back what it had read (`dbPut`) —
the imported names and photos were gone. Traced by logging every write
(import at 162 ms, the scan's stale write at 164 ms). Fix: `dbUpdate(chatId,
change)` reads and writes in ONE readwrite transaction (IndexedDB runs them
one at a time per store). Recent chats' pin / ✕ had the same shape and use
it too. Regression (smoke): a backup saved at the same moment as the scan's
write survives, and two updates started together are both kept; the old
get-then-put pattern fails both, deterministically.

## L-47 "Copy line for a report" left first names in the text — **FIXED 2026-10-15**

Found while building Copy for AI (AI_BRIDGE Step 0): the anonymiser replaced
full sender names ("Mei Ling") but not the first names people actually write
("see you Mei"), nor the names the reader typed in Profile. `_anonScrubber`
(shared by both features) now maps a first name that belongs to only one
person, and the reader's names, to the same Person letter. Over-masking a
word that merely looks like a name is the accepted side. Evidence:
`test:ai` C1 ("Hi Mei" → "Hi Person B").

Copy for AI itself (Step 0) is built: `src/scripts/26-copy-for-ai.js`,
`npm run test:ai` (15 checks), manual §7.

## L-49 The Story wall looked the same on every visit — **DONE 2026-10-15**

Lai: "if there's some surprise when someone opens it for the first time, by
the 100th time it probably won't be so exciting anymore … since this is
something that already happened in the past, it makes sense to keep it
unchanged." Lai approved the plan ("go Story"). The facts stay fixed; the
window changes: per-month pools (lines of the 5 busiest days, all photos),
three lenses (busy days / this date in that month / a first), a seeded
generator (chat + date + month: the same wall all day), unseen first
(≤ 2,000 fingerprints remembered per chat in `chatMeta.story`, sanitised in
backups), 📌 per month, and Settings → "Story shows different moments each
day" (off = the exact old wall). Evidence: `npm run test:story` (15 checks,
real clock days via Playwright's clock).

## L-48 Importing a backup while that chat is open — **FIXED 2026-10-15** (found the same day)

Settings → Import backup writes the imported records to IndexedDB, but the
open chat's `state.chatMeta` (names, bookmarks, corrections in memory) is not
reloaded. The import shows only after re-opening the chat, and if the reader
first makes any save in the open chat (a bookmark, a name) the old in-memory
record is written back over the import. Smoke R-L11 re-opens the chat after
importing, so it does not see this. Fix to design: after an import that
contains the open chat's id, re-run the load path for chatMeta (sanitise →
bookmarksFromStore → apply corrections → soft refresh) — or simply ask
"Re-open this chat now to see the imported names and bookmarks?" and reload.
Needs a regression scenario: import with the chat open, bookmark something,
re-open, the imported names must be there.

**Fixed:** reproduced first (smoke R-L48 on the old build: the header kept
"Alex Tan", and after one bookmark the stored names were `{}`). Now an
import that contains the open chat re-opens it from its own files
(`reopenCurrentChat`: one export or a combined chat, the real load path —
sanitise, bookmarks, corrections, header) and returns to the message being
read (its fingerprint, after the opening's own scroll frame). Evidence:
smoke R-L48 ×3 (imported names shown at once, kept after a bookmark, reader
within a few messages of where they were), combine M13 (a combined chat
re-opens combined).

## L-50 Photos twice: "I don't know what the 150 removed are" — **FIXED 2026-10-15**

Lai, on the real export: the scan found and hid 150 copies after ~5 minutes,
with nothing on screen while it looked, a note that counted only the sure
ones, and no way to see which photos were hidden ("make every operation
transparent and readable"). Now: a quiet progress line while it looks (also
in Collections); the note says how many are sure and how many only look
alike; each hidden copy is remembered with the photo that stayed (`keep`)
and why (`why`: same / sure / maybe / manual — validated in backups), and
"See them" (on the confirmation, in My corrections and in Collections) lists
every hidden copy beside the kept photo, with its reason and its own "Show
again"; "Copy numbers for a report" copies only numbers per compared pair to
tune the rule on real exports. Speed: pictures decoded 4 at a time, each
once — 600 synthetic photos 9.9 s → 6.0 s on a 4-core VM (1.65×); the gain
on real multi-MB phone photos is expected to be larger but is **not
measured** (no real data here). Evidence: `test:copies` 17/17 (P9 ×8).

## L-51 The gallery's ✕ and title were invisible — **FIXED 2026-10-15**

Lai: "the cross is white with the white background". `12-gallery.css`
repainted the gallery header `var(--panel)` while the shared header rule
gives its title and ✕ the header text colour (white on most themes) — the
same bug `.ov-header` had. Contrast measured 1.34:1. The gallery header now
takes its colours from the shared rule — and so do its count, filters, sort and Select (they were styled for a white header; `test:a11y` caught them, and the selected filter on Dark, once the header was coloured). Evidence: `test:a11y` 3/3, `test:truth` T9 — ✕ ≥ 3:1
and title ≥ 4.5:1 on every theme × four accents (fails on the old build).

## L-52 Switching to English left the top of the chat in Chinese — **FIXED 2026-10-15**

Lai: "even when I change to the English version the top left remains
Chinese". The header's second line, the timeline's two end dates and the
"you are here" strip were written once at load; the strip also read the
dividers' text from `dividerCache`. `refreshTranslatedMessageBits` now
redraws all three. The browser's own empty date box ("日/月/年") follows the
computer's language and cannot be changed by a page — the manual says so.
Evidence: `test:truth` T3 (both directions; failed before the fix).

## L-53 Thousands of photos: fast and stable on every later visit — **DONE 2026-10-15**

Lai: "cache for some time to ensure a fast and stable experience later on …
viewing thousands of photos"; chose small previews, auto-forgotten.
`27-preview-cache.js`: grids (gallery, Collections, albums, Memories) show a
≤ 320 px preview made once per photo (3 at a time) and kept per chat with
the photo's real size and the copies fingerprint, in a database of its own;
a reopened chat reads the sizes before drawing (placeholders already the
right shape); the copies search reuses fingerprints. 30 days unopened →
forgotten; Settings shows MB and can forget all. Evidence: `test:cache`
11/11 — 2nd visit: 0 files unpacked for the gallery's tiles, 48/48 shapes
known, the copies search decodes 0 (39 the first time) and finds the same
24; a backup holds no preview; full-screen stays 1600 px.

## L-54 Six icons in the header: one ⚙ instead of three — **DONE 2026-10-16**

Lai: "the three on the right can become one … like a settings gear — keep
the page simple". With a chat open the header shows Gallery, Memories,
Bookmarks and one ⚙ on every screen size (phones already worked this way
with ⋮). The ⚙ menu: Settings, Which side is me, Switch chat (only for a
multi-chat drop), How this viewer works, —, Refresh chat view, Load a
different chat. Each of the first three clicks the real, hidden button, so
no feature changed. aria-haspopup / aria-expanded; Enter focuses the first
item; Esc closes and returns focus to ⚙ (first in OVERLAY_PRIORITY). Before
a chat is open, ⚙ Settings stays in the header. Tests reach these buttons
through `fromMenu()` (harness). Evidence: `test:truth` T10 (6 checks).

## L-55 Outside audit (Gemini, at Lai's request): five bugs — **FIXED 2026-10-17**

Lai had another AI read the code (its notes were not added to the repo; the
findings are below). Every claim was checked against the code; these held up
and were reproduced first in the new `test:audit` (10 of 13 checks failed on
the old build):

- **BUG-01** — album members and hidden photo copies are `display:none` rows
  (offsetTop 0) inside `messageTopCache`, breaking the sorted order its binary
  searches need: "where am I" (date strip, timeline thumb) was wrong at 161 of
  300 scroll positions, off by up to 362 messages. Fix: the cache skips
  `.bundle-ghost`. A1: 0 of 120 positions off by more than one.
- **BUG-02** — tapping a video in Bookmarks did nothing; it opens the player.
- **BUG-03** — imported bookmarks kept only date + note, so the panel showed
  "System ·" with no text; they now keep the whole record (`_bookmarkRecord`).
- **BUG-04** — bookmarks kept aside for one chat (`_bmOrphans`) were written
  into the next chat opened in the same page; re-read on every chat load.
- **BUG-05** — after "sent by someone else", replies still named the old
  sender; `applyCorrections` refreshes every reply's quoted sender.
- **UI-03** — Tab left Bookmarks, Memories and an album; they hold focus now
  (`holdFocusIn` / `releaseFocusFrom`); a photo or video on top keeps its own.
- **UI-05** — 14 `alert()` boxes → the quiet notice (now above the lightbox).
- **ALG-07** — only rows just added are searched for media to watch.
- **ALG-02** — two-character Chinese / Japanese / Korean searches read every
  message (48–80 ms at 123k); CJK pairs are indexed: 6–10 ms, identical results
  (A9: 65 queries), +1.5 MB heap.

Not taken (and why): UI-02 (that ✕ is already hidden), UI-04 (language lives
in Settings, Lai's simpler header), ALG-01 (scroll-mapping rewrite; BUG-01's
fix is enough), ALG-04/05/06 (need real chats/photos to justify), and
`content-visibility` on rows (retracted below — it broke scrolling).

## L-56 Save chat as PDF — **DONE 2026-10-17**

From the same audit, taken in with changes: one ⚙ item; an album is one
card; the date range in local time (east of Greenwich it offered the day
before — reproduced in Asia/Shanghai); no "current view" / "photo previews"
choice (the previews read a cache that doesn't exist); accessible; no alert.
Download = picture pages (any script/emoji, text not selectable, ≤ 2,000
messages); Print… = the browser's Save as PDF with selectable text.
Evidence: `test:audit` A10 (5), `test:a11y` covers it.

## L-57 "Make every operation transparent": what the viewer decided by itself — **DONE 2026-10-17**

My corrections opens with each decision the viewer made without asking and
how many lines it touched: notices (not in Memories/search), replies linked,
reactions placed, albums, hidden copies, names read as notices (until now a
silent diagnostic; "Show the line" opens "Not right?" on it), the search
index. Group / business / date order already showed "Auto (…)". Evidence:
`test:audit` A11 (3).

## L-58 Emoji look the same everywhere: Noto built in — **DONE 2026-10-17**

Lai: "the emoji just uses the Noto one, the others just provide the links";
chose built in for Chrome/Edge/Firefox. Noto Color Emoji COLRv1 embedded
(`styles/14-noto-emoji.css`, emoji-only range, `tech(color-COLRv1)`), file
1.1 → 3.6 MB; Safari keeps Apple's. Links to Twemoji / OpenMoji / Fluent in
the manuals. Evidence: `test:emoji` 11/11 (ZWJ, skin tone, flag; text
untouched; loaded only when an emoji is on screen). Not verified on Safari.

## L-59 The 2026-11-23 scan: Tab after a dialog, untested features, Esc in a note — **FIXED 2026-11-23**

A whole-repository scan (Lai: "scan the entire repository and refine it one
by one"). Code, docs and tests checked against each other:
- **Tab escaped a panel after a dialog closed over it** (Bookmarks, Memories):
  the viewer held one focus trap at a time. Now a stack (06-focus-and-keys).
  **Evidence:** `test:audit` A6b (failed 2/3 before).
- **The coverage report missed everything a suite did before a reload** (14
  suites reload) and every page a suite opened itself: it listed Save as PDF
  as never run. Saved before every reload/close, on every page; all suites.
  Real coverage: 93.9 % of named functions (was shown as 87.4 %).
- **17 features no test had run** (bookmark notes, contact photo, chat
  background, putting a person back, gallery keys, Save file, Search for a
  word, Collections → hidden copies, folder drops, …) → `test:features`.
  It found one bug: **Esc while editing a bookmark's note closed the whole
  Bookmarks panel** (the central Esc dispatcher ran first); the note was
  safe but vanished from view. Inline editors now mark `data-own-esc`.
  **Evidence:** `test:features` F1.
- Stale descriptions fixed: "Share → app" (removed 2026-10-14) in a code
  comment and ARCHITECTURE; ARCHITECTURE, README, ROADMAP Phase 6, L-08,
  the manuals' limits table. 96 lines of CSS for screens that no longer exist.
- Left as they are (error paths hard to trigger, helpers only reached through
  the paths above): the remaining ~27 functions in `npm run coverage`.

## L-60 Five imagined readers used the site: 12 findings — **FIXED 2026-11-23**

Lai: "play a few people with real personalities, use the site, see what is
missing and what the UI could do better". Five walk-throughs in real Chromium
with synthetic chats and real-shaped photos: a widow of 63 on a phone in
Chinese; an impatient engineer on the keyboard with a 120k-message group; a
daughter making her mother a book (dark theme, PDF); a son combining his and
his late father's exports on a tablet; a teenager at night on a dark phone.
Each finding was reproduced in `test:walk` (W1–W9) before it was fixed:
1. **Back left the site** (phones): the chat was lost. Back now closes the top
   layer; with only the chat open the first Back warns, a second leaves.
2. **Search on a phone** squeezed the chat to 110 px; results now cover the
   screen, a tap shows the message, "Back to results".
3. **× on a bookmark deleted it and its note at once** — now Undo.
4. **The device's dark mode was ignored** — followed until a theme is picked.
5. **The chat's name in the header was unreachable by keyboard** — a button now;
   ⚙ → Contact or group info.
6. **"The whole chat" PDF saved only the first 2,000** — now in parts.
7. The info text pointed at a ⇄ button that had moved into ⚙.
8. The "where am I" strip showed file names ("📎 00000002-AUDIO-…").
9. Phone chrome took 275 of 844 px — "Jump to a date…" moved into ⚙ (227 px).
10. 57 Chinese strings had half-width punctuation (now a static check).
11. "Chat column width" on a phone; 12. iPhone led with "Choose folder".
Checked and fine: combining from Contact info, Memories never pops up, zero
requests, no errors. Not verifiable here: real iPhone / Safari (item 12, Back
swipe), the native date picker's language.

## L-61 Every device, precise layout, WhatsApp's own features, 30-year files — **DONE 2026-11-24**

Lai: look after users on every device; make it open in 30 years; research
WhatsApp's new features; precise spacing ("icons must not overlap"); the
empty sides on a computer; "@someone is a function". Measured first, each
fix reproduced in a suite before it was made:
- **Contact / Group info: Save could not be reached** on most screens (the
  dialog was taller than the screen and did not scroll) — now it fits, Save
  stays in view. `test:spacing` P1 (six sizes).
- **Overlaps / touching** (measured to the pixel): "Change photo" drawn over
  an avatar's letter, the background tile touching the button under it
  (0 px), misaligned sliders / selects, 2 px between phone header buttons.
  `test:spacing` audits every screen on a computer and a phone (no overlap,
  nothing closer than 4 px).
- **WhatsApp fidelity:** @mentions (iPhone isolates, Android digits, plain
  names), 2024 formatting (`code`, bullet / numbered lists, quotes), "~ Name",
  usernames, round video notes. `test:fidelity`. Unverified wordings listed
  in EDGE_CASES §4.2b — need Lai's real lines.
- **Layout:** full-width wallpaper with the reader's column; a sidebar on
  wide screens (month by month); a two-column start page; short screens
  compact; "Which one are you?" five + Others. `test:spacing` P7–P11.
- **The long term:** an archive copy (export byte for byte + media, a
  script-free chat.html, plain text, notes, README) and docs/FORMAT.md.
  `test:archive` (read back by Python).
- Wrong files in plain words with the export steps; long messages fold with
  "Read more". `test:walk` W11, `test:fidelity` F7.
- **Parser 26 % faster** (300k: 1,937 → 1,431 ms, identical output);
  a Web Worker parser deferred (DECISIONS 2026-11-24).

## L-62 Rare characters drawn as a silent box — **FIXED 2026-11-25**

ROADMAP Phase 6 step 3 (L-23's "boxes caused by missing fonts"). A rare
Chinese character (CJK Extension A–I) or another uncommon letter that no font
on the device has was drawn as an empty box, which reads as a broken message.
Measured here: of the 12 Extension B–I test characters, 9 have no font in this
Chromium. **Fix:** after a message's text (and a group sender's name) is drawn,
such a character becomes a small dashed chip with its code (`U+20BB7`); the
character stays in the text (copy keeps it); a tap explains it (EN + ZH).
"No font" = draws exactly the device's .notdef box, measured once per font on
a canvas (`glyphMissing`, cached per character); where the browser's own box
already shows something telling (Firefox hex boxes, Apple's Last Resort),
nothing is marked. No CJK font pack: see DECISIONS 2026-11-25.
**Evidence:** `test:torture` K10 (5 checks).

## L-63 "Not small changes — redo the whole UI": option E, step 1 — **DONE 2026-11-25**

Lai rejected the 2026-11-24 layout ("you only filled the empty space with the
wallpaper") and asked for several bold proposals; five were drawn (A WhatsApp
on a computer, B memory book, C one window four pages, D immersive, E = A + B
+ D) and Lai chose **E**, in three steps, and to **keep chat text on the
device**. Step 1, measured at 1440×900: chrome above the chat 190 px → 61 px
(one header); the timeline at the bottom; "where am I" floats. The chat list
with a rail on the left (≥ 1000 px, start page too); a phone's start page
leads with the list; ‹ and Back go back to it. A kept chat opens from the
list with no file chooser (32-saved-texts.js). **Found on the way:** the two
file pickers lived inside the start page, which is replaced when a chat
opens — nothing could ask for an export once a chat was open from the list;
moved out. **Evidence:** `test:library` (16 checks, new), `test:spacing`
P7–P10 rewritten for the new layout, `test:walk` W1 (Back to the list).
Next: step 2 (time river + "this day"), step 3 (immersive + ⌘K).
**Also found by CI (pre-existing):** while a chat was first drawn, the
render window claimed its whole range before the rows were built (one frame
with up to 561 rows "inside" and no element — personas U5 failed on CI).
The window now grows with the rows. `test:scrub` checks the invariant at
every frame of the first draw (failed before: 1 frame, 561; now 0).
**And by test:glitch (caused by step 1):** with the pickers moved out of
the start page they stayed in the page, and the folder picker kept holding
the thousands of files it was given; Chromium then handled the timeline's
mouse moves up to ~240 ms late (G1: thumb 5.8 % behind the pointer). Found by
bisecting (old 47/47 → step-1 markup alone failed → a variant that only
cleared the picker passed). Each picker now lets go of its files once read
(and the same export can be chosen again). Also: a file's size is read once
per chat for the preview cache (`_pvSize`: 2 s of a 20 s drag). 47/47.

## L-64 Option E steps 2–3: the time river, This day, immersive, ⌘K — **DONE 2026-11-25**

Lai: "finish the whole phase". **Step 2:** month bars behind the timeline
(height = how much was said, ★ per bookmark, a click opens the month or the
message); the chat's name opens **This day** (that day's photos, the same day
in earlier years, its bookmarks with notes, the chat's numbers, Contact info),
beside the chat on a computer, over it on a phone. **Step 3:** F = immersive
reading (only the chat, a name chip, a dock); Ctrl/⌘K = one box for dates,
words, chats and commands. **Found on the way (fixed, each with a test):**
- the "where am I" pill, the timeline thumb and This day read **stale row
  offsets** after a photo grew (or the width changed): one row 338 messages
  away (pre-existing for photos and window resizes; made common by This day).
  The caches now refill when the content height or the chat's width changes.
  `test:river` R4 (failed before: read #312 for #210; now exact);
- the 140 px name basis wrapped ⚙ onto a second line on phones (the "which
  side is me" popover then opened off screen) — `test:phone` H3 one line;
- in immersive mode the bottom notes (photos twice, which one are you)
  covered the dock — the column now ends above it;
- a ⤢ header button broke the four-button header rule — removed (F, ⚙, ⌘K);
- with This day open the chat's name took the accent ink (made for light
  surfaces): dark green on the green header, contrast 1.0 — now underlined in
  the header's own colour. `test:river` D1 contrast ≥ 4.5 in all four themes;
- the chat list kept the name it drew when the chat opened: after "Which one
  are you?" (or a rename) the row named the reader, not the other person,
  until a reload (pre-existing since step 1). A save of the open chat now
  redraws the list. `test:library` L11;
- the list counted every line ("360 messages"), the header what people said
  ("357"): the list now counts as the header does. `test:library` L11.
**Evidence:** `test:river` 27 checks (new); `test:walk` W5, `test:truth` T10,
`test:spacing` P7 / P2 updated. README rewritten (screenshots of the new UI from
made-up chats, `npm run screenshots`); old review screenshots removed.

## L-65 The final review (ROADMAP 总审查) — **DONE 2026-11-27**

An independent reviewer read `src/` from the first commit to v2.0.0 against
CLAUDE.md, MARKET.md and EDGE_CASES.md. Each finding that held up was reproduced
in `test:review` first (every check failed before its fix), then fixed:
- **a refused save looked done**: `dbPut` resolved when the request succeeded,
  but a full disk refuses the write when the transaction commits. Bookmarks
  vanished on reload with no word. Now it resolves on `oncomplete`, and every
  bookmark save says when it could not be kept (V1);
- **search results**: the line above a match could be a call ("Missed voice
  call") and said "[Media]" in Chinese (V2);
- **✕ on the open chat** came back with its next save: the record in memory
  still said "shown" (V3);
- **a folder or .zip with no chat**, dropped or picked while a chat was open,
  replaced the chat with an error page whose only button reloaded; every way
  in reset first. Now nothing is reset until a chat is found (V4);
- **restoring a backup** deleted the bookmarks made since (rule 3): they stay (V5);
- a linked export's kept text was forgotten even when the new copy could not
  be stored (V6);
- **the time river** was one Tab stop per month (120 for ten years): now one,
  with ← → Home End (V7);
- **a jump during the first draw** (⌘K, the list) interleaved with it: the
  window broke and the reader landed at the bottom. The first draw is now a
  DOM op like every other (single mutator) (V8);
- small: 31 February in ⌘K, "0 years ago" at 360–364 days, the backup picker
  holding its file, the app manifest's "lost conversation", "Chat" untranslated;
  inflated zip photos and preview URLs of the previous chat are let go.
Not taken: the `'Me'` / `'Unknown'` placeholders are identity keys compared with
sender names, not display text; the O(days) count in This day runs once per
change of day. Open for Lai: the two corpus sets still marked "UNVERIFIED",
the PDF date range (MARKET "behind"), L-17 (group plan), L-02 (old repro).

## L-66 Whole-repository scan (Lai: "search the areas to improve") — **DONE 2026-11-27**

Scanned: tracked files and sizes, dead code and i18n keys, every doc link,
CI and dependencies, coverage, the offline rule's enforcement, browser claims.
- **The browser now enforces rule 1**: a Content-Security-Policy `<meta>`
  (`default-src 'none'`, `connect-src 'none'`; data:/blob: for media and the
  emoji font; only the app's own manifest and worker). Until now "offline"
  rested on the tests and on discipline. `static-checks` fails if the policy
  is missing, late or widened; `test:review` V11 shows a fetch and an image
  refused before they leave; every suite counts a refusal as a page error.
- **Accessible names** (found by axe-core 4.14's new WCAG 2.5.3 rule): a
  button with words was named by its tooltip ("Save bookmarks as JSON" for
  Export), and icon buttons kept English names after switching to 中文 — the
  mirror ran once. `test:review` V12.
- Tooling: `coverage-report` lacked the library / river / review suites (so
  option E looked untested); checkout / setup-node v5 (Node 20 deprecation);
  dev dependencies within their ranges; `release.yml` also checks the ⓘ
  version; two dead i18n keys; `src/README` map completed.
- README: only Chromium runs the tests — Safari and Firefox now said so.
Clean already: no TODO/FIXME, no `console.log`, no function nothing calls, no
broken doc link, nothing generated or personal tracked.
**Open (for Lai):** CI runs ~30 suites one after another (~30 min) — could
be split into parallel jobs; Safari / Firefox / a real iPhone are not tested;
`backdrop-filter` ×47 on phones (L-08); the PDF date range (MARKET); L-17.

## L-67 Performance (Lai: "improve the overall performance") — **DONE 2026-11-27**

Profiled first (CPU profiles and a timeline trace at 123k; the phone with a
slowed CPU), changed only what the profiles showed, measured before → after
on a quiet machine:
- **`yieldToUI()`** instead of `setTimeout(0)` in parsing, the indexes and Our
  words (`scheduler.yield()`, else a MessageChannel). A nested timer waits ≥ 4
  ms each time; it was ~200 ms idle in a load and in Our words. **Our words
  1,356–1,368 → 380–555 ms** (5 runs, ~3× faster); the search index ready
  sooner (888–941 → 668–917 ms). Load within this VM's noise (1.3–1.9 s
  either way) — no claim. The gallery's and PDF's yields stay (they wait for
  a frame on purpose).
- **Our words' tokeniser** skips the link and ’ replaces when there is none
  (identical tokens: 129,294 lines compared).
- **`initialOf`** remembered per name (≈ 4 % of a far jump).
- `heapMB` right after load is now often higher: the indexes are built
  sooner, so the snapshot holds them. Once they are done the heap is the same
  (52.8–53.0 MB old and new, measured).
Measured and **left alone**: opening the page (≈ 210 ms to DOMContentLoaded
with the 2.6 MB emoji font inside — not worth moving); the far jump's layout
of the new window (~45 %, inherent to its size; the render window is not
touched without a scenario); the blurs (L-08); `checkPositionCaches` on scroll
(< 2 ms a frame).

## L-68 The duplicate-photo checker, refined (Lai: "more accurate, flexible and more advanced") — **DONE 2026-11-27**

**Accuracy** (`25-photo-copies.js`): each picture's fingerprint also keeps 4×4
colour cells (Cb/Cr, brightness left out) and its real pixel size (read from
the file's first bytes, no decoding). Comparing also evens out exposure (least
squares, gain 0.5–2). A black-and-white or filtered version is no longer "the
same picture" (grey alone said so — it would have been hidden by "Show each
once"); a copy re-exposed on the way is found as a look-alike (grey alone
missed it). Balanced keeps the rule calibrated on Lai's export for "sure".
**Flexible**: Strict / Balanced / Loose, sent within 1 min / 5 / 30 min / a
day, same person only — remembered (`settings.copyRule`). **Advanced**: a
panel of its own (`35-copies-panel.js`) — filters with counts, a card per photo
with all its copies, "Stays" and "Keep this one instead", time / pixels / file
size / % alike / seconds apart, Select all sure / none, Hide n selected, the
Hidden list, and Compare (side by side, a slider, the differences lit up).
Reachable from the note, My corrections, Memories and Ctrl/⌘K. Old cached
fingerprints (no colour) are read again once. **Evidence:** `test:copies`
30 checks (P5 now through the panel; P11 the panel; P12 accuracy, each case
compared with the old rule), `test:a11y` (the panel, both themes),
`test:features` F10.

## L-69 The researched ideas 1, 2, 3, 5, 6 (Lai: "finish plan 12356") — **DONE 2026-11-28**

- **1 Accents ignored in search** (`searchFold`): NFD → drop U+0300–036F →
  NFC, plus ł ø đ ħ ß æ œ; Korean, dakuten, Hindi untouched; the highlight
  folds the same way. `test:search` S1–S3.
- **3 "Did you mean …?"**: optimal string alignment ≤ 1 (≤ 2 over five
  letters) over the chat's own words, only when a one-word search finds
  nothing. `test:search` S4.
- **2 Reopen a kept chat with its photos** (Chrome / Edge): the export's
  folder / .zip handle is kept (from a drop or "Choose the export", which uses
  the browser's folder picker there); opening from the list reads it again
  when allowed, else "Open with photos" asks once. Only the place is kept,
  read-only, on this device; ✕ forgets it. `test:library` L12 (real OPFS
  handles on localhost). **Not verified:** the browser's permission question
  and a real drop / picker — needs a real Chrome.
- **5** MANUAL §19: chats WhatsApp won't export (Advanced Chat Privacy).
- **6** EDGE_CASES §4.2a watch list (group message history, Advanced Chat
  Privacy notices, voice transcripts); the format-watch skill checks it.
- Not done: 4 (Simplified ⇄ Traditional) — not in Lai's list.

## L-70 "The pin covers things"; "do several bookmarks in one month fight?" — scan for every collision — **FIXED 2026-11-29**

Lai: "the chat's pin covers things and looks abrupt"; "if one month has
several bookmarks, will they fight? scan the whole repository; think about
what happens at every extreme". Reproduced first (screenshots, synthetic
chats), then fixed; `test:extremes` (new, 25 checks) holds every one.

- **The chat list:** 📌 and ✕ were laid over the name and the line under it
  (absolute, `right: 46px`; the list's own padding override removed the room
  the landing card had left). Now their own column after the text; hidden ones
  take no width and **no clicks** — before, a tap near a row's right edge on a
  phone hit the invisible ✕ and removed the chat from the list (pre-existing).
  On touch screens both show, 40 px. "Opened …" moved to the name's line,
  where WhatsApp shows a chat's time. X1.
- **The time river:** every bookmark was its own ★ — eight in one month were
  eight stars on top of one another, and 3,000 bookmarks were 3,000 buttons.
  Now ★ within 14 px join into one "★7" (greedy in time order, then a stack
  that merges a group whose wider button would touch the one before; O(B log B),
  at most width / 14 buttons — 3,000 bookmarks on a 25-year chat: 9). A
  group's ★ opens a short list of its bookmarks (first 8, then "All n in
  Bookmarks…"). Years moved **under the slider** as an axis, their own row: with
  many bookmarks every year label used to give way to a star. X2, X3.
- **The bottom of the screen** (pre-existing, since the timeline moved to the
  bottom in option E): the **↓ newest-message button was hidden under the
  timeline** (fixed at 24 px, z-index below it); "Back to Memories", "Undo" and
  the floating notes lay on one another; "Photos sent twice" and "a newer
  export of …" used the same place and covered each other exactly. Now one
  stack from the bottom: timeline (or the immersive dock) → floating notes
  (`#float-notes`, one above the other; the chat gets that much room at its
  bottom) → "Back to …" → "Undo"; ↓ at the right above the notes. CSS
  variables `--tl-h`, `--float-h`, `--pill-h`. X4, X5, X10.
- **Timeline drag (performance):** profiled with the real mouse on 123k at 4×
  CPU slowdown: the cost is laying out the preview window after each move.
  The window is now lopsided — 8 rows above the message, 40 below (it goes to
  the top of the chat, so rows above are never seen while dragging): 48 rows
  instead of 80, the screen just as full. Long frames during a drag ~226 → ~100,
  their total 15 s → 5–7 s. X8, `test:scrub`, `test:glitch`.

## L-71 Settings and the manual: "lumped together, thin, not categorised" — **DONE 2026-11-29**

Lai: "split them into several pages like many manuals; complete, humorous,
easy to understand, comprehensive". Settings: five pages (Reading · Look ·
Behaviour · Your data · About), each with a one-line lede and a hint under
every control. The ⓘ manual: twelve chapters (Welcome, Opening a chat,
Reading & moving around, Finding things, Bookmarks & notes, Memories, Photos &
files, People & corrections, Look & settings, Your data & privacy, Keyboard
shortcuts, When something goes wrong), ‹ › under every page named after the
chapter they lead to. Both: a tab list beside the pages (a row on top on a
phone), ↑ ↓ Home End, they open where they were left. `36-book-pages.js`. EN +
ZH. While writing it: Memories → "Collections" and the bookmarks were both
"收藏" in Chinese; Collections is now "合集". `test:extremes` X6, every page in
`test:a11y` and `test:spacing`.

## L-72 A new reader lands on the panda — **DONE 2026-11-29**

Lai: "by default a new person should land on the panda default page — the
panda green one". Since 2026-11-23 a dark device opened the viewer dark. Now
everyone starts on Light + Panda + Bamboo; **Follow this device's dark mode**
is a switch under Settings → Look → Theme. Someone who was following the device
in 2.0.0 (stored `themePicked: false`) still is. `test:walk` W4, `test:extremes` X7.

## L-73 "What should be added, what cut?" — a reflection, then done — **DONE 2026-11-29**

Lai, before sleeping: "look at every setting, tool and possible extension: what
to add, what to cut (too many wallpapers — a colour palette may be better);
hundreds of duplicate photos must not be ticked one by one; the GitHub page
complete, one language per page, natural and friendly. Don't wait for my
approval." The reflection (what the product is for: reading a chat again,
faithfully, calmly, for years) gave:

- **Added — reopen where you left off** (the biggest gap): a chat opened at its
  newest message every time. Now it opens at the message read last time
  (`37-resume-reading.js`: the fingerprint, saved 1.5 s after the reading stops,
  one field via `dbUpdate`), with a notice and **Newest ↓**; Settings →
  Behaviour turns it off. `test:extremes` X11.
- **Added — photos sent twice tidied by themselves**: the same file, or the
  same picture from the same person seconds later ("sure"), is hidden on the
  first scan with a note that stays (**See them · Show them again · Good**);
  look-alikes are still only asked about. A correction like any other
  (listed, undoable); Settings → Behaviour turns it off. `test:copies` P16.
- **Cut — the accent's 14 big tiles → a palette** of 14 round swatches, the
  chosen colour's name under it, and a 15th swatch for **any colour of your
  own** (`accentPal`, `settings.accentHex`, validated as `#rrggbb`; readable by
  the existing nudging). **Folded — pattern**: strength shown, density and
  line weight under "Pattern details". `test:extremes` X12.
- **Kept, on purpose**: the four themes (each is a different surface, and all
  168 shipped mixes are tested for contrast), Panda / Pig, the per-chat and the
  global wallpaper (one is for one chat, the other for all), every Behaviour
  switch (each answers a real request in this file's history).
- **The GitHub page**: `README.md` in English only, `README.zh-CN.md` in
  Chinese only (linked to each other), more screenshots (the river, photos sent
  twice, Settings, the manual; Chinese ones for the Chinese page), written to
  invite rather than list.
- Found while doing it: the bottom stack was centred on the window, so with
  the search panel and This day open "Back to …" lay across the search panel
  and ↓ on This day — now centred on what is left of the chat
  (`--chat-mid`, `--chat-rgap`); a reader at the very bottom was pushed off it
  when the floating notes or a photo near the end grew — now stays at the
  bottom (`test:scrub` S1, which caught it).

## L-74 Memories show file names, not the files; main CI red after merges; Pages deployments red — **FIXED 2026-11-29**

Lai (with a screenshot of Memories → Today from a real chat — kept private,
not in the repository): "can these show a preview?"; "check the deployments for
problems, clean up, update to the latest version".

- **Previews:** the first sticker, video, GIF and voice message, the bubbles of
  On this day and the Rewind cards showed "📎 file name" / "[Media]". Now one
  helper, `memMediaPreview` (11-memories.js): photo / sticker → picture (a
  sticker at full size, its transparency kept), video → plays in place (a GIF
  `.mp4` muted and looping), voice → ▶. Loaded only as it scrolls into view
  (`memHydrate`), a voice message only on ▶. A caption that only repeats the file
  name is not shown (`memOwnText`). Rewind context lines name files as the
  "where am I" strip does. `test:extremes` X13.
- **CI on main was red after #13 and #14** (PR runs green): `test:review` V8
  "a jump while the chat is still being drawn" — `asked: null`, the jump was
  never asked. The test polled every frame for a half-drawn window; on a fast
  runner the first draw finished inside one frame and the moment was never seen.
  Now the jump is asked the moment `renderAllMessages` starts (deterministic).
  Not a product bug; the product path the test guards is unchanged.
- **GitHub Pages:** the six red `github-pages` deployments are runs 1–6
  (2026-10-14 → 11-25), when Pages was not turned on; since 11-25 `pages.yml`
  skips (grey) unless the owner turns Pages on. `node tools/build-app.mjs` and
  `test:app` pass, so it deploys as soon as it is turned on — that and removing
  the old records need the owner (Settings → Pages → Source: GitHub Actions;
  Variables → `DEPLOY_PAGES = true`; Settings → Environments → github-pages →
  delete, to clear the old red records).
- **v2.1.0** (PR #13, Gemini/Antigravity's PR #14, this): package.json, ⓘ,
  RELEASE_NOTES (EN + 中文).

## L-75 Memories feel the same after a few weeks; the most used words are too simple — **FIXED 2026-12-04**

Lai: "not just yearly, but the whole memory thing needs a refinement and a boost
in experience"; "people will read it every day and it feels boring after a few
months"; "research the online tools and do a top-level statistics memory corner";
"your most commonly used word is too simple … the most used word, the most used
emoji, the most used 'bla bla bla' … very advanced algorithms may be required";
"run edge cases as much as possible".

- **Today's memory** (38-memories-daily.js): a different real moment every
  morning, the same all day, never the same kind twice running, nothing again
  until everything has been shown; kept messages come back after a week, a month,
  three months, a year. Firsts / Milestones / Important days fold into "Your
  chat at a glance". On this day widens to a week when empty.
- **Year in review** (40-year-review.js): Story year heads, Today in Dec/Jan,
  Ctrl+K "year"; keyboard, taps, swipes, Save as PDF, Back returns to the card.
- **Days peek** (11-memories.js): read a day without leaving; keyboard grid.
- **The chat in numbers** (39-stats-corner.js) at the top of Numbers, after a
  look at WhatStats, Chatalyzer, Whally, Chatly, WaRecap and the Python
  analyzers (most upload the chat or charge): tiles that open their day, side by
  side per person.
- **What you say most** (41-word-stats.js): words, phrases, whole messages sent
  most, emoji as pictures + combinations, laughs in every spelling, repeats,
  stretched words, little words — whole chat and each of three people; ✕ hides
  everywhere; the word cloud uses the same list. Algorithms in DECISIONS.
- **Found by the edge suite and fixed:** a message of 👍🏽 counted as a "sent
  most" message (the skin-tone modifier is not a mark); the Laughs tile and the
  laughs list counted differently (now one definition, `wsLaughCount`).
- **Found, test-only:** a frozen test clock (`setFixedTime`) keeps
  `isDomBusy()` true forever (`Date.now()` never passes the settle window), so
  every `settle` waits 20 s; `test:memedges` uses `setSystemTime`. Not a product
  bug (a reader's clock moves). `test:memories` and `test:story` now use it
  too: 9 min 7 s → 26 s and 1 min 54 s → 16 s, same results.
- `test:memedges` (122 checks): 1 message, 1 day, one voice, photos only, emoji
  only, 中文 + 日本語, Singlish, 25 years, 29 Feb, 40 people, all hidden, calls,
  100k characters, hard text, Year in review by hand at 360 px and in Chinese,
  30 mornings on a two-week chat and on two years. `test:memories` T7 / T15
  updated (a calendar click reads the day; Today's first heading).
- **Found by the independent review (reviewer agent, before merge) and fixed**,
  each with an X19 check that fails on the earlier build:
  1. Numbers froze ~0.9 s at 123k on every open, ✕ and language switch (laughs,
     words, emoji counted again for every message) → kept per message
     (`_stTextOf`, a WeakMap checked against the text), read in idle time once
     Memories opens (`statsPrefill`), cache key without the language: 890 → 25 ms.
  2. ✕ did nothing on repeats ("bye bye", "blablabla"), stretched words and
     little words, and each ✕ read the whole chat again → ✕ is applied when the
     lists are made (`_wsBoards`), the reading is kept per chat + corrections
     without the hidden words: a ✕ is instant.
  3. Year in review: at the first / last card the disabled ‹ › dropped focus to
     `<body>`, so ← did nothing and Esc closed Memories too → focus to the card.
  4. Long laughs were one "hahahahaha…" key that searched for nothing; long
     stretched words were cut with `.slice` → the real spelling is the key.
  5. Hiding "so tired" came back through the "sooo tired" merge → ✕ after merging.
  6. The year to go back to outlived its chat → kept only for the same chat.
  7. A bookmark removed today stayed a "kept, coming back" memory → bookmarks
     are part of the candidates' key.
  8. "The first time you said…" scanned every message on each Today render →
     kept per model and phrase.
  9–12. Word-engine slices now ~25 ms by the clock (no task > 50 ms at 123k,
     was 14 of 52–62 ms); the word cloud waits for the engine (the two lists
     agreed only after a reopen); progress moves through the phrase passes;
     © ® ™ written as text are not emoji.

## L-76 Photo copies: different photos taken for copies; an undo easy to lose; windows up to a day — **FIXED 2026-12-04**

Lai (translated): "Duplicate detection: content that is obviously different is
still identified as duplicates." "The undo mechanism is not obvious enough. If
the user clicks another button, they can no longer undo; or one click on undo
reverts everything." "The time gap between copies in an export is very short
(e.g. within 10 seconds). Whether the setting is strict or loose, it's
impossible that all photos within a day are copies … one minute is the maximum."

1. **Different photos taken for copies.** Reproduced first with real JPEGs made
   in the browser (synthetic, `test:copies` P17), each pair from one person 4 s
   apart. The 16×16 grey thumbnail averages away exactly what tells flat
   pictures apart: two dense book pages under one lamp gave mean 2.97 / largest
   cell 15 → **"the same picture"** (Balanced), two night shots with the lights
   elsewhere 0.36 / 11 → "the same picture" **even under Strict**, two list
   screens with other rows 4.04 / 46 → "looks alike"; the colour cells (0–0.7)
   did not help. Second cause: groups were **single-link** (union–find), so
   A~B and B~C joined A and C though they differ (P18: three frames of a slowly
   moving scene under Strict — A~B, B~C "sure", A~C nothing — were one "same
   picture" group and C would be hidden as a copy of A). **Fix**
   (`25-photo-copies.js`): a finer 32×32 grey grid from the same 128 px decode
   (`_copyFine`): `grad` = Σ|∇a − ∇b| / Σ(|∇a| + |∇b| + 2) over neighbouring
   cells (are the edges in the same places?) plus the largest fine cell; both
   grids must agree for "sure" and "maybe" (Strict 0.12 / 40, Balanced 0.15 / 48
   sure and 0.22 / 64 maybe, Loose 0.25 / 80 maybe), two thirds / half of that
   for a nearly plain picture (edge detail < 2). Measured: real copies (the same
   picture re-encoded smaller at quality 0.55–0.6, HD copies, P13's 2,500 pairs)
   0.00–0.12; different screenshots / pages / list screens / night shots
   0.18–0.80. Groups are now **complete-link** around the photo that stays (the
   largest file): only photos that match it directly are its copies, the rest
   are split off and grouped again among themselves (O(k²) verdicts for a set of
   k, sets are tiny). The finer grid is cached with the fingerprint
   (`27-preview-cache.js`); a cached record without it is read again, never
   trusted. Identical files stay "identical", always (now checked even when a
   picture can't be decoded). Cost: +1 KB per photo cached, O(1024) per pair.
   Also fixed on the way: "Copy numbers for a report" printed Balanced's limits
   whatever the level; it now prints the rule the search ran under, with the
   finer grid's numbers per pair.
2. **Undo.** Before: a hide said "undo any time in My corrections" in a notice
   that went after 6 s or at the next click; its Undo restored the whole
   corrections record as it was before the hide (any correction made since went
   with it); the auto-hide note's "Show them again" vanished the moment "See
   them" was pressed, and undid every auto-hidden copy. **Fix:** every hide (the
   automatic one, Show each once, Hide n selected, Hide this copy) is one
   action, remembered per chat with what each photo was before. Its Undo —
   a real button, "Undo — show these n again" (撤销——重新显示这 n 张), aria-label
   "Undo this hide…" — puts back exactly the photos that action is still the last
   to have hidden: not earlier hides, not other corrections made since. It is in
   a note over the chat (`#copy-undo-note`) and at the top of the copies panel
   (`#cp-undo`, "Last change (10:42): hid 3 copies."), and stays through other
   clicks (See them, filters, Compare, Memories, the chat) until the next hide or
   **Good**; after an undo the hide before it is offered. Per-copy **Show again**
   in the Hidden list and **Show them all again** in My corrections stay. Still
   corrections (undoable, in backups).
3. **Windows.** "Sent within" is 10 s / 30 s / 1 minute (was 1 min / 5 / 30 min
   / a day). Default 1 minute, the widest: an album sent again in HD lands its
   copies later the longer it is (P15: 15 s), and it is the finer grid and the
   complete-link groups that keep different photos apart, not a narrower window.
   A saved rule with 5 / 30 min or a day keeps its strictness and person choice
   and falls back to 1 minute (`sanitizeSettings`, not counted as damage).
   i18n `cp.win300/1800/86400`, `copies.hidden(One)`, `copies.autoUndo(ne)`
   removed (en + zh).

**Evidence:** `test:copies` 65/65 (was 43): P17 (4 kinds × different / re-encoded,
the old rule's verdict beside the new, the cache), P18 (chain), P19 (windows,
old saved rules, a photo 5 min later never a copy), P20 (undo: panel bar, note
staying through clicks, exactly one action, a correction made since kept, the
action before offered next, Hide this copy, OK, 中文); P9 / P11 / P16 updated.
Run against the build before this change, P17–P20 fail (book / night "sure",
list "maybe", the chain one group, the old windows, no Undo). Manuals §13 (EN +
ZH) and the in-app manual updated.

## L-77 The year in review looked like another product's; a one-year chat had no words card; the quiz answer was not the word said most — **FIXED 2026-12-04**

Lai: "The yearly work should be as outstanding … as the yearly recaps", "include
more transition features across the whole HTML", then "don't copy blatantly — I
want our styles to be coherent while keeping the beautiful and creative
structures".

**What was wrong:** eight neon colour scenes and words ("wrapped", "club") that
belonged to another product; heavy 800-weight all-caps type unlike the rest of the
app. Found while testing: (1) a chat that spans a single year had no words card and
no quiz — the year's words came only from Our words' per-year part, which exists
only when there are several years; (2) the quiz asked "which word did you say most"
but its answer was the year's most *distinctive* word; (3) "You two" named a winner
on a tie ("4 characters · 4 characters") and showed "0.0 · 0.0" emoji rows; (4) with
motion off, the year's background still faded between cards.

**Fix:** first a scene per card from the reader's accent and its nearest hues;
Lai then: "I don't want the neon background — keep the whole thing coherent; more
creative and diverse; visual impact, transitions and motion". Final: the year sits
on Memories' own background (the chat's doodles when a skin is chosen), each card
in one of three tones of the theme's surfaces with its own layout (centred, split,
list) and a doodle in its corner; the cover's year rises digit by digit, the count
is a sent message whose ✓✓ turn read, doodles draw themselves in, the wallpaper
drifts a step per card; the saved picture uses the same surfaces. App font at calm
weights, plain words in EN + ZH. The year's words are counted
in the year (engine top words + the year's distinctive words) and ranked by count;
ties read "Even" / "不相上下"; empty rows are left out; the background fade plays
only with motion on. Motion across the app: 44-motion.js + 15-motion.css (DECISIONS
2026-12-04).

**Evidence:** memedges X23 (12 checks). On the build before the fix, "the year has a
quiz" (one-year chat) and "motion off: nothing in the year animating" fail.

## L-78 The month calendar: day cells too dark to read, names that hid what they show — **FIXED 2026-12-04**

Found by `test:a11y` (axe) on this branch: the busiest day cells mixed 62 % of the
accent into the panel, so the small lunar date fell below 4.5 : 1 (a dark accent on
Light, a bright one on Dark), and each day button's `aria-label` ("Thu, Jan 1, 2026:
3 messages") left out the day number and lunar date it shows (WCAG 2.5.3,
label-content-name-mismatch ×34). **Fix:** tints of 10 / 20 / 30 / 40 %, the lunar and
festival labels in `--text`; the name comes from the visible content followed by the
description in an `.sr-only` span. Also seen in that run, under four parallel suites:
two `#contact-name` contrast findings that do not reproduce on their own (the header's
0.15 s colour transition caught mid-way under load) — rerun alone, see HANDOVER.
That was a real bug, not load: see L-79.

## L-79 A theme switch faded backgrounds behind text that had already changed — **FIXED 2026-12-04**

CI's `test:a11y` on PR #19 failed with color-contrast ×3 on the photo-copies note's
buttons (light/pig/sakura); at rest they read at 11 : 1. Reproduced: in the frame
after `applySettings`, 116 elements still had their old background, border or colour
(`.pm-btn` and the header fade `background` for 0.15 s while `color` changes at once),
so a button read at 1.24 : 1 for that moment — readers saw it too, and axe caught it
whenever the machine was slow. The `#contact-name` finding in L-78 was the same thing.
**Fix:** `pauseTransitionsForSwap()` (08) adds `html.theme-swap`, which sets
`transition: none` on everything until the next rendered frame (15-motion.css); every
colour of a new look lands in one frame. No code waits for `transitionend`.
**Test:** `test:appearance` A7 — three switches, every shown element's colours equal
their values 0.7 s later in the frame after the switch (116 → 0).

## L-80 Split word pipelines disagreed, dropped English in mixed chats, and blocked the main thread — **FIXED 2026-12-04**

Four separate word/phrase pipelines (`11-memories.js`, `41-word-stats.js`, `10-numbers-albums.js`,
`40-year-review.js`) disagreed on tokens, spelling variants, and `✕` hides; lacked a background
language prior (so generic phrases crowded out personal signatures); had no bilingual balancing
(English fell to 0% of Our words and 10% of top 30 Words in a 70/30 ZH/EN chat); detected
chapters from weekly volume alone (missing 3/3 topic shifts); and ran sequentially on the main
thread (~3.97 s, 201 ms worst frame at 123k).
**Fix:** Unified **MemCore** (`src/scripts/45-mem-core.js`, replacing `43-word-model.js` and the
duplicate engines) running L0–L5 once inside an inline `Blob` Web Worker with embedded
OpenSubtitles EN+ZH prior (CC BY-SA 4.0 — see L-81) (`@memprior`, 52.5 KB deflated), Monroe log-odds salience, proportional
bilingual quota balancing + `All / 中文 / English` pills, behavioural variant discovery, joint
Volume + L3 Topic chapters (±14-day refinement), LexRank+MMR salient moments, and < 50 ms `✕`
re-rank across every surface.
**Test:** `npm run test:memcore` (14/14 checks; 16/16 with `--perf`: M1–M10 all green),
`test:memedges` (178/178), `test:memories` (63/63), `test:story` (15/15).

## L-81 MemCore's word-frequency prior was labelled MIT; the word lists are CC BY-SA 4.0 — **FIXED 2026-12-12**

Post-merge review of PR #21 (Gemini). FrequencyWords' README says "MIT License for code.
CC-by-sa-4.0 for content." — the embedded `@memprior` is built from its *content*
(`en_50k`, `zh_cn_50k`, checked byte for byte against `tools/prior/*.txt`), yet the file,
the tool, the code comment and five docs called it MIT.
**Fix:** `docs/licences/CC-BY-SA-4.0-FrequencyWords.txt` (source, licence, URI, changes made,
ShareAlike scope: the adapted prior only); the comment above `MEM_PRIOR_DATA` — which ships
in `whatsapp_viewer.html` — now carries the attribution and licence URI; every "MIT" label on
the data corrected. **For Lai:** keeping a CC BY-SA prior is fine with this attribution; if the
project ever wants no ShareAlike data in the file, the prior has to be rebuilt from another
source.

## L-82 A failed MemCore Worker left every Memories page empty — **FIXED 2026-12-12**

`_mcRunInWorker` transferred the input's typed arrays to the Worker; if the Worker then failed
(its script fails to load, out of memory), the main-thread fallback ran on the emptied arrays
(`M = 0`) and that empty result was cached for the session. **Fix:** the input is copied, not
transferred (a few MB at 123k messages). **Test:** `test:memcore` M12 — a Worker that detaches
the buffers and fails: before, no words; after, the chat's words.

## L-83 Story and Today chose Chinese moments in arrival order — **FIXED 2026-12-12**

`salientMoments` read a whole run of Han characters as one token, so Chinese messages had no
vector and LexRank + MMR fell back to the order the candidates came in; `topics()` segmented
the same text properly. **Fix:** one tokeniser for both (`msgToks`: the browser's segmenter for
scripts without spaces), tokens mapped to their canonical word before the vector lookup.
**Test:** `test:memcore` M13 — two study messages then five about hot pot: the first pick is
hot pot (before: the first study message).

## L-84 The English / 中文 pill on Our words changed what Today and Story read — **FIXED 2026-12-12**

The pill replaced the shared `_mem.words` with a one-language view, so Today's "first time you
said" lens drew from that language for the rest of the day. **Fix:** the shared list is always
the whole chat's; `memWordsShown()` gives Our words its filtered view (cached per generation and
language). **Test:** `test:memcore` M14.

## L-85 Units after numbers and numbers as words were "what you say most" — **FIXED 2026-12-12**

The README chat's Numbers board showed "min" and "two" in its top 15 once MemCore dropped the
hand stop list. **Fix:** cardinal numbers join the closed class (grammar, finite); a unit is
found by behaviour — ≥ 60 % of its ≥ 3 uses right after a number in the same clause — so
"min", "pm", "kg" or any other unit is left out without a list. O(T). **Test:** `test:memcore`
M11 (8 of 14 top words were units or numbers → 0).

**Also from the review, left as they are (recorded, not fixed):** a ✕ while MemCore is still
building restarts the build (wasted work, no stale data; the old promises never settle and
hold nothing); emoji combos are not filtered by a hidden emoji (as before MemCore); results can
differ in browsers without `Intl.Segmenter` (Firefox < 125); `similar`, `canonicalOf`,
`salientWords`, `expressions` and the emotion probe are computed or exposed but not yet shown
(`similar` and the emotion probe removed in L-90);
`_mem.wsRaw` exists only for `test:memedges`; Numbers' word cloud uses the old regex counts
until MemCore is ready.

## L-86 "× more than everyday" numbers were not measurements — **FIXED 2026-12-12**

Our words read "晚安胖胖 — 5,611× more than everyday Chinese", "我先走了 — 7,088×", "updated —
22,347×". The multiple divided a per-message rate by a per-word probability, used a floor
(1.5 × 10⁻⁶) for every word outside the prior's 5,000, and for phrases a hand-set
probability × 10. **Fix (MemCore R3):** a word's multiple is its share of the chat's tokens in
its language over its share in the prior, only for an exact prior entry, shown below 100×;
past 100× "over 100× more than everyday …"; a word the prior does not hold "not among the
5,000 commonest … words"; phrases are never compared with everyday language. Year / person
parts: "only in 2024" when never said in other years, "almost only in 2024" past 100×, the
×-column "×100+". Chinese wording "是日常中文的 3.2 倍" (多说 3.2 倍 reads as 4.2). **Test:**
`test:memcore` M17 (gold: 107 multiples above 100 and 25 phrases "more than everyday" → 0;
held-out the same).

## L-87 Everyday phrases the hand list did not know ranked as the chat's own — **FIXED 2026-12-12 (with other kept chats)**

With ten everyday phrases outside the 293 hand-written ones (我先走了, 路上小心, "be there
soon"…), 5 of Our words' top 15 were everyday phrases and 10 signatures were left. The prior
knows words, not a person's everyday phrases. **Fix (R4):** each kept chat also keeps a sketch
of its counts (messages per word, phrase and whole message; ≤ 18,000 keys) beside its text,
removed with it (✕); Our words compares the open chat with the reader's other kept chats of
other people (each ≥ 300 messages, ≥ 1,000 in all) — Monroe log-odds, salience the smaller of
the two z-scores — and says so under the list. **Test:** `test:memcore` M3h: 5 → 0 everyday
phrases, signatures 10 → 12. **Not fixed:** a chat with no other kept chat still cannot tell
(reported as `m3h_alone`, not gated).

## L-88 Long chats were cut into two chapters — **FIXED 2026-12-12**

Chapters raised the penalty ×1.25 until at most 9 cuts remained; on 25 years with 39 planted
topic shifts the optimum collapsed to one cut (a first chapter of 24 years), in 645 ms. A merged
chapter also kept the first part's topic centroid, so its words came from that part only.
**Fix (R5):** PELT (Killick, Fearnhead & Eckley 2012) once with ½·log W (+ topic term), then the
best ≤ 10 chapters among PELT's cut points by a segment-neighbourhood DP (exact for that set);
merged chapters sum their centroids. **Test:** `test:memcore` M18: 10 chapters, 9/9 cuts within
±7 days of a planted shift, L5 132 ms; M6 (3/3, 0-day error) unchanged.

## L-89 Topics of a stretch of days were counted with another segmenter, in mixed units — **FIXED 2026-12-12**

`topics()` (burst days, important days) re-cut messages with the browser's segmenter — 红糖姜茶
became 红糖 | 姜 | 茶, 24 of the top 200 Chinese words could not be reached — and compared a
token count in the range with a message count overall. **Fix (R2):** the Worker returns every
message's canonical word ids (CSR, 4 bytes a token); `topics()` and `salientMoments()` read
those, token counts on both sides. **Test:** `test:memcore` M16 (红糖姜茶 named for 2024).

## L-90 Representative moments 3–5 were not representative; unused engine parts — **FIXED 2026-12-12**

LexRank + MMR (λ = 0.7, a guess) chose picks 3–5 at the 56th–90th typicality percentile of
their month. **Fix (R1):** SIF message vectors (Arora, Liang & Ma 2017) and facility-location
greedy selection (Lin & Bilmes 2011, within 1 − 1/e of the best set, no λ). **Test:**
`test:memcore` M15: mean percentile of picks 2–5, 61.7 → 46.8. **Also removed (R7):** the emoji
emotion probe and `similar()` — computed on every build, shown nowhere.

## L-91 What you say most was not in count order — **FIXED 2026-12-14**

Lai (comparing an Android stats app used before): "它没有分开英文和中文，但是完美地识别了最
commonly used word". Ours interleaved Chinese and English by their share of the chat and
discounted unevenly used words: 明天 501 · check 350 · 刚才 436 · 今天 406 · finished 255 …
**Fix:** words, frequent phrases, a person's and a year's words in plain count order (messages
that say them), one list; the 中文 / English pills only filter. Our words keeps its balance
(DECISIONS). **Test:** `test:memcore` M19 (a chat with a known answer: top 20 = truth, counts
exact, pills, per person) and M4 (count order at four language mixes).

## L-92 Chinese most-said words: 查了 / 问了 as words, everyday words in pieces — **FIXED 2026-12-14**

The gold chat's top 60 held 查了 问了 看了 洗了 买了 去了 换了; single characters L0 left (这|周,
记|下) were never counted as the word. **Fix:** L0 + single-character merge + particle split,
chosen by measurement over six methods (MEMCORE_PLAN §7: PD F1 0.740 → 0.754; pure n-gram
discovery 0.572, TopWORDS 0.547). **Test:** M19g (verb + 了 7 → 0, no pieces, count order),
M19 (马拉松 / 红糖姜茶 / 晚安胖胖 / 小土豆 whole). **Left:** 问问 (cut 再问|问).

## L-93 English forms counted apart or shown in a form nobody typed — **FIXED 2026-12-14**

"check 350" for a chat that says "checked" 323 times; "mom's" apart from "mom"; "omw" adding to
"way"; ok / 没有 / 知道 hidden as "little words" the engine learnt. **Fix:** a visible grammar
list (`WORD_GRAMMAR_SRC`), inflection rules + irregulars joined only onto forms the chat says
(P 99.2 %, R 90.7 %), the form said most shown, possessives to the word (≠ keeps one apart),
expansions not counted in the list. **Test:** M19 (finished / cooking shown, no grammar words),
memedges X21 ("ok" listed). **Review findings fixed the same day:** fred ≠ fr, tires ≠ tired,
≠ on a possessive, a year's words in the list's unit, Our words' word pool kept apart (M15).

## L-94 What you say most hid most words; pronoun + verb listed as words — **FIXED 2026-12-15**

Lai's 31-sentence chat (shown 2026-12-15): only 12 words listed; 觉得, 咖啡, 下班, 周末, 晚安 and
22 more were counted but hidden because they were said mostly inside one recurring phrase
(`wordIn`); 我知道 / 你要 / 我去 / 你在 listed as words. **Fix:** the list no longer applies
`wordIn`; `hanCut` cuts a personal pronoun off the front of a token unless the whole is a word.
**Test:** `test:memcore` M20 (that chat byte for byte: every word with its exact count), M21.

## L-95 Chinese whole words broken: 好久不见, 红糖姜茶, 你在干嘛 — **FIXED 2026-12-15**

Small chats cut 红糖姜茶 as 红糖 | 姜茶 and, after the pronoun split, 你在干嘛 as 你在干. **Fix:**
jieba's dictionary embedded as the prior (DECISIONS 2026-12-15; F1 Weibo .723 → .824, MSR
.805 → .874); file 4.58 → 6.59 MB. **Test:** M24 (6 checks, 6/6 failed before), M20, M21.
**Note:** a chat this small now shows 爱你 rather than 我爱你 (memedges X20, the approved split).

## L-96 English forms merged wrongly: good → god, soon → son — **FIXED 2026-12-15**

**Fix:** AGID-checked inflections, 73 irregular forms, stretch rules (DECISIONS). **Test:** M22
(13 wrong rows → 0; 17 contractions listed → 0; yesss / sooo tired shown as typed).
**Left:** a head is shown in lower case ("i'll", "coffee") — capitals are not kept.

## L-97 Memories engine: chance "own" phrases, 今天 as a chapter word, burst artefacts — **FIXED 2026-12-15**

An agent (V1) planted known answers in a pair chat, a group and a concert chat and found
11 problems; 9 fixed (DECISIONS "Who says what"), 2 were right as they were. **Test:** M23
(9 checks, 9/9 failed before). **Left:** a frame's count can be ≤ 3 % low (417 for 427): members
below the pool minimum are not counted.

## L-98 Memories pages: "1 messages", 8时, a link as a month's moment — **FIXED 2026-12-15**

An agent (V2) walked every Memories page in both languages: a count of one in the plural,
hours as 8时 (now 晚上8点), 一月一月 (now 逐月看), a link or file name as a month's moment, a
photo shown by its file name, a chip repeating its phrase, months said twice. **Test:** memedges X24.

## L-99 "just left" / "turn left" became grey event lines — **FIXED 2026-12-15**

**Fix:** see DECISIONS 2026-12-15 (parser). **Test:** `test:parser` B7 (0 of 5 kept before).

## L-100 Memories counted wrongly in small ways; a compound listed in pieces — **FIXED 2026-12-16**

Found by the independent review and by 47 odd chats (`test:memstress`): a phrase frame summed its
members, so a message saying two counted twice ("still thinking about" 500 for 300 messages);
"who says what" took the same message away twice; 红糖 was listed although it was only ever said
in 红糖姜茶 (small chats); "mei shi" joined "shiok" as an abbreviation; one message ending in
"…just left" from a rare speaker was still a grey line. **Test:** memcore M25, memstress S6 / S10,
parser B7b.

## L-101 Broken exports: "not a chat", or a frozen page — **FIXED 2026-12-16**

GBK / Big5 Android exports and files with one stray NUL were refused; CR-only line ends gave 1
message of 301; a zip bomb froze the page 5 s; one flipped digit in a year (202 … 3023 AD) froze
Days 7.4 s and kept the engine busy 156 s. **Fix:** strict legacy decoding after UTF-8 / UTF-16
fail, a cap on what a zip entry may unpack, time bins that widen, silent years as one line.
**Test:** `test:fuzz` (71 seeded cases).

## L-102 Hostile browsers: numbers in another script, a skipped day, "reading 0 %" for ever — **FIXED 2026-12-16**

An Arabic or German browser wrote "٣٬٧٩٧" / "3.797" inside English and Chinese text; in Samoa a
message of 30 Dec 2011 (a day that did not exist there) moved to the 31st; a Worker that never
answers left Memories waiting. **Fix:** `uiLocale()` for every number and date without a locale;
days from the typed date parts; the Worker says "alive" within 10 s or the page runs the engine
itself. **Test:** `test:env` (82).

## L-103 The message being read moved when the chat changed width or a finger scrolled — **FIXED 2026-12-16**

This day opened beside the chat, F, a window resize or a turned phone moved the reader by up to
7,914 px; on a phone a photo taking its size above the screen jumped 100–300 px under the finger.
**Fix:** `markReaderPlace` / `restoreReaderPlace` in the chat's ResizeObserver; size changes wait
until the finger is up. **Test:** `test:steady` F6, F7.

## L-104 "Reading your words… 0 %" for good after fast page switches; Bookmarks cut off on a phone — **FIXED 2026-12-22**

Found by the chaos user (`test:chaos`): a second run of the same data stopped the first Worker,
whose promise never settled. Now one job per data generation owns one Worker, and a stopped run
answers at once (`_mcStopWorker`). Bookmarks' Export and Import sat past the right edge below
700 px. **Test:** `test:chaos` REGRESSIONS, `test:phone` H8.

## L-105 Labels: 刚才 as a month's word, 等下要开 as a word, 太热了了 as an expression, "i'll" — **FIXED 2026-12-22**

**Fix:** one list of time words and replies (`WORD_LABEL_SRC`) that are never a month's word or a
day's topic (they stay in "What you say most", with their counts); a repeated run with a grammar
word inside is no word; heads in the case people type. **Test:** memcore M27, perf P5.

## L-106 Memories pages froze the screen — **FIXED 2026-12-22** (numbers: DECISIONS 2026-12-22)

Lai asked whether the speed could be better. The engine, opening the page and loading were
healthy; the pages were not: Numbers cut every message's words twice and counted again on every
open, Story was drawn twice, Days drew 19,000 nodes and made a new number formatter 9,000 times,
the engine only started when a page asked for it, and the river's day model ran in one go just
when the reader began to scroll. **Test:** `test:perf` (52, counted, not timed),
`tests/e2e/mem-freeze.mjs` (paired times), `freezeMs` in the bench history.

## L-107 A failed engine left "reading 0 %"; a language switch jumped to Numbers — **FIXED 2026-12-22**

Both older than this work. Nothing read `_mc.errorGen`, so when the engine failed in the Worker
and on the page, Our words waited for ever: now it says so and offers to try again. Switching
the language with Memories open always drew Numbers, whatever page was open. **Test:** memories
MR6, perf P7.

## L-108 What the review of L-106 found: hidden, removed or old things still shown — **FIXED 2026-12-22**

An independent review with its own reproductions; the 41 suites had passed.
- *New with L-106, never released:* an engine that fails was started again for ever by Story and
  People; Today's kept card showed a hidden word inside a topic or phrase, and a "said N more
  times" from before a correction; an error while the day model is built came back as the old
  model; the river took 20 s without `requestIdleCallback`; a damaged `today` in a backup broke
  the Today page; the chat read before stayed in memory; old numbers looked current during a
  recount (now dimmed, `aria-busy`).
- *Older:* a person marked "not a real participant" stayed in the day model and the engine's
  lists; of two quick corrections the first one's counts could stay (now `state.corrKey`, taken
  when corrections are applied); the reasons on Our words stayed in the old language after a
  switch; counts asked for in the moment between a chat's messages and its corrections stayed
  without them. **Test:** perf P2, P9 (each failed before its fix). The fixes were reviewed
  again: a word with vowel signs or accents (यात्रा, café), another form of a hidden verb, the
  language with a pill pressed, and a key that changed on reopening were found there.

## L-109 Safari cut Chinese without the built-in dictionary, and said nothing — **FIXED 2026-12-22**

Since `f38473b` (2026-12-16, never on `main`) the Worker unpacked the dictionary through
`new Blob([bytes]).stream()`. In WebKit a Worker of a page opened from a file cannot read a
Blob ("Cannot load blob:null/…"); the error was swallowed and 红糖姜茶 was listed as 红糖. CI's
WebKit job had been red over that message since then, and nobody had looked. Now the bytes go
straight into the `DecompressionStream`, and a dictionary that cannot be unpacked is said in the
console. **Test:** upgrades U17 (Chromium here; Firefox and WebKit in CI): the Worker has the
dictionary and gives the same words as the page. It failed in WebKit before the fix
(`dict: false`). **Lesson:** after a push, read CI, all of it: the browsers that are not
installed here are only tested there.

## L-110 Photos and a finger: the reported "jumps" cannot be seen; what waiting costs — **OPEN (a question for a real phone)**

`test:steady` F7 failed in 5 of 11 CI runs and never here (2026-12-22). Two causes, neither a
fault of the viewer:
- a slow machine has photos ready only when they are on the screen, where a photo has to grow
  somewhere (upward above the middle, downward below it). The row being read moves 0 px;
- around a touch, Chromium's layout-shift entries leave out a scroll set in script. The version
  before 2026-12-16, filmed frame by frame, moved smoothly by the finger's 37 px at the very
  moments 170 and 272 px were reported. So **the phone jump of L-103 was, in Chromium, most
  likely never visible** (frames 16–60 ms apart: a flash shorter than that cannot be excluded).

F7 now asks the causes: no photo takes its size while a finger or its fling moves the chat, and
the row being read stays (≤ 2 px), with photos ready at once, 1.5 s and 3.5 s late. The version
before 12-16 fails it on every machine.
**Kept:** photos wait until the finger and its fling have stopped. On an iPhone, setting the scroll
during a fling is known to be delicate, and there is no iPhone here. **The cost:** in one long
fling the photos stay placeholders until it ends. If Lai notices that on a phone, first try letting
them in at once in Chromium. **Idea, not done:** a picture's width and height stand in the first
bytes of its file; read there, the placeholder has the right shape, nothing grows, and nothing
has to wait.

## L-111 A chat opened above its newest message — **FIXED 2026-12-22**

Older than this work, also on `main`; found while looking into L-110. "Which one are you?" (or the
note about missing media) is put above the chat after the chat was scrolled to its end. The chat got
163–190 px shorter and nothing followed; photos taking their size then no longer counted as "at the
end" and pushed it on: the newest message was 322 px (phone) and 378 px (computer) below the edge.
The same when the window got shorter. Now a change of height at the newest message stays at the
newest message (`_chatWidthObserver`, before paint, O(1)); anywhere else it moves nothing. What
counts is the end with the height last looked after (`_readerH`), because the note is already there
when the place is marked. **Test:** steady F8 (phone and computer, photos late, window shorter), which
failed before the fix.

## L-112 The manual and Settings are too pale in Light and Bright without a skin — **OPEN (Lai decides the look)**

Found 2026-12-22, older than this work (the same pixels on `main`). The two panels are glass, 75 % (Light)
and 85 % (Bright) white, over a darkened page, so the paper turns grey: the grey text (`#5c6c75`) stands
at 3.3 : 1 in Light and 3.9 : 1 in Bright, read from a screenshot; WCAG AA asks 4.5. Headings in the accent
colour are below it too. Clean, Dark, and the panda and pig skins on Light and Dark are fine; the panda
skin on Bright is not. `test:a11y` never saw it: it opens the manual and Settings only in
`light/panda/bamboo` and `dark/none/default`.
**Proposal, not done:** make these two panels nearly opaque in Light and Bright (as Clean is), then let
`test:a11y` open them in every look; that check fails today.

## L-113 The stress suite did not test what it said — **FIXED 2026-12-22**

- "Memories → Days → a day → the chat" looked for `rect[data-mem-day]`; since 2026-12-04 a day opens beside
  the calendar first (`data-mem-peek`, then "Open this day"). The step threw every time and never
  reached the chat. The viewer was fine; the way is walked now.
- Failures were printed only at the end, so a run cut short by a restart looked clean, and was reported as
  "300 operations without a failure". Each is printed at once now.
- "No memory leak" read the page's own `gc()`, which left up to 110 MB of garbage in the number and started
  wherever the idle work had got to: the same product passed or failed by chance (+70 … +83, limit 80).
  Now a full collection through the browser, after everything kept was opened once; limit 25 MB, real
  growth 7.6–7.8 MB. A copy that leaks 0.8 MB per operation fails it (+45 MB in 50 operations).

## Retracted — do not redo without new evidence

- urlCache LRU (stores strings, no leak) · Worker offload of analytics (cost >
  felt benefit at the time; revisit only if bench shows >1 s) · underscore-prefix
  cleanup (convention is consistent) — all May 30.
- Voice transcription (Whisper) — removed at Lai's request, May 25.
- L-14 chunk size growing with scroll velocity — longer worst frame gaps,
  no further read-back (Oct 11).
- Fenwick/pixel-height scrubber model and `content-visibility` on rows — caused
  the "non-draggable" and "blank placeholders" regressions (May 30 / June 2).

## Deferred feature ideas from history

Per-participant analytics, conversation-health view (May 23).
