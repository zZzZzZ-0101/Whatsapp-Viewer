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
let _pdfSelectedIndices = [];
let _pdfBusy = false;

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
  if (!N) return { indices: out, totalMatched: 0, capped: false };

  if (mode === 'bookmarks') {
    const bm = (state.chatMeta && state.chatMeta.bookmarks) || {};
    const keys = Object.keys(bm).map(k => parseInt(k, 10)).filter(Number.isFinite).sort((a, b) => a - b);
    for (const i of keys) {
      if (!state.messages[i] || state.messages[i].hiddenCopy) continue;   // a bookmarked album photo stays
      totalMatched++;
      if (out.length < PDF_MAX_MSGS) out.push(i);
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
      totalMatched++;
      if (out.length < PDF_MAX_MSGS) out.push(i);
    }
  } else {
    for (let i = 0; i < N; i++) {
      if (_pdfSkip(i)) continue;
      totalMatched++;
      if (out.length < PDF_MAX_MSGS) out.push(i);
    }
  }
  return { indices: out, totalMatched, capped: totalMatched > out.length };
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
  const today = new Date().toISOString().slice(0, 10);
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

    const media = _pdfMediaInfo(m, idx);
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
    } else if (!media || (m.text && m.text !== m.attachment)) {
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
      if (m.isEdited) parts.push(t('msg.edited'));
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

  const { indices, totalMatched, capped } = _pdfCollectIndices();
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
    summary += ' · ' + t('pdf.cappedNote', {
      max: PDF_MAX_MSGS.toLocaleString(),
      total: totalMatched.toLocaleString(),
    });
  }
  if ($('pdf-summary')) $('pdf-summary').textContent = summary;
  if ($('pdf-download-btn')) $('pdf-download-btn').disabled = indices.length === 0 || _pdfBusy;
  if ($('pdf-print-btn')) $('pdf-print-btn').disabled = indices.length === 0 || _pdfBusy;
}

function openChatPdfModal() {
  if (!state.messages.length) return;
  closeHeaderMenu(false);
  if ($('profile-modal') && $('profile-modal').classList.contains('open')) closeProfileModal();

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
  releaseFocusTrap();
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
    let line = '';
    const segs = (typeof _graphemeSeg !== 'undefined' && _graphemeSeg)
      ? Array.from(_graphemeSeg.segment(para), s => s.segment)
      : Array.from(para);
    for (let i = 0; i < segs.length; i++) {
      const ch = segs[i];
      const test = line + ch;
      if (ctx.measureText(test).width > maxWidth && line.length > 0) {
        out.push(line);
        line = ch;
      } else {
        line = test;
      }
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

    const media = _pdfMediaInfo(m, idx);
    let bodyText = '';
    if (m.isDeleted) {
      bodyText = m.sender === state.myName ? t('msg.deletedYou')
        : m.sender ? t('msg.deletedBy', { name: getResolvedDisplayName(m.sender) || m.sender })
        : t('msg.deletedSomeone');
    } else if (sys) {
      bodyText = (m.kind && m.kind !== 'text' && typeof kindPreview === 'function' && kindPreview(m)) || m.text || '';
    } else if (!media || (m.text && m.text !== m.attachment)) {
      bodyText = m.text || '';
    }

    ctx.font = `${sys ? 21 : 24}px ${fontStack}`;
    const textMaxW = (sys ? Math.round((W - PAD_X * 2) * 0.84) : MAX_BUBBLE_W) - 36;
    const lines = bodyText ? _pdfWrapLines(ctx, bodyText, textMaxW) : [];

    let quoteLine = '';
    if (!sys && m.quotedText) {
      const qWho = m.quotedSender ? (getResolvedDisplayName(m.quotedSender) || m.quotedSender) + ': ' : '';
      quoteLine = truncateText(qWho + m.quotedText.replace(/\s+/g, ' '), 85);
    }

    let boxH = 22; // top + bottom padding
    if (showSender) boxH += 28;
    if (quoteLine) boxH += 44;
    if (media) boxH += 72;
    if (lines.length) boxH += lines.length * (sys ? 28 : 32);
    if (!sys) boxH += 26; // timestamp row

    ops.push({
      type: 'msg',
      m,
      idx,
      sys,
      isMe,
      showSender,
      quoteLine,
      media,
      lines,
      boxH,
      h: boxH + 10,
    });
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
  const today = new Date().toISOString().slice(0, 10);
  const subTitle = firstMsg && lastMsg ? t('analytics.printSub', {
    from: formatDate(firstMsg.date),
    to: formatDate(lastMsg.date),
    n: indices.length.toLocaleString(),
    today: formatDate(today),
  }) : '';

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
      ctx.fillText(truncateText(_pdfChatTitle(), 48), PAD_X + 24, cy + 42);

      ctx.font = `20px ${fontStack}`;
      ctx.fillStyle = pal.headerText;
      ctx.globalAlpha = 0.88;
      ctx.fillText(truncateText(subTitle, 75), PAD_X + 24, cy + 72);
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
        ctx.fillText(truncateText(getResolvedDisplayName(m.sender) || m.sender, 40), bx + 18, iy + 18);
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
        ctx.fillText(truncateText(quoteLine, 52), bx + 30, iy + 25);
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
        ctx.fillText(truncateText(media.kindLabel, 34), bx + 72, iy + (media.detail ? 26 : 37));
        if (media.detail) {
          ctx.font = `18px ${fontStack}`;
          ctx.fillStyle = pal.textDim;
          ctx.fillText(truncateText(media.detail, 42), bx + 72, iy + 50);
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

      // Timestamp / bookmark / reactions footer inside bubble
      const metaParts = [];
      if (bmMap[idx]) metaParts.push('★');
      if (m.isEdited) metaParts.push(t('msg.edited'));
      if (m.time) metaParts.push(formatTime(m.time));
      if (m.reactions && m.reactions.length) {
        metaParts.push(m.reactions.map(r => r.emoji).join(''));
      }
      ctx.font = `18px ${fontStack}`;
      ctx.fillStyle = pal.textDim;
      ctx.textAlign = 'right';
      ctx.fillText(metaParts.join(' · '), bx + bw - 16, cy + boxH - 10);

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
    a.download = `${safeName}.pdf`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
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
  window.addEventListener('afterprint', done);
  window.print();
  setTimeout(done, 1500);
}

$('export-pdf-item').addEventListener('click', e => { e.preventDefault(); e.stopPropagation(); openChatPdfModal(); });
$('pdf-cancel').addEventListener('click', closeChatPdfModal);
$('pdf-modal').addEventListener('click', e => { if (e.target === $('pdf-modal')) closeChatPdfModal(); });
for (const id of ['pdf-range', 'pdf-from', 'pdf-to', 'pdf-theme']) $(id).addEventListener('change', renderChatPdfPreview);
$('pdf-download-btn').addEventListener('click', downloadChatPdf);
$('pdf-print-btn').addEventListener('click', printChatPdf);
