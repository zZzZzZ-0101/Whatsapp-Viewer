# 路线图 · WhatsApp Viewer-Zzz

> 这份文件是给你（Lai）一步步照着走的。每个阶段都有：目标、为什么、要粘贴进 Claude Code 的英文提示词、
> 验收关卡、以及你自己要在真实聊天上检查的东西。第一次从零开始请先看仓库根目录的 `开始这里.md`。
>
> 北极星：**把它当成一个能让失去聊天记录的人找到慰藉的东西。** 完全本地、不联网、单个文件；
> 电脑和手机都能打开；直接丢 zip 进去就能还原；看起来、用起来就像 WhatsApp 本身。
> 游戏和彩蛋相关的一切永久移出，这是一个纯粹的 WhatsApp viewer。

当前状态（2026-10-10）：基线已入库；测试工具链已就位；**相册消失 + "往回跳几次之后就跳不动"的老 bug 已找到根因并修复**（见 `LEGACY_ISSUES.md` L-01）。
其余遗留问题都在 L-02 ～ L-14，按下面四个阶段消化。

---

## 阶段 0 · 搭环境（你自己做，约 20 分钟，只做一次）

### 0.1 建 GitHub 仓库并推上去

1. GitHub 新建一个 **Private** 仓库，名字建议 `whatsapp-viewer-zzz`，不要勾选自动生成 README。
2. 解压我给你的 `whatsapp-viewer-zzz.zip`（里面已经带了 git 历史，三个提交：基线 → 工具链 → 相册修复）。
3. 在解压出来的文件夹里打开终端：

```bash
git remote add origin https://github.com/<你的用户名>/whatsapp-viewer-zzz.git
git push -u origin main
```

> 注意：`.claude/`、`.github/`、`.gitignore` 是隐藏文件夹/文件，用 GitHub 网页拖拽上传会漏掉，所以请用上面的命令推。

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

新建 session：选仓库 `whatsapp-viewer-zzz`、环境 `whatsapp-viewer`、模型选**当时最新最强的那个**，粘贴：

```
Read CLAUDE.md and docs/HANDOVER.md. Then run `npm run check`, `npm run test:smoke`
and `npm run test:scrub` and report the results in a short table. Do not change any files.
```

看到 smoke 12/12、scrubber 20/20 就说明环境完全就绪。

---

## 每个阶段的固定流程（四个阶段都一样）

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

## 阶段 3 · 手机 + 界面打磨

**目标**：手机上也能打开并好用；界面在保持你现有设计（Bright 默认主题、吉祥物、奶油色底）的前提下更精致、更省电；
**群聊（4–5 人）打开后要清楚、不乱**（L-17，2026-10-11 加入）。

**这一阶段有一个需要你拍板的决定**——手机怎么打开：

- **方案 A · 只发单个文件**：电脑完美；安卓部分浏览器能直接打开本地 html；**iPhone 从"文件"App 打开本地 html 不会运行 JavaScript**，基本用不了。
- **方案 B · 同一个文件 + 离线 PWA（推荐）**：把同一个 html 放到 GitHub Pages，加一个 manifest + service worker。
  第一次打开需要网络把"空壳"下载下来，之后**完全离线**可用，可"添加到主屏幕"像 App 一样；
  聊天数据**永远不上传**（测试会证明这一点）。安卓上还能做到：WhatsApp → 导出聊天 → 分享 → 直接选这个 App 打开。
  iPhone：导出到"文件" → 打开 App → 选 zip。

提示词（把 A/B 改成你的选择）：

```
Phase 3 of docs/ROADMAP.md: phones + UI polish. Distribution decision: <A or B>.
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
Plan first, include before/after screenshots for my review, and wait for approval.
```

**你要亲自检查**：手机上真的打开一次你的聊天；翻一翻、搜一搜、看看照片；截图发给我也行。

---

## 阶段 4 · 慰藉功能 + 交付

**目标**：做市面上没有、但对"找回回忆"的人最有意义的功能；正式发布；交接文档定稿。

提示词：

```
Phase 4 of docs/ROADMAP.md: comfort features, release, handover.
Read CLAUDE.md, docs/MARKET.md and docs/HANDOVER.md first.
1. Comfort features (offline only), propose a design for each before building:
   "On this day" memories; a printable keepsake (print stylesheet → PDF) for a date
   range or a set of bookmarks, with photos; a library that opens several chats from
   one zip drop; gentle first-open experience (explain what was and wasn't recovered,
   e.g. media cap, calls are logs only).
2. Market check: web-search current WhatsApp viewers again and update docs/MARKET.md;
   list any capability where we are now behind, with a recommendation.
3. Release: bump version in the info modal, tag v2.0.0, draft a GitHub Release with
   whatsapp_viewer.html attached and release notes in EN + ZH.
4. Finalise docs/ARCHITECTURE.md for the code as it now is, and /handover.
Plan first and wait for approval.
```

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
