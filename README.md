# WhatsApp Viewer-Zzz

**Read your WhatsApp chats again — on a big screen, searchable, and just as they looked in WhatsApp. It's one HTML file.**

No account. No upload. No install. It doesn't even need the internet.

*English · [简体中文](README.zh-CN.md)*

<p align="center">
  <img src="docs/images/hero.png" alt="The viewer on a computer: your chats on the left, a conversation with a photo album in the middle, the time river along the bottom and This day on the right" width="100%">
</p>

WhatsApp's **Export chat** hands you a `.txt` file and a pile of photos called
`IMG-20240927-WA0042.jpg`. That's not a conversation; that's a filing cabinet.
Drop the export onto `whatsapp_viewer.html` and you get the chat back — bubbles,
albums, voice notes, replies, reactions, polls, calls, all of it — plus a few
things the app never gave you, like jumping to any day in eight years in four
keystrokes, or picking up exactly where you stopped reading last week.

## Start in 30 seconds

1. In WhatsApp, open the chat → tap its name → **Export chat** → **Include media**.
2. Save the `.zip` somewhere you can find it (your computer, or Files on a phone).
3. Open [`whatsapp_viewer.html`](whatsapp_viewer.html) in your browser and drop the `.zip` on it.

That's all. Next time it's one click: the chat waits in your list, and it opens
where you left off.

## What it's like

### It feels like WhatsApp, because it should

Your chats on the left, the conversation in the middle, the name on top. Your
messages on the right, theirs on the left. Polls with their votes, shared
locations, missed calls and 18-minute ones, albums, stickers, @mentions,
`code`, lists and quotes — recognised in **104 languages**, from iPhone and
Android exports alike.

<p align="center">
  <img src="docs/images/dark.png" alt="Dark theme: a poll, a shared location and a voice call, drawn as WhatsApp draws them" width="100%">
</p>

### The time river

Along the bottom runs a little bar chart of your whole history: one bar per
month, taller when you two wouldn't stop talking. Drag the slider and the chat
follows. Your bookmarks are ★ on the river — and when several land in the same
spot, they become one ★ with a number, so nothing ever piles up.

<p align="center">
  <img src="docs/images/river.png" alt="The time river: monthly bars, a ★ with a number where several bookmarks sit together, years written under the slider" width="100%">
</p>

### Find anything

Search reads the whole chat, not just what's on screen — in any language, and
it doesn't mind accents (`cafe` finds *café*) or typos ("Did you mean
*restaurant*?"). Or press **Ctrl+K** (⌘K): type `2025-07` to land in July 2025,
`noodles` for every noodle ever mentioned, or `settings`, `photos`, the name of
another chat.

<p align="center">
  <img src="docs/images/cmdk.png" alt="Ctrl+K: typing 2025-07 to go to July 2025" width="100%">
</p>

### Memories

A different real moment every morning — on this day, this week years ago, a
quiet ordinary day, the first time you said something you still say, a message
you kept coming back a month later — the same all day, never the same kind twice
running. On this day in earlier years. Your firsts — first message, first photo, first
call. The chat as a story, month by month. *Our words*: the phrases only you
two say — in English and Chinese alike, with everyday small talk left out. Every day on a calendar. Photos, voice notes, places and links in one
place. And a keepsake book of your bookmarks, ready to print or save as a PDF.

<p align="center">
  <img src="docs/images/memories.png" alt="Memories: today's memory and on this day" width="100%">
</p>

Every year as a story you step through at your own pace (*▶ Your 2025*). And
**the chat in numbers**: who says good morning first, who replies fastest, the
longest run of days, and what you say most — words in a dozen languages,
phrases, the messages you send again and again, emoji as you see them (skin
tones, flags), laughs in every spelling from *haha* to 哈哈哈 to *wkwk*, and
yes, *bla bla bla*.

<p align="center">
  <img src="docs/images/numbers.png" alt="What you say most: words, phrases, messages sent most, emoji and laughs, for the whole chat or each person" width="49%">
  <img src="docs/images/year.png" alt="A year in review, one card at a time: the busiest day" width="49%">
</p>

### Photos sent twice, quietly tidied

Exports are full of doubles — the same photo sent again, or forwarded back.
When the viewer is certain (the same file, or the same picture from the same
person seconds later), it simply shows it once and tells you how many it
tidied away. Look-alikes it isn't sure about, it asks about. Nothing is ever
deleted, and one click brings everything back.

<p align="center">
  <img src="docs/images/copies.png" alt="Photos sent twice: groups side by side, which copy stays, how alike they are, and Compare" width="100%">
</p>

### Make it yours

