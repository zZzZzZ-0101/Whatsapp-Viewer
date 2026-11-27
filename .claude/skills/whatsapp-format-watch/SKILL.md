---
name: whatsapp-format-watch
description: Check whether WhatsApp has changed its chat-export format or added new message types, and update the parser rules and corpus. Use periodically (quarterly), after a WhatsApp update, or when a real export renders a line wrongly.
---

Goal: keep the viewer rendering every exported line the way current WhatsApp does,
in English and Chinese exports, iOS and Android.

1. Read `docs/EDGE_CASES.md` and the corpus in `tests/corpus/` to know what is covered.
2. Research online (web search + fetch). Look for, in this order:
   - WhatsApp release notes / FAQ (faq.whatsapp.com, blog.whatsapp.com) for new message
     types (polls, events, channels, communities, AI messages, view once, edits, pins…).
   - Recently updated open-source export parsers and their test fixtures/issues
     (search GitHub for "whatsapp chat export parser", "_chat.txt"); note new strings,
     date/time formats (e.g. new Unicode spaces), attachment markers, media naming.
     Respect licences: learn the facts (export wording), never copy code (several are AGPL).
   - Forum/issue reports of exports that broke parsers in the last 12 months.
3. Produce a table: new or changed line type · exact wording (EN/ZH, iOS/Android) ·
   source link · already handled? · proposed `kind` and rendering.
4. For each confirmed item: add an anonymised line to the right corpus folder with
   `"source"` set to the link/version, extend the parser rule table, and make
   `npm run test:corpus -- --strict` pass. Unconfirmed items go into EDGE_CASES.md
   marked UNVERIFIED — never into the strict corpus.
5. Also re-check `docs/MARKET.md` briefly (new competitors, features we now lack).
6. Run all gates, then `/handover`. Open a PR titled `format-watch: <date>`.

Also check docs/EDGE_CASES.md §4.2a (the watch list: group message history, Advanced Chat Privacy notices, voice-message transcripts). When a real anonymised line for one of them is found, add it to the corpus and the lexicon with a test, and move it out of the watch list.
