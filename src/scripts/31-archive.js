/* ============================================================
   ARCHIVE COPY — for the long term (2026-11-24)

   Lai: "whatever exists in 10, 20 or 30 years, there must be a way to open
   this." No program lasts that long for certain; plain files do. One .zip
   that needs nothing from this viewer to be read:
     chat/          the export exactly as WhatsApp wrote it (text byte for
                    byte, every photo / video / file it holds) — any text
                    editor reads it, and this viewer reopens the folder
     chat.html      the conversation as a page with NO script: any browser,
                    with JavaScript off, even a text-only one
     chat.txt       the conversation as plain text, with the reader's names
                    and corrections
     notes/         bookmarks and notes as text; everything saved for this
                    chat as JSON (the backup format, docs/FORMAT.md)
     README.txt     what each file is, in plain English and Chinese
   Written with the built-in STORE zip writer (13): nothing compressed,
   nothing fetched. O(N) over the messages + the size of the media.
   ============================================================ */
let _archiveBusy = false;

function _archiveMedia() {
  const seen = new Map();
  for (const m of state.messages) {
    if (m.attachment && !m.hiddenCopy && hasMedia(m.attachment) && !seen.has(m.attachment.toLowerCase())) seen.set(m.attachment.toLowerCase(), m.attachment);
  }
  return [...seen.values()];
}
function _archiveSize(names) {
  let bytes = 0;
  for (const n of names) { const v = state.fileMap.get(n.toLowerCase()); bytes += v ? (v.size || v.usize || 0) : 0; }
  return bytes;
}
const _archiveEsc = s => String(s).replace(/[⁦-⁩]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
function _archiveDay(m) {
  const p = dateParts(m.date);
  return p ? `${p[0]}-${String(p[1] + 1).padStart(2, '0')}-${String(p[2]).padStart(2, '0')}` : (m.date || '');
}
function _archiveWho(m) { return m.sender ? (getResolvedDisplayName(m.sender) || m.sender) : ''; }

/* The conversation as plain text: "2025-01-05 09:00  Ana: text". */
function _archiveText() {
  const out = [];
  for (const m of state.messages) {
    if (m._isReactionRecord || m.hiddenCopy) continue;
    const when = `${_archiveDay(m)} ${m.time || ''}`.trim();
    const body = (m.text || '').replace(/[⁦-⁩]/g, '');
    const att = m.attachment ? `[${displayFileName(m.attachment)}]` : '';
    if (m.isSystem) out.push(`${when}  — ${body || kindPreview(m) || ''}`);
    else out.push(`${when}  ${_archiveWho(m)}: ${[att, body].filter(Boolean).join(' ')}`);
  }
  return out.join('\n') + '\n';
}

/* The conversation as a page with no script, in parts (a Blob from strings). */
function _archiveHtml(title, mediaIn) {
  const parts = [];
  const me = state.myName;
  parts.push(`<!doctype html>\n<html lang="${CURRENT_LANG === 'zh' ? 'zh-CN' : 'en'}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${_archiveEsc(title)}</title><style>
body{margin:0;font:15px/1.45 system-ui,-apple-system,"Segoe UI",Roboto,"PingFang SC","Microsoft YaHei",sans-serif;background:#efeae2;color:#111b21}
main{max-width:860px;margin:0 auto;padding:16px}h1{font-size:20px;margin:8px 0 2px}.sub{color:#667781;font-size:13px;margin-bottom:16px}
.d{text-align:center;margin:14px 0 8px}.d span{background:#fff;border-radius:8px;padding:3px 10px;font-size:12.5px;color:#54656f}
.m{display:flex;margin:3px 0}.me{justify-content:flex-end}.sys{justify-content:center}
.b{max-width:75%;background:#fff;border-radius:9px;padding:6px 9px 4px;box-shadow:0 1px .5px rgba(0,0,0,.13);white-space:pre-wrap;overflow-wrap:anywhere}
.me .b{background:#d9fdd3}.sys .b{background:#fff5c4;font-size:13px;color:#54656f;text-align:center}
.n{font-size:12.5px;font-weight:600;color:#1f7a5c}.tm{font-size:11px;color:#667781;text-align:right}
.b img,.b video{max-width:100%;border-radius:6px;display:block}.b audio{max-width:100%}
@media (prefers-color-scheme:dark){body{background:#0b141a;color:#e9edef}.b{background:#202c33}.me .b{background:#005c4b}.sys .b{background:#1f2c33;color:#8696a0}.d span{background:#182229;color:#8696a0}.n{color:#53bdeb}.tm,.sub{color:#8696a0}}
</style></head><body><main>\n<h1>${_archiveEsc(title)}</h1>\n<div class="sub">${_archiveEsc(t('archive.htmlSub', { n: state.messages.length.toLocaleString(), date: new Date().toLocaleDateString() }))}</div>\n`);
  let day = null;
  for (const m of state.messages) {
    if (m._isReactionRecord || m.hiddenCopy) continue;
    const d = _archiveDay(m);
    if (d !== day) { day = d; parts.push(`<div class="d"><span>${_archiveEsc(formatDate(m.date) || d)}</span></div>\n`); }
    const side = m.isSystem ? 'sys' : (m.sender === me ? 'me' : 'them');
    let inner = '';
    if (!m.isSystem && side === 'them' && state.senders.length >= 3) inner += `<div class="n">${_archiveEsc(_archiveWho(m))}</div>`;
    if (m.attachment) {
      const f = m.attachment, href = 'chat/' + encodeURI(f).replace(/#/g, '%23');
      if (!mediaIn.has(f.toLowerCase())) inner += `<div>[${_archiveEsc(displayFileName(f))}]</div>`;
      else if (isImageExt(f)) inner += `<img src="${escapeHtml(href)}" alt="${_archiveEsc(displayFileName(f))}" loading="lazy">`;
      else if (isVideoExt(f)) inner += `<video src="${escapeHtml(href)}" controls preload="none"></video>`;
      else if (isAudioExt(f)) inner += `<audio src="${escapeHtml(href)}" controls preload="none"></audio>`;
      else inner += `<a href="${escapeHtml(href)}">${_archiveEsc(displayFileName(f))}</a>`;
    }
    const text = m.isDeleted ? positionPreview(m) : (m.text || (m.isSystem ? kindPreview(m) || '' : ''));   // deleted: worded as in the chat
    if (text) inner += `<div>${_archiveEsc(text)}</div>`;
    if (!m.isSystem && m.time) inner += `<div class="tm">${_archiveEsc(m.time)}</div>`;
    parts.push(`<div class="m ${side}"><div class="b">${inner}</div></div>\n`);
  }
  parts.push('</main></body></html>\n');
  return new Blob(parts, { type: 'text/html' });
}

function _archiveBookmarks() {
  const bm = (state.chatMeta && state.chatMeta.bookmarks) || {};
  const out = [];
  for (const k of Object.keys(bm).map(Number).filter(Number.isFinite).sort((a, b) => a - b)) {
    const m = state.messages[k], b = bm[k];
    if (!m) continue;
    out.push(`${_archiveDay(m)} ${m.time || ''}  ${_archiveWho(m)}: ${(m.text || (m.attachment ? '[' + displayFileName(m.attachment) + ']' : '')).replace(/[⁦-⁩]/g, '')}`);
    if (b && b.note) out.push(`    ${t('archive.noteLabel')}: ${b.note}`);
  }
  return out.length ? out.join('\n') + '\n' : t('archive.noBookmarks') + '\n';
}

function _archiveReadme(title, withMedia) {
  return `${title}
${'='.repeat(Math.min(60, title.length + 4))}

EN — An archive copy of a WhatsApp chat, made by WhatsApp Viewer-Zzz on
this device on ${new Date().toISOString().slice(0, 10)}. Nothing in it needs that viewer.

  chat/          The export exactly as WhatsApp wrote it: the chat text
                 file (UTF-8 plain text, one message per line, "date, time
                 - name: text")${withMedia ? ' and every photo, video and file it held' : ' (photos and videos left out)'}.
                 Any text editor opens it; WhatsApp Viewer-Zzz reopens the folder.
  chat.html      The conversation as a web page with no script. Open it in
                 any browser, even with JavaScript turned off.
  chat.txt       The conversation as plain text, with the names and
                 corrections you made.
  notes/bookmarks.txt   Your bookmarks and notes.
  notes/my-data.json    Everything saved for this chat (names, photos you
                 chose, bookmarks, corrections, keepsake), as JSON.

Keep this .zip somewhere safe; it holds a private conversation.

中文 — 这是一个 WhatsApp 聊天的存档副本，由 WhatsApp Viewer-Zzz 于
${new Date().toISOString().slice(0, 10)} 在这台设备上生成。里面的任何文件都不需要那个查看器就能打开。

  chat/          WhatsApp 导出的原样文件：聊天文本（UTF-8 纯文本，每行一条消息，
                 "日期, 时间 - 名字: 内容"）${withMedia ? '，以及其中所有照片、视频和文件' : '（未包含照片和视频）'}。
                 任何文本编辑器都能打开；WhatsApp Viewer-Zzz 可以重新打开这个文件夹。
  chat.html      不含任何脚本的网页版聊天。任何浏览器都能打开，关掉 JavaScript 也可以。
  chat.txt       纯文本版聊天，带着你设置的名字和更正。
  notes/bookmarks.txt   你的书签和备注。
  notes/my-data.json    这个聊天保存的全部内容（名字、你选的头像、书签、更正、纪念册），JSON 格式。

请把这个 .zip 放在安全的地方——里面是私人的对话。
`;
}

function openArchiveModal() {
  if (!state.messages.length) return;
  closeHeaderMenu(false);
  const media = _archiveMedia();
  const mb = (_archiveSize(media) / 1048576).toFixed(1);
  $('archive-media-label').textContent = t('archive.withMedia', { n: media.length.toLocaleString(), mb });
  $('archive-media').checked = true;
  $('archive-media-row').hidden = media.length === 0;
  $('archive-go-label').textContent = t('archive.save');
  $('archive-modal').classList.add('open');
  trapFocus($('archive-modal'));
}
function closeArchiveModal() {
  const modal = $('archive-modal');
  if (!modal.classList.contains('open')) return;
  releaseFocusFrom(modal);
  modal.classList.remove('open');
}

async function saveArchiveCopy() {
  if (_archiveBusy || !state.messages.length) return;
  _archiveBusy = true;
  const gen = state.loadGen, label = $('archive-go-label');
  try {
    const title = _pdfChatTitle();
    const withMedia = $('archive-media').checked;
    const files = [];
    const srcs = currentSources();
    for (let i = 0; i < srcs.length; i++) {
      const s = srcs[i];
      const raw = s.text instanceof Blob ? s.text : await zipEntryBlob(s.text);
      files.push({ name: (srcs.length > 1 ? `chat/export-${i + 1}/` : 'chat/') + (s.textName || '_chat.txt'), blob: raw });
    }
    const mediaIn = new Set();
    if (withMedia) {
      const names = _archiveMedia();
      for (let i = 0; i < names.length; i++) {
        if (state.loadGen !== gen) return;
        const blob = await getMediaBlob(names[i]);
        if (blob) { files.push({ name: 'chat/' + names[i], blob }); mediaIn.add(names[i].toLowerCase()); }
        if (i % 25 === 0) label.textContent = t('archive.packing', { pct: Math.round(i / Math.max(1, names.length) * 80) });
      }
    }
    files.push({ name: 'chat.html', blob: _archiveHtml(title, mediaIn) });
    files.push({ name: 'chat.txt', blob: new Blob(['﻿' + _archiveText()], { type: 'text/plain' }) });
    files.push({ name: 'notes/bookmarks.txt', blob: new Blob(['﻿' + _archiveBookmarks()], { type: 'text/plain' }) });
    const rec = (await dbGet(state.chatId)) || state.chatMeta || {};
    files.push({ name: 'notes/my-data.json', blob: new Blob([JSON.stringify(rec, null, 2)], { type: 'application/json' }) });
    files.push({ name: 'README.txt', blob: new Blob(['﻿' + _archiveReadme(title, withMedia)], { type: 'text/plain' }) });
    label.textContent = t('archive.packing', { pct: 90 });
    const zip = await buildStoreZip(files);
    if (state.loadGen !== gen) return;
    const url = URL.createObjectURL(zip);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${(title || 'chat').replace(/[\\/:*?"<>|]+/g, '_').trim() || 'chat'} - ${t('archive.fileWord')} ${new Date().toISOString().slice(0, 10)}.zip`;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
    closeArchiveModal();
    showCorrToast(t('archive.done'));
  } catch (e) {
    showCorrToast(t('alert.exportFailed', { msg: e && e.message ? e.message : String(e) }));
  } finally {
    _archiveBusy = false;
    label.textContent = t('archive.save');
  }
}

$('archive-item').addEventListener('click', e => { e.preventDefault(); e.stopPropagation(); openArchiveModal(); });
$('archive-cancel').addEventListener('click', closeArchiveModal);
$('archive-go').addEventListener('click', saveArchiveCopy);
$('archive-modal').addEventListener('click', e => { if (e.target === $('archive-modal')) closeArchiveModal(); });
