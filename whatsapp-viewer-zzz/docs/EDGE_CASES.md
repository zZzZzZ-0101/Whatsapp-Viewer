# Edge cases — render it the way WhatsApp would

Goal: a person scrolling their restored chat should never see something WhatsApp
itself would not show. Every line in `_chat.txt` gets a **kind**, and each kind
has one rendering rule. Status was measured on 2026-10-10 with
`npm run test:corpus` (8/23 correct).

> **Exact wording is the hard part.** WhatsApp does not document its export
> format, and the wording differs by platform, app version and phone language.
> The example strings below are from memory and public parsers and are marked
> UNVERIFIED until a real (anonymised) line confirms them. The corpus in
> `tests/corpus/` is the source of truth, not this table.

## 1. Message kinds (target model)

Parser output gains `m.kind` (one value below) and, where useful, `m.meta`
(e.g. `{ callType:'voice', outcome:'missed'|'answered'|'no-answer', durationMin }`).

| kind | Example export text (UNVERIFIED) | How WhatsApp shows it | Today |
|---|---|---|---|
| `text` | `Alex: see you later` | bubble on sender's side | ✓ |
| `media` | `<attached: 0001-PHOTO-….jpg>` / `IMG-2024…jpg (file attached)` | photo/video/doc bubble | ✓ (albums fixed 10-10) |
| `sticker` | `…STICKER….webp` | bare sticker, no bubble | ✓ |
| `omitted` | `<Media omitted>`, `image omitted`, `GIF omitted`, `null` | grey "media not in export" note | partly (`null` → bubble) |
| `deleted` | `This message was deleted`, `你已删除这条消息。` | 🚫 italic bubble on deleter's side | ✓ |
| `edited` (flag) | `… <This message was edited>` | "Edited" label next to time | ✓ |
| `call` | `Missed voice call, Tap to call back` · `Voice call, 12 min` · `Video call, No answer` · `未接语音通话` | call chip on the **caller's** side: 📞/📹 icon, outcome, duration | ✗ bubble / ✗ system |
| `business-notice` | `This business uses a secure service from Meta…` · `This chat is with a business account` | centred yellow info pill; chat header gets a business badge | ✗ bubble |
| `security-notice` | `Your security code with X changed. Tap to learn more.` · E2E notice | centred grey pill with 🔒 | partly |
| `system` | `X added Y`, `X left`, `X created group "…"`, `X changed the group name` | centred grey pill | ✓ |
| `pinned` | `X pinned a message` | centred grey pill with 📌 | ✗ bubble |
| `poll` | `POLL:` + question + `OPTION: … (n votes)` lines | poll card: question, options, vote bars | ✗ bubble |
| `location` | `Location: https://maps.google.com/?q=lat,lng` · `Live location shared` | location card (coords + "open in maps" link; no map tiles — offline) | ✗ bubble |
| `contact` | `<attached: Name.vcf>` | contact card (parse the .vcf: name, numbers) | media link |
| `view-once` | `view once voice message omitted` | ①-icon placeholder "View once" | ✗ bubble |
| `pending` | `Waiting for this message. This may take a while.` | grey italic placeholder | ✗ bubble |
| `event` | WhatsApp "Event" messages, disappearing-message timer changes, community / channel notices | centred pill | unknown |

Rules that follow from the table:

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
| Day-first vs month-first dates | ambiguous for days ≤12: infer from the whole file (any first field >12 ⇒ day-first) | ✗ assumes day-first |
| Year-first (`2026/1/29`), 2-digit years | ✓ | ✓ |
| Buddhist (+543) / Japanese era years, Arabic digits, RTL text | detect & normalise; render RTL with `dir="auto"` | ✗ |
| Out-of-order lines (clock changes, sent-offline) | keep file order for display; sort only for analytics/time model | ✓ (scrub model enforces monotonic) |
| Names containing `:` or that are phone numbers | prefer the first `: ` after a known-sender prefix; format `+65 9xxx xxxx` nicely | ✗ |
| Multi-line messages, blank lines, very long messages | ✓ multi-line; long → "Read more" fold like WhatsApp | partly |
| Emoji-only messages (1–3 emoji) | WhatsApp shows them large without a bubble | ✗ |
| Media cap: only ~the most recent 10k messages include files | older media become `<Media omitted>`; show a one-time explanatory banner | ✗ |
| Duplicate / renamed media, `.opus` (Android) vs `.m4a` (iOS) voice | case-insensitive map ✓; audio player for both | ✓ |
| Animated stickers (.webp), GIFs exported as `.mp4` | autoplay-muted-loop for GIF mp4 | partly |
| Huge exports: >4 GB zip (ZIP64), zip-inside-zip, several chats at once | native ZIP reader must support ZIP64 + nested; multi-chat drop → library | ✗ (JSZip, single chat) |
| Encoding: UTF-8 BOM, UTF-16 | ✓ | ✓ |
| Time zones / DST in the same chat | display as written; never "fix" | ✓ |

## 3. Adding a real edge case (the durable workflow)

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
