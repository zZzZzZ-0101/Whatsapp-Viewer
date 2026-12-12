# Release notes

## v2.4.0 — December 2026

One engine under all of Memories, and Memories laid out again.

**One engine, and every page agrees**
- Our words, Numbers, Chapters, Story, Today and Year in review now read the
  same words from one engine (MemCore), worked out once per chat in the
  background. The same chat no longer gives two different answers on two
  pages, and ✕ on a word takes it off every page at once.
- On 123,000 messages it is ready in about 1.2 s and the window never freezes
  while it works (before: about 4 s with a 0.2 s freeze). Still nothing leaves
  your device.

**Your words, not everybody's**
- Words and phrases are compared with how people usually talk (a small list of
  everyday English and Chinese words built into the file), so your nicknames
  and the things only you two say come before "what do you mean" and "see you".
  Each one says why it is there.
- **English and Chinese both show.** In a chat in both languages, the lists
  keep a fair share of each, and **All / 中文 / English** picks one.
- **One word, however it's spelt:** tmr / tmrw / tomorrow, 謝謝 / 谢谢 and the
  like are counted together, learnt from how your chat uses them. **≠ Not the
  same word** splits a pair that should stay apart.
- Units after a number ("5 min", "7 pm") and numbers said as words are no
  longer counted as things you talk about.

**Chapters and moments**
- Chapters notice when what you talk about changes, not only how much.
- Story and Today choose messages that stand for their day or month, and not
  three of the same.

**Memories, laid out again**
- Every page in one calm reading column, the Today card in front, the same
  controls on Our words and Numbers, cards that line up, and small motions
  when pages and cards change (none if your device asks for reduced motion).

**Fixed**
- If the background worker failed, Memories stayed empty until the chat was
  opened again; it now carries on in the window.
- Story and Today chose Chinese messages in the order they came, not by what
  they say.
- Picking English or 中文 on Our words no longer changes what Today shows.
- The everyday word list is credited under its real licence (CC BY-SA 4.0),
  not MIT.

---

## v2.3.0 — December 2026

Your year, told in the app's own voice — and a viewer that moves a little.

**Your year in review, redone**
- New cards: **when you talk** (a 24-hour clock and your busiest weekday),
  **a guess** — which word did you say most? (four of the year's own words;
  your answer is remembered), the **word of each month**, your **emoji**, **the
  way you talk** (night owls, early birds, quick repliers, storytellers… each
  with the number behind it), **you two** side by side, the year **beside the
  one before**, and the whole year **on one page** — **Save picture** makes a
  1080 × 1350 image on your device.
- It wears your theme: Memories' own background and cards, your accent where
  Memories uses it, your panda or pig and its doodles. Every card has its own
  layout and doodle; the count arrives as a message you sent, ✓✓ and all.

**Motion, everywhere it helps**
- Panels slide in, Settings and the manual turn their pages, Memories' cards
  rise one after another, numbers count up, a new theme grows as a circle from
  where you tapped. Messages in the chat never move under you, and if your
  device asks for reduced motion, nothing moves at all.

**What you say most, understood better**
- A word model that learns from your chat itself: the names you made up and
  your pet names are words, set expressions ("我也是", "see you tmr") are
  phrases, grammar is never a "word". One key per spelling (Traditional and
  Simplified, plurals, accents, typos), laughs by pattern, crying (TT, QAQ,
  555, 呜呜) on its own, "not the same word" when two spellings should stay
  apart.

**Memories**
- Days as a month calendar (lunar dates and festivals in Chinese), dates that
  come back, chapters, conversations and reunions; Our words on one page.

**Photos sent twice**
- No more different photos taken for copies (a finer check, groups that don't
  chain), each hide with its own Undo, and copies at most a minute apart.

**Fixed**
- The year's quiz now asks about the word you really said most, and a chat of
  a single year gets its words card. A tie on "you two" says "Even".
- The month calendar reads well in every theme and tells screen readers what
  it shows.
- Changing the theme no longer leaves buttons unreadable for a moment: every
  colour changes at once.

---

## v2.2.0 — December 2026

Memories, for reading every day — not just once.

**Today's memory**
- One real moment from your chat, different every morning and the same all
  day: on this day, this week years ago, a day that mattered, a first, a
  photo, the first time you said something you still say, a quiet ordinary
  day — and the messages you kept with ♡ come back a week, a month, three
  months and a year later.
