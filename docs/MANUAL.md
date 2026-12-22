# WhatsApp Viewer-Zzz — User manual

*English · [中文版：使用手册](使用手册.md)*

This manual explains what the viewer can and cannot do, how it works, and how
to use every function. It is written for the person reading their own chats,
not for developers.

If you only want to start: open `whatsapp_viewer.html` in a browser, drop your
WhatsApp export (the `.zip` or its folder) on the page, and read.

---

## Contents

1. [What this is](#1-what-this-is)
2. [The boundaries — what it will never do, and its limits](#2-the-boundaries)
3. [How it works](#3-how-it-works)
4. [Getting your chat out of WhatsApp](#4-getting-your-chat-out-of-whatsapp)
5. [Opening a chat](#5-opening-a-chat)
6. [Reading the chat](#6-reading-the-chat)
7. [Finding things](#7-finding-things)
8. [Photos, videos, voice messages and files](#8-photos-videos-voice-messages-and-files)
9. [Bookmarks, notes and the Keepsake book](#9-bookmarks-notes-and-the-keepsake-book)
10. [Memories](#10-memories)
11. [Names, photos and "who is me"](#11-names-photos-and-who-is-me)
12. [When something is shown wrongly: corrections](#12-when-something-is-shown-wrongly-corrections)
13. [Photos the export contains twice](#13-photos-the-export-contains-twice)
14. [Two exports of the same chat: combining](#14-two-exports-of-the-same-chat-combining)
15. [Settings](#15-settings)
16. [Your data: where it is kept, backups, a new device](#16-your-data)
17. [On a phone, and the installable app](#17-on-a-phone-and-the-installable-app)
18. [Keyboard shortcuts](#18-keyboard-shortcuts)
19. [When something goes wrong](#19-when-something-goes-wrong)
20. [Numbers and limits at a glance](#20-numbers-and-limits-at-a-glance)

---

## 1. What this is

WhatsApp can export a chat as a text file plus its photos, videos and voice
messages. On its own that export is hard to read: one long text file and a
folder of files with numbers for names. This viewer turns it back into
something that looks and feels like WhatsApp — bubbles, photos in place,
voice messages you can play, replies, reactions, calls — on a computer or a
phone.

It is for anyone who wants to read a chat again outside the app — on a big
screen, searchable, with their own bookmarks and notes — without anything
leaving their device.

It is one HTML file. There is nothing to install and no account.

## 2. The boundaries

### What it will never do

- **It never sends anything anywhere.** No upload, no server, no analytics,
  no fonts or scripts from the internet, no update checks. It works the same
  with Wi-Fi switched off. (The only things that leave the viewer are links
  *you* click in a message, "Open in Maps", and links in Memories — they open
  in your browser, outside the viewer.)
- **It never changes or deletes your export.** The `.zip`, the folder and the
  files in it are only read. Everything you add (names, bookmarks, notes,
  corrections) is stored separately, as your own notes on top of the chat.
- **It never stores the chat itself.** The chat text and the full photos are
  read from your files each time you open them. That is why, to open a chat
  again, you pick its files again. (Only small previews of photos are kept for
  speed — see below.)
- **It has no "delete everything" button.** You can remove things you added
  one at a time (a bookmark, a photo you set, a background, a correction), but
  there is no bulk delete of chats or memories.

### What is kept in your browser (on this device only)

So that your additions survive closing the page, the browser keeps, per chat:
the names and photos you set, which side is "you", your corrections,
**your bookmarks together with the text of each bookmarked message**, your
notes, the Keepsake title and dedication, and a few counts (number of
messages, first and last date, when you last opened it). Settings (theme,
text size…) are kept too. None of it leaves the device unless you export a
backup yourself (see §16).

**The chat's text, so the list opens it.** So that a chat in the list opens
with one click, the viewer keeps the chat's text — the export's `.txt` file,
exactly as it is, **never its photos, videos or files** — in a separate place
on this device. It is **never in a backup** and never sent anywhere. Removing
the chat from the list (✕) removes its text too; what you saved (names,
bookmarks, notes) stays. With the text it keeps a count of how many messages
hold each of the chat's words and phrases (no messages, a few hundred KB at
most): **Our words** compares a chat with your other kept chats through these
counts, and they go with the text (✕). Settings → Your data shows how many chats are kept
and has **Keep chat text on this device** (on by default; turned off, new
chats are not kept and the list asks for their export again).

**Small photo previews, for speed.** When you look through photos (the
gallery, Collections, albums), the viewer keeps a small preview of each one
(at most 320 px wide, a few KB to a few tens of KB), each photo's size, and
the duplicate check's results — so photos open at once next time and nothing
jumps while they load. They are kept in a separate place on this device:
**never in a backup**, never sent anywhere, and a chat's previews are
**forgotten by themselves after 30 days** without opening it. Settings → Your
data shows how much is kept and has **Forget cached previews**. The chat
itself and the full-screen viewer always show the full photo from your export.

The viewer asks the browser to keep this storage permanently (Chrome decides
by itself; Firefox may ask you). If you clear your browser's site data, it is
gone — keep a backup.

### What it cannot do

- **It cannot get messages that are not in the export.** If WhatsApp did not
  include something, the viewer cannot show it. In particular, WhatsApp only
  includes media files for roughly the **most recent 10,000 messages**; older
  photos appear as "not included in this export".
- **It cannot read encrypted WhatsApp backups** (the `msgstore.db.crypt`
  files on Android or iCloud backups). Only the "Export chat" output.
- **It does not read text inside photos** (no OCR) and does not recognise
  faces. "Photos the export contains twice" compares pictures by their pixels
  only, on your device (§13).
- **The viewer's own screens are in English and Simplified Chinese.** The
  chat itself can be in any language; WhatsApp's own wording for calls,
  notices and so on is recognised in 104 languages.
- **Tested browsers.** It is made for current Chrome, Edge, Safari and Firefox,
  but the automated tests run in Chromium (Chrome/Edge). Safari, Firefox and
  old Android phones are not tested automatically.

## 3. How it works

In plain words, when you drop an export:

1. **Finding the chat.** The viewer looks through the files you gave it. A
   `.zip` is read with a built-in ZIP reader (ZIPs inside ZIPs up to 3 levels
   deep); nothing is unpacked yet. The chat is the `.txt` named like a chat
   (`_chat.txt`, `WhatsApp Chat with …`, `聊天…`), or else the largest `.txt`.
2. **Reading the text.** UTF-8 and UTF-16 files are understood, and older Chinese encodings (GBK, Big5). Each line
   is recognised as iPhone (`[date, time] Name: text`) or Android
   (`date, time - Name: text`) format, with any date order, 12- or 24-hour
   clock, and Chinese time words (上午, 下午, 晚上…). Whether dates are written
   day-first or month-first is worked out once for the whole file.
3. **Understanding each line.** Every line gets a *kind*: a message someone
   wrote, a call, a WhatsApp notice (encryption, someone joined…), a poll, a
   location, a contact card, a deleted message, media that is missing… Event
   lines are never counted as someone speaking: they are left out of search,
   statistics and Memories.
4. **Showing it.** Only the part of the chat near where you are reading is
   built on screen (a "window" of at most a few thousand rows), so even a chat
   of hundreds of thousands of messages scrolls smoothly. Photos are taken
   out of the ZIP the first time they come near the screen, and their space is
   kept so the chat does not jump while you read.
5. **Your additions.** Names, bookmarks, corrections and so on are stored in
   the browser's own database, keyed by the chat (its people and first date)
   and by a fingerprint of each message — so they find their message again in
   a newer export of the same chat.

Everything happens inside the page. A 123,000-message chat opens in about two
to three seconds on an ordinary computer.

## 4. Getting your chat out of WhatsApp

In WhatsApp on the phone that still has the chat:

- **iPhone:** open the chat → tap the name at the top → **Export Chat** →
  **Attach Media** (or **Without Media**) → save to Files, or send it to
  yourself.
- **Android:** open the chat → ⋮ → **More** → **Export chat** → **Include
  media** (or **Without media**) → save or send it to yourself.

You get a `.zip` (iPhone) or a `.txt` plus files (Android; often also a
`.zip`). Keep it somewhere safe. Give the viewer the `.zip` as it is, or the
folder you unpacked it into.

"Include media" is what makes photos, videos and voice messages appear. Even
then, WhatsApp leaves out media older than about the last 10,000 messages.

## 5. Opening a chat

### The first page

- On a computer (1000 px wide and more) it looks like WhatsApp on a computer:
  the **list of your chats** on the left with a narrow rail of buttons
  (**Chats**, **＋ open an export**, **ⓘ**, **⚙**), and in the middle one
  card to open a chat, with the three steps to export one from WhatsApp.
  The list stays there while you read, so another chat is one click away.
- On a phone it starts with your chats, then the card to open a new one.
- **Drop** the `.zip` or the export folder anywhere on the page, or use
  **Choose folder** / **Pick ZIP**. You can pick several ZIPs at once.
- **ⓘ** (top right) opens "How this viewer works" — this manual's short
  version, in twelve chapters (Welcome, Opening a chat, Reading & moving
  around, Finding things, Bookmarks & notes, Memories, Photos & files, People
  & corrections, Look & settings, Your data & privacy, Keyboard shortcuts,
  When something goes wrong). Pick one from the list (on a phone, the tabs on
  top), or use ‹ › under each page. Once a chat is open it is in the **⚙**
  menu as **How this viewer works**.
- While it opens you see the mascot and a progress pill (looking through
  files, reading, building the search index…).

### The chat list

The list shows every chat you have opened in this browser, with its photo,
name, number of messages, bookmarks and when you last opened it. The chat
that is open is marked.

- **Click a chat** to open it. Its text is kept on this device (§2), so it
  opens at once, without picking any file. Its photos and videos are not
  kept: a note under the header says so, with **Choose the export** — pick
  the same `.zip` or folder and they are back, with everything you saved.
  **In Chrome and Edge on a computer** the viewer can also remember *where*
  the export is (the folder or `.zip` you dropped, or chose with **Choose
  the export**) — only its place, never a copy of the files, and only to read
  them. Such a chat opens **with its photos**; if the browser wants to ask
  first, the note offers **Open with photos** (one click; answer "Allow on
  every visit" and it won't ask again). If the export was moved or renamed,
  choose it again. Removing the chat from the list (✕) forgets its place.
  A chat whose text is not kept (kept before this version, or with **Keep
  chat text** turned off) says "choose its export to open" and asks for it.
- **📌 Pin** keeps a chat at the top. 📌 and ✕ appear beside the chat's text
  when you point at it (always on a touch screen); a pinned chat keeps a
  small 📌. When it was last opened is on the right of its name.
- **✕** removes the chat from the list, and the text kept for it. What you
  added (names, bookmarks, notes, corrections) is not deleted: open the chat
  from its export again and it all comes back.
- With three or more chats, a filter box finds a chat by name.

**A newer export of the same chat.** A later export of a chat often starts
later than the one you opened before (WhatsApp leaves out the oldest
messages; someone joined or left the group), so the viewer cannot tell by
itself that it is the same chat. When it finds messages that are in both —
the same date, time, sender and words — it asks, under the chat:

> This looks like the same chat as one you opened before — *name*, opened
> *when*. Saved there: *14 bookmarks, 3 corrections, names and photos*.
> Use it here?

- **Use it**: the chat opens again with everything you saved there — names,
  photos, bookmarks and notes (each on its own message), corrections, the
  Keepsake. Bookmarks you made in the newer export before answering come
  along. Both exports then share one card in Recent chats and one set of
  saved things; opening the older export still works, and a bookmark on a
  message it doesn't have is kept, not lost.
- **It's a different chat**: nothing changes, and you are not asked about that
  chat again.
- **Not now**: you are asked again the next time.
- Changed your mind? **My corrections → What the viewer worked out by itself**
  shows "This export uses what was saved for *name*" with **Not the same
  chat**, which undoes it. Nothing is deleted either way.

It only asks when the earlier chat has something you saved. Two exports
combined into one timeline (§14) are not offered.

### A drop with more than one chat

If the files contain several chats, **Which chat?** lists them. Pick one. You
can switch with the **Switch chat** button (two speech bubbles) in the header
until you close the page. If they are exports of the *same* chat (for example
yours and a friend's), use **These are the same chat — combine all** (§14).

### "Which one are you?"

Often a chat was exported by the other person, so the viewer cannot know which
side is you. The first time, a banner asks **Which one are you?** with a
button per person, and **None of these — I'm just reading** (everything then
shows on the left). Your answer is remembered. You can change it any time with
**⇄** in the header.

## 6. Reading the chat

### The header

- **Photo and name** — click either to open **This day**: a panel about the
  day you are reading — how much was said, its photos (tap one to open it),
  the same day in earlier years (tap one to go there), your bookmarks of that
  day with their notes, and under them this chat's numbers and **Contact
  info…** / **Group info…** (§11). It follows you as you read. On a computer
  it sits beside the chat (on a very wide screen it opens by itself, and
  remembers if you close it); on a phone it covers the screen and Back closes
  it. With the keyboard: Tab to the name and press Enter. ⚙ → **Contact or
  group info** opens the dialog directly.
- Under the name: number of messages, days and media files; in a group, the
  members.
- **Search** is in the same header, between the name and the buttons (on a
  phone, under the name). Everything about searching is in §7.
- On a wide screen the chat list stays on the left (see "The chat list").
  The wallpaper fills the rest; messages keep to the column width set in
  Settings. A message longer than ~18 lines folds with **Read more**.
- On a phone or a narrow window, **‹** at the left of the header goes back to
  the chat list, and so does the phone's Back.
- Buttons — four, kept simple: **Gallery**, **Memories** (heart),
  **Bookmarks** (★) and **⚙**. The ⚙ menu holds everything that isn't
  reading: **Settings**, **Which side is me** (⇄), **Switch chat** (only when
  you dropped several chats), **Contact or group info**, **Save chat as PDF…** (§9), **How this viewer
  works**, then **Refresh chat
  view** (rebuilds the visible part if something ever looks stuck) and **Load
  a different chat** (reloads the page). Esc or a click outside closes it.
  Before a chat is open, ⚙ is simply Settings.

### Moving around

- **Scroll** as in WhatsApp. The chat opens at the newest messages.
- **The timeline** (the slider at the bottom, where WhatsApp has its typing
  box) runs from the first to the last day. Drag it and the chat follows; a
  label shows the date and time. It also works with the arrow keys.
- **The time river** above the slider: one bar per month, taller when more was
  said, the month you are reading in colour, a thin line where a year begins
  (the year is written under the slider) and a **★** for your bookmarks.
  Bookmarks close together share one ★ with how many — **★7** — so they never
  pile up; click it for the list of them. Hover a bar for the month and its
  numbers; click a bar to open that month, or a ★ to open that message. By keyboard
  it is one Tab stop: ← → move between months, Home / End go to the first or
  last, Enter opens it.
- **Ctrl+K** (⌘K on a Mac, or ⚙ → **Search or jump…**) opens one box for
  everything: type a date (`2024-09-27`, `2024年9月`, or `27/9/2024` in the
  chat's own day/month order) to go there, a word to search the chat, a chat's
  name to open it, or what you want — "photos", "settings", "PDF". ↑ ↓ to
  choose, Enter to go, Esc to close.
- **Immersive reading** — press **F** (or ⚙ → **Immersive reading**): the list,
  the header, the timeline and This day step aside, and only the chat stays,
  with its name in a small chip and a dock at the bottom (search or jump,
  photos, Memories, bookmarks, ✕). **F** or **Esc** brings everything back.
- At the top of the chat, a small floating strip shows the date and the first
  visible message — always in the same place.
- **Jump to date** (the date box at the right end of the timeline) opens the
  nearest day that has messages. (The empty date
  box, e.g. "dd/mm/yyyy", is drawn by your browser in your computer's
  language; the viewer cannot change it.) On a phone it is in the ⚙ menu —
  **Jump to a date…** — so the chat keeps more of the screen.
- **↓** (bottom right) takes you back to the newest message.
- After jumping in from Memories, a **Back to Memories** pill takes you back
  to the same place in Memories.

### What you see

- **Your messages** on the right, everyone else's on the left. In groups each
  person has their own colour and their name on the first bubble of a run.
- **Formatting** as in WhatsApp: `*bold*`, `_italic_`, `~strikethrough~`,
  ```` ```monospace``` ```` and `` `inline code` ``; lines that start with
  `* ` or `- ` are a bulleted list, `1. ` a numbered list, `> ` a quote.
  Links are clickable and open in your browser.
- **@mentions** are shown as in WhatsApp — in colour, with the name you gave
  the person — and a tap opens that person. Someone not in the exporter's
  contacts appears as **~ Name** (the ~ greyed); a WhatsApp username
  (`@name`) and a phone number work too.
- **Video notes** (WhatsApp's round video messages) are shown round.
- **Short emoji-only messages** (1–3 emoji) are shown large.
- **A character this device has no font for** — usually a rare Chinese
  character such as 𠮷 — is shown as a small dashed box with its code
  (`U+20BB7`) instead of an empty square. Nothing is lost: the character is
  still in the message, and copying the message keeps it. Tap it for a
  short explanation; a device with a fuller font (for rare Chinese
  characters, e.g. one with Noto Sans CJK or BabelStone Han installed) shows
  the character itself. (In Firefox and Safari the browser's own box
  already shows the code, so the viewer leaves it as it is.)
- **Edited** and **deleted** messages are marked as WhatsApp marks them.
- **Replies** show the quoted message above; click it to go to the original
  (when it can be found nearby).
- **Reactions** show under the bubble; hover to see who reacted.
- **Calls** show as a small card: missed / voice / video / group, with the
  duration or why it was not answered.
- **Notices** (encryption, someone joined or left, disappearing messages,
  pinned messages, business account) are centred grey lines.
- **Polls** show the question, each option with its votes, and the total.
- **Locations** show a pin, the place and coordinates, and **Open in Maps ↗**
  (opens outside the viewer). No map is loaded.
- **Contact cards** show names, numbers and e-mails.
- **Photos** appear in place; several photos in a row without captions are
  shown as an **album** (a grid with "+N"). Videos and voice messages play in
  place. Documents show a card to open or save.
- **Missing media** says why: not included in this export, not found among
  the dropped files, could not be read from the ZIP, or the browser cannot
  display it (for example HEIC photos in most browsers).
- A one-time note explains when WhatsApp left older media out of the export.
- **Dates** between days are written in the viewer's language
  (Jan 5, 2024 · 2024年1月5日).

## 7. Finding things

### Search

Type in **Search messages…** — it searches as you type, through every
message's text and the sender's name, ignoring upper/lower case, accents, and
Simplified ⇄ Traditional Chinese (powered by an embedded offline OpenCC table).
It finds any character: Chinese, emoji (even a family emoji or a flag), Arabic,
Hebrew, and accented letters typed either way. Matching words are highlighted
in place without removing `*bold*` formatting or clickable links.

- **Enter** / **Shift+Enter** (or the arrows) go to the next / previous match.
  **Esc** in the box clears the search.
- **Ctrl+F** (⌘F on a Mac) in a chat goes to this search box. The browser's
  own Find would only see the part of the chat that is on screen.
- **Query operators** you can type:
  - `from:Name` (or `from:"Full Name"`) — messages from one person;
  - `has:photo`, `has:video`, `has:voice`, `has:link`, `has:media`, `has:doc`, `has:sticker`, `has:poll`, `has:location`, `has:contact`;
  - `before:YYYY-MM-DD`, `after:YYYY-MM-DD` (or `YYYY-MM`, `YYYY`);
  - `is:bookmarked` — only bookmarked messages;
  - `"exact phrase"`, multi-word AND (`coffee morning`), `-exclude` (`coffee -decaf`), and `OR` (`latte OR matcha`).
- **Time River heatmap**: while searching, months on the bottom timeline that
  contain hits light up in gold — click a lit month to jump straight to its
  first match.
- **Word suggestions** and **"Did you mean…?"** appear when typing or when a
  one-word search finds no exact hit (supporting accented and folded words).
- **Cross-chat search**: type two or more characters in the chat-list search
  box (or choose **Search all kept chats** in Ctrl+K / ⌘K) to search messages
  across all chats kept on this device and jump directly to a match.
- Calls, notices and hidden photo copies are never found — they are not
  something someone said. An album counts as one result.

### The results panel

When there are matches, a panel opens beside the chat (turn this off in
Settings → **Show search results panel when typing**). It lists every match
with a line of context. Sort by oldest, newest, **Most relevant** (BM25
relevance ranking), longest or shortest; filter by sender, type (text, photos,
videos, audio, links), or a **From / To date range**. Click a result to go
there. Drag the panel's edge to make it wider; double-click the edge to reset.
To close the panel, clear the search.

On a phone the results cover the chat. Tapping one closes them and shows the
message; **← Back to results** brings the same list back. Clicking a quoted
reply in the chat likewise offers **← Back to reply**, and **Alt+← / Alt+→**
steps backward and forward through your jump history.

### Other ways to find

- **Jump to date** and **the timeline** (§6).
- **Memories → Days**: a calendar of the whole chat; click a day (§10).
- **Memories → Our words** and the **word cloud** in Numbers: click a word or
  phrase to search for it.
- **The gallery** for media only (§8).

### Asking an AI about part of the chat: Copy for AI

The viewer never talks to an AI itself. If you want to ask one (for example
"what did we decide about the trip?"), it prepares the text for you to paste
into the AI you already use:

- right-click / long-press a message → **Copy for AI…** (that message and up
  to 20 before and after it);
- Memories → On this day → **Copy this day for AI…**;
- the search results panel → **Copy these results for AI…**.

A preview shows **exactly** the text that will be copied. By default people
are called Person A, Person B… (their full names, first names and the names
you typed in are all replaced). E-mail addresses, phone numbers, the digits in
links, places, contact cards and file names are always left out; photos and
voice messages become `<photo>`, `<voice message>`… You can untick **Hide
names**, and you can edit the text. **Copy** copies what you see; nothing is
kept afterwards. At most 2,000 messages or 200,000 characters go at once.

Remember: whatever you paste into an online AI is sent to that company. Read
the text once before you send it.

## 8. Photos, videos, voice messages and files

### The photo viewer

Click a photo in the chat to see it full-screen. **←** / **→** step through
every picture in the chat; **Esc** or a click outside closes it. The title
shows who sent it (with the name you gave them) and when.

- **Zoom, pan & rotate**: use `+` / `-` / `0`, the toolbar buttons, mouse
  wheel, double-click (`1× ↔ 2.5×`), or two-finger pinch to zoom up to `5×` and
  drag to pan; press `R` to rotate 90°. On touch screens at `1×`, swipe
  left/right to change photos or swipe down to close.
- **Photo details (EXIF)**: press `I` (or click the info icon) to inspect
  sender, sent date, dimensions, file size, and camera EXIF metadata (camera
  model, date taken, focal length, aperture, shutter speed, ISO — parsed
  entirely offline).
- **Filmstrip**: a thumbnail strip along the bottom lets you jump quickly to
  nearby photos.
- **Locate in chat** jumps to the message.
- **Download** saves the file (with a save dialog in Chrome/Edge, otherwise to
  Downloads).
- Settings → **Jump to the photo in the chat when I close it**: when on,
  closing a photo you opened from the chat moves the chat to that photo.

### Videos, GIFs and voice messages

- **Voice notes** play inside a WhatsApp-style waveform card with click/keyboard
  scrubbing, `1× / 1.5× / 2×` speed toggle, automatic playback of consecutive
  voice notes, hardware media-key support (Media Session), and a floating
  mini-player bar so you can keep scrolling while listening.
- **GIFs** exported by WhatsApp as `.mp4` play inline in a muted loop with a
  `GIF` badge (click or press Enter to pause/resume; paused automatically if
  Reduced Motion is enabled).
- **Videos** play in place. From the gallery, videos and audio open in a player
  with **Locate in chat** and **Download**.

### Albums

Click an album to see all its photos with "k / n"; click one to view it
large.

### The gallery

The **Gallery** button shows every media file in the chat. Filter by Photos,
Videos, Stickers, Audio or Docs; sort by newest, oldest or type. Switch between
the **Square** grid and **Justified** uncropped rows; multi-year chats show a
year jump bar along the top. Arrow keys move between tiles; Enter opens.

**Select** lets you tick several files (hold **Shift+Click** to select a range)
and **Download** them as one `.zip` (made on your device; files missing from
the export are skipped).

## 9. Bookmarks, notes and the Keepsake book

### Bookmarking

- On a computer: hover a message and click **☆**.
- On a phone: long-press the message → **Bookmark**.
- Keyboard: **B** bookmarks the message in the middle of the screen (not
  while typing, and not while a panel such as Memories or Settings is open).
- In Memories: **♡** on any memory.

### The ★ list

**★** in the header lists this chat's bookmarks. Sort by when you bookmarked
or by chat date. Each shows the sender, date, text or photo, and your note.
Click to go to the message; **×** removes the bookmark. Changed your mind?
**Undo** in the notice that appears puts it back with its note. Un-starring a
bookmark that has a note offers Undo too.

**Notes & `#tags`:** click **＋ add a note** (or an existing note), write, and press
Enter or **Save** (Esc cancels). Any `#tag` word inside a note (for example `#trip`
or `#recipe`) automatically becomes a filter pill at the top of the panel, alongside
a live search box that filters by message text, note, sender or date.

**Markdown export:** click **Markdown** in the filter bar to save the visible (or
all) bookmarks and notes as a clean `.md` file for Obsidian, Notion, or plain text.

**Save bookmarks as JSON / Restore bookmarks from JSON** move bookmarks
between devices or versions. Restoring matches each bookmark by date, time,
sender and the start of the text, adds them, and never overwrites a note you
already have.

Bookmarks follow their message: in a newer export of the same chat, or in a
combined chat, they find it again. Bookmarks on messages that are not in the
export you opened are kept, not lost.

### Selecting several messages & reply threads

- **Select messages:** right-click (or long-press) any message → **Select messages**
  to highlight multiple bubbles (use **Shift+Click** to select a range; **Esc** or
  **Cancel** exits). The floating action bar lets you **Copy text** as a clean
  transcript, **Copy for AI…**, **Save as PDF**, or **Bookmark all** (with Undo).
- **Reply threads:** whenever a message has two or more direct replies, a small
  **↳ N replies** chip appears beneath the bubble. Clicking it opens the **Replies**
  drawer showing the original message and every reply in order; click any entry to
  jump straight to it in the chat.

### The Keepsake book

**Memories → Keepsake** turns your bookmarks into a small book: a cover (a
title, the dates, a dedication you write), then the bookmarked messages by
year, with photos and your notes. Untick **In the book** to leave one out.
**Print or save as PDF** opens the print dialog — choose "Save as PDF" to
keep a file. Every other Memories page can be printed the same way.

### The whole chat as a PDF

**⚙ → Save chat as PDF…** makes a PDF of the chat as it looks: bubbles,
colours, date dividers, who said what. Choose **the whole chat**, **from one
day to another**, **bookmarked messages only**, or **selected messages** (when
opened from the multi-message selection bar), and whether it looks **as
on screen** or on **light paper** for printing. A photo, video, voice message
or file is a small labelled card (an album is one card: "Album · 4 photos").
The window shows the first page roughly, how many messages and about how many
pages.

- **Download PDF** makes the file on this device. Its pages are pictures, so
  every script and emoji shows as on screen, but the words cannot be selected
  or searched. More than 2,000 messages are saved in parts of 2,000: the
  dialog says "Part 1 of 3", **Next part ›** / **‹ Previous part** move
  between them, each file is named by its part, and after a download the
  dialog stays open on the next part.
- **Print…** opens the print dialog: choose **Save as PDF** there for a PDF
  whose words you can select and search.

Nothing leaves your device either way.

## 10. Memories

The **heart** button opens Memories. It reopens where you left it. Clicking
any message, card or day in Memories takes you to it in the chat, with a pill
to come back.

Everywhere in Memories: **♡** keeps a memory (adds a bookmark), **✕** hides
it (undo in My corrections). Calls and notices never count. Periods you
hid (§12) are left out.

Files are shown as they look: a photo or sticker is its picture, a video plays
in place (a GIF, which WhatsApp exports as `.mp4`, loops silently as in
WhatsApp), and a voice message has **▶**. That holds in Firsts, On this day
and the Rewind cards; the lines around a Rewind card name a file as "📷 Photo",
"✨ Sticker", "🎤 Voice message". A click on a playing video stays in Memories;
anywhere else on the card goes to the message.

- **Today** — first **Today's memory**: one real moment, different every
  morning and the same all day. It comes through a different window each day —
  *on this day*, *this week years ago*, *a day that mattered*, *a first*, *a
  photo from a month*, *the first time you said …* (a phrase that keeps coming
  back, with how often since), *a quiet day* (an ordinary exchange — most of a
  life is ordinary days), and *kept, coming back*: a message you kept with ♡
  returns about a week, a month, three months and a year later, then every
  year. Never the same kind two days running, and nothing comes back until
  everything else has been shown. **Another memory** shows the next one,
  **✕** hides it for good. Then *On this day* (today's date in earlier years,
  or the nearest day within three — a week when that is empty), with
  **Another day** to pick a date. In December and January, **▶ Your {year}**
  opens the year in review. **Your chat at a glance** holds **Firsts**,
  **Milestones** and **Important days** (days with far more messages than
  usual, labelled with 1–2 topic words — right-click a topic to search or
  hide it); it remembers whether you left it open. Then **Rewind**: random
  moments, with **Shuffle**.

  *Why it changes:* a page that looks the same every morning stops being
  read after a few weeks. So Memories changes what it shows, not what is
  true: every moment is a real message, the numbers never move, and there are
  no streaks, badges or reminders. Settings → **Memories show something
  different each day** off brings back a page that stays the same.
- **Story** — the chat month by month: how much was said, a word of the
  month, a photo and a line someone wrote, plus the month's important day and
  top topic when one stood out. The numbers never change, but the
  photo and the line do — **a different real moment each day**: from the
  month's busiest days, from this same date in that month, or one of its
  "firsts" (a small label says which). The wall stays the same all day, and
  moments you have already seen come back only after the others. **📌** keeps
  a line for its month; **✕** hides a moment for good. Settings → **Story shows
  different moments each day** off brings back the fixed wall (the longest
  line of the busiest day). Nothing is ever made up: every line is a real
  message you can tap to see in the chat. Each year's heading has **▶ Your
  {year}**: the **year in review**, one card at a time — the year in
  numbers (a dot for every day you talked), its first message, **when you
  talk** (a 24-hour clock and your busiest weekday), the month that talked
  most, **a guess**: which word did you say most that year? (four of the
  year's own words; your answer is remembered), the word of each month, your
  emoji, the busiest day, the longest run of days in a row, **the way you
  talk** (night owls, early birds, quick repliers, storytellers… — each with
  the number that earned it), the day that mattered most, **you two** (who
  starts conversations, who replies faster, who writes longer; a tie — or
  less than 5 % between you — says "Even"), photos, the year beside the one
  before (per day when the chat covers only part of either year — it began
  in October, or the year is not over — and it says which year is short),
  the last message, and
  the whole year **on one page** — **Save picture** makes a 1080 × 1350
  image of it on your device. The year wears your theme — its background,
  its cards, your accent where Memories uses it — with your panda or pig and
  its doodles if you chose a skin; each card has its own layout and doodle,
  and with motion on the year rises digit by digit, the count arrives as a
  sent message whose ✓✓ turn blue, and each doodle draws itself in. It never moves by itself: **›** / **‹**, a tap on the right or left
  of the card, a swipe, **→ ← Space Home End**; **Esc** closes it. The photos
  and lines are drawn afresh each time; **Save as PDF** prints every card.
  "Open this day" goes to the chat, and **Back to Memories** returns to the
  same card. Ctrl+K → "year" finds it too.
- **Our words** — phrases that keep coming back (ranked against everyday
  English and Chinese so your own phrases and nicknames rise above generic
  small talk), the words of each year, and what each person says more than
  anyone. Everyday language is known word by word, not phrase by phrase, so
  when your other chats are kept on this device (with other people, about a
  thousand messages in all), the phrases are also compared with those: what
  you say everywhere ("on my way", 我先走了) is left out, and a line under the
  list says how many chats it was compared with. Each phrase explains why it is
  listed, and only with what was counted: "hardly ever in your other chats",
  "3.2× more than in your other chats", who says it most; a word "4.5× more
  than everyday English" (never above 100× — past that, "over 100×"), or "not
  among the 5,000 commonest English words". In bilingual chats,
  **All / 中文 / English** pills let you read both languages balanced together
  or one at a time. Worked out off the main thread on your device. Click one
  to search for it; **✕** removes it immediately from every Memories view.
- **Days** — a calendar of every day, darker where more was said. Click a day
  (or Tab to the calendar and press Enter) to read it right there: up to six
  of its messages, **‹ ›** to the day before or after that has messages,
  **A random day**, and **Open this day** to go to it in the chat. In the
  calendar **← →** move a day, **↑ ↓** a week, **Home / End** to the first
  and last day.
- **Collections** — all photos by month, voice messages (play here), places,
  and links by website.
- **People** — groups only: each person's share, first message, busiest year,
  who they reply to most, and their phrases.
- **Numbers** — starts with **The chat in numbers**: big tiles for the
  messages and days, the longest run of days, the busiest day, the favourite
  hour, who says the first word of the day, the quickest reply, laughs,
  calls (answered ones, with their length), the longest message, words (in
  pages of a book) and media; a tile with a date opens that day.
  **What you say most** shares the same offline engine (**MemCore**) as Our
  words, Chapters, Story, Today, and Year in review — for the whole chat or
  each of the three people who wrote most, with **All / 中文 / English** filter
  pills when a chat uses both languages. Every list here is in **count
  order** — the number of messages that say it (said five times in one
  message, it counts once) — with Chinese and English together in one list,
  the way you said them; the **中文 / English** pills only leave the other
  language out:
  - **Words** — without grammar words (the, and, you, 我们, 这个, 但是 … — a
    short list written out in the engine, not guessed), laughs, numbers,
    single letters or single Chinese characters; words of three and four
    characters stay whole (马拉松, 红糖姜茶), and the forms of an English word
    are one word, shown the way you said it most ("finished" for finished ·
    finish · finishing); spellings and abbreviations the chat uses
    interchangeably ("tmr / tmrw / tomorrow", "soooo / so", "tapau / dabao",
    "謝謝 / 谢谢") are merged into one entry with **≠ Not the same word** to
    split any pair back apart.
  - **Phrases** — 2 to 4 words that go together ("on my way", "see you
    tomorrow", "我们去老地方"), counted once per message; a shorter phrase that
    mostly lives inside a longer one gives way to it.
  - **Sent most** — whole messages sent again and again ("ok", "good night"),
    whatever the case or punctuation.
  - **Emoji** — as the picture you see: a skin tone, a flag, a family or 1️⃣
    is one emoji; **Sent together** shows the combinations ("🙏🏻❤️", "😂😂😂").
  - **Expressions** — **laughs** in every spelling (haha, hahahaha, 哈哈哈,
    lol, lmao, 😂, ㅋㅋ, wkwk, jaja, kkkk, 555, xD, ههه…) and how many;
    **crying** (TT, QAQ, 555, 呜呜, huhu); **said again and again**
    ("bla bla bla", "bye bye", "好好好"); **stretched out** ("sooo", "noooo");
    **little words** (lah, leh, lor, 啦, 吧, よ…).

  Tap anything to find it in the chat; **✕** leaves a word, phrase or
  message out of **every** Memories list at once (Our words, Numbers,
  Chapters, Year in review, Today, Story — undo in My corrections). Links,
  e-mail addresses, @mentions and file names are never words. Then **Side by
  side** (one column per person) and **All the numbers**: message types,
  response times, who starts conversations, links, emoji, activity by month /
  hour / weekday, busiest days, a reply network (groups), and the word cloud.
  Click a word to search for it (Memories closes); right-click or long-press
  a word to hide it.
- **Keepsake** — see §9.

## 11. Names, photos and "who is me"

Click the name or photo in the header.

**One-to-one chat (Contact info):**

- Click the contact's photo circle to choose a picture (up to 6 MB; it is cut
  to a small square). **Remove photo** under it takes it away again.
- Type a name to show instead of the one in the export; empty goes back to
  the export's name.
- **You**: your own photo, likewise with **Remove photo**.
- **Which side is "you" in this chat?** — the same as ⇄.

**Group (Group info):**

- Group photo (click to choose, **Remove photo** to take it away) and group
  name.
- **Filter participants…** finds a person. For each: their photo (click to
  choose; **Remove photo** when one is set), a name you can change, their
  number of messages, and **This is me** (the same choice as ⚙ → **Which one is me**).
- **⛔ Not a real person** — when a "person" is really the group name or a
  notice that WhatsApp exported as a sender. Their lines become notices; undo
  in My corrections.

**Both:**

- **Chat background** — a picture just for this chat (up to 8 MB; made
  smaller to at most 1600 px). **Remove** takes it away.
- **View media, links and docs**, **My corrections**, **＋ Add another export
  of this chat** (§14).
- Name and photo changes apply when you press **Save**.

## 12. When something is shown wrongly: corrections

The viewer has to guess some things: which kind a line is, who sent it, which
message a reply quotes, whether dates are day-first. When a guess is wrong,
you correct it. A correction is your own note on top of the chat — the export
is never changed — and every correction can be undone.

**The message menu:** right-click a message (long-press on a phone):

- **Bookmark** / **Remove bookmark**, **Copy text**, **Save file**.
- **Not right?…** — opens a sheet where you can say what the line really is
  (a message someone wrote, a call, a WhatsApp notice, a deleted message,
  media that isn't in the export), who sent it, which message it quotes, or
  that an album should be shown photo by photo. **Also the other lines with
  exactly this wording** applies it to every identical line.
- **Hide this copy** — on a photo the export holds twice (§13).
- **Hide from Memories** / **Show in Memories again**.
- **Copy for AI…** — see §7.
- **Copy line for a report** — copies the line with names, numbers, e-mails
  and links replaced, to report a problem without sharing the chat. Check it
  before sharing.
- **My corrections…**

After every correction a note says **Saved** with **Undo** for a few seconds.

**My corrections** (from the menu, or Contact info → My corrections) starts
with **What the viewer worked out by itself**: every decision it made without
asking, with how many lines it touched — lines read as WhatsApp notices (not
counted in Memories, not found by search), replies linked to the message they
quote, reactions placed under their message, albums made from photos sent
together, photo copies hidden, names that only appear in group notices and
are read as notices (**Show the line** opens "Not right?" on it), and the
search index it keeps in the background while the chat is open.

It then lists everything you corrected, with **Go to** and **Undo**, and lets
you set:

- whether the chat is a group or one-to-one, whether it is a business account,
  and how dates are written (day first, month first, year first);
- **Same person, two names** — merge two names that are one person;
- **Hidden from analytics and Rewind** — leave a period out of Memories (the
  chat still shows everything);
- words and phrases hidden from the word cloud and Our words;
- people marked as not real, days not shown as a memory, and photo copies
  (§13).

Corrections are included in backups.

## 13. Photos the export contains twice

Sometimes an export holds the same photo twice — sent twice, or once as a
small and once as a full-size copy. After a chat opens, the viewer quietly
compares photos that the same person sent within a minute of each other, by
their pixels, on your device. While it looks, a small line at the bottom says
"Looking for photos this export holds twice… 40%" (it can take a few minutes
for thousands of photos; you can keep reading).

**The ones it is sure about are tidied away by themselves** (since
2026-11-29): the same file, or the same picture sent again by the same person
seconds later, is shown once — the sharper copy (the larger file) stays — and a
note at the bottom says how many, with **See them**, **Undo — show these n
again** and **Good**. Hundreds of copies need no ticking. It is still a
correction: listed under Hidden, undoable one by one, the export untouched.
Settings → Behaviour → **Hide photos the export holds twice** turns this off;
then the note asks instead, as below.

For photos that only **look alike** (or everything, with the setting off), a
note asks once per chat:

- **Show each once** hides the copies it is sure about. The sharper copy
  (the larger file) stays.
- **Let me check** opens **Photos sent twice** (also from My corrections,
  Memories, and Ctrl/⌘K → "Photos sent twice"). There:
  - **How strict**: *Strict* (identical files and the very closest only),
    *Balanced* (the usual), *Loose* (more look-alikes to check — never more
    that it is sure about). **Sent within**: 10 seconds, 30 seconds or
    1 minute (the default and the most: the copies an export holds are
    seconds apart — photos further apart are different photos). **From the
    same person only** (on by default; off also finds a photo one person sent
    back to the other). Your choice is remembered; changing it looks again in
    a moment.
  - Filters: **All · Identical files · The same picture · Look alike ·
    Hidden**, each with its count.
  - Each card is one photo with all its copies (a photo sent three times is
    one card): how alike they are and how far apart, each photo's time, size
    in pixels and file size. The one that stays is marked **Stays**; **Keep
    this one instead** on any other. Copies the viewer is sure about are
    ticked, look-alikes are not; **Select all sure**, **Select none**, then
    **Hide n selected**.
  - **Compare** shows the two big: **Side by side**, **Slide** (one over the
    other, with a slider), or **Differences** (black where they agree, bright
    where they differ).
- **Not now** leaves everything as it is.

How it decides: the pictures are compared at a glance (grey 16×16 and their
colours, 4×4) **and** more closely (grey 32×32: are the edges — lines of text,
bubbles, lights — in the same places?). Both must agree, more strictly for a
nearly plain picture (a night sky, a white wall). So two different screenshots,
two pages of a book or two night shots sent seconds apart are not taken for
copies, while the same picture sent again smaller or at another quality is. A
copy whose brightness changed on the way still lines up as a look-alike, while
a black-and-white or filtered version is never taken for "the same picture" —
at most a look-alike for you to check. A photo is only ever a copy of the photo
that stays: if A looks like B and B like C, but A not like C, C stays out.

**Undo, clearly.** Every hide — the ones tidied away by themselves, **Show
each once**, **Hide n selected**, **Hide this copy** — has its own **Undo —
show these n again** button, in the note at the bottom of the chat and at the
top of **Photos sent twice** ("Last change (10:42): hid 3 copies."). It undoes
exactly that hide — not the ones before it, not any other correction you made
since — and it stays while you look around (See them, filters, Memories, the
chat) until your next hide or until you press **Good**. After an undo, the hide
before it is offered next.

**See exactly what was hidden.** After hiding, the note has **See them**; any
time later, **Photos sent twice → Hidden** (and My corrections) shows the same
list. Each hidden copy (right, faded) stands beside the photo
that stays (left), with when it was sent and why it was taken for a copy
("identical file", "the same picture", "looked alike — you chose to hide it",
"hidden by you"), and its own **Show again**. Nothing is deleted.
Memories → Collections → Photos says the same: still looking, how many appear
twice, or how many are hidden, with **See them**.

A copy with its own caption or reactions is never hidden. Hidden copies are
corrections: **Show them all again** in My corrections, or right-click a photo
→ **Hide this copy** yourself.

If the viewer misses copies or picks wrong ones, **Copy numbers for a report**
(in the same section, after a search) copies only numbers about the pairs it
compared — seconds apart, file sizes, how different they looked — never a
picture, a name or a date, so the rule can be tuned without sharing your chat.

## 14. Two exports of the same chat: combining

If you and someone else both exported the same chat (or you have an older and
a newer export), combine them into one timeline:

- drop them together and press **These are the same chat — combine all**, or
- open one, then Contact info → **＋ Add another export of this chat**.

The viewer works out if the two phones' clocks were set apart, pairs the names
(each phone may call people differently), and keeps each message once —
preferring the version that has the photo over "media omitted". A note tells
you how many messages were in both and which names were paired. Lines in the
chat mark where each export begins and ends.

If the names were paired wrongly, My corrections → **Not the same person**.
If the exports are not the same chat, the viewer says so and leaves the first
one open.

## 15. Settings

⚙ → **Settings** (before a chat is open, the ⚙ button itself). Every change
applies at once. Settings has five pages — **Reading**, **Look**,
**Behaviour**, **Your data** and **About** — listed beside them (on a phone,
as tabs on top; ↑ ↓ move between them). It opens on the page you left.

**Reading:** message text size, bubble width, chat column width (not on a
phone, where the chat is the screen's width), density
(compact / normal / spacious), font (System or Serif — both use fonts already
on your device), and **language** (English / 中文).

**Emoji** are drawn in Google's **Noto Color Emoji** style, built into the
viewer (nothing is downloaded), so they look the same on every computer and
Android phone in Chrome, Edge and Firefox. Safari (iPhone, iPad, Mac) cannot
draw this kind of font and shows Apple's own emoji instead. Letters, digits
and Chinese are not affected. Other free emoji styles, for anyone who wants
them: [Twemoji](https://github.com/jdecked/twemoji),
[OpenMoji](https://openmoji.org) and
[Fluent Emoji](https://github.com/microsoft/fluentui-emoji) (Microsoft).

**Theme · Skin · Accent** — three separate choices:

- **Theme** — the surfaces: **Bright**, **Light**, **Clean** or **Dark**.
  **Follow this device's dark mode** (off at first): on, the viewer is Dark
  while your device is in dark mode and Light while it isn't, changing with
  it. Tapping a theme turns it off, and that theme stays.
- **Skin** — the decoration: **None**, **Panda** or **Pig** (a pattern behind
  the chat and the mascot). The skin never changes colours. With a skin, the
  **Pattern** row sets its density, line weight and strength.
- **Accent** — the colour of the header, your bubbles and buttons, as a
  palette of round swatches: green, cyan, blue, indigo, violet, pink, rose,
  orange, amber, teal, and **Bamboo**, **Ink**, **Sakura**, **Peach**, which
  also tint the background on Light and Dark. The last swatch, **Your own
  colour**, opens the browser's colour picker: any colour, kept readable (text
  on it is darkened or lightened until it passes WCAG AA). The chosen colour's
  name is written under the palette. **Pattern** shows its strength; density
  and line weight are under **Pattern details**.

Everyone starts on **Light + Panda + Bamboo** — the green one with the panda —
whatever the device says. Every combination keeps text readable (WCAG AA
contrast). Theme, Skin, Accent and Wallpaper are on the **Look** page.

**Wallpaper:** **Upload image** sets one picture behind every chat (up to
8 MB; made smaller to at most 1600 px). If the browser has no room to keep it,
you are told. **Clear wallpaper** removes it. A chat's own background (§11)
wins over this one.

**Behaviour:** **Reopen a chat where I left off** (on: a chat opens at the
message that was at the top of the screen last time — at the newest messages
if that is where you stopped — with a short notice and **Newest ↓**), **Hide
photos the export holds twice** (on; §13), **Jump to the photo in the chat when
I close it**, **Show search results panel when typing**, and **Story shows
different moments each day** (on by default; see §10).

**Your data:** **Export backup** and **Import backup** (§16), **Keep chat
text on this device**, and the cached photo previews with **Forget cached
previews**.

**About:** the version, what the viewer promises, and **Open the manual**.

## 16. Your data

### An archive copy — for the long term

⚙ → **Save an archive copy…** saves one `.zip` you can keep for decades.
Nothing in it needs this viewer:

- `chat/` — the export exactly as WhatsApp wrote it (and, unless you untick
  it, every photo, video and file it holds). Any text editor opens it; this
  viewer reopens the folder.
- `chat.html` — the conversation as a page with no script: any browser,
  even with JavaScript off.
- `chat.txt` — the conversation as plain text, with your names and
  corrections.
- `notes/` — your bookmarks and notes as text, and everything saved for the
  chat as JSON.
- `README.txt` — what each file is, in English and Chinese.

The formats are described in `docs/FORMAT.md`.

### Where it lives

In this browser on this device: one record per chat in the browser's database
(IndexedDB), small photo previews in a second database of their own (see §2),
and your settings in its local storage. See §2 for exactly what is kept.
Another browser, or a private window, starts empty.

### Backups & storage health

Settings → **Your data** shows how much browser storage the viewer is currently
using and whether the browser treats it as protected or temporary. After you
have saved 20 or more new bookmarks, notes, or corrections since your last
backup (at most once every 14 days), a quiet dismissible banner reminds you to
save a copy.

Settings → **Export backup** saves one `.json` file with everything kept in
this browser: for every chat the names, photos, "me" choice, corrections,
bookmarks with the text of each bookmarked message, notes and Keepsake text —
and your settings. **It does not contain the chats or the photos.** Keep it
somewhere private: it contains the text of your bookmarked messages.

**Import backup** restores such a file (it asks first; a chat already here is
replaced by the one in the file — except bookmarks you made since the backup,
which stay). Everything in the file is checked first;
anything unsafe is skipped and you are told how much. If the chat you have
open is in the backup, it opens again by itself with what you imported, at
the message you were reading.

### Moving to a new computer or phone

1. On the old device: Settings → Export backup.
2. On the new device: open the viewer, Settings → Import backup.
3. Open your export (the `.zip` or folder) — names, bookmarks and corrections
   appear on it.

### Removing things

You can remove anything you added, one at a time: a bookmark (×), a note, a
photo you set (**Remove photo**), a chat background (**Remove**), the global
wallpaper, any correction (**Undo**), a chat in the list (✕ hides it and
removes the text kept for it). To
erase everything, clear this site's data in your browser's settings — do that
only with a backup.

## 17. On a phone, and the installable app

The same file works on a phone, with the same header: Gallery, Memories,
Bookmarks and **⚙**. Long-press a message for its menu. The
header buttons are at least 40 px to tap. On an iPhone or iPad the start page
leads with **Pick ZIP**: Safari cannot pick a folder.

**The Back button** (Android's key, the iPhone's swipe) closes what is on
top — a photo, a panel, a dialog, the search results — one at a time, like
Esc. With only the chat open, the first Back keeps the chat and tells you
that a second one leaves the viewer (the chat would then have to be opened
again).

When the viewer is served from a web address (https), it can be **installed**
("Add to Home screen"). The installed app keeps only itself for offline use —
never your chats. Open an export with its pickers: save the export to Files
first, then open it from the app. There is deliberately no "Share → app":
sharing would mean uploading.

Things move a little: panels and menus open with a short slide, Settings
and the manual turn their pages sideways, Memories' cards rise in one after
another, numbers in the year in review count up, and a new theme grows as a
circle from where you tapped. The chat's own messages never move under you.
If your device asks to reduce motion, none of this plays — everything simply
appears.

## 18. Keyboard shortcuts

| Key | Where | What it does |
|---|---|---|
| Ctrl+F / ⌘F | a chat is open | Go to the search box |
| Enter / Shift+Enter | search box | Next / previous match |
| Esc | search box | Clear the search |
| Esc | anywhere | Close the topmost panel (menu, photo, Settings, Memories…) |
| Back (browser / phone) | anywhere | The same as Esc; with only the chat open: on a phone back to the chat list, on a computer a second Back leaves |
| Ctrl+K / ⌘K | anywhere | Search or jump: a date, a word, a chat, a command |
| F | the chat | Immersive reading on / off |
| Esc | immersive reading | Back to the full view (after closing anything open) |
| Tab, then Enter | the header | Open This day from the chat's name |
| B | the chat | Bookmark the message in the middle of the screen |
| Alt+← / Alt+→ | the chat | Step back / forward in jump history |
| Enter / Esc | a bookmark note | Save / cancel |
| ← / → | photo viewer | Previous / next picture |
| + / - / 0 / R / I | photo viewer | Zoom in / out / reset, rotate 90°, toggle photo EXIF details |
| Arrows, Enter | gallery | Move between tiles, open one (Shift+Click selects a range) |
| Enter / Space | Memories | Open the focused memory |
| Arrow keys, Home / End | timeline | Move through the chat |
| Tab / Shift+Tab | any dialog | Move between controls (focus stays in the dialog) |

## 19. When something goes wrong

- **WhatsApp says the chat can't be exported, or "Export chat" is missing** —
  since 2025 anyone in a chat can turn on WhatsApp's **Advanced Chat
  Privacy**, and then nobody in that chat can export it (not you, not the
  other person). This viewer only reads exports, so such a chat can't be
  opened here; a chat exported before it was turned on still can.

- **"There is no WhatsApp chat in what you dropped"** / **"This doesn't look
  like a WhatsApp chat"** — you dropped something without the chat text (a
  photo, a PDF, another .txt). The page shows the three steps to export a
  chat; the details of what was read are folded under **Details**. Drop the
  export `.zip` itself, or the folder that contains the chat `.txt`. If a
  chat is already open, it stays open and the message comes as a short notice.
- **"This file is not a ZIP archive"**, **"This ZIP is damaged"** — the file
  was cut short or is not an export. Export or copy it again.
- **"This ZIP uses encryption or a compression method the viewer cannot
  read"** — unpack it with your computer first and drop the folder.
- **"This browser cannot unpack ZIP files by itself"** — use a current Chrome,
  Edge, Firefox or Safari, or unpack it first and drop the folder.
- **"… is empty — there is nothing in it to show"** — the `.txt` has nothing
  in it (the export may not have finished); export again.
- **"Parsed 0 messages"** — the viewer could not recognise the lines. It shows
  the first lines as it read them and the most common reasons. If you report
  it, describe the format or replace the names and numbers yourself — never
  send the chat.
- **Photos say "not included in this export"** — WhatsApp left them out
  (export "Without media", or older than the last ~10,000 messages).
- **A photo says "failed to display"** — usually a HEIC photo the browser
  cannot show. **Download** still saves it.
- **Something on screen looks stuck** — ⚙ → **Refresh chat view**.
- **My bookmarks are gone** — the browser's site data was cleared, or you are
  in another browser or a private window. Import your backup.
- **Times are a few hours off in a combined chat** — the viewer corrects the
  phones' clock difference in 15-minute steps; if it is wrong, open the
  exports separately and report it.

## 20. Numbers and limits at a glance

| | |
|---|---|
| Chat size | tested with 500,000 messages; 123,000 open in about 2–3 s |
| Media in an export | WhatsApp includes files for about the last 10,000 messages |
| ZIP | stored or deflated, ZIP64; ZIPs inside ZIPs up to 3 levels; no encrypted ZIPs |
| Text files | UTF-8, UTF-16, GBK or Big5, iPhone or Android format |
| WhatsApp's wording | recognised in 104 languages |
| The viewer's own language | English, Simplified Chinese |
| Contact / group photo | up to 6 MB, stored as a small square |
| Chat background, wallpaper | up to 8 MB, stored at most 1600 px |
| Display name | up to 200 characters |
| Keepsake title / dedication | 120 / 1,000 characters |
| Save chat as PDF | 2,000 messages per file; a longer chat is saved in parts |
| Copy for AI | at most 2,000 messages or 200,000 characters at a time |
| The viewer file itself | about 6.7 MB, of which 2.5 MB is the built-in emoji font and 2.1 MB the Chinese dictionary |
| Replies and reactions | matched up to 80 messages back |
| Hidden periods | up to 200 |
| Rows on screen at once | at most a few thousand (so the browser's Ctrl+F is redirected) |

---

*Something here not true of what you see? That is a bug in the manual or in
the viewer — please report it.* ~ Lai