Settings come in five short pages — Reading, Look, Behaviour, Your data and
About — each with a plain sentence under every switch. Pick a theme, a panda or
a pig (yes, really), and any accent colour from the palette, including one of
your own. Every combination we ship keeps text readable (WCAG 2.1 AA).
You start on the green one with the panda; dark mode is one switch away.

<p align="center">
  <img src="docs/images/settings.png" alt="Settings, the Look page: themes, skins and the accent colour palette" width="100%">
</p>

### A manual you might actually read

The ⓘ button opens twelve short chapters, from *Welcome* to *When something
goes wrong* — which we hope you never need.

<p align="center">
  <img src="docs/images/manual.png" alt="The built-in manual: twelve chapters listed beside the page" width="100%">
</p>

### Press F to focus

Everything that isn't the conversation politely leaves the room. A small dock
stays in case you need it. F or Esc brings the furniture back.

<p align="center">
  <img src="docs/images/immersive.png" alt="Immersive reading: only the chat, with a small dock at the bottom" width="100%">
</p>

### On your phone, too

The same file, laid out for a phone: your chats first, a tap to open one, Back
to return. It can be installed as an app that works offline.

<p align="center">
  <img src="docs/images/phone-list.png" alt="On a phone: the chat list" width="32%">
  &nbsp;&nbsp;
  <img src="docs/images/phone-chat.png" alt="On a phone: a chat with an album and the time river" width="32%">
</p>

## Everything else

| | |
|---|---|
| **Private, provably** | Zero network requests while it runs — no fonts, no CDN, no analytics, no "quick ping". The browser itself is told to refuse any (a Content-Security-Policy), and every automated test records the network and fails if anything tries to leave. |
| **Your export, untouched** | Names, bookmarks, notes and corrections are your notes on top of it. There's no "delete everything" button, on purpose. |
| **Picks up where you stopped** | A chat reopens at the message you were reading last time. |
| **Big chats** | 123,000 messages open in about two seconds; half a million still scroll smoothly. |
| **Fix what it guessed** | Right-click (long-press) anything it got wrong — the sender, a call that was really a message, two names for one person, an album — and correct it. Every correction can be undone. |
| **Two exports, one chat** | Your friend's export (the years you lost) plus yours (since you reinstalled) → one timeline, no doubles. |
| **A newer export** | Export the same chat again next year: your names, bookmarks and notes find their way back. |
| **Keep it for decades** | Save the chat (or a range of days) as a PDF, or as an **archive copy**: the original export plus a plain web page and text that open without this viewer — today, or in 2055. |
| **Two languages** | Every screen in English and 简体中文. |

## Questions people ask

**Does it upload my chats?** No. It doesn't even know where the internet is.

**Can it show messages I didn't export?** No — it's a viewer, not a psychic. If
WhatsApp left something out (older photos, for example), it tells you so.

**iPhone? Android? Windows? Mac?** Yes. The automated tests run in Chrome's
engine, so Chrome and Edge are the safe bets; Safari and Firefox should be fine.

**Do I need to install anything?** A browser. You have one.

**What if I lose the file?** It's right here. Download `whatsapp_viewer.html`
again — your bookmarks and names are still in your browser, and Settings → Your
data makes a backup whenever you like.

**Is there a full manual?** Yes: [`docs/MANUAL.md`](docs/MANUAL.md) — every
feature, what it will never do, and what to do when something goes wrong.

## For developers

```
whatsapp_viewer.html   the product — one self-contained file (built from src/; open this one)
src/                   the same code by section: styles/, markup/, scripts/ — edit here
app/                   the installable offline app around the same file
docs/                  manual (EN / 中文), architecture, decisions, edge cases, roadmap, handover log
tests/                 static checks, fixture generator, ~40 real-browser test suites, edge-case corpus
tools/                 build, WhatsApp-wording lexicon, Noto emoji, README screenshots
```

Needs Node ≥ 20 and Playwright's Chromium (for the tests only — the viewer
itself has no dependencies).

```bash
npm run build        # src/ → whatsapp_viewer.html (byte-for-byte concatenation)
npm run check        # built file matches src/ + static checks (offline, i18n, no personal data)
npm test             # everything: static checks, lint and every browser suite
npm run bench        # 123k-message benchmark → tests/bench-history.jsonl
npm run screenshots  # regenerate the pictures on this page from made-up chats
```

The rules every change follows, the full list of test suites and how the code
fits together: [`CLAUDE.md`](CLAUDE.md), then [`docs/HANDOVER.md`](docs/HANDOVER.md)
(newest entry first) and [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md). The
tests and screenshots only ever use made-up chats — **never commit a real export.**

---

Not affiliated with WhatsApp or Meta. Made with care by Lai.