- Never the same kind two days running; nothing comes back until everything
  else has been shown. **Another memory** for the next one, ✕ to hide one.
- No streaks, badges or reminders. Prefer a page that stays put? One switch.

**Your year in review**
- ▶ Your 2025 on every year of Story (and on Today in December and January):
  the year as cards — its first and last message, the month you talked most,
  the busiest day, the longest run of days, its words and photos.
- At your pace: tap, swipe, arrow keys. Save it as a PDF.

**The chat in numbers**
- At the top of Numbers: messages, the longest run of days, the busiest day,
  your favourite hour, who says good morning first, who replies fastest,
  laughs, calls, the longest message — each one a door to its day.
- **What you say most**, worked out on your device: words (in about twelve
  languages, Chinese and Thai cut into real words, "soooo" counted as "so"),
  phrases ("on my way", "我们去老地方"), the messages you send again and again,
  emoji as you see them (skin tones, flags, families) and the ones you send
  together, laughs in every spelling (haha, 哈哈哈, lol, ㅋㅋ, wkwk, 555…),
  "bla bla bla", and the little words (lah, 啦, よ). For the whole chat or
  each person.

**Days**
- Click a day to read it right there; ‹ › to the next day you talked; a
  random day; arrow keys move through the calendar.

---

## v2.1.1 — November 2026

Faster indexing, cleaner light-theme contrast, and Safari `file://` fixes — still
one offline file with zero network requests.

**Smoother on big chats**
- Search and word indexes now build off the main thread in an inline Web Worker
  (still strictly offline — `connect-src 'none'` is enforced inside the worker too,
  with automatic main-thread fallback).

**Visual & light-theme polish**
- Crisp light text and focus outlines on the dark Lightbox and Media Player bars
  in Light, Bright and Clean themes.
- Higher-contrast active search highlights and missing-media / warning labels on
  light bubbles, plus theme-accent tints on selected messages, reply chips and
  active search results.
- Search autocomplete hides cleanly once you type a complete word or Search 2.0
  operator, and the floating voice mini-player clears the wrapped mobile header.

**Safari / WebKit & cross-browser reliability**
- Fixed local Safari (`file://`) kept-chat persistence and cross-chat search via
  an automatic byte-array fallback when IndexedDB refuses `Blob` writes.
- Fixed drag-and-drop fallback and `ResizeObserver` loop warnings in WebKit, and
  added a clear Storage Health note when `navigator.storage` is unavailable.
- Continuous integration now runs E2E suites across Chromium, Firefox and WebKit.

---

## v2.1.0 — November 2026

Same promise as always: one file, nothing installed, nothing leaves the device.
Download `whatsapp_viewer.html` and drop in a WhatsApp export.

**Pick up where you left off**
- A chat reopens at the message you were reading last time (Settings →
  Behaviour turns it off).
- Memories show files as they look: the first sticker, video, GIF and voice
  message — and the Rewind cards — show the picture or play in place, instead
  of a file name.

**Find anything**
- Search 2.0: `from:`, `has:photo`, `before:` / `after:`, `is:bookmarked`,
  `"exact phrase"`, `-exclude`, `OR`, a date range and "Most relevant" sorting.
- Accents don't matter (`cafe` finds *café*), typos get "Did you mean …?", and
  Simplified and Traditional Chinese find each other.
- Search across every chat kept on this device; matching months light up on the
  time river.
- Alt+← / Alt+→ go back and forward through your jumps.

**Photos, voice and video**
- Photos the export holds twice are tidied away by themselves when the viewer is
  sure (one click brings them back); look-alikes are only asked about.
- A WhatsApp-style voice player: waveform, 1× / 1.5× / 2×, a mini player that
  stays while you read.
- The photo viewer zooms, rotates, shows a filmstrip and the photo's details;
  the gallery can lay photos out in justified rows.

**Reading and keeping**
- Reply threads: "↳ 3 replies" opens the whole thread.
- Select several messages to copy, bookmark or save as PDF together.
- Bookmark notes can carry #tags, and Bookmarks export to Markdown.
- Busy days get a title from what was said.
- Settings → Your data shows how much the browser keeps, and a gentle reminder
  suggests a backup after many changes.

**Calmer screens**
- Settings in five pages and the ⓘ manual in twelve chapters, in English and
  中文.
