/* ============================================================
   SAVE CHAT AS PDF — local multi-page PDF 1.4 generator & print view

   Builds a standalone, visual PDF representation of the currently open chat
   without any external library or network request. Preserves:
     - Active theme or print-friendly light paper palette
     - Incoming / outgoing / system message bubbles & sender colours
     - Date divider pills, reply quotes, reactions & bookmark stars
     - Styled media placeholders (icon, media type, filename, or loaded preview)

   Two output paths:
     1. Direct `.pdf` download (`downloadChatPdf`): lays out and draws A4 pages
        on an offscreen 2× canvas, encodes each page as a DCTDecode JPEG XObject
        inside a valid %PDF-1.4 binary stream, and downloads `<chat>.pdf`.
        Cost: O(k) layout + O(P) canvas rasterisation for k messages across P pages,
        yielding to the UI every 4 pages. The pages are pictures (any script
        and emoji the device can show), so their text cannot be selected.
     2. Native browser print (`printChatPdf`): renders the selected messages into
        `#chat-print-view` with `body.print-chat` and invokes `window.print()`;
        "Save as PDF" there gives text that can be selected and searched.

   Written by another AI (Gemini, 2026-10-17, at Lai's request) and taken in
   with changes: one entry in the ⚙ menu only, an album is one card, the
   date range is read in local time, no alert boxes, no "current view" or
   "photo previews" choices (the previews option read a cache that does not
   exist). Albums and hidden copies follow the chat: one card per album.
   ============================================================ */

const PDF_MAX_MSGS = 2000;
const PDF_PREVIEW_LIMIT = 40;
/* More than PDF_MAX_MSGS messages are saved in parts of that size (2026-11-23
   walk-through: "The whole chat" quietly saved only the first 2,000 of
   5,936). _pdfPart is the part shown; it starts over when the choice does. */
let _pdfPart = 0, _pdfParts = 1;
let _pdfSelectedIndices = [];
let _pdfCustomIndices = null;
let _pdfBusy = false;
let _pdfChatId = null;   // the chat the dialog's choices belong to

/* Today as the reader's calendar has it (toISOString is UTC). */
function _pdfToday() {
  const x = new Date();
  return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;
}

function _pdfChatTitle() {
  if (isGroupChat()) return getResolvedGroupName() || t('group.defaultName');
  return getResolvedDisplayName(state.theirName) || state.theirName || t('app.title');
}

/* The album a message opens, if it is an album's first photo. */
function _pdfAlbum(i) {
  const b = state.bundleByMsgIdx ? state.bundleByMsgIdx[i] : undefined;
  return b !== undefined && b !== -1 && state.bundles[b].firstIdx === i ? state.bundles[b] : null;
}
/* An album's other photos are inside its card, as in the chat. */
function _pdfSkip(i) {
  const m = state.messages[i];
  if (!m || m.hiddenCopy) return true;
  const b = state.bundleByMsgIdx ? state.bundleByMsgIdx[i] : undefined;
  return b !== undefined && b !== -1 && state.bundles[b].firstIdx !== i;
}

function _pdfMediaInfo(m, i) {
  if (!m) return null;
  const album = i != null ? _pdfAlbum(i) : null;
  if (album) return { iconName: 'camera', kindLabel: t('pdf.ph.album', { n: album.count }), detail: '', mediaType: 'album', attachment: '' };
  if (m.kind === 'location') {
    return { iconName: 'place', kindLabel: t('kind.location'), detail: m.text || '' };
  }
  if (m.kind === 'contact') {
    return { iconName: 'contact', kindLabel: t('kind.contact'), detail: m.text || '' };
  }
  if (m.kind === 'poll') {
    return { iconName: 'poll', kindLabel: t('kind.poll'), detail: m.text || '' };
  }
  if (m.kind === 'view-once') {
    return { iconName: 'once', kindLabel: t('kind.viewOnce'), detail: '' };
  }
  if (m.kind === 'omitted') {
    return { iconName: 'camera', kindLabel: t('msg.mediaMissing'), detail: '' };
  }
  const mt = typeof memMediaType === 'function' ? memMediaType(m) : null;
  if (!mt && !m.attachment) return null;
  const iconName = mt === 'photo' ? 'camera'
    : mt === 'video' ? 'film'
    : mt === 'audio' ? 'mic'
    : mt === 'sticker' ? 'sticker'
    : 'doc';
  const kindKey = mt === 'photo' ? 'pdf.ph.photo'
    : mt === 'video' ? 'pdf.ph.video'
    : mt === 'audio' ? 'pdf.ph.audio'
    : mt === 'sticker' ? 'pdf.ph.sticker'
    : 'pdf.ph.doc';
  return {
    iconName,
    kindLabel: t(kindKey),
    detail: m.attachment || '',
    mediaType: mt || 'doc',
    attachment: m.attachment || '',
  };
}

