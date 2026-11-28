# WhatsApp Viewer-Zzz

**Your WhatsApp chats, on a big screen, looking like WhatsApp — in one HTML file.**
No account. No cloud. No install. No nonsense. Not even an internet connection.

<p align="center">
  <img src="docs/images/hero.png" alt="The viewer on a computer: the chat list on the left, a chat with a photo album, the time river at the bottom and This day on the right" width="100%">
</p>

WhatsApp's **Export chat** gives you a `.txt` file and a heap of photos named
`IMG-20240927-WA0042.jpg`. That's not a conversation — that's evidence. Drop the
export onto `whatsapp_viewer.html` and it turns back into the chat: bubbles,
albums, voice notes, replies, reactions, polls, calls, the lot. Then it lets you
do things the app never did, like jump to *any* day in eight years with four
keystrokes.

[中文简介 ↓](#中文简介)

## Get going in 30 seconds

1. In WhatsApp: open the chat → tap its name → **Export chat** → **Include media**.
2. Put the `.zip` on your computer (or phone).
3. Open [`whatsapp_viewer.html`](whatsapp_viewer.html) in a browser and drop the `.zip` on it.

That's it. Next time it's even faster: the chat is in the list on the left, one
click away.

## A quick tour

**It looks like WhatsApp, because it should.** Chats on the left, the
conversation in the middle, one header on top. Underneath, the **time river**:
one bar per month, taller when you two wouldn't stop talking, a ★ for every
bookmark. Click a month, you're there. Click the chat's name and **This day**
slides in: that day's photos, the same day in earlier years, your bookmarks and
notes.

<p align="center">
  <img src="docs/images/dark.png" alt="Dark theme: a poll, a location and a call shown as WhatsApp shows them" width="100%">
</p>

**It reads WhatsApp like WhatsApp does.** Polls with their votes, shared
locations, missed calls and 18-minute ones, albums, stickers, replies, @mentions,
`code`, lists, quotes, edited and deleted messages — recognised in **104
languages**, from iPhone and Android exports. You start with the panda; dark
mode is one switch away, because of course.

<p align="center">
  <img src="docs/images/cmdk.png" alt="Ctrl+K: type 2025-07 and go to 1 July 2025" width="100%">
</p>

**Ctrl+K (⌘K) is a time machine.** Type `2025-07` — you're in July 2025. Type
`noodles` — every time someone mentioned noodles. Type `photos`, `settings`, or
the name of another chat — it goes there. Your thumbs will thank you.

<p align="center">
  <img src="docs/images/immersive.png" alt="Immersive reading: only the chat, with a small dock at the bottom" width="100%">
</p>

**Press F to focus.** Everything that isn't the conversation politely leaves
the room. A small dock stays behind in case you need it. F or Esc brings the
furniture back.

<p align="center">
  <img src="docs/images/memories.png" alt="Memories: on this day, firsts and milestones" width="100%">
</p>

**Memories.** On this day in earlier years, your firsts (first message, first
photo, first call, first poll), milestones, the chat as a story month by
month, *our words* (the phrases only you two say), every day on a calendar,
collections of photos, voice notes, places and links — and a keepsake book you
can save as a PDF.

<p align="center">
  <img src="docs/images/phone-list.png" alt="On a phone: the chat list" width="32%">
  &nbsp;&nbsp;
  <img src="docs/images/phone-chat.png" alt="On a phone: a chat with an album and the time river" width="32%">
</p>

**On a phone too.** The same file, with a phone-shaped layout: your chats
first, a tap to open one, Back to return. It can also be installed as an app
that works offline.

## Everything else it does

| | |
|---|---|
| **Private, provably** | Zero network requests while it runs — no fonts, no CDN, no analytics, no "quick ping". Every automated test records the network and fails if anything tries to leave. Your export is never changed. |
| **Your chats, kept** | The list opens a chat with one click: its text (never its photos) stays in your browser on this device. ✕ forgets it. Nothing is ever uploaded. |
| **Big chats** | 123,000 messages open in under two seconds; 500,000 still scroll smoothly. Only what's on screen is drawn. |
| **Search** | Across years, in any language (Chinese and Japanese included), with a results panel you can sort and filter. |
| **Bookmarks** | Star a message, add a note, find it later — in the list, in the time river, in This day. |
| **Fix what it guessed** | Long-press (or right-click) anything the viewer got wrong — the sender, a call that was really a message, two names for one person, an album — and correct it. Every correction is a note on top of the export, and every one can be undone. |
| **Two exports, one chat** | Your friend's export (the years you lost) plus yours (since you reinstalled) → one timeline, no duplicates. |
| **A newer export** | Export the same chat again next year: your names, bookmarks and notes find their way back to it. |
| **Save it, properly** | Save the chat (or the days you choose) as a PDF, or as an **archive copy**: the original export plus a plain web page and text that open without this viewer — today, or in 2055. |
| **Looks** | Four themes, a panda or a pig (yes, really), 14 accent colours — all 168 combinations pass the WCAG 2.1 AA contrast check. Emoji look the same on every computer (Google's Noto, built in). |
| **Bilingual** | English and 简体中文, everywhere. |

## Questions people ask

**Does it upload my chats?** No. It doesn't even know where the internet is.

**Can it show messages I didn't export?** No — it's a viewer, not a psychic. If
WhatsApp left something out of the export (older media, for example), it says so.

**iPhone? Android? Windows? Mac?** Yes. Every automatic test runs in Chrome's engine (so Chrome and Edge are the safe bets); Safari and Firefox should be fine, but nobody has made them swear to it yet.

**Do I need to install anything?** A browser. You have one.

**What if I lose this file?** It's right here in this repository. Download
`whatsapp_viewer.html` again — your bookmarks and names are still in your
browser, and you can export a backup of them in Settings.

**Where's the manual?** Inside: the ⓘ button opens it, twelve short chapters
(one of them is called "When something goes wrong", which we hope you never
read). The full one — every feature, what it will never do — is
[`docs/MANUAL.md`](docs/MANUAL.md) (中文：[`docs/使用手册.md`](docs/使用手册.md)).

## 中文简介

**把 WhatsApp 聊天记录，原汁原味地搬到大屏幕上看——只需要一个 HTML 文件。**
不用注册，不用上传，不用安装，甚至不用联网。

WhatsApp 的“导出聊天”只给你一个 `.txt` 和一堆叫 `IMG-20240927-WA0042.jpg` 的照片。
把导出的 `.zip` 拖进 `whatsapp_viewer.html`，它就变回原来的聊天：气泡、相册、语音、
回复、表情回应、投票、通话记录，一样不少。

- **像 WhatsApp**：左边聊天列表，中间对话，底部是“时间之河”——每个月一根竖条，聊得多
  就高，书签是 ★。点聊天名字打开“这一天”：那天的照片、往年的今天、你的书签和备注。
- **Ctrl+K**：输入 `2025-07` 就到 2025 年 7 月，输入“面条”就找到所有提到面条的消息。
- **按 F 沉浸阅读**：其他东西都自觉退场，只留下聊天。
- **回忆**：那年今天、各种“第一次”、我们的专属用语、按月的故事、可以存成 PDF 的纪念册。
- **手机也能用**，还能装成离线应用。
- **隐私**：运行时零网络请求，每次自动测试都会检查。导出文件从不被修改。

应用里点 ⓘ 就是说明书，十二章，每章都很短（其中一章叫“出问题时”，希望你永远用不上）。完整说明见 [`docs/使用手册.md`](docs/使用手册.md)。

## For developers

```
whatsapp_viewer.html   the product — one self-contained file (built from src/; open this one)
src/                   the same code by section: styles/, markup/, scripts/ — edit here
app/                   the installable offline app around the same file
docs/                  manual (EN / 中文), architecture, decisions, edge cases, roadmap, handover log
tests/                 static checks, fixture generator, ~36 real-browser test suites, edge-case corpus
tools/                 build, WhatsApp-wording lexicon, Noto emoji, README screenshots
```

Needs Node ≥ 20 and Playwright's Chromium (for tests only — the viewer itself
has no dependencies).

```bash
npm run build        # src/ → whatsapp_viewer.html (byte-for-byte concatenation)
npm run check        # built file matches src/ + static checks (offline, i18n, no personal data)
npm test             # everything: static checks, lint and every browser suite
npm run bench        # 123k-message benchmark → tests/bench-history.jsonl
npm run screenshots  # regenerate the pictures above from made-up chats
```

The complete list of test suites, the rules every change follows and how the
code is put together: [`CLAUDE.md`](CLAUDE.md), then
[`docs/HANDOVER.md`](docs/HANDOVER.md) (newest entry first) and
[`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md). Tests only ever use made-up
chats — **never commit a real export.**

---

Not affiliated with WhatsApp or Meta. ~ Lai
