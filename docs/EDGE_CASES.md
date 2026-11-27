# Edge cases — render it the way WhatsApp would

Goal: a person scrolling their restored chat should never see something WhatsApp
itself would not show. Every line in `_chat.txt` gets a **kind**, and each kind
has one rendering rule. Status on 2026-10-10: `npm run test:corpus` 8/23.
Since Phase 2 (2026-10-11): `npm run test:corpus -- --strict` passes 92/92
across 6 corpus folders, and `npm run test:parser` passes 31/31.

> **Exact wording is the hard part.** WhatsApp does not document its export
> format, and the wording differs by platform, app version and phone language.
> Phase 2 replaced most guesses with WhatsApp's *own* UI strings (104
> languages, see §4). Rules that are still guesses are tagged
> `verified: false` in `LINE_RULES`, and most of them are **strict**: they
> only fire when the line also carries WhatsApp's U+200E event marker or
> extra detail, so an ordinary message that happens to read "Voice call"
> stays a message. The corpus in `tests/corpus/` is the source of truth, not
> this table. Its folders are currently labelled *RESEARCH*, not real
> exports, until Lai adds anonymised real lines.

## 1. Message kinds (target model)

Every parsed message has `m.kind` (one value below) and, where useful, `m.meta`
(e.g. `{ callType:'voice'|'video'|'group', outcome:'missed'|'answered'|'started'|'no-answer'|…, duration, group }`).
Classification: `classifyLine()` → `finalizeKind()` in the LINE KINDS module
(ARCHITECTURE.md). "Today" = after Phase 2.

| kind | Example export text | How WhatsApp shows it | Today |
|---|---|---|---|
| `text` | `Alex: see you later` | bubble on sender's side | ✓ |
| `media` | `<attached: 0001-PHOTO-….jpg>` / `IMG-2024…jpg (file attached)` | photo/video/doc bubble | ✓ (albums fixed 10-10) |
| `sticker` | `…STICKER….webp` | bare sticker, no bubble | ✓ |
| `omitted` | `<Media omitted>`, `image omitted`, `GIF omitted`, `<省略多媒体文件>`, `null` | grey "media not in export" note | ✓ (104 languages; `null` → omitted) |
| `deleted` | `This message was deleted`, `你已删除这条消息。` | 🚫 italic bubble on deleter's side | ✓ |
| `edited` (flag) | `… <This message was edited>` | "Edited" label next to time | ✓ |
| `call` | `Missed voice call` · `Missed group video call` · `X started a call` · `未接语音通话` · (unverified, strict) `Voice call, 12 min` | call chip on the **caller's** side: 📞/📹/👥 icon, outcome, duration; missed in red | ✓ |
| `business-notice` | `This business uses a secure service from Meta…` · `This chat is with a business account` | centred yellow info pill; chat header gets a business badge | ✓ |
| `security-notice` | `Your security code with X changed. Tap to learn more.` | centred grey pill with 🔒 | ✓ (+ `encryption-notice` for the E2E line) |
| `system` | `X added Y`, `X left`, `X created group "…"`, `X changed the group name` | centred grey pill | ✓ |
| `pinned` | `X pinned a message` (unverified) | centred grey pill with 📌 | ✓ (rule unverified) |
| `poll` | `POLL:` + question + `OPTION: … (n votes)` lines | poll card: question, options, vote bars | ✓ (structural, any language) |
| `location` | `Location: https://maps.google.com/?q=lat,lng` · `live location shared` · `位置: https://…` | location card (drawn pin, coords, "open in maps ↗" with an "opens outside the viewer" hint; no map tiles) | ✓ |
| `contact` | `<attached: Name.vcf>` · `Name.vcf (file attached)` | contact card (the .vcf is parsed: name, org, numbers, e-mails; vCard 2.1/3.0/4.0, multi-card) | ✓ |
| `view-once` | `view once voice message omitted` (unverified, strict) | ①-icon placeholder "View once" | ✓ (rule unverified) |
| `pending` | `Waiting for this message. This may take a while.` · `正在等待此消息` | grey italic placeholder | ✓ (104 languages) |
| `disappearing` / `event` | `X turned on disappearing messages` · `X updated the message timer`; other community / channel notices | centred pill | ✓ disappearing; other events fall back to `system` |

