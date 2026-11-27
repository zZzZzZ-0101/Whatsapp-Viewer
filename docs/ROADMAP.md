# 路线图 · WhatsApp Viewer-Zzz

> 这份文件是给你（Lai）一步步照着走的。每个阶段都有：目标、为什么、要粘贴进 Claude Code 的英文提示词、
> 验收关卡、以及你自己要在真实聊天上检查的东西。第一次从零开始请先看仓库根目录的 `开始这里.md`。
>
> 北极星：**把它当成一个能让失去聊天记录的人找到慰藉的东西。** 完全本地、不联网、单个文件；
> 电脑和手机都能打开；直接丢 zip 进去就能还原；看起来、用起来就像 WhatsApp 本身。
> 游戏和彩蛋相关的一切永久移出，这是一个纯粹的 WhatsApp viewer。

当前状态（2026-10-10）：基线已入库；测试工具链已就位；**相册消失 + "往回跳几次之后就跳不动"的老 bug 已找到根因并修复**（见 `LEGACY_ISSUES.md` L-01）。
其余遗留问题都在 `docs/LEGACY_ISSUES.md`，按下面的阶段消化。

---

## 阶段 0 · 搭环境（你自己做，约 20 分钟，只做一次）

### 0.1 建 GitHub 仓库并推上去（已完成）

仓库：`zZzZzZ-0101/Whatsapp-Viewer`（文件都在根目录）。详见 `开始这里.md` 第一节第 2 步。
`.claude/`、`.github/` 这类隐藏文件夹用网页拖拽上传会被漏掉——不要用网页上传。

### 0.2 让 Claude Code 能进这个仓库