- Everyone starts on the green panda look; following the device's dark mode is
  one switch.
- Accent colours as a palette, plus any colour of your own.
- Nothing overlaps any more: the chat list's 📌 / ✕, bookmarks on the time river
  (several in one spot become one ★ with a number), and the buttons and notes at
  the bottom of the screen.
- Dragging the timeline is lighter (about half the slow frames on a slow phone).

---

## v2.0.0 — November 2026

The first release since the project was picked up again in October 2026
(ROADMAP Phases 1–7). Download `whatsapp_viewer.html`, open it in a browser,
and drop in a WhatsApp export (.zip or folder). Nothing is installed and
nothing leaves the device.

**Private, and provably so**
- No network requests at all while it runs. Every test suite records network
  traffic and fails on any request.
- The ZIP reader is built in, emoji are built in (Noto Color Emoji), and no web
  fonts are used.
- The browser itself enforces it: a Content-Security-Policy refuses any request
  the page could try, even one a future mistake might add.

**Reads like WhatsApp**
- Calls, notices, polls, locations, contact cards and view-once messages.
- Albums, replies and reactions.
- Edited and deleted messages.
- @mentions, plus the 2024 formatting: lists, quotes and `code`.
- Round video notes.
- Exports in 104 languages, from both iPhone and Android.
- Characters no font on this device can draw are shown by their code, instead
  of an empty box.

**Large chats**
- 123,000 messages open in about 1.7 s and use about 48 MB of memory.
- 500,000 messages stay smooth.
- Memories → Our words is about three times faster than in the betas.
- The timeline follows the mouse, and the chat never jumps under the reader.

**Remembering**
- Memories: On this day, firsts, bursts, Our words and the Story.
- Bookmarks with notes.
- A Keepsake book.
- Save the chat as a PDF.
- Copy for AI: a preview of exactly what is copied, with nothing that
  identifies anyone.

**Your own corrections**
- Every guess the viewer makes can be seen and corrected. It is stored as your
  note, and the export itself is never changed.
- Two exports of one chat can be combined.
- A newer export finds what you saved for the older one.
- A bookmark the browser could not save (a full disk) is said so, never
  silently lost; restoring a backup keeps the bookmarks made since.

**Looks like WhatsApp, works like a time machine**
- Your chats in a list on the left, the conversation beside it, one header with
  search inside. Each chat's text is kept on this device, so the list opens it
  with one click (its photos are never kept).
- The **time river**: a bar per month behind the timeline, ★ for bookmarks;
  click a month to go there.
- **This day**: click the chat's name for that day's photos, the same day in
  earlier years and your bookmarks.
- **Ctrl/⌘K**: type a date, a word, a chat or what you want.
- **F**: immersive reading, only the chat.

**Every device**
- Computer and phone, plus an installable app that also works offline.
- On a phone your chats come first, and Back closes the top layer or returns
  to the list.
- Layout precise to the pixel (`test:spacing`).
- Readable in every theme (WCAG 2.1 AA).

**For the long term**
- The archive copy: the export byte for byte, plus a chat page with no script,
  plain text and your notes.
- `docs/FORMAT.md` describes every file in plain words.

**English and Chinese** throughout, with a full manual in each:
`docs/MANUAL.md` and `docs/使用手册.md`.

**Not verified yet**
- Real iPhone / Safari (Back swipe, emoji, PDF printing).
- A few export wordings with no reliable sample. They are listed in
  `docs/EDGE_CASES.md` §4.2b.

---

## v2.4.0 — 2026 年 12 月

回忆下面只有一个引擎了，回忆的页面也重新排过。

**一个引擎，每一页说法一致**
- 我们的话、数据、章节、故事、今天和年度回顾，现在都从同一个引擎（MemCore）读词，
  每个聊天只在后台算一次。同一个聊天不会再在两页给出两种答案；在一个词上点 ✕，
  所有页面一起拿掉。
- 12.3 万条消息约 1.2 秒算好，算的时候窗口不会卡（以前约 4 秒，中间卡 0.2 秒）。
  一切仍然只在你的设备上。

**你们的话，不是大家都说的话**
- 词和短语会跟“一般人怎么说话”比一比（文件里内置了一份中英文日常用词表），
  所以你们的昵称和只有你们俩会说的话，会排在“什么意思”“see you”之前，
  每一条都说明为什么上榜。