function _pdfCollectIndices() {
  const mode = ($('pdf-range') && $('pdf-range').value) || 'all';
  const out = [];
  let totalMatched = 0;
  const N = state.messages.length;
  if (!N) return { indices: out, totalMatched: 0, capped: false, parts: 1, first: 0 };
  const skip = _pdfPart * PDF_MAX_MSGS;
  const take = i => { if (totalMatched >= skip && out.length < PDF_MAX_MSGS) out.push(i); totalMatched++; };

  if (mode === 'selection' && Array.isArray(_pdfCustomIndices) && _pdfCustomIndices.length) {
    for (const i of _pdfCustomIndices) {
      if (!state.messages[i] || state.messages[i].hiddenCopy) continue;
      take(i);
    }
  } else if (mode === 'bookmarks') {
    const bm = (state.chatMeta && state.chatMeta.bookmarks) || {};
    const keys = Object.keys(bm).map(k => parseInt(k, 10)).filter(Number.isFinite).sort((a, b) => a - b);
    for (const i of keys) {
      if (!state.messages[i] || state.messages[i].hiddenCopy) continue;   // a bookmarked album photo stays
      take(i);
    }
  } else if (mode === 'dates') {
    const fromVal = ($('pdf-from') && $('pdf-from').value) || '';
    const toVal = ($('pdf-to') && $('pdf-to').value) || '';
    const fromMs = fromVal ? Date.parse(fromVal + 'T00:00:00') : -Infinity;
    const toMs = toVal ? Date.parse(toVal + 'T23:59:59') : Infinity;
    for (let i = 0; i < N; i++) {
      if (_pdfSkip(i)) continue;
      const dMs = parseDateMs(state.messages[i].date);
      if (dMs < fromMs || dMs > toMs) continue;
      take(i);
    }
  } else {
    for (let i = 0; i < N; i++) {
      if (_pdfSkip(i)) continue;
      take(i);
    }
  }
  const parts = Math.max(1, Math.ceil(totalMatched / PDF_MAX_MSGS));
  if (_pdfPart >= parts && _pdfPart > 0) { _pdfPart = parts - 1; return _pdfCollectIndices(); }
  return { indices: out, totalMatched, capped: parts > 1, parts, first: skip };
}

function _pdfBuildDomNodes(indices, { maxItems = Infinity } = {}) {
  const frag = document.createDocumentFragment();
  if (!indices.length) {
    const empty = document.createElement('div');
    empty.className = 'corr-hint';
    empty.textContent = t('pdf.empty');
    frag.appendChild(empty);
    return frag;
  }

  const firstMsg = state.messages[indices[0]];
  const lastMsg = state.messages[indices[indices.length - 1]];
  const header = document.createElement('div');
  header.className = 'pdf-doc-header';
  const hLeft = document.createElement('div');
  const hTitle = document.createElement('div');
  hTitle.className = 'pdf-doc-title';
  hTitle.textContent = _pdfChatTitle();
  const hSub = document.createElement('div');
  hSub.className = 'pdf-doc-sub';
  const today = _pdfToday();
  hSub.textContent = t('analytics.printSub', {
    from: formatDate(firstMsg.date),
    to: formatDate(lastMsg.date),
    n: indices.length.toLocaleString(),
    today: formatDate(today),
  });
  hLeft.append(hTitle, hSub);
  header.appendChild(hLeft);
  frag.appendChild(header);

  const bmMap = (state.chatMeta && state.chatMeta.bookmarks) || {};
  const isDark = document.body.classList.contains('theme-dark') && ($('pdf-theme') && $('pdf-theme').value) !== 'light';
  let lastDate = null;
  let lastSender = null;
  const count = Math.min(indices.length, maxItems);

  for (let k = 0; k < count; k++) {
    const idx = indices[k];
    const m = state.messages[idx];
    if (!m) continue;

    if (m.date !== lastDate) {
      lastDate = m.date;
      lastSender = null;
      const pill = document.createElement('div');
      pill.className = 'pdf-date-pill';
      pill.textContent = formatDate(m.date);
      frag.appendChild(pill);
    }

    const sys = m.isSystem || isEventKind(m);
    const isMe = !sys && m.sender === state.myName && !(state.chatMeta && state.chatMeta.meNone);
    const row = document.createElement('div');
    row.className = 'pdf-msg-row ' + (sys ? 'system' : (isMe ? 'me' : 'them'));

    const bubble = document.createElement('div');
    bubble.className = 'pdf-bubble';

    if (!sys && !isMe && m.sender && m.sender !== lastSender) {
      const sEl = document.createElement('div');
      sEl.className = 'pdf-sender';
      const sc = getSenderColors(m.sender);
      sEl.style.color = isDark ? sc.label : sc.labelLight;
      sEl.textContent = getResolvedDisplayName(m.sender) || m.sender;
      bubble.appendChild(sEl);
    }
    lastSender = sys ? null : m.sender;

    if (!sys && m.quotedText) {
      const qEl = document.createElement('div');
      qEl.className = 'pdf-quote';
      const qWho = m.quotedSender ? (getResolvedDisplayName(m.quotedSender) || m.quotedSender) + ': ' : '';
      qEl.textContent = truncateText(qWho + m.quotedText.replace(/\s+/g, ' '), 100);
      bubble.appendChild(qEl);
    }

    const media = sys ? null : _pdfMediaInfo(m, idx);
    if (media) {
      const ph = document.createElement('div');
      ph.className = 'pdf-media-ph';
      const icWrap = document.createElement('div');
      icWrap.className = 'pdf-media-ph-ic';
      icWrap.appendChild(iconEl(media.iconName));
      ph.appendChild(icWrap);
      const info = document.createElement('div');
      info.className = 'pdf-media-ph-info';
      const kindEl = document.createElement('div');
      kindEl.className = 'pdf-media-ph-kind';
      kindEl.textContent = media.kindLabel;
      info.appendChild(kindEl);
      if (media.detail) {
        const nameEl = document.createElement('div');
        nameEl.className = 'pdf-media-ph-name';
        nameEl.textContent = truncateText(media.detail, 70);
        info.appendChild(nameEl);
      }
      ph.appendChild(info);
      bubble.appendChild(ph);
    }

    let bodyText = '';
    if (m.isDeleted) {
      bodyText = m.sender === state.myName ? t('msg.deletedYou')
        : m.sender ? t('msg.deletedBy', { name: getResolvedDisplayName(m.sender) || m.sender })
        : t('msg.deletedSomeone');
    } else if (sys) {
      bodyText = (m.kind && m.kind !== 'text' && typeof kindPreview === 'function' && kindPreview(m)) || m.text || '';
    } else if (!media || (m.text && m.text !== m.attachment && m.text !== media.detail)) {
      bodyText = m.text || '';
    }

    if (bodyText) {
      const txtEl = document.createElement('div');
      txtEl.textContent = bodyText;
      bubble.appendChild(txtEl);
    }

    if (!sys) {
      const meta = document.createElement('div');
      meta.className = 'pdf-meta';
      const parts = [];
      if (bmMap[idx]) parts.push('★');
      if (m.edited) parts.push(t('msg.edited'));
      if (m.time) parts.push(formatTime(m.time));
      if (m.reactions && m.reactions.length) {
        parts.push(m.reactions.map(r => r.emoji).join(''));
      }
      meta.textContent = parts.join(' · ');
      bubble.appendChild(meta);
    }

    row.appendChild(bubble);
    frag.appendChild(row);
  }
  return frag;
}