打开 [claude.ai/code](https://claude.ai/code)，按引导安装 **Claude GitHub App**，安装时只勾选这个仓库就够了。
（装了 App 之后，PR 的 **Auto-fix**——CI 失败自动修——也能用。）

### 0.3 建一个专用的 Cloud Environment

在 claude.ai/code 输入框上方那一排，点显示当前环境名字的 **云朵图标** → **Add cloud environment**，填：

| 字段 | 填什么 |
|---|---|
| **Name** | `whatsapp-viewer` |
| **Network access** | **Trusted**（只放行 npm、GitHub 等白名单；查网页用的是 Claude 自己的搜索工具，不受这个影响） |
| **Environment variables** | 见下面代码块 |
| **Setup script** | 见下面代码块 |

Environment variables（原样粘贴）：

```
BASH_DEFAULT_TIMEOUT_MS=600000
BASH_MAX_TIMEOUT_MS=1200000
TZ=Asia/Singapore
```

Setup script（原样粘贴）：

```bash
#!/bin/bash
# Runs once per environment; the result is cached (~7 days). Must finish < 5 min.
# Make sure a headless Chromium + Playwright exist for the real-browser tests.
set -u
if [ -d /opt/pw-browsers ] && [ -d /opt/node-tools/node_modules/playwright ]; then
  echo "playwright + chromium already present in the image"
else
  npm install -g playwright@1.56.1 || echo "WARN: npm install playwright failed"
  npx -y playwright@1.56.1 install chromium || echo "WARN: browser download blocked — switch Network access to Custom and add cdn.playwright.dev and playwright.download.prss.microsoft.com (keep the default list ticked)"
fi
node --version
exit 0
```

> 为什么这样配：测试会开一个真的 Chromium 去打开你的 viewer（以前所有 session 都没有浏览器，
> 所以 scrubber 修了八次都没法真正验证）。2026-10 的云端镜像已经自带 Playwright 和 Chromium，
> 脚本只是兜底；如果哪天镜像变了导致下载被拦，按脚本里的 WARN 提示把网络改成 Custom 即可。

### 0.4 试跑一次（确认环境 OK）

新建 session：选仓库 `Whatsapp-Viewer`、环境 `whatsapp-viewer`、模型选**当时最新最强的那个**，粘贴：

```
Read CLAUDE.md and docs/HANDOVER.md. Then run `npm run check`, `npm run test:smoke`
and `npm run test:scrub` and report the results in a short table. Do not change any files.
```

看到 smoke 12/12、scrubber 20/20 就说明环境完全就绪。

---

## 每个阶段的固定流程（每个阶段都一样）

1. 新建 session（同一个仓库 + 同一个环境），模式选 **Plan**。
2. 粘贴该阶段的提示词 → Claude 读文档、跑测试、出计划。
3. 你看计划，有意见直接说；同意就回 **Continue**（你一向的习惯，CLAUDE.md 里已写明 Continue = 执行）。
4. 它会在新分支上实现、跑完所有关卡、开 PR。
5. **你自己在真实聊天上验收**：PR 页面 → Files changed → `whatsapp_viewer.html` → 右上角 *View file* → *Download raw*，
   双击打开，把你真实的导出拖进去，照着该阶段的"你要亲自检查"清单点一遍。
6. 没问题就 merge；有问题在 session 里说（或在 PR 上留言，开了 Auto-fix 它会自己修）。
7. 最后在 session 里输入 `/handover`，它会更新交接文档并提交。**这一步别省**——两三年后能不能接着做，全靠它。

---

## 阶段 1 · 稳固 + 彻底断网

**目标**：零外部请求（字体、zip 库、截图库全部去掉）；修掉所有已知的小坑和安全问题。

**为什么先做这个**：不联网是这个工具最大的卖点，也是前提；而且 zip 现在离线根本打不开（JSZip 走 CDN）。

提示词：

```
Phase 1 of docs/ROADMAP.md: stabilise and make the viewer 100% offline.
Read CLAUDE.md, docs/LEGACY_ISSUES.md, docs/ARCHITECTURE.md and docs/DECISIONS.md first.

Scope (issue ids from LEGACY_ISSUES.md):
- L-04: remove ALL outside dependencies.
  * Replace JSZip with a native ZIP reader: parse the central directory, inflate entries
    lazily with DecompressionStream('deflate-raw'), support STORE, ZIP64, UTF-8 names,
    nested zips, and a drop containing several chats. Media is extracted on first view,
    not at load. Same for the gallery "download selected as ZIP" (write a STORE zip natively).
  * Remove Google Fonts; use a system font stack that looks good for Latin and CJK
    (e.g. -apple-system, "Segoe UI", "PingFang SC", "Microsoft YaHei", "Noto Sans CJK SC").
    Keep the Font Family setting meaningful or remove it — propose which.
  * Remove html2canvas; replace "export analytics as image" with a native approach
    or a print-to-PDF keepsake — propose the option with the best result offline.
  * Empty KNOWN_EXTERNAL in tests/static-checks.mjs and ALLOWED_ATTEMPTS in
    tests/e2e/smoke.mjs so any request now fails the suites. Update the info-modal
    "Does it ever touch the internet?" text (EN + ZH) to the truth: zero requests.
- L-06 duplicate wiring on a second chat drop, L-07 duration format, L-09 i18n literals,
  L-11 HTML injection from imported backups, L-12 dead wallpaper code.
- L-10 activity logs: present the options to me; do not decide alone.
Add a zip fixture to the tests (write zips with node:zlib in a test helper) and a
regression scenario for every fix. Plan first and wait for my approval.
Gates: npm run check, test:smoke, test:scrub all green; bench run appended.
```

**关卡**：`check` 里外部依赖为 0；smoke 断网也全过；zip（含大文件、嵌套 zip）能直接拖进去。

**你要亲自检查**：关掉 Wi-Fi，双击 html，把**原始的 .zip**（不要解压）拖进去——能打开、照片在、语音能播、
相册能看到；中英文切换后所有弹窗都是对应语言。

---

## 阶段 2 · 忠实还原 + 性能

**目标**：每一种 WhatsApp 行都按 WhatsApp 的样子显示（通话、商家账号、投票、位置、名片、阅后即焚、置顶……）；
12 万条消息秒开。

**开始前你要做的一件事（很重要）**：从你**真实的**导出里找出这些行，**匿名化**（换掉人名、号码、地点，
保留原文措辞和标点）后，按 `docs/EDGE_CASES.md` 第 3 节的方法放进 `tests/corpus/`：
一条语音通话、一条未接来电、一条视频通话、Didi（或任何商家）聊天开头那几行、一个投票、一个位置、一张名片。
中文手机导出和英文手机导出各来一份最好。**我写的那些例句是凭记忆的，必须用真实的行来校准**——这是
"跟着 WhatsApp 更新一直准确"的根基。

提示词：

```
Phase 2 of docs/ROADMAP.md: faithful rendering + performance.
Read CLAUDE.md, docs/EDGE_CASES.md, docs/LEGACY_ISSUES.md (L-03, L-05, L-14) first.
Real anonymised lines have been added to tests/corpus/ — they override any example
string in EDGE_CASES.md.

1. Parser: give every message a `kind` (+ `meta`) per EDGE_CASES.md §1, driven by a
   single data table of per-locale rules (EN + ZH at minimum), not scattered regexes.
   Calls render as WhatsApp call chips on the caller's side; business notices as a
   pill + header business badge; polls, locations (no map tiles — offline), contacts
   (parse the .vcf), view-once, pending, pinned as their own components.
   Event kinds are excluded from stats, response times, sentiment, word cloud, Rewind.
   isGroupChat() must not flip because of a business or notice sender.
   Also: day/month-first inference for ambiguous dates; emoji-only messages shown
   large without a bubble; a one-time banner explaining the export's media cap when
   older media are omitted.
2. L-03: build message rows lazily (only the render window), restore the documented
   invariant, and make the window invariant a check in tests/e2e/scrubber.mjs.
3. L-14: velocity-aware prefetch for fast flicks; keep the single-mutator queue.
Research online (web search) how current WhatsApp versions word these lines in
English and Chinese exports before writing rules; cite what you find in EDGE_CASES.md.
Plan first and wait for approval.
Gates: npm run test:corpus -- --strict passes; check/smoke/scrub green;
bench at 123k: loadMs < 3000, heapMB < 100, rowsInMemory <= 6000 (record before/after).
```

> **状态（2026-10-11）**：代码已完成，所有测试通过（详见 HANDOVER 最新一条）。措辞没有等真实的行：
> 按你的要求，直接内嵌了 WhatsApp 自己的界面文字（104 种语言、iOS + Android）。
> **还缺你的一步**：从真实导出里挑几行（通话、商家、投票、位置、名片），匿名化后放进 `tests/corpus/`，
> 把"未验证"的规则（已接通话时长、阅后即焚、置顶）校准成"已验证"。

**你要亲自检查**：打开你的 12 万条真实聊天——秒开吗？往回拖 scrubber、点 Rewind、搜索很早的词、再拖回最新，
来回五六次（就是你以前那套复现动作）；通话、商家消息是不是像手机上那样显示。

---

## 整理（2026-10-11，已完成）

仓库移到根目录、找回网页上传时丢掉的 9 个文件（`.claude/`、`.github/`、`开始这里.md`）、删掉旧 zip 和没用的代码、
修好"表情被切一半变成方框"的问题（L-23）、README 加了截图（`npm run screenshots` 从合成聊天生成）。
你的决定：表情风格用**离线风格包**；下一步先做**纠正**再做**回忆**；仓库放根目录。

---

## 阶段 3 · 纠正（人在回路）

> **状态（2026-10-11）**：已完成。右键（手机上长按）一条消息 →"显示不对？"；聊天头像 →"我的更正"。
> 详见 HANDOVER 最新一条。

**目标**：这个文件做的每一个"猜测"——这行是通话、这是商家、日期是日/月还是月/日、谁是"我"、这几张照片是一组、
这条回复引用的是哪条——你都看得见、都能改。改动是**你自己的批注**（像书签一样存在本机），**永远不改导出文件**，
每一条都能单独撤销，备份时一起导出。以后所有新功能都按这个原则设计。

提示词：

```
Phase 3 of docs/ROADMAP.md: the corrections layer (human-in-the-loop).
Read CLAUDE.md, docs/EDGE_CASES.md, docs/DECISIONS.md and docs/LEGACY_ISSUES.md first.
Principle: every automatic inference the viewer makes is visible and correctable by the
user. A correction is the user's own annotation stored per chat (IndexedDB, like
bookmarks) — never a change to the export — undoable one by one, and part of backups.
1. Inventory every inference in whatsapp_viewer.html (message kind, sender and "me",
   one person under two names, business vs person, group vs 1-on-1, day/month order,
   album grouping, reply targets, reaction attribution, emoji-only, deleted/edited,
   media mapping, word cloud words, sentiment, Rewind picks, hard periods to hide)
   and propose which get a correction and how it looks.
2. One consistent entry point: "Not right?" in the message context menu — right-click
   on computers, long-press on phones — opening a small sheet with only the choices
   that apply. For kinds, offer "apply to all N lines with this wording".
3. Corrections flow into everything downstream (rendering, search, analytics, Rewind,
   group detection) and survive re-opening the chat (stable message fingerprints,
   not array indices).
4. "My corrections" list in chat info, each undoable; included in backup export/import
   (validated like every import, L-11).
5. "Copy this line for a report": the anonymised raw line + what the viewer detected,
   to the clipboard only (no network) — ready for a GitHub issue or tests/corpus.
Tests: one browser scenario per correction type, incl. re-open and backup round-trip.
Algorithm + Big-O for the overlay lookup. Plan first and wait for approval.
```

**你要亲自检查**：在你的真实聊天里找一条显示错的行，用"Not right?"改掉；关掉再打开，确认还在；撤销一次。

---

## 阶段 3.5 · 一个聊天、几份导出（2026-10-11，已完成）

你在 4 月丢了聊天记录：两年的历史在朋友那份导出里，你自己的导出从 5 月 18 日开始。现在可以把两份（或更多）
导出合成一条时间线：一起拖进来 →"这是同一个聊天——合并"；或者在聊天头像 →"添加这个聊天的另一份导出"。
不重复、不丢消息；你那份里的照片会补到朋友那份"媒体已省略"的地方；两部手机时区不同也能对齐；
"Li Lai" 和 "Lai Li" 会被认成同一个人；第一次打开会问"你是哪一位？"。

---

## 阶段 4 · 回忆（整整一个阶段只做这个）

> **状态（2026-10-12）**：已完成。📊 按钮现在打开"回忆"：今天（那年今日、第一次、里程碑、重要的日子、Rewind）、
> 故事、我们的话、每一天、收藏、成员（群聊）、数据、纪念册。另外按你的要求加了"简洁"主题（设置 → 主题），
> 群聊默认头像换成 WhatsApp 那样的两个人图标。详见 HANDOVER 最新一条。

**目标**：这个文件除了离线和安全，最重要的是**回看**——给失去机会的人、给 WhatsApp 将来不在了也想留住聊天的人。
统计页和 Rewind 变成一个真正的"回忆"空间。它建立在阶段 3 和 3.5 之上：你的更正、合并后的时间线、
"你是哪一位"、你隐藏的时段/词/回忆，都要在每一个回忆页面里生效。

提示词（2026-10-11 按阶段 3 / 3.5 的结果更新）：

```
Phase 4 of docs/ROADMAP.md: Memories — reminiscence and analytics, the whole session.
Read CLAUDE.md, docs/MARKET.md, docs/DECISIONS.md and the analytics, Rewind, gallery,
bookmark and corrections code first. Everything offline.
Built on Phases 3 and 3.5:
- Every page reads the corrected model (kinds, aliases, "me", hidden periods, hidden
  words, hidden Rewind memories) and refreshes after a correction, like analytics does.
- Works the same on a chat combined from several exports; the "where an export starts"
  dividers are not memories; "me" may be unknown ("just reading").
- Anything the viewer picks for you (a highlight, an important day, "our words") can
  be hidden by the user, stored as their own correction — never by changing the export.
- Memories are stored by message fingerprint, never by list position.
Gentle by default — the reader may be grieving: nothing pops up unasked, no "last
message" or "longest silence" headline, no mood scoring of a person, every card has
"hide this" and any period can be hidden everywhere at once.
Propose a design (with mock screenshots from a synthetic chat) for:
1. On this day — what was said on this date in earlier years (and nearby days).
2. Story view — the chat as chapters by year and month, with highlights.
3. Firsts and milestones — first message, photo, call, voice note; 1,000th message…
4. "Our words" — phrases distinctive to this chat, a year, a person (log-likelihood
   against the chat's own baseline, n-grams, EN + ZH segmentation), not plain counts.
5. Important days — automatic burst detection (e.g. Kleinberg) over daily activity.
6. Calendar heatmap — every day of the chat; click to jump.
7. Collections — photo wall by month, all voice notes, places shared, links.
8. People — one page per person in group chats (L-17 ties in).
9. Keepsake book — chosen memories, photos and notes, print → Save as PDF.
Algorithm + Big-O for each; heavy work in idle time, cached per chat and rebuilt after
a correction; 123k-message bench (load must not regress; add the Memories timings).
Tests: a synthetic chat with planted facts (a burst day, a recurring phrase, known
firsts, a fixed "today"), corrections and hidden periods flowing through, EN + ZH,
zero requests, whole characters. Plan first and wait for approval.
```

**你要亲自检查**：在你的 12 万条聊天上打开每个回忆页面；在合并后的那条聊天上也打开一次；挑一段做成纪念册 PDF。

---

## 阶段 5 · 手机 + 界面重新设计

> **状态（2026-10-14）**：已完成（按你的建议选了方案 B）。熊猫和小猪主题（6 个变体，涂鸦背景，默认"竹林"），
> 首页的黄色笑脸换成了熊猫/小猪吉祥物；一整套自己画的线条图标代替 emoji；手机上头部显示聊天名字，
> 三个按钮 + ⋮ 菜单，时间轴占满整行（L-24）；所有主题的文字都达到 WCAG AA 对比度（L-32）；
> 可安装的离线 App（`app/`，GitHub Pages）。原计划的"从 WhatsApp 分享直接打开"已经去掉（2026-10-14 审查发现：安卓的"分享"其实是一次上传，万一离线组件被系统清掉，聊天会被发到服务器——违反"数据不离开设备"）。现在先把导出存到"文件"，再从 App 里打开。
> 开源工具：ESLint、axe-core、fast-check（只用于测试，不随文件发布）。
> 还没做：位置条和搜索卡片里的纯文字预览仍用 emoji；快速甩动时间轴的读取量比阶段 4 低约 12%，原因未找到（L-37）。
> **2026-10-15 更新**：按你的要求把外观拆成三个互不重叠的选择——**主题**（亮彩 / 浅色 / 简洁 / 深色：只管底色和面板）、
> **皮肤**（无 / 熊猫 / 小猪：只管图案和吉祥物，从不改变颜色）、**强调色**（14 种，含竹林、水墨、樱花、蜜桃四个色系，在浅色/深色下也给背景着色）。
> 原来的 6 个熊猫小猪主题自动迁移，样子一模一样（例如"竹林" = 浅色 + 熊猫 + 竹林，`test:appearance` 逐个颜色核对）；168 种组合全部达到 WCAG AA。

**目标**：手机上也能打开并好用；整套图标和界面重新设计成像微软 / Google / Meta 出品的正式产品（你 2026-10-11 说现在的图标"简陋、幼稚"）；
**群聊（4–5 人）打开后要清楚、不乱**（L-17，2026-10-11 加入）。
**一整套 UI 系统**（你 2026-10-12 说"以后要专注 UI 系统"）：统一的图标（同一种线条/填充风格、同一套尺寸）、
颜色和间距规范、头部布局；群聊默认头像已经先按 WhatsApp 的样子改好（L-30），这一阶段把其余图标都做成同一套。

**这一阶段有一个需要你拍板的决定**——手机怎么打开：

- **方案 A · 只发单个文件**：电脑完美；安卓部分浏览器能直接打开本地 html；**iPhone 从"文件"App 打开本地 html 不会运行 JavaScript**，基本用不了。
- **方案 B · 同一个文件 + 离线 PWA（推荐）**：把同一个 html 放到 GitHub Pages，加一个 manifest + service worker。
  第一次打开需要网络把"空壳"下载下来，之后**完全离线**可用，可"添加到主屏幕"像 App 一样；
  聊天数据**永远不上传**（测试会证明这一点）。安卓上还能做到：WhatsApp → 导出聊天 → 分享 → 直接选这个 App 打开。
  iPhone：导出到"文件" → 打开 App → 选 zip。

提示词（把 A/B 改成你的选择）：

```
Phase 5 of docs/ROADMAP.md: phones + professional redesign. Distribution decision: <A or B>.
Theme pick (from docs/design/zzz_styles.html): <paste the 复制我的选择 text here>.
Read CLAUDE.md and docs/LEGACY_ISSUES.md (L-08, L-13) first.
1. Mobile: audit and fix every screen at 390x844 and 360x780 (add these viewports to
   the smoke suite with screenshots in tests/out/screens/). Touch targets >= 44px,
   safe areas, one-hand reach for search/scrubber, no hover-only controls.
2. If B: add an installable offline PWA around the SAME single file (manifest,
   service worker that caches only the app shell, Web Share Target for .zip on Android,
   file picker on iOS). Prove in a test that no chat bytes ever leave the page.
3. Panda & pig themes: implement Lai's pick from docs/design/THEMES.md (themes,
   doodle chat background, animated mascots, density/line/strength settings).
4. L-08 paint cost: replace `transition: all`, cut stacked backdrop-filters, make
   refreshMessageTopCache incremental. Keep Lai's visual identity (Bright default,
   mascot, cream palette, accent picker); polish spacing/typography consistency.
5. Accessibility pass (contrast, focus order, screen-reader names) — WCAG 2.1 AA.
6. Group chats (L-17): opening a 4–5 person group must feel calm, not messy —
   who is who (names, colours, avatars), who "I" am, the header and the
   participant switcher. Start from the review + proposal in docs/HANDOVER.md.
7. Icons: replace every emoji used as an icon (📞 🏢 🔒 📊 ⚙ …) with ONE professional
   SVG icon set inlined in the file (Fluent UI System Icons, MIT, or Material Symbols,
   Apache-2.0) — consistent stroke, sizes and states. Lai wants it to look like a
   product from Microsoft / Google / Meta; reconcile that with the panda & pig theme
   direction in docs/design/THEMES.md and ask Lai which wins where.
8. Known from the 2026-10-11 screenshots: on phones the header is crowded and the chat
   name is missing; the ↓ button covers jumbo emoji; times show seconds (19:02:00) —
   WhatsApp shows 19:02.
9. Every hover/right-click action gets a touch equivalent (long-press) so the same file
   can later be wrapped as an app (Capacitor for iOS/Android, Tauri for desktop).
Plan first, include before/after screenshots (npm run screenshots) for my review, and
wait for approval.
```

**你要亲自检查**：手机上真的打开一次你的聊天；翻一翻、搜一搜、看看照片；截图发给我也行。

---

---

## 阶段 6 · 表情与文字

**目标**：再也不出现方框（□ / 带叉的方框）；表情可以在设置里换风格；文字和表情都经过"刁钻"测试。
你的决定（2026-10-17，改过一次）：**Google Noto 彩色表情直接内置**在文件里（Chrome / Edge / Firefox 显示 Noto，
Safari / iPhone 仍显示苹果自己的表情）；其他免费风格（Twemoji、OpenMoji、Fluent）只在使用手册里给链接。
最早的想法是"离线风格包"（每种风格一个单独文件），看过四种风格对比后改成了内置 Noto——见 DECISIONS 2026-10-17。
苹果、三星、WhatsApp 自己的表情是专有的，不能打包。

提示词：

```
Phase 6 of docs/ROADMAP.md: emoji and characters.
Read CLAUDE.md, docs/LEGACY_ISSUES.md (L-23) and tests/e2e/characters.mjs first.
1. Torture corpus: every emoji up to the newest Unicode version (ZWJ sequences, skin
   tones, flags incl. tag flags, keycaps, VS15/VS16), rare CJK (Extension B–I), RTL,
   combining marks, invalid UTF-8/UTF-16, very long lines. Run it through every
   surface (bubble, search, analytics, word cloud, Rewind, bookmarks, gallery, export)
   and reproduce any crash or broken character before fixing it.
2. ~~Emoji style packs~~ — DONE differently (2026-10-17, Lai): Google's Noto Color
   Emoji is built into the file for Chrome / Edge / Firefox (Safari keeps Apple's);
   other free styles are only links in the manual. See DECISIONS 2026-10-17.
3. ~~Missing-glyph fallback for rare CJK characters (optional CJK pack) and a visible
   hint when the system font has no glyph, instead of a silent box.~~ — DONE
   2026-11-25 (L-62): a chip with the character's code; no font pack (size) —
   see DECISIONS 2026-11-25.
Plan first and wait for approval.
```

---

## 阶段 7 · 交付

**目标**：做市面上没有、但对"找回回忆"的人最有意义的功能；正式发布；交接文档定稿。

提示词：

```
Phase 7 of docs/ROADMAP.md: release and handover.
Read CLAUDE.md, docs/MARKET.md and docs/HANDOVER.md first.
1. Gentle first-open experience (explain what was and wasn't recovered, e.g. media
   cap, calls are logs only) and a library of the chats opened before.
   ("On this day" and the keepsake book moved to Phase 4 · Memories.)
2. Market check: web-search current WhatsApp viewers again and update docs/MARKET.md;
   list any capability where we are now behind, with a recommendation.
3. Name: app stores reject names that suggest WhatsApp/Meta made the app — propose a
   name of our own if Lai wants to publish beyond GitHub.
   Release: bump version in the info modal, tag v2.0.0, draft a GitHub Release with
   whatsapp_viewer.html attached and release notes in EN + ZH.
4. Finalise docs/ARCHITECTURE.md for the code as it now is, and /handover.
Plan first and wait for approval.
```

状态（2026-11-25）：
- 第 1 步：已经由现有功能做到了——媒体被省略时的一次性说明（`mediaNote.cap` / `.none`）、
  “查看器自己推断了什么”（L-57）、最近聊天列表、通话卡片。
- 第 2 步：做完，见 docs/MARKET.md “Where we are behind”。
- 第 3 步：版本号改为 2.0.0（信息窗口和 package.json），发布说明在 docs/RELEASE_NOTES.md（中英文）。
  打 tag `v2.0.0` 和建 GitHub Release，要等 PR 合并进 main 之后再做（tag 必须打在 main 上）。
  （2026-11-27）发布已自动化：`.github/workflows/release.yml`——在 main 上打 `vX.Y.Z` 标签并推送，
  它会检查标签和 package.json 的版本一致、文件和 src/ 一致，然后建 Release，附上
  `whatsapp_viewer.html`、它的 SHA-256，以及 docs/RELEASE_NOTES.md 里这个版本的中英文说明。
  以后发新版本：改 package.json 和信息窗口的版本号，在 RELEASE_NOTES.md 顶部加一节，合并，打标签。
  也可以不打标签：GitHub → Actions → release → Run workflow（选 main），填版本号（如 2.0.0），
  它会自己在 main 上打标签并发布（2026-11-27 加：云端会话只能推送自己的分支，不能推送标签）。
  另起名字：只有要上架应用商店时才需要，现在不用。
- 第 4 步：ARCHITECTURE 已更新；交接日志见 docs/HANDOVER.md 2026-11-25。

做完这个阶段 → **总审查**（不需要再找任何人）：新开一个 session，模式选 Plan，粘贴：

```
Final review of the whole project. Run /phase-gate against the first commit
(the baseline), not just main. Then have the reviewer subagent review the complete
diff from the baseline commit to HEAD against CLAUDE.md, docs/MARKET.md's bar and
docs/EDGE_CASES.md. Report: every bar in MARKET.md as met / not met with evidence,
every LEGACY_ISSUES item's final status, and the bench numbers from the first and
last lines of tests/bench-history.jsonl. Fix nothing yet — give me the list first.
```

它列出的问题，你选哪些要修，回 Continue 让它修完，再 `/handover`。

---

## 以后变成 App（不用重写）

同一个 html 文件可以被"包"成各平台的 App，所以现在做的每个功能以后都能直接用：

| 方式 | 能在哪里用 | 说明 |
|---|---|---|
| **PWA**（可安装的网页应用） | iPhone、安卓、Windows、Mac | 第一次从网页安装，之后完全离线；安卓上 WhatsApp"导出聊天"可以直接发给它（阶段 5） |
| **Capacitor** | iOS / 安卓应用商店 | 把同一个文件包成真正的 App；iPhone 上也能出现在 WhatsApp 的分享菜单里 |
| **Tauri** | Windows、Mac、Linux（也支持手机） | 安装包小（约 10 MB），用系统自带的浏览器内核 |
| **Electron** | Windows、Mac、Linux | 安装包大（约 100 MB），但每台电脑上字体、表情完全一样 |

建议：单个 html 永远是唯一的"源头"；阶段 5 先做 PWA；要上应用商店时用 Capacitor。
为此从现在起每个功能都要有触屏操作（长按 = 右键），不依赖只有电脑浏览器才有的接口。
注意：应用商店一般不接受名字里带 "WhatsApp" 的 App（Meta 的商标），上架时要起自己的名字。

---

## 两三年后重新开启

1. claude.ai/code → 选这个仓库 + `whatsapp-viewer` 环境（如果环境没了，按阶段 0.3 重建）→ 选当时最新的模型。
2. 粘贴：

```
This project has been dormant. Read CLAUDE.md and the newest entries of docs/HANDOVER.md.
Run all verification gates and the benchmark, then tell me: what still works, what broke
(browser changes, WhatsApp export changes), and what the newest web platform features
could now improve. Propose a phased plan in the style of docs/ROADMAP.md. Change nothing yet.
```

3. 它会按同样的阶段格式给你一份新路线图——照着走就行。

## WhatsApp 更新了怎么办

- **最快**：在 session 里运行 `/whatsapp-format-watch`（仓库自带的技能）——它会上网搜最新的导出格式变化、
  对照语料库、提出需要新增/修改的解析规则。
- **词库**：WhatsApp 自己的多语言文字在 `tools/lexicon/`（`harvest.py` → `wa-lexicon.json` → `npm run lexicon:embed`），
  有新版字符串时按 `docs/EDGE_CASES.md` §4.1 刷新一次。
- **最准**：从你新导出的真实聊天里挑出显示不对的行，匿名化后加进 `tests/corpus/`，再让它修到 `--strict` 通过。
- **自动**：可以在 claude.ai/code 设一个每季度跑一次的 routine，提示词就是"Run /whatsapp-format-watch and open a PR if anything changed"。
