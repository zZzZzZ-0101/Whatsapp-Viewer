# Decisions (and approaches that failed)

Read this before redesigning anything — most "obvious" improvements here were
already tried. Newest first.

| Date | Decision | Why / what happened |
|---|---|---|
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