- **中文和英文都会出现。** 中英混着聊的话，榜单会给两种语言各留合理的位置，
  也可以用 **全部 / 中文 / English** 只看一种。
- **同一个词，怎么拼都算一个：** tmr / tmrw / tomorrow、謝謝 / 谢谢 这类会合在一起数，
  是从你们聊天里的用法学出来的。**≠ 不是同一个词** 可以把不该合并的拆开。
- 数字后面的单位（“5 min”“7 pm”）和用英文写的数字，不再被当成你们常聊的东西。

**章节和瞬间**
- 章节不只看聊得多不多，也看聊的内容有没有变。
- 故事和今天挑的消息更能代表那一天、那个月，也不会挑三条差不多的。

**回忆，重新排版**
- 每一页都在一列安静的阅读栏里，“今天”的卡片放在最前面，“我们的话”和“数据”
  用同一套控件，卡片对齐，换页和换卡片时有轻轻的动效
  （设备要求减少动态效果时就完全不动）。

**修复**
- 后台计算出错时，回忆会一直空白，要重新打开聊天才恢复；现在会改在窗口里接着算完。
- 故事和今天挑中文消息时，只按消息出现的先后，而不是看内容。
- 在“我们的话”里选 English 或中文，不会再影响“今天”显示的内容。
- 内置的日常用词表按它真正的许可证（CC BY-SA 4.0）署名，而不是 MIT。

---

## v2.3.0 — 2026 年 12 月

用这个应用自己的语气讲你们的一年——界面也会轻轻地动了。

**年度回顾，重新做**
- 新卡片：**什么时候聊**（24 小时的钟和最热闹的星期几）、**猜一猜**：这一年说得最多的是
  哪个词？（四个选项都来自这一年，你的答案会被记住）、**每月一词**、你们的**表情**、**你们
  聊天的样子**（夜猫子、早起的鸟儿、秒回选手、讲故事的人……每个都附上得来的数字）、**你们俩**
  并排比一比、**和前一年比**，以及**一页看完**的整年——**存为图片** 在你的设备上生成
  1080 × 1350 的图。
- 它穿的是你的主题：回忆自己的背景和卡片，强调色只用在回忆本来用它的地方，还有你的熊猫或
  小猪和它的涂鸦。每张卡片有自己的排版和涂鸦；消息总数像一条你发出的消息一样出现，带着 ✓✓。

**需要的地方都会动**
- 面板滑入，设置和使用手册左右翻页，回忆的卡片一张接一张浮上来，数字会数上去，换主题时新的
  样子从你点的地方以圆形展开。聊天里的消息从不在你眼前移动；设备要求减少动态效果时，什么都
  不动。

**更懂你们最常说什么**
- 从你们的聊天本身学习的词语模型：你们自己起的名字和昵称是词，固定说法（“我也是”、
  “see you tmr”）是短语，语法字永远不算“词”。同一个词的各种写法算一个（繁简、复数、重音、
  错字），笑声按模式识别，哭（TT、QAQ、555、呜呜）单独算，两个写法不该合并时可以分开。

**回忆**
- 每一天变成月历（中文显示农历和节日），会回来的日子、章节、对话和重逢；“我们的话”一页看完。

**发了两次的照片**
- 不再把不同的照片当成重复（更细的比对，分组不会串起来），每次隐藏都有自己的撤销，
  重复最多相隔一分钟。

**修好了**
- 年度回顾的“猜一猜”现在问的是你们真正说得最多的词；只有一年的聊天也有词语卡片。
  “你们俩”打平时写“不相上下”。
- 月历在每个主题下都清楚易读，也会告诉读屏软件它显示的内容。
- 换主题时按钮不再有一瞬间看不清：所有颜色同时换好。

---

## v2.2.0 — 2026 年 12 月

回忆，适合每天看，而不只是看一次。

**今天的回忆**
- 每天早上一个来自你们聊天的真实瞬间，一整天不变：那年今日、往年的这一周、重要的一天、
  第一次、一张照片、你第一次说那句到现在还在说的话、一个平常的日子——你用 ♡ 留下的消息，
  一周、一个月、三个月和一年后会回来。
- 连续两天不会是同一种；其他的都出现过以前，看过的不会再来。**换一个** 看下一个，✕ 隐藏。
- 没有连续打卡、徽章或提醒。想让页面保持不变？一个开关。

