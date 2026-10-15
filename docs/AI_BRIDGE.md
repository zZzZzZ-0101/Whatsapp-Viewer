# AI bridge — security design (2026-10-14)

Lai: *"it might be better to offer an option for an AI interface … in the
future, things like this definitely can't be completely closed off; they
should be able to connect with some external systems appropriately. But this
would have to be done under continuous debugging and with extreme security
measures, and it shouldn't have any adverse effects on local privacy.
Personal privacy must still be the top priority, and any such connection
would have to be confirmed by the individual before it's executed."*

Lai approved **this document + Step 0** (2026-10-14). Steps 1 and 2 are
designs only. They need Lai to change rule 1 in CLAUDE.md first, and that
change must be Lai's own words, not a model's.

## Why this needs a document before any code

The viewer's first promise is that a chat never leaves the device (CLAUDE.md
rule 1). Today that promise is easy to keep and easy to check:
- there is no network code at all;
- `tests/static-checks.mjs` fails on any external URL;
- every browser suite blocks and counts every request.

An AI connection is the first feature that would *want* to send chat text
somewhere. So the order is: safety rules first, the smallest useful step
next, and network last, only if it is still wanted.

## What it could be for (none of this exists yet)

- Questions about the chat: "when did we first talk about moving to Penang?",
  "what did she say about the hospital in March?"
- A gentle summary of a period: a month, a trip, the last weeks.
- Translating messages in a language the reader doesn't speak.
- Describing photos, so they can be found by words ("the beach",
  "grandma's cake").
- Telling real duplicate photos from bursts (L-42), by meaning rather than
  by pixels.

## The rules any step must keep (non-negotiable)

1. **Off unless the person turns it on, every time it matters.**
   - No AI feature runs by default.
   - Turning it on is a deliberate act in Settings, explained in plain words.
   - Each sending of data is confirmed separately (rule 3).
2. **Nothing is sent that the person hasn't seen.** Before anything leaves,
   the person sees exactly the text that would go: the full payload, not a
   summary. They can edit it or cancel.
3. **One confirmation per request.**
   - No "always allow" for sending chat text.
   - Not stored across sessions.
   - A confirmation covers that one payload only.
4. **Least data.**
   - Only the messages the question needs: a day, a search result, a
     selection. Never "the whole chat" by default.
   - Names become Person A/B…; e-mails and phone numbers are masked; the
     digits in links and file names are masked. `anonymisedLine()` in
     `15-corrections.js` does this today, line by line.
   - Photos are never sent unless the person picks that exact photo.
5. **Where it goes is fixed and shown.**
   - One destination, chosen by the person and shown in every confirmation.
   - Local first (the person's own computer) before any cloud service.
6. **Keys never stored.** An API key (Step 2) lives in memory for that page
   only. It is never written to localStorage, IndexedDB, a backup, the
   keepsake, or a log.
7. **A visible log, kept locally.** Every request, with time, destination,
   size and the person's confirmation, is listed where the person can read
   it. It never leaves the device and can be cleared like a bookmark.
8. **Answers are shown, never acted on.**
   - An AI answer can't change corrections, bookmarks, settings or files.
   - It can only *suggest*. The person applies a suggestion through the
     normal, undoable correction UI (the "corrections, not silent guesses"
     principle).
9. **The default file stays checkably offline.**
   - The single file a person downloads must still pass today's offline
     checks with zero network code paths reachable by default.
   - Any network code lives behind a separate, clearly named switch.
   - The test suites prove it is unreachable while off.
10. **Fails closed.** A timeout, an error, an unexpected redirect or an
    oversized answer ends the request and says so. Nothing is retried
    silently, and nothing falls back to another destination.

## The steps

### Step 0 — "Copy for AI" (approved; **built 2026-10-15**, no network)

Built in `src/scripts/26-copy-for-ai.js` (+ `_anonScrubber` in
`15-corrections.js`), tested by `npm run test:ai` (15 checks). Differences
from the sketch below, all toward less data:
- first names used in the text ("see you Mei") are masked too when unique;
  so are the names the reader typed in (Profile);
- places, contact cards and file names are always placeholders;
- the dialog's textarea is editable and Copy copies exactly what it shows;
  closing the dialog clears it.
The person can still untick "Hide names"; e-mails, phone numbers and link
digits stay masked either way.


The person chooses some messages and the viewer prepares a block of text to
paste into any AI the person already uses. The viewer itself sends nothing.

- **Where:**
  - message menu → "Copy for AI…" (this message and the ones around it);
  - a day in Memories → "Copy this day for AI…";
  - the search panel → "Copy these results for AI…".
- **What it builds:**
  - a short header: "An exported WhatsApp chat, anonymised: names are
    Person A, B…";
  - then the messages, one per line: `[date time] Person A: text`;
  - attachments as `<photo>` / `<file>` placeholders;
  - names, e-mails, phone numbers and link digits masked, as in
    `anonymisedLine()`.
- **The preview:**
  - a dialog shows the exact text, its size (lines and characters) and a
    note: *"This stays on your device until you paste it somewhere. Anything
    you paste into an online AI is sent to that company."*;
  - buttons "Copy" and "Cancel";
  - the person can untick "anonymise names" (off by default: names hidden).
- **Limits:** at most 2,000 messages or 200,000 characters per copy, so
  nobody copies a whole chat by accident; the dialog says when it was cut.
- **Tests (when built):**
  - the copied text has no original names, e-mail addresses or phone digits
    (synthetic names);
  - zero network requests;
  - the dialog works by keyboard and in both languages;
  - whole characters only (`graphemeCut`).

### Step 1 — an AI on the person's own computer (design only)

For example Ollama or LM Studio at `http://localhost:11434`.

- Needs rule 1 to allow exactly one thing: requests to the loopback address
  the person typed in.
- Every request goes through the rules above:
  - preview of the payload, one confirmation;
  - the local log;
  - a 60 s timeout;
  - answers shown as text only, with no HTML from the answer ever rendered.
- **Browser limits to plan for:**
  - a page opened from `file://` may be refused by the local server (CORS);
  - the installable app (`app/`) is served from https, and browsers block
    https → http://localhost on some platforms;
  - so Step 1 may need the person to start their local AI with an origin
    allow-list. Document it; never weaken the page to work around it.

### Step 2 — a cloud AI with the person's own key (design only)

- Needs rule 1 changed by Lai.
- Same rules, plus:
  - the key is held in memory only (rule 6);
  - the destination is pinned (one https host, no redirects);
  - the confirmation names the company that will receive the text.
- **The honest risk:** whatever is sent is outside the person's control
  from then on. The confirmation dialog must say that plainly, every time.

## Checks to add before Step 1 or 2 ships

- **Static check:**
  - network APIs (`fetch`, `XMLHttpRequest`, `WebSocket`, `EventSource`,
    `sendBeacon`) may appear only in the AI module;
  - the AI module is reachable only from the Settings switch.
- **Browser suite:**
  - with the switch off, every surface is exercised and zero requests are
    made;
  - with it on but every confirmation cancelled, still zero requests;
  - one confirmed request sends exactly the previewed bytes, verified by a
    local test server.
- **Personas suite (`tests/e2e/personas.mjs`):** a sixth person who turns
  the AI on, cancels half the confirmations and mashes buttons during a
  request.

## For a later, more capable model

This is a starting design. If you can do better, for example on-device models
small enough to ship inside the app (then nothing ever leaves), prefer that
over any network step. Keep the ten rules unless Lai changes them.
