# src/ — the viewer's source, by section

People who use the viewer get **one file**, `whatsapp_viewer.html` at the top
of the repository: open it, no install, no network. This folder is the same
code split by section so it is easy to find, read and change.
`npm run build` (`tools/build.mjs`) joins it back together, exactly — plain
concatenation, no bundler, no minifier, so the built file is byte for byte
these sources.

**Edit here, never in `whatsapp_viewer.html`.** Then `npm run build` (the
Claude Code hook does it after every edit). `npm run check` and CI fail if
the built file is not what `src/` builds.

```
src/
  index.html      the page skeleton and table of contents: each
                  <!-- @include path --> line is replaced by that file
  styles/         the stylesheet (one <style>), in cascade order
  markup/         the page's HTML, by screen
  scripts/        the script (one <script>, one shared scope), in load order
```

Order matters: later CSS wins over earlier CSS, and the scripts share one
scope, so a file may use what an earlier file declared. Keep a new section
in the file it belongs to, or add a file and list it in `index.html`.

| File | What is in it |
|---|---|
| `styles/01-tokens-and-themes.css` | colour/size tokens; the themes Bright, Dark, Light, Clean; the colour families' tints (bamboo, ink, sakura, peach on Light/Dark) |
| `styles/02-topbar-toolbar-timeline.css` | header (incl. phones: three buttons + ⋮), search bar, date picker, timeline slider |
| `styles/03-search-panel.css` | the search results side panel |
| `styles/04-chat-area.css` | chat area, drop zone, date dividers |
| `styles/05-chat-chrome.css` | header/panel look shared by all themes |
| `styles/06-messages.css` | bubbles, runs, avatars, the bookmark star |
| `styles/07-settings-bookmarks-memories.css` | settings, bookmarks, Memories pages, keepsake print |
| `styles/08-media-lightbox-player.css` | media in bubbles, replies, reactions, loading, ↓, lightbox, player, back pill |
| `styles/09-message-kinds.css` | calls, notices, polls, locations, contact cards |
| `styles/10-landing-hero-mascot.css` | landing page, hero, mascots |
| `styles/11-modals-corrections-groups.css` | modals, corrections, group colours, participants, info |
| `styles/12-gallery.css` | gallery, albums, multi-select |
| `styles/13-phone-and-motion.css` | small screens, animations |
| `markup/01-icons.html` | the icon sprite (`<symbol id="i-…">`) |
| `markup/02-header-toolbar-timeline.html` | header, search, timeline |
| `markup/03-chat.html` | position strip, landing page and drop zone, the main area (the chat itself is built by the script), search panel |
| `markup/04…09-*.html` | lightbox & player, profile, chooser/corrections/info, gallery, settings, bookmarks/Memories/album |
| `scripts/00-start.js` | the first lines: `$()` and the main elements |
| `scripts/01-i18n.js` | every English and Chinese string, `t()` |
| `scripts/02-state-storage.js` | `state`, IndexedDB, bookmarks by fingerprint, safe image URLs |
| `scripts/03-people-avatars-groups.js` | avatars, group helpers, sender colours, "who is me" |
| `scripts/04-recent-chats.js` | recent chats on the landing page |
| `scripts/05-profile.js` | profile / group info modal |
| `scripts/06-focus-and-keys.js` | focus trap, Esc, keyboard shortcuts |
| `scripts/07-gallery.js` | media gallery |
| `scripts/08-settings-themes-colours.js` | settings, panda & pig, readable colours (WCAG), backups |
| `scripts/09-bookmarks.js` | bookmarks |
| `scripts/10-numbers-albums.js` | Numbers (statistics), Rewind, album gallery |
| `scripts/11-memories.js` | Memories: engine (days, bursts, words) and pages |
| `scripts/12-opening-files.js` | drops, pickers, several chats, the installed app |
| `scripts/13-zip.js` | the built-in ZIP reader/writer |
| `scripts/14-parser-and-kinds.js` | loading UI, line parsing, line kinds, the lexicon |
| `scripts/15-corrections.js` | corrections engine and UI |
| `scripts/16-combine.js` | one chat from several exports |
| `scripts/17-who-am-i.js` | "Which one are you?" |
| `scripts/18-parse-and-render.js` | `parseChatText`, `renderParsedChat` |
| `scripts/19-indexes-search.js` | indexes, search index, search panel |
| `scripts/20-toolbar-search-timeline.js` | toolbar, find-as-you-type, date picker, timeline |
| `scripts/21-dom-queue-and-rows.js` | **the single DOM mutator** (`enqueueDomOp`), render window, scrubber, message rows |
| `scripts/22-kind-components.js` | how each message kind looks |
| `scripts/23-media-lightbox.js` | media mounting, lightbox, in-place player |
| `scripts/24-back-pill-utilities.js` | "Back to …" pill, text utilities (`graphemeCut`, `truncateText`) |
| `scripts/25-photo-copies.js` | photos the export contains twice: find look-alike pairs, ask once, hide copies (a correction) |
| `scripts/27-preview-cache.js` | small photo previews + sizes + copies fingerprints kept per chat (own database, never in a backup, forgotten after 30 days) |
| `scripts/26-copy-for-ai.js` | Copy for AI (AI_BRIDGE Step 0): an anonymised excerpt in a preview; copies, never sends |

Find a built-file line in the sources: `node tools/build.mjs --where 12345`.