function renderChatPdfPreview() {
  const rangeMode = ($('pdf-range') && $('pdf-range').value) || 'all';
  if ($('pdf-date-row')) $('pdf-date-row').style.display = rangeMode === 'dates' ? '' : 'none';

  const { indices, totalMatched, capped, parts, first } = _pdfCollectIndices();
  _pdfSelectedIndices = indices;

  const lightPaper = ($('pdf-theme') && $('pdf-theme').value) === 'light';
  const box = $('pdf-preview');
  if (box) {
    box.classList.toggle('pdf-light-paper', lightPaper);
    box.replaceChildren(_pdfBuildDomNodes(indices, { maxItems: PDF_PREVIEW_LIMIT }));
    box.scrollTop = 0;
  }

  let mediaItems = 0;
  for (const i of indices) {
    if (_pdfMediaInfo(state.messages[i], i)) mediaItems++;
  }
  const estPages = Math.max(1, Math.ceil(indices.length / 18));
  let summary = t('pdf.summary', {
    n: indices.length.toLocaleString(),
    m: mediaItems.toLocaleString(),
    p: estPages.toLocaleString(),
  });
  if (capped) {
    summary = t('pdf.partNote', {
      part: (_pdfPart + 1).toLocaleString(), parts: parts.toLocaleString(),
      from: (first + 1).toLocaleString(), to: (first + indices.length).toLocaleString(),
      total: totalMatched.toLocaleString(),
    }) + ' · ' + summary;
  }
  if ($('pdf-summary')) $('pdf-summary').textContent = summary;
  if ($('pdf-parts')) {
    $('pdf-parts').hidden = !capped;
    $('pdf-part-prev').disabled = _pdfPart === 0;
    $('pdf-part-next').disabled = _pdfPart >= parts - 1;
  }
  _pdfParts = parts;
  if ($('pdf-download-btn')) $('pdf-download-btn').disabled = indices.length === 0 || _pdfBusy;
  if ($('pdf-print-btn')) $('pdf-print-btn').disabled = indices.length === 0 || _pdfBusy;
}

