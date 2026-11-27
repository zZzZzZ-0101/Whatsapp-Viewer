# Release notes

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
