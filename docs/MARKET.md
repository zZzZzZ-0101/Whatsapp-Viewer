# Market — what exists, and the bar this project must clear

Researched 2026-10-10; checked again 2026-11-25 (Phase 7 step 2). Re-run the
`whatsapp-format-watch` skill yearly; tools appear and die quickly in this space.

## Who else does this

| Tool | Type | Input | Strengths | Gaps vs. us |
|---|---|---|---|---|
| [rodrigogs/whats-reader](https://github.com/rodrigogs/whats-reader) | web app + Electron, AGPL-3.0 | export .zip | closest competitor: offline claim, media gallery, bookmarks with notes + JSON export, perspective mode, 10 UI languages, local Whisper transcription | uses JSZip; "tested with 10k+ messages"; no group analytics depth; needs hosting or install. **AGPL — never copy its code** |
| [SelvaUx/WhatsApp-Chat-Viewer](https://github.com/SelvaUx/WhatsApp-Chat-Viewer) | static web page | export | 100 % frontend, native-like UI | small feature set |
| [abishekvenkat/whatsapp-export-reader](https://github.com/abishekvenkat/whatsapp-export-reader) | static web page | export | local reading | minimal |
| [KnugiHK/WhatsApp-Chat-Exporter](https://github.com/KnugiHK/Whatsapp-Chat-Exporter) | Python CLI | **decrypted backups** (Android crypt12/14/15, iOS backups) + exports | recovers chats the export can't (full history, calls DB on iOS); HTML/JSON output; business support | command line, not a viewer; different job — **complementary, link to it** |
| [mtln/chat-export](https://github.com/mtln/chat-export) (new in this table, 2026-11) | Python CLI + unsigned Windows / Mac installers, MIT | export .zip | one self-contained HTML (`--embed-media`), date-range filter, choose who is "me", RTL tested, offline | a converter, not a viewer: reactions, replies, group details stated as not rendered; search is the browser's find; no scale claim |
| WA Chat Export Viewer, ChatViewer (App Store, 2025–26) | iPad / iPhone apps | export | on-device storage (store text) | Apple only; not read in detail (the App Store could not be reached from the research session) |
| Chat Explorer | native app, paid | export .zip | polished, private, timelines, insights | Apple only ([comparison](https://chatexplorer.app/guides/whatsapp-export-tools-comparison/)) |
| ChatXport, Decipher Chat | apps, paid | exports / backups | PDF reports, printing | viewing is secondary |
| iMazing, Backuptrans | desktop suites, paid | device backups | transfer + backup management | heavy, paid, desktop only |
| Online "free viewer" sites | web services | upload | zero setup | **upload your chats to a server** |

Recurring features across the field: media gallery, search, bookmarks, PDF/print
export, statistics. Recurring weaknesses: uploads to a server, desktop-only or
Apple-only, small-chat performance claims (10k), English-only parsing.

## Our bar ("better than 90 % of what's out there", made measurable)

For each line, we must match or beat the best tool above, verified by a test or
a recorded benchmark — not by claim.

1. **Privacy you can verify:** zero network requests, enforced in CI
   (`static-checks` + browser suites record every request). No other viewer
   proves this in its test suite.
2. **Nothing to install, nothing to host:** one HTML file; works from a USB stick,
   an e-mail attachment, a phone (Phase 5).
3. **Scale:** 123k messages / 12k media open in < 3 s with < 100 MB heap
   (bench-tracked; competitor claim: 10k).
4. **Faithfulness:** every line kind in `EDGE_CASES.md` renders like WhatsApp
   (corpus `--strict` passes). Calls, business chats, polls, locations, contacts.
5. **Chinese + English exports** both first-class (rare in the field), UI in both.
6. **Zip-native:** drop the `.zip` straight from WhatsApp — including ZIP64 and
   multi-chat drops — with no library and no network.
7. **Comfort features nobody else has:** Rewind memories, "on this day",
   per-person perspective, reply network, keepsake export (print/PDF, offline).
8. **Longevity:** this repo can be reopened in 2–3 years by a new model from
   `CLAUDE.md` + `docs/` alone, and the format-watch routine keeps the parser
   current with WhatsApp's changes.

## Where we are behind (2026-11-25) — and what to do

| Capability | Who has it | Recommendation |
|---|---|---|
| Voice messages turned into text (Whisper, locally via WebGPU) | whats-reader | **Not now.** The model is 40–150 MB: it cannot live inside the one file, and downloading it breaks the offline rule. Revisit only as an optional, separately saved file the reader adds by hand (like a backup), never fetched |
| Interface in 10 languages | whats-reader | **Keep EN + ZH** (the parser already reads exports in 104 languages). Adding a language means every one of the 778 strings plus both manuals — do it when a real reader asks, starting with the language they ask for |
| Installable desktop app with auto-update | whats-reader (Electron) | **No.** Auto-update is a network call. Our installable phone/desktop app (`app/`) and the plain file already cover "open without a browser tab" |
| ~~A date-range filter for what is printed / saved~~ | chat-export | **Already there** (corrected 2026-11-27): Save as PDF → Messages → *From one day to another* has a first and a last day (`test:audit` A10). The archive copy keeps everything on purpose |

Everywhere else the bar below holds, each line backed by a suite (see README
"Tests"). Re-checked 2026-11-25: no competitor states a scale beyond 10k
messages; none proves "no network" in its tests; none reads both a newer and
an older export of one chat as one.

## Useful technical references

- [Compression Streams API](https://developer.chrome.com/blog/compression-streams-api) and
  [MDN DecompressionStream](https://developer.mozilla.org/docs/Web/API/DecompressionStream/DecompressionStream)
  — `deflate-raw` is what ZIP entries use; Baseline widely available since 2023.
- [Receive shared files (Web Share Target)](https://web.dev/patterns/files/receive-shared-files) and
  [PWA OS integration](https://web.dev/learn/pwa/os-integration) — how an installed PWA on Android
  can receive the export zip straight from WhatsApp's share sheet.
- Local HTML on iPhone: opening a file from the Files app does not reliably run
  JavaScript; hosting the static file (e.g. GitHub Pages) and adding it to the
  Home Screen is the dependable route ([discussion](https://yomotherboard.com/question/how-can-i-run-a-local-html-and-javascript-page-on-an-iphone-2/)).
- [Export anatomy](https://www.threadrecap.com/en/blog/anatomy-whatsapp-chat-export) and
  [export limits](https://chattopdf.app/blog/export-chat-whatsapp) — file naming
  (`IMG-/VID-/PTT-/DOC-YYYYMMDD-WA####`), `.opus` vs `.m4a` voice notes,
  the unofficial ~10k-with-media / ~40k-text caps.
