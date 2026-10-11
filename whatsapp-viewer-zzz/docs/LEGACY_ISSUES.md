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

## L-03 Every message row is built up front — **OPEN (Phase 2)**

`buildIndices` calls `buildMessageEl` for all N messages. Bench at 123k messages:
127,453 rows held in memory while 800 are on screen; 4.7 s to first paint;
61.7 MB heap. The render functions already self-heal missing rows, so rows can be
built lazily. Also restores the documented window invariant.

## L-04 Three outside dependencies, one of them broken — **OPEN (Phase 1)**

1. Google Fonts `<link>` (network on every open).
2. JSZip from cdnjs when a `.zip` is opened (offline → zip opening fails).
3. `<script src="html2canvas.min.js">` — a sibling file that does not ship with the
   single file, so "Export analytics as image" always fails (`ERR_FILE_NOT_FOUND`).
The info modal still says "exactly two" outside requests. Target: zero.
Native replacement for ZIP: `DecompressionStream('deflate-raw')` + a small
central-directory reader (lazy per-file extraction, ZIP64).

## L-05 Event lines rendered as if someone said them — **OPEN (Phase 2)**

Calls ("Voice call, 12 min", "Video call, No answer") appear as speech bubbles;
missed calls become centred grey text that loses who called. Business notices
("This business uses a secure service from Meta…") are bubbles, and a business
counted alongside two people flips a chat into group mode. Polls, locations,
"null", "Waiting for this message", security-code changes and pins are plain
bubbles. Corpus today: **8/23** lines render as WhatsApp would.
See `docs/EDGE_CASES.md`; the corpus strings are UNVERIFIED and need real lines.

## L-06 Second chat via drag-and-drop duplicates event handlers — **OPEN (Phase 1)**

`parseAndRender` calls `wireToolbar()` and adds a document click listener on
every load; dropping a second chat without reloading wires them again (search
runs twice per keystroke, slider renders twice). Found by code reading; not
reproduced in the browser suite (Playwright can't fake a folder drop). Fix: wire
once at startup, guard with a flag, or use one delegated listener.

## L-07 Response-time card prints "125m 3s" — **OPEN (Phase 1)**

Analytics uses the activity-log `formatDuration` (minutes+seconds) instead of the
existing `humaniseDuration` ("2h 5m"). Code-read.

## L-08 Paint cost — **OPEN (Phase 3)**

15 `transition: all`, 41 `backdrop-filter` declarations (stacked blurred bars),
`refreshMessageTopCache` re-reads up to ~4,500 `offsetTop`s per invalidation.
Flagged June 2, never done.

## L-09 Strings that bypass i18n — **OPEN (Phase 1)**

16 hard-coded alerts/confirms/titles (`npm run check` lists them). EN/ZH dictionaries
themselves are in parity (286/287; `wp.default` is a dead ZH-only key).

## L-10 Activity logs — **NEEDS-LAI**

Logs which chat was opened and for how long into localStorage; the button is
hidden and `.log-entry` has no CSS (renders unstyled). For a comfort/privacy tool,
a silent usage log is questionable. Options: remove entirely, or keep opt-in.

## L-11 Imported backups can inject HTML — **OPEN (Phase 1, security)**

Avatar/background data URLs from an imported backup JSON are written into
`innerHTML` unescaped (`setAvatarDisplay`, profile modal, message avatars).
A crafted backup could run script. Validate on import (`^data:image/(png|jpeg|webp|gif);base64,`)
and build `<img>` via DOM APIs. Code-read.

## L-12 Dead code from removed features — **OPEN (Phase 1)**

Backup import still touches `.wp-tile` / `settings.wallpaper` (wallpaper presets
were removed in May). Remove.

## L-13 Phones — **NEEDS-LAI (Phase 3 decision)**

There is no tested way to open the viewer on a phone. iOS opens local HTML in a
preview that does not run JavaScript; Android behaviour varies by browser. See
ROADMAP Phase 3 for the options (offline PWA vs file-only).

## L-14 Fast-flick lazy loading lags — **OPEN (Phase 2, minor)**

Lazy loads are suppressed for 180 ms after every DOM op; flicking faster than
that only loads when the user pauses. Prefetch earlier (larger edge threshold
proportional to scroll velocity) instead of shortening the settle window.

## Retracted — do not redo without new evidence

- urlCache LRU (stores strings, no leak) · Worker offload of analytics (cost >
  felt benefit at the time; revisit only if bench shows >1 s) · underscore-prefix
  cleanup (convention is consistent) — all May 30.
- Voice transcription (Whisper) — removed at Lai's request, May 25.
- Fenwick/pixel-height scrubber model and `content-visibility` on rows — caused
  the "non-draggable" and "blank placeholders" regressions (May 30 / June 2).

## Deferred feature ideas from history

Per-participant analytics, conversation-health view (May 23).