function openChatPdfModal(customIndices) {
  if (!state.messages.length) return;
  closeHeaderMenu(false);
  if ($('profile-modal') && $('profile-modal').classList.contains('open')) closeProfileModal();

  // Another chat since the dialog was last open: its choices start again.
  if (_pdfChatId !== state.chatId) {
    _pdfChatId = state.chatId;
    $('pdf-range').value = 'all';
    $('pdf-from').value = '';
    $('pdf-to').value = '';
    _pdfPart = 0;
  }
  const selOpt = $('pdf-range-sel');
  if (Array.isArray(customIndices) && customIndices.length) {
    _pdfCustomIndices = customIndices.slice().sort((a, b) => a - b);
    if (selOpt) selOpt.hidden = false;
    $('pdf-range').value = 'selection';
    _pdfPart = 0;
  } else {
    _pdfCustomIndices = null;
    if (selOpt) selOpt.hidden = true;
    if ($('pdf-range').value === 'selection') $('pdf-range').value = 'all';
  }
  // Pre-fill date range bounds from the chat's first and last date
  const firstDate = state.messages[0] && state.messages[0].date;
  const lastDate = state.messages[state.messages.length - 1] && state.messages[state.messages.length - 1].date;
  // The day as the reader's calendar has it (toISOString is UTC: east of
  // Greenwich it gave the day before, and the last day fell out).
  const toIso = d => {
    const ms = parseDateMs(d);
    if (!Number.isFinite(ms) || ms <= 0) return '';
    const x = new Date(ms);
    return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;
  };
  if ($('pdf-from') && !$('pdf-from').value && firstDate) $('pdf-from').value = toIso(firstDate);
  if ($('pdf-to') && !$('pdf-to').value && lastDate) $('pdf-to').value = toIso(lastDate);

  renderChatPdfPreview();
  $('pdf-modal').classList.add('open');
  trapFocus($('pdf-modal'));
  if ($('pdf-download-btn')) $('pdf-download-btn').focus({ preventScroll: true });
}

function closeChatPdfModal() {
  const modal = $('pdf-modal');
  if (!modal || !modal.classList.contains('open')) return;
  releaseFocusFrom(modal);
  modal.classList.remove('open');
}

/* ---------- Pure-JS multi-page PDF 1.4 binary generator ----------
   Draws styled A4 pages onto a 2× offscreen canvas (1190 × 1684 px) and
   wraps the resulting JPEG streams into a valid %PDF-1.4 file. */
function _pdfWrapLines(ctx, text, maxWidth) {
  const out = [];
  const paragraphs = String(text || '').split('\n');
  for (const para of paragraphs) {
    if (!para) { out.push(''); continue; }
    let line = '', cut = -1;   // cut: where the line may break (after a space)
    const segs = (typeof _graphemeSeg !== 'undefined' && _graphemeSeg)
      ? Array.from(_graphemeSeg.segment(para), s => s.segment)
      : Array.from(para);
    for (let i = 0; i < segs.length; i++) {
      const ch = segs[i];
      const test = line + ch;
      if (ctx.measureText(test).width > maxWidth && line.length > 0) {
        // Break after the last space rather than inside a word; CJK (no
        // spaces) still breaks between characters.
        if (cut > 0 && !/\s/.test(ch)) { out.push(line.slice(0, cut).trimEnd()); line = line.slice(cut) + ch; }
        else { out.push(line.trimEnd()); line = /\s/.test(ch) ? '' : ch; }
        cut = -1;
      } else {
        line = test;
      }
      if (/\s/.test(ch) && line) cut = line.length;
    }
    if (line) out.push(line);
  }
  return out.length ? out : [''];
}

function _pdfRoundRect(ctx, x, y, w, h, r) {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
}

function _pdfPalette(lightPaper) {
  if (lightPaper) {
    return {
      bg: '#efeae2',
      headerBg: '#008069',
      headerText: '#ffffff',
      bubbleMe: '#d9fdd3',
      bubbleThem: '#ffffff',
      pillBg: '#ffffff',
      pillText: '#54656f',
      text: '#111b21',
      textDim: '#54656f',
      textFaint: '#667781',
      accent: '#008069',
      mediaBoxBg: 'rgba(17, 27, 33, 0.05)',
      mediaBoxBorder: 'rgba(17, 27, 33, 0.16)',
      isDark: false,
    };
  }
  const cs = getComputedStyle(document.body);
  const pick = (prop, fallback) => (cs.getPropertyValue(prop) || '').trim() || fallback;
  const isDark = document.body.classList.contains('theme-dark');
  return {
    bg: pick('--bg', isDark ? '#0b141a' : '#efeae2'),
    headerBg: pick('--hero-bg', '#008069'),
    headerText: pick('--hero-text', '#ffffff'),
    bubbleMe: pick('--bubble-me', isDark ? '#005c4b' : '#d9fdd3'),
    bubbleThem: pick('--bubble-them', isDark ? '#202c33' : '#ffffff'),
    pillBg: pick('--pill-bg', isDark ? '#182229' : '#ffffff'),
    pillText: pick('--pill-text', isDark ? '#8696a0' : '#54656f'),
    text: pick('--text', isDark ? '#e9edef' : '#111b21'),
    textDim: pick('--text-dim', isDark ? '#8696a0' : '#54656f'),
    textFaint: pick('--text-faint', isDark ? '#8696a0' : '#667781'),
    accent: pick('--accent', '#00a884'),
    mediaBoxBg: isDark ? 'rgba(255, 255, 255, 0.06)' : 'rgba(17, 27, 33, 0.05)',
    mediaBoxBorder: isDark ? 'rgba(255, 255, 255, 0.18)' : 'rgba(17, 27, 33, 0.16)',
    isDark,
  };
}