Rules that follow from the table (all implemented in Phase 2; `npm run test:parser` B1–B5):

- **Event lines are not speech.** Calls, notices and pins never count toward
  "messages sent", words, response times, sentiment, the word cloud or Rewind.
- **Participants exclude non-people.** A sender whose only lines are notices is
  not a participant; a business is a participant in its own 1-on-1 chat but must
  never push a 2-person chat into group mode. `isGroupChat()` should use the
  group-created line or ≥3 *human* senders.
- **Business chats** (Didi, banks, delivery, OTP senders): detect via the notice
  line or a sender that only ever sends templated messages; show a business
  badge in the header, a neutral avatar, and no "me/them" swap prompt.
- **Calls go on the caller's side** with WhatsApp's icon set; missed calls in red.

## 2. Format edge cases (parsing, not rendering)

| Case | Notes | Today |
|---|---|---|
| U+200E (LRM) prefixes, U+202F (narrow NBSP) before AM/PM | Android 14+/newer iOS insert U+202F; `\s` in the time regex covers it | ✓ |
| 12 h / 24 h, `a. m.`/`p. m.`, 上午/下午/晚上/凌晨 | covered by `_TIME` | ✓ |
| Day-first vs month-first dates | ambiguous for days ≤12: `inferDateOrder()` (any field >12 decides; else a field that *decreases* inside one year is the day; else the field that changes more often is the day — Pustur's method) | ✓ |
| Year-first (`2026/1/29`), 2-digit years | ✓ | ✓ |
| Buddhist (+543) / Japanese era years, Arabic digits, RTL text | detect & normalise; render RTL with `dir="auto"` | ✗ |
| Out-of-order lines (clock changes, sent-offline) | keep file order for display; sort only for analytics/time model | ✓ (scrub model enforces monotonic) |
| Names containing `:` or that are phone numbers | prefer the first `: ` after a known-sender prefix; format `+65 9xxx xxxx` nicely | ✗ |
| Multi-line messages, blank lines, very long messages | ✓ multi-line; long → "Read more" fold like WhatsApp | partly |
| Emoji-only messages (1–3 emoji) | WhatsApp shows them large without a bubble; counted with `Intl.Segmenter` graphemes so ZWJ families and flags count as one | ✓ |
| Media cap: "Include media" exports only recent files (guides cite ~10k messages with media, ~40k without, iOS size limits) | older media become `<Media omitted>`; a one-time banner explains it (remembered per chat) | ✓ |
| Android attachment whose name has spaces/brackets: `Week 3 (Statistics).pdf (文件附件)`, document name repeated as the caption line | recognised by WhatsApp's own "(file attached)" wording, 58 languages (lexicon `attach`); repeated name dropped | ✓ (L-27) |
| WhatsApp formatting `*bold*` `_italic_` `~strike~` ` ```mono``` ` (also inside notices: `*了解更多*`) | rendered with WhatsApp's boundary rules; snake_case / 2*3*4 untouched | ✓ (L-28) |
| Several exports of one chat (a friend's + your own, iOS + Android, EN + ZH, different clocks) | combined into one timeline (Phase 3.5) | ✓ |
| Duplicate / renamed media, `.opus` (Android) vs `.m4a` (iOS) voice | case-insensitive map ✓; audio player for both | ✓ |
| Animated stickers (.webp), GIFs exported as `.mp4` | autoplay-muted-loop for GIF mp4 | partly |
| Huge exports: >4 GB zip (ZIP64), zip-inside-zip, several chats at once | native ZIP reader must support ZIP64 + nested; multi-chat drop → library | ✗ (JSZip, single chat) |
| Encoding: UTF-8 BOM, UTF-16 | ✓ | ✓ |
| Time zones / DST in the same chat | display as written; never "fix" | ✓ |

## 3. Adding a real edge case (the durable workflow)

If the new line is an existing kind in a new language or app version, first
check whether WhatsApp's own strings already cover it (§4); the lexicon
usually has it. Otherwise:

1. Copy the line(s) from a real `_chat.txt` **including invisible characters**
   (use a hex view or copy straight from the file, not from a screenshot).
2. Anonymise names, numbers, places — keep the wording and punctuation exact.
3. Append to the right corpus folder (`tests/corpus/<platform>-<lang>-<topic>/_chat.txt`)
   and add the expected `kind` to `expected.json`; set `"source"` to e.g.
   `"real iOS 2.26.x export, zh-CN, 2026-11"`.
4. `npm run test:corpus` → fix the parser rule → `--strict` must pass.

When WhatsApp changes its export, that is exactly the loop: a new real line
fails the corpus, the parser rule is added, the corpus grows. See the
`whatsapp-format-watch` skill for the periodic web check.

## 4. Research (Phase 2, 2026-10-11) — sources and what each contributed

Lai's instruction: "search and give as many variations as possible so it works
on all platforms… everyone sees differently". Rather than guess wording one
language at a time, the viewer now embeds WhatsApp's own UI strings.

### 4.1 The lexicon (104 languages, iOS + Android)

| Source | Used for |
|---|---|
| [starkdmi/whats_json](https://github.com/starkdmi/whats_json) — `tool/patterns_generator/data`: WhatsApp iOS `Localizable.strings` (v22.24.81) and Android `strings.xml` (v2.8.4278) for ~100 locales; [`lib/src/patterns.dart`](https://raw.githubusercontent.com/starkdmi/whats_json/main/lib/src/patterns.dart) | the full-line strings for missed calls, group calls, deleted messages, media omitted (each media type), pending, live location; the opening words ("anchors") of the long security / encryption / business / disappearing notices. Only WhatsApp's strings were used; whats_json is GPL-3.0 and none of its code was copied. |
| whats_json's set of real public exports (counts only; no content copied) | which wordings actually occur in exports (e.g. "Missed voice call" in 330 files, "Waiting for this message" 108 lines, `null` 137 lines, security-code lines 1,109); which reported wordings do **not** occur (answered "Voice call, 12 min" lines: 0 of 476 files) |

Pipeline: `tools/lexicon/harvest.py` (kind → regex over the English source
string; picks the same string id in every locale) → `tools/lexicon/wa-lexicon.json`
(2,798 entries: 17 full-line kinds + 4 anchor kinds) → `npm run lexicon:embed`
writes it deflate-compressed (48 KB) between `/* @lexicon:begin */` and
`/* @lexicon:end */`. At start-up the app inflates it with the browser's
built-in `DecompressionStream` and builds one Aho–Corasick automaton
(DECISIONS.md). `npm run check` fails if the embedded copy and the JSON differ.

Refreshing it when WhatsApp ships new strings:
`python3 -I tools/lexicon/harvest.py <whats_json>/tool/patterns_generator/data tools/lexicon/wa-lexicon.json && npm run lexicon:embed && npm run check && npm run test:corpus -- --strict`.

| Kind (lexicon key) | Entries | Locales | Example (non-English) |
|---|---|---|---|
| `call:missed:voice` / `:video` | 155 / 158 | 104 | `Appel vocal manqué`, `Cevapsız sesli arama` |
| `call:missed:group-voice` / `-video` | 78 / 80 | 42 | |
| `call:started:group` | 82 | 42 | |
| `deleted:theirs` / `deleted:mine` | 203 / 114 | 104 / 102 | `Bericht verwijderd`, `Acest mesaj a fost șters` |
| `omitted:media` + 7 per-type (`image`, `video`, `audio`, `gif`, `sticker`, `document`, `contact`) | 58 + ~41 each | 42–62 | `<Fichier omis>`, `<Archivo omitido>` |
| `pending` | 79 | 104 | `En attente de ce message. Ceci pourrait prendre un moment.` |
| `location:live` | 58 | 62 | |
| anchors: `business-notice` / `encryption-notice` / `security-notice` / `disappearing` | 608 / 294 / 164 / 342 | 42–104 | |

Placeholders (`{}`, `%@`, `%1$s`) match any name. The lexicon is checked
*after* the hand-written EN/ZH table, so the table's `verified` / `strict`
rules always decide English and Chinese.

### 4.2 Hand-written table (`LINE_RULES`, EN + ZH) — verified vs unverified

| Kind | Verified wording | Unverified (strict = needs U+200E or detail) |
|---|---|---|
| call | `Missed voice/video call[, Tap to call back]`, `Missed group … call`, `X started a call`, `未接语音通话`, `未接视频通话`, `未接語音通話`, `未接視像通話`, `X 发起了语音通话`, `已開始通話` | `Voice call, 12 min` / `Video call, No answer` / `declined` / `busy` (strict); `语音通话，5分钟` (strict) |
| pending | `Waiting for this message. This may take a while.`, `正在等待此消息` | — |
| view-once | — | `view once photo/video/voice message omitted` (strict, needs "omitted"); `一次性查看的照片已忽略` (strict) |
| pinned | — | `X pinned a message`, `X 置顶了一条消息` (not strict: no ordinary message reads like this) |
| omitted | `null` (Android), `<Media omitted>`, `image omitted`, `<省略多媒体文件>` | `<媒体已省略>` (older / third-party wording, still accepted) |
| deleted | `This message was deleted`, `You deleted this message`, `此消息已删除`, `你删除了此消息`, `你撤回了一条消息` | — |
| business-notice | `This business uses a secure service from Meta…`, `This chat is with a business account` | ZH forms (the lexicon has the exact strings) |
| security / encryption | `Your security code with X changed`, `Messages and calls are end-to-end encrypted…`, `您与 X 的安全代码已更改`, `消息和通话已进行端到端加密` | — |
| disappearing | `X turned on disappearing messages`, `X updated the message timer` | — |

### 4.2a Watch list — wording expected, no real line yet (2026-11-27)

New WhatsApp features that may add lines to an export. Nothing is guessed in
code: when a real (anonymised) line arrives, it goes into the corpus and the
lexicon (§3), with a test.

| Feature | Where it may show | Expected handling |
|---|---|---|
| Group **message history** for new members (WhatsApp 2026: recent messages shared with someone who joins) | a notice such as "… shared recent messages" / messages marked as history | a notice kind (`EVENT_KINDS`), never speech; shared messages kept with their original sender and time |
| **Advanced Chat Privacy** (2025) | a notice that it was turned on/off in the chat; the export itself is refused by the app | notice kind; MANUAL §19 explains a chat that can't be exported |
| Voice-message transcripts (in the app) | possibly a transcript line after a voice note | text attached to the voice note, if it ever appears |

### 4.2b Inside a message (2026-11-24, `test:fidelity`)

| What | Export text | Shown as |
|---|---|---|
| mention (iPhone) | `@⁨Ana Lee⁩` — the name between U+2068 / U+2069 isolates | coloured "@Ana Lee" (the reader's name for her), opens her; an unknown isolated name is still a mention |
| mention (Android) | `@6591234567` | matched to the participant whose name is that number (+ spaces / dashes ignored; last 8 digits) |
| mention (plain) | `@Ana Lee,` | the longest participant name that ends at a word boundary — `@Bob` is not `@Bo`; `ana@example.com` is never one |
| non-contact | `~ Ana` / `~ Ana` as the sender (WhatsApp shows people not in the exporter's contacts so) | `~` greyed; avatar letter A |
| username (2026) | `@lai.user` as the sender | avatar letter L |
| formatting 2024 | `` `code` ``, lines `* x` / `- x`, `1. x`, `> x` | inline code, bullet / numbered list, quote (a leading `>` block with text after it is still read as a reply) |
| video note | `…PTV….mp4` (Android `PTV-2024…-WA0001.mp4`) | round video |

**Unverified (need a real export line — Lai, 2026-11-24):** `video note
omitted`, `Silenced voice call from unknown number`, `Missed voice call,
Click to call back`, how a group **event** is written, and a **permanently
pinned** message. Until a real line arrives they render as text; send one
(names removed) and it goes into the corpus + lexicon.

### 4.3 Other sources

| Source | Used for |
|---|---|
| [gesiscss/WhatsR](https://github.com/gesiscss/WhatsR) — [`inst/Languages.csv`](https://raw.githubusercontent.com/gesiscss/WhatsR/master/inst/Languages.csv), [`englishiosampm.txt`](https://raw.githubusercontent.com/gesiscss/WhatsR/master/inst/englishiosampm.txt), [`englishandroidampm.txt`](https://raw.githubusercontent.com/gesiscss/WhatsR/master/inst/englishandroidampm.txt) | per-platform layout of the same events (iOS: `‎` U+200E marker + `image omitted`; Android: `<Media omitted>`) and the language table of these words |
| [Pustur/whatsapp-chat-parser `src/date.ts`](https://raw.githubusercontent.com/Pustur/whatsapp-chat-parser/master/src/date.ts) | day-first vs month-first inference (>12 check, then decreasing-field, then change-frequency) |
| [joweich/chat-miner `chatparsers.py`](https://raw.githubusercontent.com/joweich/chat-miner/main/chatminer/chatparsers.py) | cross-check of the iOS/Android line prefixes and the U+200E handling |
| Export guides: [electronicsforu](https://electronicsforu.com/author/export-large-whatsapp-chats), [AirDroid](https://airdroid.com/quick-guides/export-whatsapp-chat), [PC-WELT](https://www.pcwelt.de/ratgeber/Whatsapp-Chat-exportieren-und-teilen-so-geht-s-11015467.html) | media cap (exports with media include only recent files; ~10k / ~40k message limits quoted), which media become "omitted" |
| [Smarsh: WhatsApp capture limitations](https://docs.smarsh.com/whatsapp-cloud-capture-limitations) | what "Waiting for this message" means (a message not yet decrypted; it can be exported in that state) |
| [tradingqna](https://tradingqna.com/t/emergency-exit-via-whatsapp-during-platform-outages-beta/185288?page=2), [WhatsApp Business privacy protections](https://whatsappbusiness.com/privacy-protections/) | what the business notice line means and when it appears |
| RFC 6350 (vCard 4.0) and the vCard 2.1 / 3.0 specs | contact card parser: line folding, QUOTED-PRINTABLE soft breaks + CHARSET, `item1.TEL` groups, `\,` escapes, several cards in one file |

**Real export check (2026-10-11).** Lai's own Android export (Chinese UI;
private — not in the repo, deleted after the check) confirmed: the line
format `18/05/26 14:23 - Name: text` (day first, 2-digit year, 24 h, no
seconds), the Chinese encryption notice ending in `*了解更多*`, the edited
marker ` <这条消息已经过编辑>`, and attachments as `name (文件附件)` with the
caption on the next line. It found L-27 and L-28.

Honest limits: the string snapshot is from 2022 app versions. Wording added
later (pinned messages, view-once in exports, answered-call lines, events,
channels) is still a guess and is marked unverified. A newer app may change
any of it; the corpus + lexicon refresh loop above is how it gets fixed.