**你们的年度回顾**
- 故事里每一年都有 ▶ 你们的 2025（十二月和一月也在“今天”）：把一年做成卡片——第一条和
  最后一条消息、聊得最多的月份、最热闹的一天、连续最久的一段、这一年的词和照片。
- 按你的节奏：点、滑、方向键。可以存为 PDF。

**聊天里的数字**
- 在“数据”最上面：消息数、连续聊天最久的一段、最热闹的一天、最常聊的时间、谁先说早安、
  谁回得最快、笑了多少次、通话、最长的一条消息——每一个都能点进那一天。
- **最常说的**，在你的设备上算出来：词（大约十二种语言，中文和泰文切成真正的词，“soooo”
  算作 “so”）、短语（“on my way”、“我们去老地方”）、一遍又一遍发的消息、按你看到的样子
  数的表情（肤色、旗帜、一家人）和一起发的组合、各种写法的笑（haha、哈哈哈、lol、ㅋㅋ、
  wkwk、555……）、“bla bla bla”，还有语气词（lah、啦、よ）。整个聊天或每个人各自的。

**每一天**
- 点一天就在原地读；‹ › 到下一个聊过的日子；随便看一天；方向键在日历里移动。

---

## v2.1.1 — 2026 年 11 月

更轻快的后台索引、更清晰的浅色对比度，以及 Safari 本地文件修复——依然是完全离线、零网络请求的一个文件。

**大聊天更顺滑**
- 搜索和词表索引现在会在内联 Web Worker 后台线程里一次建好（依然严格离线，Worker 内同样受 `connect-src 'none'` 约束，并在不支持时自动回退到主线程）。

**视觉与浅色主题打磨**
- 浅色、明亮、简洁主题下，深色灯箱与媒体播放器顶栏和底栏现在使用清晰的浅色文字与聚焦边框。
- 提高浅色气泡上当前搜索高亮与缺失媒体/警告提示的对比度，并让多选消息、回复串标签和当前搜索结果自然贴合主题强调色。
- 输入完整词语或搜索 2.0 语法后自动收起联想浮层；窄屏下浮动语音迷你条不再遮挡顶部日期条。

**Safari / WebKit 与多浏览器保障**
- 修复本地 Safari（`file://`）在 IndexedDB 拒绝写入 `Blob` 时无法保存聊天文字或跨聊天搜索的问题（自动回退为字节数组存储）。
- 修复 WebKit 下的拖放回退与 `ResizeObserver` 循环报错，并在 `navigator.storage` 不可用时给出清晰的备份提示。
- CI 现已覆盖 Chromium、Firefox 和 WebKit 三大浏览器引擎的端到端测试。

---

## v2.1.0 — 2026 年 11 月

承诺不变：一个文件，不用安装，什么都不离开这台设备。下载 `whatsapp_viewer.html`，
把 WhatsApp 导出拖进去就行。

**接着上次读**
- 重新打开聊天，会停在你上次读到的那条消息（设置 → 习惯里可以关掉）。
- 回忆里的文件按它本来的样子显示：第一张贴图、第一段视频、GIF 和第一条语音，以及
  “随机回忆”卡片，都会显示图片或直接播放，不再只写文件名。

**什么都找得到**
- 搜索 2.0：`from:`、`has:photo`、`before:` / `after:`、`is:bookmarked`、
  `"完整短语"`、`-排除`、`OR`，还有日期范围和“最相关”排序。
- 不用管重音符号（`cafe` 能找到 *café*），打错字会提示“你是不是要找……”，
  简体和繁体互相都能找到。
- 可以在这台设备上保存的所有聊天里一起搜；有结果的月份会在时间河上亮起来。
- Alt+← / Alt+→ 在跳转记录里前后移动。

**照片、语音和视频**
- 导出里重复的照片，确定的时候会自动整理好（点一下就能恢复）；只是看起来像的才会先问你。
- WhatsApp 风格的语音播放器：波形、1× / 1.5× / 2×，读聊天时还有一个小播放条。
- 看照片时可以放大、旋转，下方有缩略图条和照片信息；画廊可以按整齐的行排列。