function _packJpegsIntoPdf(jpegPages) {
  const enc = new TextEncoder();
  const chunks = [];
  let offset = 0;
  const pushBytes = b => { chunks.push(b); offset += b.byteLength; };
  const pushStr = s => pushBytes(enc.encode(s));

  pushStr('%PDF-1.4\n%\xFF\xFF\xFF\xFF\n');

  const pageCount = jpegPages.length;
  // Object IDs:
  // 1 = Catalog, 2 = Pages, then per page i (0..P-1):
  // pageObj = 3 + i*3, contentObj = 4 + i*3, imgObj = 5 + i*3
  const totalObjs = 2 + pageCount * 3;
  const offsets = new Array(totalObjs + 1).fill(0);

  const startObj = id => {
    offsets[id] = offset;
    pushStr(`${id} 0 obj\n`);
  };
  const endObj = () => pushStr('\nendobj\n');

  startObj(1);
  pushStr('<< /Type /Catalog /Pages 2 0 R >>');
  endObj();

  const kids = [];
  for (let i = 0; i < pageCount; i++) kids.push(`${3 + i * 3} 0 R`);
  startObj(2);
  pushStr(`<< /Type /Pages /Kids [ ${kids.join(' ')} ] /Count ${pageCount} >>`);
  endObj();

  for (let i = 0; i < pageCount; i++) {
    const pageId = 3 + i * 3;
    const contentId = 4 + i * 3;
    const imgId = 5 + i * 3;
    const pg = jpegPages[i];

    startObj(pageId);
    pushStr(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595.28 841.89] /Resources << /XObject << /Im0 ${imgId} 0 R >> >> /Contents ${contentId} 0 R >>`);
    endObj();

    const contentStream = 'q\n595.28 0 0 841.89 0 0 cm\n/Im0 Do\nQ\n';
    startObj(contentId);
    pushStr(`<< /Length ${contentStream.length} >>\nstream\n${contentStream}endstream`);
    endObj();

    startObj(imgId);
    pushStr(`<< /Type /XObject /Subtype /Image /Width ${pg.width} /Height ${pg.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${pg.bytes.byteLength} >>\nstream\n`);
    pushBytes(pg.bytes);
    pushStr('\nendstream');
    endObj();
  }

  const xrefOffset = offset;
  pushStr(`xref\n0 ${totalObjs + 1}\n0000000000 65535 f \n`);
  for (let id = 1; id <= totalObjs; id++) {
    pushStr(String(offsets[id]).padStart(10, '0') + ' 00000 n \n');
  }
  pushStr(`trailer\n<< /Size ${totalObjs + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`);

  const out = new Uint8Array(offset);
  let pos = 0;
  for (const c of chunks) {
    out.set(c, pos);
    pos += c.byteLength;
  }
  return out;
}

/* A bubble's height on the canvas page. */
function _pdfBoxH(o) {
  let h = 22;                                   // top + bottom padding
  if (o.showSender) h += 28;
  if (o.quoteLine) h += 44;
  if (o.media) h += 72;
  h += o.lines.length * (o.sys ? 28 : 32);
  if (!o.sys && !o.noMeta) h += 26;             // the time row
  return h;
}
/* Text cut (whole characters) to fit `maxW` pixels in the current font. */
function _pdfFit(ctx, text, maxW) {
  text = String(text || '');
  if (ctx.measureText(text).width <= maxW) return text;
  const segs = _graphemeSeg ? Array.from(_graphemeSeg.segment(text), x => x.segment) : Array.from(text);
  let out = '';
  for (const g of segs) {
    if (ctx.measureText(out + g + '…').width > maxW) break;
    out += g;
  }
  return out.trimEnd() + '…';
}

async function buildChatPdfBytes(indices, { lightPaper = false, onProgress = null } = {}) {
  const W = 1190, H = 1684; // 2× A4 at 72 DPI
  const PAD_X = 64, TOP_Y = 64, BOTTOM_Y = H - 76;
  const MAX_BUBBLE_W = Math.round((W - PAD_X * 2) * 0.76);
  const pal = _pdfPalette(lightPaper);
  const fontStack = FONT_STACKS[settings.fontFamily] || FONT_STACKS.system;

  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');

  // Pre-measure items into page ops so we know exact page count P
  const bmMap = (state.chatMeta && state.chatMeta.bookmarks) || {};
  const ops = [];
  let lastDate = null;
  let lastSender = null;

  for (let k = 0; k < indices.length; k++) {
    const idx = indices[k];
    const m = state.messages[idx];
    if (!m) continue;

    if (m.date !== lastDate) {
      lastDate = m.date;
      lastSender = null;
      ops.push({ type: 'date', text: formatDate(m.date), h: 48 });
    }

    const sys = m.isSystem || isEventKind(m);
    const isMe = !sys && m.sender === state.myName && !(state.chatMeta && state.chatMeta.meNone);
    const showSender = !sys && !isMe && m.sender && m.sender !== lastSender;
    lastSender = sys ? null : m.sender;

    const media = sys ? null : _pdfMediaInfo(m, idx);
    let bodyText = '';
    if (m.isDeleted) {
      bodyText = m.sender === state.myName ? t('msg.deletedYou')
        : m.sender ? t('msg.deletedBy', { name: getResolvedDisplayName(m.sender) || m.sender })
        : t('msg.deletedSomeone');
    } else if (sys) {
      bodyText = (m.kind && m.kind !== 'text' && typeof kindPreview === 'function' && kindPreview(m)) || m.text || '';
    } else if (!media || (m.text && m.text !== m.attachment && m.text !== media.detail)) {
      bodyText = m.text || '';
    }

    ctx.font = `${sys ? 21 : 24}px ${fontStack}`;
    const textMaxW = (sys ? Math.round((W - PAD_X * 2) * 0.84) : MAX_BUBBLE_W) - 36;
    const lines = bodyText ? _pdfWrapLines(ctx, bodyText, textMaxW) : [];

    let quoteLine = '';
    if (!sys && m.quotedText) {
      const qWho = m.quotedSender ? (getResolvedDisplayName(m.quotedSender) || m.quotedSender) + ': ' : '';
      quoteLine = truncateText(qWho + m.quotedText.replace(/\s+/g, ' '), 200);
    }

    const op = { type: 'msg', m, idx, sys, isMe, showSender, quoteLine, media, lines, noMeta: false };
    // A message taller than a page goes on over the next pages, its lines
    // split between them (they were cut off at the page's end).
    const maxH = BOTTOM_Y - TOP_Y - 10, lineH = sys ? 28 : 32;
    if (_pdfBoxH(op) > maxH) {
      let rest = lines, first = true;
      while (rest.length) {
        const part = { ...op, lines: [], noMeta: true };
        if (!first) { part.showSender = false; part.quoteLine = ''; part.media = null; }
        const room = Math.max(1, Math.floor((maxH - _pdfBoxH(part)) / lineH));
        const lastRoom = Math.max(1, Math.floor((maxH - _pdfBoxH({ ...part, noMeta: false })) / lineH));
        part.lines = rest.slice(0, rest.length <= lastRoom ? rest.length : room);
        rest = rest.slice(part.lines.length);
        if (!rest.length) part.noMeta = false;
        part.boxH = _pdfBoxH(part); part.h = part.boxH + 10;
        ops.push(part);
        first = false;
      }
    } else {
      op.boxH = _pdfBoxH(op); op.h = op.boxH + 10;
      ops.push(op);
    }
  }

  // Paginate ops into pages
  const pages = [];
  let curOps = [];
  let y = TOP_Y + 112; // reserve space for chat title banner on page 1
  for (const op of ops) {
    if (y + op.h > BOTTOM_Y && curOps.length > 0) {
      pages.push(curOps);
      curOps = [];
      y = TOP_Y;
    }
    curOps.push(op);
    y += op.h;
  }
  if (curOps.length > 0 || pages.length === 0) pages.push(curOps);

  const firstMsg = state.messages[indices[0]];
  const lastMsg = state.messages[indices[indices.length - 1]];
  const today = _pdfToday();
  const subTitle = firstMsg && lastMsg ? t('analytics.printSub', {
    from: formatDate(firstMsg.date),
    to: formatDate(lastMsg.date),
    n: indices.length.toLocaleString(),
    today: formatDate(today),
  }) : '';

  // The built-in emoji font loads only when an emoji has been on screen; a
  // canvas does not wait for fonts, so load what these pages draw first.
  let sample = '📷🎬🎤📍👤📊✨📎★';
  for (const op of ops) if (op.type === 'msg') { sample += op.lines.join('') + (op.m.reactions ? op.m.reactions.map(r => r.emoji).join('') : ''); if (sample.length > 20000) break; }
  try { await document.fonts.load(`24px ${fontStack}`, sample); } catch (_) { /* draw with what is there */ }

  const jpegPages = [];
  for (let p = 0; p < pages.length; p++) {
    ctx.fillStyle = pal.bg;
    ctx.fillRect(0, 0, W, H);

    let cy = TOP_Y;
    if (p === 0) {
      // Draw top header bar on page 1
      _pdfRoundRect(ctx, PAD_X, cy, W - PAD_X * 2, 92, 16);
      ctx.fillStyle = pal.headerBg;
      ctx.fill();

      ctx.fillStyle = pal.headerText;
      ctx.font = `bold 30px ${fontStack}`;
      ctx.textAlign = 'left';
      ctx.fillText(_pdfFit(ctx, _pdfChatTitle(), W - PAD_X * 2 - 48), PAD_X + 24, cy + 42);

      ctx.font = `20px ${fontStack}`;
      ctx.fillStyle = pal.headerText;
      ctx.globalAlpha = 0.88;
      ctx.fillText(_pdfFit(ctx, subTitle, W - PAD_X * 2 - 48), PAD_X + 24, cy + 72);
      ctx.globalAlpha = 1;
      cy += 112;
    }

    for (const op of pages[p]) {
      if (op.type === 'date') {
        ctx.font = `bold 20px ${fontStack}`;
        const tw = ctx.measureText(op.text).width;
        const pw = tw + 36, ph = 34;
        const px = Math.round((W - pw) / 2);
        _pdfRoundRect(ctx, px, cy + 6, pw, ph, 12);
        ctx.fillStyle = pal.pillBg;
        ctx.fill();
        ctx.fillStyle = pal.pillText;
        ctx.textAlign = 'center';
        ctx.fillText(op.text, W / 2, cy + 30);
        cy += op.h;
        continue;
      }

      const { m, idx, sys, isMe, showSender, quoteLine, media, lines, boxH } = op;
      if (sys) {
        ctx.font = `21px ${fontStack}`;
        let maxLineW = 160;
        for (const l of lines) maxLineW = Math.max(maxLineW, ctx.measureText(l).width);
        const bw = Math.min(Math.round((W - PAD_X * 2) * 0.84), Math.round(maxLineW + 40));
        const bx = Math.round((W - bw) / 2);
        _pdfRoundRect(ctx, bx, cy, bw, boxH, 12);
        ctx.fillStyle = pal.pillBg;
        ctx.fill();
        ctx.fillStyle = pal.pillText;
        ctx.textAlign = 'center';
        let ty = cy + 28;
        for (const l of lines) {
          ctx.fillText(l, W / 2, ty);
          ty += 28;
        }
        cy += op.h;
        continue;
      }

      // Compute bubble width from widest content element
      ctx.font = `24px ${fontStack}`;
      let contentW = 180;
      for (const l of lines) contentW = Math.max(contentW, ctx.measureText(l).width);
      if (showSender) {
        ctx.font = `bold 21px ${fontStack}`;
        const sName = getResolvedDisplayName(m.sender) || m.sender || '';
        contentW = Math.max(contentW, ctx.measureText(sName).width);
      }
      if (quoteLine) {
        ctx.font = `20px ${fontStack}`;
        contentW = Math.max(contentW, ctx.measureText(quoteLine).width + 24);
      }
      if (media) {
        contentW = Math.max(contentW, 380);
      }
      const bw = Math.min(MAX_BUBBLE_W, Math.max(200, Math.round(contentW + 38)));
      const bx = isMe ? (W - PAD_X - bw) : PAD_X;

      _pdfRoundRect(ctx, bx, cy, bw, boxH, 16);
      ctx.fillStyle = isMe ? pal.bubbleMe : pal.bubbleThem;
      ctx.fill();

      let iy = cy + 14;
      ctx.textAlign = 'left';

      if (showSender) {
        const sc = getSenderColors(m.sender);
        ctx.fillStyle = pal.isDark ? sc.label : sc.labelLight;
        ctx.font = `bold 21px ${fontStack}`;
        ctx.fillText(_pdfFit(ctx, getResolvedDisplayName(m.sender) || m.sender, bw - 36), bx + 18, iy + 18);
        iy += 28;
      }

      if (quoteLine) {
        _pdfRoundRect(ctx, bx + 16, iy, bw - 32, 36, 8);
        ctx.fillStyle = pal.mediaBoxBg;
        ctx.fill();
        ctx.fillStyle = pal.accent;
        ctx.fillRect(bx + 16, iy, 5, 36);
        ctx.fillStyle = pal.textDim;
        ctx.font = `20px ${fontStack}`;
        ctx.fillText(_pdfFit(ctx, quoteLine, bw - 46), bx + 30, iy + 25);
        iy += 44;
      }

      if (media) {
        _pdfRoundRect(ctx, bx + 16, iy, bw - 32, 62, 10);
        ctx.fillStyle = pal.mediaBoxBg;
        ctx.fill();
        ctx.strokeStyle = pal.mediaBoxBorder;
        ctx.lineWidth = 1.5;
        ctx.setLineDash([5, 4]);
        ctx.stroke();
        ctx.setLineDash([]);

        // Media badge circle
        ctx.beginPath();
        ctx.arc(bx + 44, iy + 31, 18, 0, Math.PI * 2);
        ctx.fillStyle = pal.accent;
        ctx.globalAlpha = 0.18;
        ctx.fill();
        ctx.globalAlpha = 1;

        const badgeGlyph = media.iconName === 'camera' ? '📷'
          : media.iconName === 'film' ? '🎬'
          : media.iconName === 'mic' ? '🎤'
          : media.iconName === 'place' ? '📍'
          : media.iconName === 'contact' ? '👤'
          : media.iconName === 'poll' ? '📊'
          : media.iconName === 'sticker' ? '✨'
          : '📎';
        ctx.font = `20px ${fontStack}`;
        ctx.textAlign = 'center';
        ctx.fillStyle = pal.text;
        ctx.fillText(badgeGlyph, bx + 44, iy + 38);

        ctx.textAlign = 'left';
        ctx.font = `bold 21px ${fontStack}`;
        ctx.fillStyle = pal.text;
        ctx.fillText(_pdfFit(ctx, media.kindLabel, bw - 104), bx + 72, iy + (media.detail ? 26 : 37));
        if (media.detail) {
          ctx.font = `18px ${fontStack}`;
          ctx.fillStyle = pal.textDim;
          ctx.fillText(_pdfFit(ctx, media.detail, bw - 104), bx + 72, iy + 50);
        }
        iy += 72;
      }

      if (lines.length) {
        ctx.fillStyle = pal.text;
        ctx.font = `24px ${fontStack}`;
        for (const l of lines) {
          ctx.fillText(l, bx + 18, iy + 22);
          iy += 32;
        }
      }

      // Timestamp / bookmark / reactions footer inside bubble (on the last
      // part of a message that runs over pages)
      if (!op.noMeta) {
        const metaParts = [];
        if (bmMap[idx]) metaParts.push('★');
        if (m.edited) metaParts.push(t('msg.edited'));
        if (m.time) metaParts.push(formatTime(m.time));
        if (m.reactions && m.reactions.length) metaParts.push(m.reactions.map(r => r.emoji).join(''));
        ctx.font = `18px ${fontStack}`;
        ctx.fillStyle = pal.textDim;
        ctx.textAlign = 'right';
        ctx.fillText(metaParts.join(' · '), bx + bw - 16, cy + boxH - 10);
      }

      cy += op.h;
    }

    // Page footer
    ctx.font = `18px ${fontStack}`;
    ctx.fillStyle = pal.textDim;
    ctx.textAlign = 'center';
    ctx.fillText(t('pdf.pageOf', { p: p + 1, total: pages.length }), W / 2, H - 32);

    const dataUrl = canvas.toDataURL('image/jpeg', 0.88);
    const b64 = dataUrl.slice(dataUrl.indexOf(',') + 1);
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    jpegPages.push({ width: W, height: H, bytes });

    if (onProgress) onProgress(Math.round(((p + 1) / pages.length) * 100));
    if (p % 4 === 3) await new Promise(r => setTimeout(r, 0));
  }

  return _packJpegsIntoPdf(jpegPages);
}

async function downloadChatPdf() {
  if (_pdfBusy || !_pdfSelectedIndices.length) return;
  _pdfBusy = true;
  const dlBtn = $('pdf-download-btn');
  const dlLbl = $('pdf-download-label');
  if (dlBtn) dlBtn.disabled = true;
  try {
    const lightPaper = ($('pdf-theme') && $('pdf-theme').value) === 'light';
    const pdfBytes = await buildChatPdfBytes(_pdfSelectedIndices, {
      lightPaper,
      onProgress: pct => {
        if (dlLbl) dlLbl.textContent = t('pdf.generating', { pct });
      },
    });
    const blob = new Blob([pdfBytes], { type: 'application/pdf' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const safeName = (_pdfChatTitle() || 'chat').replace(/[\\/:*?"<>|]+/g, '_').trim() || 'chat';
    a.href = url;
    a.download = _pdfParts > 1 ? `${safeName} (${t('pdf.partFile', { part: _pdfPart + 1, parts: _pdfParts })}).pdf` : `${safeName}.pdf`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
    // In parts: stay open on the next one, ready to save; close after the last.
    if (_pdfParts > 1 && _pdfPart < _pdfParts - 1) {
      showCorrToast(t('pdf.partSaved', { part: _pdfPart + 1, parts: _pdfParts }));
      _pdfPart++;
      _pdfBusy = false;
      renderChatPdfPreview();
      return;
    }
    closeChatPdfModal();
    showCorrToast(t('pdf.done'));
  } catch (err) {
    showCorrToast(t('alert.exportFailed', { msg: err && err.message ? err.message : String(err) }));
  } finally {
    _pdfBusy = false;
    if (dlLbl) dlLbl.textContent = t('pdf.download');
    if (dlBtn) dlBtn.disabled = false;
  }
}

function printChatPdf() {
  if (!_pdfSelectedIndices.length) return;
  const lightPaper = ($('pdf-theme') && $('pdf-theme').value) === 'light';
  const host = $('chat-print-view');
  if (!host) return;
  host.classList.toggle('pdf-light-paper', lightPaper);
  host.replaceChildren(_pdfBuildDomNodes(_pdfSelectedIndices, { maxItems: PDF_MAX_MSGS }));
  closeChatPdfModal();
  document.body.classList.add('print-chat');
  const done = () => {
    document.body.classList.remove('print-chat');
    host.replaceChildren();
    window.removeEventListener('afterprint', done);
  };
  // Only afterprint ends print mode (as Memories does): on phones print()
  // returns at once, and a timer could undo it before the page is printed.
  window.addEventListener('afterprint', done);
  try { window.print(); } catch (_) { done(); }
}

$('export-pdf-item').addEventListener('click', e => { e.preventDefault(); e.stopPropagation(); openChatPdfModal(); });
$('pdf-cancel').addEventListener('click', closeChatPdfModal);
$('pdf-modal').addEventListener('click', e => { if (e.target === $('pdf-modal')) closeChatPdfModal(); });
for (const id of ['pdf-range', 'pdf-from', 'pdf-to']) $(id).addEventListener('change', () => { _pdfPart = 0; renderChatPdfPreview(); });
$('pdf-theme').addEventListener('change', renderChatPdfPreview);
$('pdf-part-prev').addEventListener('click', () => { if (_pdfPart > 0) { _pdfPart--; renderChatPdfPreview(); } });
$('pdf-part-next').addEventListener('click', () => { if (_pdfPart < _pdfParts - 1) { _pdfPart++; renderChatPdfPreview(); } });
$('pdf-download-btn').addEventListener('click', downloadChatPdf);
$('pdf-print-btn').addEventListener('click', printChatPdf);