**阅读与保存**
- 回复串：“↳ 3 条回复”可以打开整串对话。
- 一次选多条消息，一起复制、收藏或存成 PDF。
- 收藏的笔记可以加 #标签，收藏可以导出成 Markdown。
- 聊得特别多的日子，会根据说过的话自动起一个标题。
- 设置 → 你的数据会显示浏览器保存了多少；改动多了会温和地提醒你做个备份。

**更安静的界面**
- 设置分成五页，ⓘ 说明书分成十二章，中英文都有。
- 一开始就是绿色的熊猫外观；想跟随设备的深色模式，一个开关就行。
- 强调色改成调色盘，还能选你自己的颜色。
- 不再有东西互相遮挡：聊天列表的 📌 / ✕、时间河上的收藏（挤在一起的会合成一个带数字的 ★）、
  屏幕底部的按钮和提示。
- 拖动时间线更轻快（慢手机上卡顿的帧约减少一半）。

---

## v2.0.0 — 2026 年 11 月

这是 2026 年 10 月重新接手这个项目之后的第一个正式版本，对应路线图第 1–7 阶段。
下载 `whatsapp_viewer.html`，用浏览器打开，再把 WhatsApp 导出的 .zip 或文件夹拖进去
就行。不用安装任何东西，任何内容都不会离开这台设备。

**隐私，而且可以验证**
- 运行时完全不联网。每个测试套件都会记录所有网络请求，出现任何一个就算失败。
- 由浏览器本身强制执行：内容安全策略（CSP）会拒绝页面发出的任何请求，哪怕将来某次修改不小心加了一个。
- ZIP 读取器是内置的，表情（Noto Color Emoji）也是内置的，不用任何网络字体。

**像 WhatsApp 一样显示**
- 通话、通知、投票、位置、联系人名片、一次性查看。
- 相册、回复、表情回应。
- 已编辑和已删除的消息。
- @提到，以及 2024 年新加的列表、引用和 `代码`。
- 圆形视频消息。
- 能读 104 种语言的导出，iPhone 和安卓都可以。
- 设备上没有字体能显示的字，会显示它的编码，而不是一个空方框。

**大聊天**
- 12.3 万条消息约 1.7 秒打开，内存约 48 MB。
- 50 万条消息也能流畅浏览。
- 回忆 → 我们的话 比测试版快了大约三倍。
- 时间轴跟手，阅读时内容不会突然跳动。

**回忆**
- 回忆：那年今天、第一次、高频时段、我们的词、故事。
- 带备注的书签。
- 纪念册。
- 把聊天保存为 PDF。
- 复制给 AI：复制前能预览复制的全部内容，不含能认出任何人的信息。

**你自己的更正**
- 查看器的每一个推断都看得到、改得了。改动保存为你自己的标注，从不改动导出文件
  本身。
- 同一个聊天的两份导出可以合并。
- 换了一份更新的导出，之前为旧导出保存的内容都还能找回来。
- 浏览器存不下的书签（比如磁盘满了）会明确告诉你，绝不悄悄丢失；恢复备份时，备份之后新加的书签会保留。

**像 WhatsApp，又像时光机**
- 左边是聊天列表，旁边是对话，一条顶栏，搜索框在里面。聊天的文字保存在这台设备上，
  在列表里点一下就能打开（照片从不保存）。
- **时间之河**：时间轴后面每个月一根竖条，书签是 ★；点一个月就跳过去。
- **这一天**：点聊天名字，看那天的照片、往年的今天和你的书签。
- **Ctrl/⌘K**：输入日期、词语、聊天名，或者你想做的事。
- **F**：沉浸阅读，只留下聊天。

**各种设备**
- 电脑、手机都能用，也可以安装成应用，离线同样能打开。
- 手机上先看到你的聊天；按返回键会关掉最上面的一层，或者回到聊天列表。
- 排版精确到像素（`test:spacing`）。
- 每种主题都符合 WCAG 2.1 AA 可读性标准。

**长久保存**
- 存档副本：原样的导出文件，加上不含脚本的网页版、纯文本和你的备注。
- `docs/FORMAT.md` 用白话写清每一种文件格式。

**中英文**全面支持，各有一份完整手册：`docs/MANUAL.md` 和 `docs/使用手册.md`。

**尚未验证**
- 真实的 iPhone 和 Safari（返回手势、表情、PDF 打印）。
- 几种查不到可靠样本的导出写法，见 `docs/EDGE_CASES.md` §4.2b。
