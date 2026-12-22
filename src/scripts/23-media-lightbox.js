/* ---------- Media placeholder + observer ---------- */
/* Each photo's / video's real size, learnt the first time it is shown.
   Rows leave the render window and are rebuilt when scrolled back to; a
   rebuilt row's placeholder then already has the picture's own shape, so it
   doesn't change size a second time (test:steady F2 on CI: a 400 px jump
   scrolling back down through photos already seen). One small entry per
   picture shown, for this chat (cleared on load). */
const _mediaShape = new Map();   // file name (lower case) → { w, h }
function _rememberShape(filename, w, h) {
  if (w > 0 && h > 0) _mediaShape.set(filename.toLowerCase(), { w, h });
}
/* …and kept across visits (cached previews, 27): a reopened chat gives each
   photo its box before it loads. */
function _rememberShapeSeen(filename, w, h) {
  _rememberShape(filename, w, h);
  rememberShapeForLater(filename, w, h);
}
function buildMediaPlaceholder(filename) {
  const wrap = document.createElement('div');
  const isSticker = /STICKER/i.test(filename);
  const isAudio = isAudioExt(filename);
  wrap.className = isSticker ? 'media-wrap sticker-wrap' : isAudio ? 'media-wrap audio-wrap' : 'media-wrap';
  wrap.dataset.fname = filename;

  const ph = document.createElement('div');
  if (isImageExt(filename)) ph.className = isSticker ? 'media-placeholder sticker' : 'media-placeholder image';
  else if (isVideoExt(filename)) ph.className = 'media-placeholder video';
  else if (isAudio) ph.className = 'media-placeholder audio';
  else ph.className = 'media-placeholder';
  // Seen before: the placeholder takes the picture's exact box (the same
  // rule as .media-img / .media-video: its own width up to 320 / 360 px).
  const shape = !isSticker && !isAudio && _mediaShape.get(filename.toLowerCase());
  if (shape) {
    ph.style.width = Math.min(shape.w, isVideoExt(filename) ? 360 : 320) + 'px';
    ph.style.maxWidth = '100%';
    ph.style.aspectRatio = `${shape.w} / ${shape.h}`;
    ph.style.minHeight = '0';
  }
  const spinner = document.createElement('div');
  spinner.className = 'media-spinner';
  ph.appendChild(spinner);
  wrap.appendChild(ph);
  return wrap;
}

function setupMediaObserver(root) {
  if (!('IntersectionObserver' in window)) {
    // Fallback: mount all immediately
    root.querySelectorAll('.media-wrap').forEach(mountMedia);
    root.querySelectorAll('.album-tile').forEach(mountAlbumTile);
    return;
  }
  state.observer = new IntersectionObserver((entries) => {
    for (const entry of entries) {
      if (entry.isIntersecting) {
        const el = entry.target;
        if (el.classList.contains('album-tile')) mountAlbumTile(el);
        else mountMedia(el);
        state.observer.unobserve(el);
      }
    }
  }, { root, rootMargin: '1200px 0px' });   // ~1.5 screens ahead: decoded before it is seen, at reading and scrolling speeds

  root.querySelectorAll('.media-wrap').forEach(el => state.observer.observe(el));
  root.querySelectorAll('.album-tile').forEach(el => state.observer.observe(el));
}

async function mountAlbumTile(tile) {
  if (tile.dataset.mounted === '1') return;
  tile.dataset.mounted = '1';
  const filename = tile.dataset.fname;
  if (!filename) return;
  const url = getMediaUrl(filename) || await getMediaUrlAsync(filename);
  const img = tile.querySelector('img');
  if (!img) return;
  if (url) {
    img.src = url;
  } else {
    tile.classList.add('album-tile-missing');
    img.alt = '?';
  }
}

/* Keep the reader's place when something in the chat changes size after it
   was inserted (a photo or video getting its real shape). The chat turns the
   browser's own scroll anchoring off (it fought the window swaps), so a row
   ABOVE the visible area that grows pushed everything the reader was looking
   at down — the "flinching" Lai saw while scrolling up (tests/e2e/
   scroll-steady.mjs: 20 such jumps, up to 509 px). Measure the element,
   change it, and if it lies wholly above the middle of the chat — where the
   reader is looking — scroll by exactly the size difference in the same
   frame: the middle stays still and the change happens upward (a fast
   scroll can bring a photo into view before it is decoded). The row at the
   middle itself grows downward, as pictures do. O(1) per change
   (one layout read before and after). */
/* While a finger moves the chat (or its fling carries on), the scroll belongs to the
   compositor: the scroll keepReaderPlace adds in the same task still showed on a phone
   as a jump of 100–300 px when a photo above the screen took its size (2026-12-16, R2b;
   test:steady F7). Such changes wait until the touch and its fling have ended — the
   chat's "scrollend" after the finger is up; 150 ms after a touch that did not scroll;
   a 1 s watchdog after the last scroll (no scrollend in the browser, a lost touchend) —
   then are applied one by one, each with its own scroll, in one task. A wheel or a
   scrollbar never holds anything. O(1) per touch or scroll event; held changes O(k) once. */
let _finger = false, _touchMoved = false, _holdTimer = 0, _held = [];
function _releaseHeld() {
  clearTimeout(_holdTimer);
  _holdTimer = 0; _finger = false;
  const held = _held; _held = [];
  for (const [el, change] of held) keepReaderPlace(el, change);
}
function _armTouchHold(ms) { clearTimeout(_holdTimer); _holdTimer = setTimeout(_releaseHeld, ms); }
document.addEventListener('touchstart', e => {
  const ca = state.chatArea;
  if (ca && e.target instanceof Node && ca.contains(e.target)) { _finger = true; _touchMoved = false; _armTouchHold(1000); }
}, { capture: true, passive: true });
const _fingerUp = () => { if (_finger) { _finger = false; _armTouchHold(_touchMoved ? 1000 : 150); } };
document.addEventListener('touchend', _fingerUp, { capture: true, passive: true });
document.addEventListener('touchcancel', _fingerUp, { capture: true, passive: true });
document.addEventListener('scroll', e => { if (_holdTimer && e.target === state.chatArea) { _touchMoved = true; _armTouchHold(1000); } }, { capture: true, passive: true });
document.addEventListener('scrollend', e => { if (_holdTimer && !_finger && e.target === state.chatArea) _releaseHeld(); }, { capture: true, passive: true });

function keepReaderPlace(el, change) {
  const ca = state.chatArea;
  if (!ca || !el || !el.isConnected) { change(); return; }
  if (_holdTimer) { _held.push([el, change]); return; }
  const r = ca.getBoundingClientRect();
  const line = r.top + ca.clientHeight / 2;
  const before = el.getBoundingClientRect();
  // At the very end of the chat the newest message is what is read: it stays
  // at the bottom while a photo above it takes its size (2026-11-29).
  const atEnd = state.renderEndIdx >= state.messages.length && ca.scrollTop + ca.clientHeight >= ca.scrollHeight - 2;
  change();
  if (atEnd && !_scrubbingActive) { ca.scrollTop = ca.scrollHeight; return; }
  if (!el.isConnected || before.bottom > line) return;   // at or below the middle: what the reader looks at does not move
  const delta = el.getBoundingClientRect().height - before.height;
  if (delta) ca.scrollTop += delta;
}

/* ============================================================
   VOICE NOTE PLAYER 2.0
   Single shared Audio controller with WhatsApp-style 32-bar waveform,
   1x / 1.5x / 2x speed pill, click/keyboard scrub, consecutive voice-note
   auto-play, floating mini-player bar, IndexedDB peak caching, and
   Media Session API integration. All O(1) per playback tick.
   ============================================================ */
const VN_BARS = 32;
const VN_RATES = [1, 1.5, 2];
const _vn = {
  audio: new Audio(),
  msgIdx: -1,
  fname: '',
  rate: 1,
  playing: false,
  wfCache: new Map(), // fname.toLowerCase() -> { wf: number[], dur: number }
  cards: new Map(),   // msgIdx -> cardEl
  raf: 0,
};

function _vnFmtDur(sec) {
  if (!isFinite(sec) || sec < 0) return '0:00';
  const s = Math.floor(sec);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

function _vnHashPeaks(name) {
  let h = 2166136261;
  const s = String(name || '');
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  const out = new Array(VN_BARS);
  for (let i = 0; i < VN_BARS; i++) {
    h ^= (h >>> 13); h = Math.imul(h, 1274126177); h ^= (h >>> 16);
    // Gentle speech-like envelope (tapered ends, varied middle)
    const env = Math.sin(((i + 0.5) / VN_BARS) * Math.PI);
    out[i] = Math.round(20 + ((h >>> 0) % 72) * (0.45 + 0.55 * env));
  }
  return out;
}

function _vnApplyPeaks(card, peaks, dur) {
  if (!card || !card.isConnected) return;
  const bars = card.querySelectorAll('.vn-bar');
  for (let i = 0; i < bars.length && i < peaks.length; i++) {
    bars[i].style.setProperty('--p', String(Math.max(16, Math.min(100, peaks[i]))));
  }
  if (dur > 0 && (_vn.msgIdx !== +card.dataset.msgIdx || !_vn.playing)) {
    const timeEl = card.querySelector('.vn-time');
    if (timeEl) timeEl.textContent = _vnFmtDur(dur);
  }
}

async function _vnDecodeWaveform(filename, card) {
  const key = filename.toLowerCase();
  const mem = _vn.wfCache.get(key);
  if (mem) { _vnApplyPeaks(card, mem.wf, mem.dur); return mem; }
  if (typeof cachedWaveform === 'function') {
    const hit = await cachedWaveform(filename);
    if (hit && hit.wf && hit.wf.length) {
      _vn.wfCache.set(key, hit);
      _vnApplyPeaks(card, hit.wf, hit.dur);
      return hit;
    }
  }
  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  if (!AudioCtx) return null;
  let ctx = null;
  try {
    const blob = await getMediaBlob(filename, { keep: false });
    if (!blob || blob.size > 25 * 1024 * 1024) return null;
    const buf = await blob.arrayBuffer();
    ctx = new AudioCtx();
    const decoded = await ctx.decodeAudioData(buf.slice(0));
    const ch = decoded.getChannelData(0);
    const step = Math.max(1, Math.floor(ch.length / VN_BARS));
    const raw = new Float32Array(VN_BARS);
    let peak = 0.001;
    for (let i = 0; i < VN_BARS; i++) {
      let sum = 0, cnt = 0;
      const start = i * step, end = Math.min(ch.length, start + step);
      const stride = Math.max(1, Math.floor((end - start) / 256));
      for (let j = start; j < end; j += stride) { sum += ch[j] * ch[j]; cnt++; }
      const rms = cnt ? Math.sqrt(sum / cnt) : 0;
      raw[i] = rms;
      if (rms > peak) peak = rms;
    }
    const wf = new Array(VN_BARS);
    for (let i = 0; i < VN_BARS; i++) wf[i] = Math.round(18 + (raw[i] / peak) * 82);
    const rec = { wf, dur: decoded.duration || 0 };
    _vn.wfCache.set(key, rec);
    if (typeof storeWaveform === 'function') storeWaveform(filename, wf, rec.dur);
    _vnApplyPeaks(card, wf, rec.dur);
    return rec;
  } catch (_) {
    return null;
  } finally {
    if (ctx && typeof ctx.close === 'function') ctx.close().catch(() => {});
  }
}

function _vnRateLabel(r) {
  return (r === 1.5 ? '1.5' : String(r)) + '×';
}

function _vnSyncAllCards() {
  const dur = _vn.audio.duration;
  const cur = _vn.audio.currentTime || 0;
  const pct = (isFinite(dur) && dur > 0) ? Math.max(0, Math.min(1, cur / dur)) : 0;
  const lit = Math.round(pct * VN_BARS);
  const rateTxt = _vnRateLabel(_vn.rate);

  for (const [idx, card] of _vn.cards) {
    if (!card.isConnected) { _vn.cards.delete(idx); continue; }
    const active = idx === _vn.msgIdx;
    const playing = active && _vn.playing;
    card.classList.toggle('playing', playing);
    const use = card.querySelector('.vn-play use');
    if (use) use.setAttribute('href', playing ? '#i-pause' : '#i-play');
    const sp = card.querySelector('.vn-speed');
    if (sp) sp.textContent = rateTxt;
    const wave = card.querySelector('.vn-wave');
    const bars = card.querySelectorAll('.vn-bar');
    if (active) {
      for (let i = 0; i < bars.length; i++) bars[i].classList.toggle('played', i < lit);
      if (wave) wave.setAttribute('aria-valuenow', String(Math.round(pct * 100)));
      const timeEl = card.querySelector('.vn-time');
      if (timeEl) timeEl.textContent = isFinite(dur) && dur > 0 ? `${_vnFmtDur(cur)} / ${_vnFmtDur(dur)}` : _vnFmtDur(cur);
    } else {
      for (let i = 0; i < bars.length; i++) bars[i].classList.remove('played');
      if (wave) wave.setAttribute('aria-valuenow', '0');
    }
  }

  // Floating mini-player bar
  const bar = $('voice-mini-bar');
  if (bar) {
    if (_vn.msgIdx >= 0 && state.messages[_vn.msgIdx]) {
      const m = state.messages[_vn.msgIdx];
      bar.hidden = false;
      const playUse = $('vn-mini-play') && $('vn-mini-play').querySelector('use');
      if (playUse) playUse.setAttribute('href', _vn.playing ? '#i-pause' : '#i-play');
      if ($('vn-mini-sender')) $('vn-mini-sender').textContent = getResolvedDisplayName(m.sender) || m.sender || displayFileName(_vn.fname);
      if ($('vn-mini-time')) $('vn-mini-time').textContent = isFinite(dur) && dur > 0 ? `${_vnFmtDur(cur)} / ${_vnFmtDur(dur)}` : _vnFmtDur(cur);
      if ($('vn-mini-fill')) $('vn-mini-fill').style.width = (pct * 100).toFixed(2) + '%';
      if ($('vn-mini-speed')) $('vn-mini-speed').textContent = rateTxt;
    } else {
      bar.hidden = true;
    }
  }
}

function _vnTick() {
  _vn.raf = 0;
  _vnSyncAllCards();
  if (_vn.playing) _vn.raf = requestAnimationFrame(_vnTick);
}

function _vnUpdateMediaSession() {
  if (!('mediaSession' in navigator) || _vn.msgIdx < 0 || !state.messages[_vn.msgIdx]) return;
  try {
    const m = state.messages[_vn.msgIdx];
    const sender = getResolvedDisplayName(m.sender) || m.sender || '';
    if (typeof MediaMetadata === 'function') {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: displayFileName(_vn.fname),
        artist: sender,
        album: $('contact-name') ? $('contact-name').textContent : '',
      });
    }
    navigator.mediaSession.playbackState = _vn.playing ? 'playing' : 'paused';
  } catch (_) {}
}

function stopVoicePlayer() {
  if (_vn.raf) { cancelAnimationFrame(_vn.raf); _vn.raf = 0; }
  try { _vn.audio.pause(); _vn.audio.removeAttribute('src'); _vn.audio.load(); } catch (_) {}
  _vn.playing = false;
  _vn.msgIdx = -1;
  _vn.fname = '';
  _vnSyncAllCards();
}

function _vnCycleSpeed() {
  const pos = VN_RATES.indexOf(_vn.rate);
  _vn.rate = VN_RATES[(pos + 1) % VN_RATES.length];
  _vn.audio.playbackRate = _vn.rate;
  _vnSyncAllCards();
}

async function _vnStart(msgIdx, filename, url, card, seekPct) {
  const mediaUrl = url || getMediaUrl(filename) || await getMediaUrlAsync(filename);
  if (!mediaUrl) return;
  const same = _vn.msgIdx === msgIdx && _vn.fname === filename;
  if (!same) {
    _vn.msgIdx = msgIdx;
    _vn.fname = filename;
    _vn.audio.src = mediaUrl;
    _vn.audio.playbackRate = _vn.rate;
  }
  if (typeof seekPct === 'number' && isFinite(seekPct)) {
    const applySeek = () => {
      if (isFinite(_vn.audio.duration) && _vn.audio.duration > 0) {
        _vn.audio.currentTime = Math.max(0, Math.min(1, seekPct)) * _vn.audio.duration;
      }
    };
    if (isFinite(_vn.audio.duration) && _vn.audio.duration > 0) applySeek();
    else _vn.audio.addEventListener('loadedmetadata', applySeek, { once: true });
  }
  _vnDecodeWaveform(filename, card);
  try {
    await _vn.audio.play();
    _vn.playing = true;
  } catch (_) {
    _vn.playing = false;
  }
  _vnUpdateMediaSession();
  _vnSyncAllCards();
  if (_vn.playing && !_vn.raf) _vn.raf = requestAnimationFrame(_vnTick);
}

function _vnToggle(msgIdx, filename, url, card) {
  if (_vn.msgIdx === msgIdx && _vn.fname === filename) {
    if (_vn.playing) {
      _vn.audio.pause();
      _vn.playing = false;
      if (_vn.raf) { cancelAnimationFrame(_vn.raf); _vn.raf = 0; }
      _vnUpdateMediaSession();
      _vnSyncAllCards();
    } else {
      _vnStart(msgIdx, filename, url, card);
    }
    return;
  }
  _vnStart(msgIdx, filename, url, card);
}

function _vnSeekPct(pct) {
  if (!isFinite(_vn.audio.duration) || !(_vn.audio.duration > 0)) return;
  _vn.audio.currentTime = Math.max(0, Math.min(1, pct)) * _vn.audio.duration;
  _vnSyncAllCards();
}

function buildVoiceCard(filename, url, msgIdx) {
  const card = document.createElement('div');
  card.className = 'vn-player';
  card.dataset.fname = filename;
  if (msgIdx >= 0) card.dataset.msgIdx = String(msgIdx);

  const playBtn = document.createElement('button');
  playBtn.type = 'button';
  playBtn.className = 'vn-play';
  playBtn.title = t('voice.playPause');
  playBtn.setAttribute('aria-label', t('voice.playPause'));
  playBtn.appendChild(iconEl('play'));
  playBtn.addEventListener('click', e => {
    e.stopPropagation();
    _vnToggle(msgIdx, filename, url, card);
  });

  const mid = document.createElement('div');
  mid.className = 'vn-mid';

  const wave = document.createElement('div');
  wave.className = 'vn-wave';
  wave.tabIndex = 0;
  wave.setAttribute('role', 'slider');
  wave.setAttribute('aria-label', t('voice.seek'));
  wave.setAttribute('aria-valuemin', '0');
  wave.setAttribute('aria-valuemax', '100');
  wave.setAttribute('aria-valuenow', '0');

  const key = filename.toLowerCase();
  const cached = _vn.wfCache.get(key);
  const peaks = cached ? cached.wf : _vnHashPeaks(filename);
  for (let i = 0; i < VN_BARS; i++) {
    const bar = document.createElement('span');
    bar.className = 'vn-bar';
    bar.style.setProperty('--p', String(peaks[i]));
    wave.appendChild(bar);
  }
  const scrubAt = (clientX) => {
    const rect = wave.getBoundingClientRect();
    if (!rect.width) return;
    const pct = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    if (_vn.msgIdx === msgIdx && _vn.fname === filename) _vnSeekPct(pct);
    else _vnStart(msgIdx, filename, url, card, pct);
  };
  wave.addEventListener('click', e => { e.stopPropagation(); scrubAt(e.clientX); });
  wave.addEventListener('keydown', e => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    if (_vn.msgIdx !== msgIdx || !isFinite(_vn.audio.duration) || !(_vn.audio.duration > 0)) return;
    e.preventDefault();
    const delta = e.key === 'ArrowRight' ? 5 : -5;
    _vn.audio.currentTime = Math.max(0, Math.min(_vn.audio.duration, _vn.audio.currentTime + delta));
    _vnSyncAllCards();
  });

  const foot = document.createElement('div');
  foot.className = 'vn-foot';
  const timeEl = document.createElement('span');
  timeEl.className = 'vn-time';
  timeEl.textContent = cached && cached.dur > 0 ? _vnFmtDur(cached.dur) : '0:00';
  const speedBtn = document.createElement('button');
  speedBtn.type = 'button';
  speedBtn.className = 'vn-speed';
  speedBtn.textContent = _vnRateLabel(_vn.rate);
  speedBtn.title = t('voice.speed');
  speedBtn.setAttribute('aria-label', t('voice.speed'));
  speedBtn.addEventListener('click', e => { e.stopPropagation(); _vnCycleSpeed(); });

  foot.append(timeEl, speedBtn);
  mid.append(wave, foot);
  card.append(playBtn, mid);

  if (msgIdx >= 0) _vn.cards.set(msgIdx, card);
  // Load cached waveform from IndexedDB if already decoded in a prior visit
  if (!cached && typeof cachedWaveform === 'function') {
    cachedWaveform(filename).then(hit => {
      if (hit && hit.wf) {
        _vn.wfCache.set(key, hit);
        _vnApplyPeaks(card, hit.wf, hit.dur);
      }
    }).catch(() => {});
  }
  if (_vn.msgIdx === msgIdx && _vn.fname === filename) _vnSyncAllCards();
  return card;
}

(function wireVoicePlayer() {
  if (_vn._wired) return;
  _vn._wired = true;
  _vn.audio.addEventListener('ended', () => {
    const prevIdx = _vn.msgIdx;
    _vn.playing = false;
    if (_vn.raf) { cancelAnimationFrame(_vn.raf); _vn.raf = 0; }
    // Auto-advance to the next consecutive voice note within 3 messages / 5 min
    if (prevIdx >= 0 && state.messages.length) {
      const prevMsg = state.messages[prevIdx];
      const prevTs = typeof _msgTimestampMs === 'function' ? _msgTimestampMs(prevMsg) : 0;
      for (let k = prevIdx + 1; k <= Math.min(state.messages.length - 1, prevIdx + 3); k++) {
        const m = state.messages[k];
        if (!m || m.isSystem || m.hiddenCopy) continue;
        if (prevTs && typeof _msgTimestampMs === 'function') {
          const dt = _msgTimestampMs(m) - prevTs;
          if (dt > 5 * 60 * 1000) break;
        }
        if (m.attachment && isAudioExt(m.attachment) && hasMedia(m.attachment)) {
          _vnStart(k, m.attachment, null, _vn.cards.get(k) || null);
          return;
        }
      }
    }
    _vnUpdateMediaSession();
    _vnSyncAllCards();
  });
  _vn.audio.addEventListener('pause', () => {
    if (_vn.playing) {
      _vn.playing = false;
      if (_vn.raf) { cancelAnimationFrame(_vn.raf); _vn.raf = 0; }
      _vnUpdateMediaSession();
      _vnSyncAllCards();
    }
  });
  _vn.audio.addEventListener('loadedmetadata', () => _vnSyncAllCards());
  _vn.audio.addEventListener('error', () => {
    _vn.playing = false;
    if (_vn.raf) { cancelAnimationFrame(_vn.raf); _vn.raf = 0; }
    if (_vn.fname && /\.opus$/i.test(_vn.fname) && _vn.audio.canPlayType('audio/ogg; codecs=opus') === '') {
      showCorrToast(t('voice.opusHint'));
    }
    _vnSyncAllCards();
  });

  // Wire floating mini-player controls
  const mp = $('vn-mini-play');
  if (mp) mp.addEventListener('click', () => {
    if (_vn.msgIdx < 0) return;
    _vnToggle(_vn.msgIdx, _vn.fname, null, _vn.cards.get(_vn.msgIdx) || null);
  });
  const mj = $('vn-mini-jump');
  if (mj) mj.addEventListener('click', () => {
    if (_vn.msgIdx >= 0) navigateTo(_vn.msgIdx, { block: 'center', flashMs: 700 });
  });
  const mt = $('vn-mini-track');
  if (mt) mt.addEventListener('click', e => {
    const r = mt.getBoundingClientRect();
    if (r.width) _vnSeekPct((e.clientX - r.left) / r.width);
  });
  const ms = $('vn-mini-speed');
  if (ms) ms.addEventListener('click', () => _vnCycleSpeed());
  const mc = $('vn-mini-close');
  if (mc) mc.addEventListener('click', () => stopVoicePlayer());

  if ('mediaSession' in navigator) {
    try {
      navigator.mediaSession.setActionHandler('play', () => {
        if (_vn.msgIdx >= 0 && !_vn.playing) _vnStart(_vn.msgIdx, _vn.fname, null, _vn.cards.get(_vn.msgIdx) || null);
      });
      navigator.mediaSession.setActionHandler('pause', () => {
        if (_vn.playing) { _vn.audio.pause(); _vn.playing = false; _vnSyncAllCards(); }
      });
      navigator.mediaSession.setActionHandler('seekto', d => {
        if (d && typeof d.seekTime === 'number' && isFinite(_vn.audio.duration)) {
          _vn.audio.currentTime = Math.max(0, Math.min(_vn.audio.duration, d.seekTime));
          _vnSyncAllCards();
        }
      });
    } catch (_) {}
  }
})();

async function mountMedia(wrap) {
  if (wrap.dataset.mounted === '1') return;
  wrap.dataset.mounted = '1';
  const filename = wrap.dataset.fname;
  if (!filename) return;
  // Zip exports: the file is extracted now, on first view (not at load).
  const url = getMediaUrl(filename) || (hasMedia(filename) ? await getMediaUrlAsync(filename) : null);
  if (!url) {
    wrap.innerHTML = '';
    const m = document.createElement('div');
    m.className = 'media-missing';
    m.replaceChildren(iconEl('attach'), document.createTextNode(` ${displayFileName(filename)} ${hasMedia(filename) ? t('media.unreadable') : currentSources().some(s => s.stored) ? t('media.notKept') : t('media.notFound')}`));
    wrap.appendChild(m);
    return;
  }

  let el;
  if (isImageExt(filename)) {
    el = document.createElement('img');
    el.decoding = 'async';
    el.src = url;
    el.alt = filename;
    el.className = /STICKER/i.test(filename) ? 'sticker' : 'media-img';
    el.addEventListener('click', () => openLightboxFor(filename, { sourceEl: el }));
    // Decoded BEFORE it replaces the placeholder: the row changes size once,
    // straight to the photo's real shape (it used to collapse to an empty
    // image first, then grow — two jumps per photo).
    let failed = false;
    try { await el.decode(); } catch (_) { failed = true; }
    if (!failed) _rememberShapeSeen(filename, el.naturalWidth, el.naturalHeight);
    if (failed) {
      keepReaderPlace(wrap, () => { wrap.innerHTML = `<div class="media-missing">${icon('attach')} ${escapeHtml(displayFileName(filename))} ${escapeHtml(t('media.failed'))}</div>`; });
      return;
    }
  } else if (isVideoExt(filename)) {
    const shown = displayFileName(filename);
    const isGifMp4 = /(^|[-_ ])GIF([-_ .]|$)/i.test(shown);
    if (isGifMp4) {
      // WhatsApp exports animated GIFs as silent .mp4 loops.
      const box = document.createElement('div');
      box.className = 'media-gif-box';
      box.tabIndex = 0;
      box.setAttribute('role', 'button');
      box.setAttribute('aria-label', t('media.gifToggle'));
      const v = document.createElement('video');
      v.className = 'media-video';
      v.muted = true;
      v.loop = true;
      v.playsInline = true;
      v.preload = 'metadata';
      v.src = url;
      const badge = document.createElement('span');
      badge.className = 'gif-badge';
      badge.textContent = 'GIF';
      box.append(v, badge);
      await new Promise(r => { v.addEventListener('loadedmetadata', r, { once: true }); v.addEventListener('error', r, { once: true }); setTimeout(r, 3000); });
      _rememberShapeSeen(filename, v.videoWidth, v.videoHeight);
      const calm = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
      if (calm) {
        box.classList.add('paused');
      } else {
        v.play().catch(() => box.classList.add('paused'));
      }
      const toggleGif = () => {
        if (v.paused) { v.play().then(() => box.classList.remove('paused')).catch(() => {}); }
        else { v.pause(); box.classList.add('paused'); }
      };
      box.addEventListener('click', e => { e.stopPropagation(); toggleGif(); });
      box.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggleGif(); } });
      el = box;
    } else {
      el = document.createElement('video');
      el.controls = true;
      el.preload = 'metadata';
      el.src = url;
      // A video note (WhatsApp's round video message) is named …PTV…: drawn round.
      el.className = /(^|[-_ ])PTV([-_ .]|$)/i.test(shown) ? 'media-video video-note' : 'media-video';
      // Its height is known only once the metadata has arrived.
      await new Promise(r => { el.addEventListener('loadedmetadata', r, { once: true }); el.addEventListener('error', r, { once: true }); setTimeout(r, 3000); });
      _rememberShapeSeen(filename, el.videoWidth, el.videoHeight);
    }
  } else if (isAudioExt(filename)) {
    const row = wrap.closest('.msg-row');
    const msgIdx = row && row.dataset.msgIdx != null ? parseInt(row.dataset.msgIdx, 10) : -1;
    el = buildVoiceCard(filename, url, msgIdx);
  } else {
    // Generic file
    el = document.createElement('a');
    el.className = 'media-file';
    el.href = url;
    el.download = displayFileName(filename);
    el.target = '_blank';
    el.innerHTML = `
      <div class="file-icon">${icon('doc')}</div>
      <div class="file-meta">
        <div class="file-name">${escapeHtml(displayFileName(filename))}</div>
        <div class="file-size">${escapeHtml(t('media.openDownload'))}</div>
      </div>`;
  }
  keepReaderPlace(wrap, () => wrap.replaceChildren(el));
}


/* Media lookup. state.fileMap values are a File/Blob (folder drops) or a
   zip entry that is only decompressed the first time it is shown.
     hasMedia(name)          — is the file in the export at all? (sync)
     getMediaUrl(name)       — object URL if available without waiting:
                               cached, or a File/Blob (sync; null for a
                               zip entry not yet extracted)
     getMediaUrlAsync(name)  — always resolves (extracting if needed);
                               null if missing or unreadable
     getMediaBlob(name)      — the Blob itself (downloads, gallery zip);
                               { keep: false }: not cached (a background look) */
function hasMedia(filename) {
  return !!filename && state.fileMap.has(filename.toLowerCase());
}
function getMediaUrl(filename) {
  const key = filename.toLowerCase();
  if (state.urlCache.has(key)) return state.urlCache.get(key);
  const v = state.fileMap.get(key);
  const blob = v instanceof Blob ? v : (v && v._blob);   // zip entry already extracted
  if (!blob) return null;
  const url = URL.createObjectURL(blob);
  state.urlCache.set(key, url);
  return url;
}
async function getMediaBlob(filename, opts) {
  const v = filename ? state.fileMap.get(filename.toLowerCase()) : null;
  if (!v) return null;
  if (v instanceof Blob) return v;
  try { return await zipEntryBlob(v, opts); }
  catch (e) { console.warn('[media] could not extract', filename, e); return null; }
}
async function getMediaUrlAsync(filename) {
  const sync = getMediaUrl(filename);
  if (sync) return sync;
  const gen = state.loadGen;
  const blob = await getMediaBlob(filename);
  // A different chat was opened while we were extracting: don't leak a URL
  // into the new chat's cache.
  if (!blob || gen !== state.loadGen) return null;
  return getMediaUrl(filename) || (() => {
    const url = URL.createObjectURL(blob);
    state.urlCache.set(filename.toLowerCase(), url);
    return url;
  })();
}

/* ---------- Lightbox 2.0 (Zoom, Pan, Rotate, Swipe, EXIF, Filmstrip) ---------- */
const lightbox = $('lightbox');
const lbContent = $('lb-content');
const lbTitle = $('lb-title');
const lbCounter = $('lb-counter');
const lbInfo = $('lb-info');
const lbDownload = $('lb-download');
const lbPrev = $('lb-prev');
const lbNext = $('lb-next');
let lbIdx = -1;
const _lbView = { scale: 1, tx: 0, ty: 0, rot: 0, exifOpen: false, dragged: false };

/* Pure-JS JPEG APP1 EXIF parser: reads at most the first 64 KB of a JPEG
   blob (O(1) bounded memory), extracts IFD0 Make/Model/DateTime and
   ExifIFD DateTimeOriginal/ExposureTime/FNumber/ISO/FocalLength. */
async function parseJpegExif(blob) {
  if (!blob || blob.size < 16) return null;
  let buf;
  try { buf = await blob.slice(0, 65536).arrayBuffer(); } catch (_) { return null; }
  const v = new DataView(buf);
  if (v.byteLength < 12 || v.getUint16(0) !== 0xFFD8) return null;
  let off = 2;
  let tiffStart = -1;
  while (off + 4 <= v.byteLength) {
    const marker = v.getUint16(off);
    if ((marker & 0xFF00) !== 0xFF00) break;
    if (marker === 0xFFDA || marker === 0xFFD9) break;
    const len = v.getUint16(off + 2);
    if (len < 2 || off + 2 + len > v.byteLength) break;
    if (marker === 0xFFE1 && off + 10 <= v.byteLength &&
        v.getUint32(off + 4) === 0x45786966 && v.getUint16(off + 8) === 0x0000) {
      tiffStart = off + 10;
      break;
    }
    off += 2 + len;
  }
  if (tiffStart < 0 || tiffStart + 8 > v.byteLength) return null;
  const endian = v.getUint16(tiffStart);
  if (endian !== 0x4949 && endian !== 0x4D4D) return null;
  const le = endian === 0x4949;
  if (v.getUint16(tiffStart + 2, le) !== 42) return null;
  const ifd0Off = v.getUint32(tiffStart + 4, le);

  const readAscii = (entryOff, count) => {
    const start = count <= 4 ? entryOff + 8 : tiffStart + v.getUint32(entryOff + 8, le);
    if (start < 0 || start + count > v.byteLength) return '';
    let s = '';
    for (let i = 0; i < count; i++) {
      const ch = v.getUint8(start + i);
      if (ch === 0) break;
      s += String.fromCharCode(ch);
    }
    return s.trim();
  };
  const readRational = (entryOff) => {
    const start = tiffStart + v.getUint32(entryOff + 8, le);
    if (start < 0 || start + 8 > v.byteLength) return null;
    const num = v.getUint32(start, le), den = v.getUint32(start + 4, le);
    return den ? [num, den] : null;
  };
  const readIfd = (relOff) => {
    const start = tiffStart + relOff;
    if (start < tiffStart || start + 2 > v.byteLength) return {};
    const count = v.getUint16(start, le);
    const out = {};
    for (let i = 0; i < count; i++) {
      const e = start + 2 + i * 12;
      if (e + 12 > v.byteLength) break;
      const tag = v.getUint16(e, le);
      const type = v.getUint16(e + 2, le);
      const cnt = v.getUint32(e + 4, le);
      if (type === 2) out[tag] = readAscii(e, cnt);
      else if (type === 3) out[tag] = v.getUint16(e + 8, le);
      else if (type === 4) out[tag] = v.getUint32(e + 8, le);
      else if (type === 5) out[tag] = readRational(e);
    }
    return out;
  };

  const ifd0 = readIfd(ifd0Off);
  const exif = typeof ifd0[0x8769] === 'number' ? readIfd(ifd0[0x8769]) : {};
  const make = ifd0[0x010F] || '';
  const model = ifd0[0x0110] || '';
  const taken = exif[0x9003] || ifd0[0x0132] || '';
  let exposure = '';
  if (Array.isArray(exif[0x829A])) {
    const [n, d] = exif[0x829A];
    exposure = n < d ? `1/${Math.round(d / Math.max(1, n))} s` : `${(n / d).toFixed(1).replace(/\.0$/, '')} s`;
  }
  const fNumber = Array.isArray(exif[0x829D]) ? `f/${(exif[0x829D][0] / exif[0x829D][1]).toFixed(1).replace(/\.0$/, '')}` : '';
  const iso = typeof exif[0x8827] === 'number' ? `ISO ${exif[0x8827]}` : '';
  const focal = Array.isArray(exif[0x920A]) ? `${(exif[0x920A][0] / exif[0x920A][1]).toFixed(1).replace(/\.0$/, '')} mm` : '';
  if (!make && !model && !taken && !exposure && !fNumber && !iso && !focal) return null;
  return { make, model, taken, exposure, fNumber, iso, focal };
}

function _lbImg() {
  return lbContent ? lbContent.querySelector('img') : null;
}

function _lbApplyTransform() {
  const img = _lbImg();
  if (img) {
    img.style.transform = `translate3d(${_lbView.tx.toFixed(1)}px, ${_lbView.ty.toFixed(1)}px, 0) scale(${_lbView.scale.toFixed(3)}) rotate(${_lbView.rot}deg)`;
  }
  lbContent.classList.toggle('is-zoomed', _lbView.scale > 1.01);
  const pct = $('lb-zoom-reset');
  if (pct) pct.textContent = `${Math.round(_lbView.scale * 100)}%`;
}

function _lbResetView() {
  _lbView.scale = 1;
  _lbView.tx = 0;
  _lbView.ty = 0;
  _lbView.rot = 0;
  _lbApplyTransform();
}

function _lbSetZoom(nextScale) {
  const s = Math.max(1, Math.min(5, nextScale));
  _lbView.scale = Math.abs(s - 1) < 0.03 ? 1 : s;
  if (_lbView.scale === 1) { _lbView.tx = 0; _lbView.ty = 0; }
  _lbApplyTransform();
}

function _lbRotate() {
  _lbView.rot = (_lbView.rot + 90) % 360;
  _lbApplyTransform();
}

function _lbFmtBytes(b) {
  if (!(b > 0)) return '';
  if (b >= 1048576) return (b / 1048576).toFixed(1) + ' MB';
  return Math.max(1, Math.round(b / 1024)) + ' KB';
}

async function _lbRenderExif() {
  const box = $('lb-exif');
  if (!box) return;
  if (!_lbView.exifOpen || lbIdx < 0 || !state.imageList[lbIdx]) {
    box.hidden = true;
    return;
  }
  const idx = lbIdx;
  const item = state.imageList[idx];
  const msg = state.messages[item.msgIdx];
  const img = _lbImg();
  const blob = await getMediaBlob(item.filename, { keep: false });
  if (lbIdx !== idx || !_lbView.exifOpen) return;
  const exif = blob ? await parseJpegExif(blob) : null;
  if (lbIdx !== idx || !_lbView.exifOpen) return;

  const rows = [];
  if (msg) {
    rows.push([t('lb.exifSender'), getResolvedDisplayName(msg.sender) || msg.sender || t('lightbox.system')]);
    rows.push([t('lb.exifSent'), `${formatDate(msg.date)} ${formatTime(msg.time)}`]);
  }
  const dims = img && img.naturalWidth ? `${img.naturalWidth} × ${img.naturalHeight}` : '';
  const sz = blob ? _lbFmtBytes(blob.size) : '';
  if (dims || sz) rows.push([t('lb.exifSize'), [dims, sz].filter(Boolean).join(' · ')]);
  rows.push([t('lb.exifFile'), displayFileName(item.filename)]);
  if (exif) {
    if (exif.taken) rows.push([t('lb.exifTaken'), exif.taken.replace(/^(\d{4}):(\d{2}):(\d{2})/, '$1-$2-$3')]);
    const cam = [exif.make, exif.model].filter(Boolean).filter((v, i, a) => i === 0 || !v.toLowerCase().startsWith(a[0].toLowerCase())).join(' ');
    if (cam) rows.push([t('lb.exifCamera'), cam]);
    const exp = [exif.focal, exif.fNumber, exif.exposure, exif.iso].filter(Boolean).join(' · ');
    if (exp) rows.push([t('lb.exifExposure'), exp]);
  }

  let html = `<div class="lb-exif-h">${escapeHtml(t('lb.exifTitle'))}</div><div class="lb-exif-grid">`;
  for (const [k, val] of rows) {
    html += `<div class="lb-exif-k">${escapeHtml(k)}</div><div class="lb-exif-v">${escapeHtml(val)}</div>`;
  }
  html += '</div>';
  if (!exif) html += `<div class="lb-exif-none">${escapeHtml(t('lb.exifNone'))}</div>`;
  box.innerHTML = html;
  box.hidden = false;
}

function _lbToggleExif(force) {
  _lbView.exifOpen = typeof force === 'boolean' ? force : !_lbView.exifOpen;
  const btn = $('lb-exif-btn');
  if (btn) btn.setAttribute('aria-expanded', _lbView.exifOpen ? 'true' : 'false');
  _lbRenderExif();
}

function _lbRenderStrip(idx) {
  const strip = $('lb-strip');
  if (!strip) return;
  const total = state.imageList.length;
  if (total <= 1) { strip.hidden = true; strip.replaceChildren(); return; }
  strip.hidden = false;
  const HALF = 10;
  let lo = Math.max(0, idx - HALF);
  let hi = Math.min(total - 1, lo + HALF * 2);
  lo = Math.max(0, hi - HALF * 2);
  const frag = document.createDocumentFragment();
  for (let k = lo; k <= hi; k++) {
    const it = state.imageList[k];
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'lb-thumb' + (k === idx ? ' active' : '');
    b.dataset.lbIdx = String(k);
    b.title = displayFileName(it.filename);
    const im = document.createElement('img');
    im.alt = '';
    im.decoding = 'async';
    b.appendChild(im);
    getPreviewUrl(it.filename).then(u => { if (u) im.src = u; }).catch(() => {});
    b.addEventListener('click', e => { e.stopPropagation(); showLightboxAt(k); });
    frag.appendChild(b);
  }
  strip.replaceChildren(frag);
  const active = strip.querySelector('.lb-thumb.active');
  if (active && active.scrollIntoView) active.scrollIntoView({ inline: 'center', block: 'nearest' });
}

/* MIME guesses for the save dialog's "Save as type" filter. Browsers will
   still respect the actual blob's MIME if it's set; this is just so the
   suggested file extension matches the saved file. */
function _mimeForFilename(name) {
  const m = (name.match(/\.([a-z0-9]+)$/i) || [])[1];
  if (!m) return 'application/octet-stream';
  const ext = m.toLowerCase();
  return ({
    jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', gif: 'image/gif',
    webp: 'image/webp', heic: 'image/heic', bmp: 'image/bmp',
    mp4: 'video/mp4', mov: 'video/quicktime', webm: 'video/webm', '3gp': 'video/3gpp',
    mp3: 'audio/mpeg', m4a: 'audio/mp4', aac: 'audio/aac', opus: 'audio/ogg',
    wav: 'audio/wav', ogg: 'audio/ogg', amr: 'audio/amr',
    pdf: 'application/pdf', txt: 'text/plain', zip: 'application/zip',
    doc: 'application/msword',
    docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    xls: 'application/vnd.ms-excel',
    xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    ppt: 'application/vnd.ms-powerpoint',
    pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    vcf: 'text/vcard',
  })[ext] || 'application/octet-stream';
}

/* Save a blob to disk, prompting the user to pick a folder + filename when
   the browser supports it (showSaveFilePicker — Chrome/Edge/Opera). Falls
   back to a programmatic <a download> click for Firefox/Safari, which use
   their default downloads folder.

   Returns true on success, false if the user cancelled, throws on real errors. */
async function saveBlobAs(blob, suggestedName) {
  // Modern path: explicit save dialog with folder choice.
  if (typeof window.showSaveFilePicker === 'function') {
    try {
      const ext = (suggestedName.match(/\.([a-z0-9]+)$/i) || [])[1] || '';
      const mime = _mimeForFilename(suggestedName);
      const opts = { suggestedName };
      if (ext) {
        opts.types = [{
          description: ext.toUpperCase() + ' file',
          accept: { [mime]: ['.' + ext.toLowerCase()] }
        }];
      }
      const handle = await window.showSaveFilePicker(opts);
      const writable = await handle.createWritable();
      await writable.write(blob);
      await writable.close();
      return true;
    } catch (err) {
      // User cancelled the dialog — not an error from our side.
      if (err && (err.name === 'AbortError' || err.code === 20)) return false;
      // Some browsers throw SecurityError if not in a user gesture or in
      // cross-origin iframe — fall through to the legacy download path.
      console.warn('showSaveFilePicker failed, falling back:', err);
    }
  }
  // Legacy fallback: hidden <a download>. Browser picks the folder
  // (usually ~/Downloads). We still get a file on disk.
  const objUrl = URL.createObjectURL(blob);
  try {
    const a = document.createElement('a');
    a.href = objUrl;
    a.download = displayFileName(suggestedName);
    a.rel = 'noopener';
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    a.remove();
  } finally {
    // Give the browser a tick to start the download before revoking.
    setTimeout(() => URL.revokeObjectURL(objUrl), 4000);
  }
  return true;
}

/* Hook the lightbox download button. Prevent the default <a> navigation
   (which can silently fail with blob: URLs in some setups) and run the
   blob-save flow instead. */
if (lbDownload && !lbDownload._wired) {
  lbDownload._wired = true;
  lbDownload.addEventListener('click', async (e) => {
    e.preventDefault();
    if (lbIdx < 0 || !state.imageList[lbIdx]) return;
    const item = state.imageList[lbIdx];
    const blob = await getMediaBlob(item.filename);
    if (!blob) {
      console.warn('Download: blob not found for', item.filename);
      return;
    }
    try {
      await saveBlobAs(blob, item.filename);
    } catch (err) {
      console.error('Download failed:', err);
      showCorrToast(t('alert.downloadFailed', { msg: err && err.message ? err.message : String(err) }));
    }
  });
}

/* Lightbox return context. The lightbox can be opened from:
     - a chat bubble (returnTo = null) → closing returns to the chat,
       and the "auto-locate" setting may scroll to the message;
     - the media gallery (returnTo = 'gallery') → closing reopens the gallery;
     - an album bubble's bundle view (returnTo = 'album' + bundle ref) →
       closing reopens that album;
     - the bookmarks panel (returnTo = 'bookmarks') → closing reopens it;
     - a Memories page (returnTo = 'memories') → it stays open underneath.
   The user can still explicitly "Locate in chat" from any of these to
   force a jump to the chat (which clears the return context). */
let lbReturnTo = null;
let lbReturnBundle = null;

function openLightboxFor(filename, opts) {
  const idx = state.imageList.findIndex(x => x.filename.toLowerCase() === filename.toLowerCase());
  if (idx < 0) return;
  lbReturnTo    = (opts && opts.returnTo) || null;
  lbReturnBundle = (opts && opts.returnBundle) || null;
  showLightboxAt(idx, opts && opts.sourceEl);
}

async function showLightboxAt(idx, sourceEl) {
  if (idx < 0 || idx >= state.imageList.length) return;
  lbIdx = idx;
  const item = state.imageList[idx];
  const url = getMediaUrl(item.filename) || await getMediaUrlAsync(item.filename);
  if (!url || lbIdx !== idx) return;   // missing, or the user already stepped on

  const mountImg = () => {
    Array.from(lbContent.querySelectorAll('img, video')).forEach(n => n.remove());
    const img = document.createElement('img');
    img.src = url;
    img.alt = displayFileName(item.filename);
    img.draggable = false;
    img.addEventListener('dblclick', e => {
      e.stopPropagation();
      if (_lbView.scale > 1.05) _lbResetView();
      else _lbSetZoom(2.5);
    });
    lbContent.appendChild(img);

    const msg = state.messages[item.msgIdx];
    lbTitle.textContent = msg ? `${getResolvedDisplayName(msg.sender) || msg.sender || t('lightbox.system')} · ${formatDate(msg.date)} ${formatTime(msg.time)}` : displayFileName(item.filename);
    lbCounter.textContent = t('lightbox.counter', { i: (idx + 1).toLocaleString(), n: state.imageList.length.toLocaleString() });
    lbInfo.textContent = displayFileName(item.filename);
    lbDownload.href = url;
    lbDownload.download = displayFileName(item.filename);

    lbPrev.disabled = idx === 0;
    lbNext.disabled = idx === state.imageList.length - 1;

    _lbResetView();
    lightbox.classList.add('open');
    _lbRenderStrip(idx);
    if (_lbView.exifOpen) _lbRenderExif();
    return img;
  };

  // Optional View Transitions API hero zoom when opening from a visible image
  const calm = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (sourceEl && sourceEl.isConnected && !lightbox.classList.contains('open') &&
      typeof document.startViewTransition === 'function' && !calm) {
    sourceEl.style.viewTransitionName = 'lb-hero';
    try {
      let lbImg = null;
      const vt = document.startViewTransition(() => {
        sourceEl.style.viewTransitionName = '';
        lbImg = mountImg();
        if (lbImg) lbImg.style.viewTransitionName = 'lb-hero';
      });
      vt.finished.finally(() => {
        if (lbImg) lbImg.style.viewTransitionName = '';
      });
      return;
    } catch (_) {
      sourceEl.style.viewTransitionName = '';
    }
  }
  mountImg();
}

function closeLightbox() {
  // Capture the return context BEFORE clearing it.
  const returnTo = lbReturnTo;
  const returnBundle = lbReturnBundle;
  // Auto-locate the image in chat on close ONLY if the user opened the
  // lightbox directly from a chat bubble (returnTo === null) AND has the
  // auto-locate setting on. From gallery / album / bookmarks, the user
  // expects to return to that overlay, not to teleport into the chat.
  let locateIdx = -1;
  if (!returnTo && settings && settings.lightboxLocate && lbIdx >= 0 && state.imageList[lbIdx]) {
    locateIdx = state.imageList[lbIdx].msgIdx;
  }
  _lbToggleExif(false);
  _lbResetView();
  lightbox.classList.remove('open');
  Array.from(lbContent.querySelectorAll('img, video')).forEach(n => n.remove());
  lbIdx = -1;
  lbReturnTo = null;
  lbReturnBundle = null;
  if (locateIdx >= 0) {
    goToMessageByIdx(locateIdx);
    return;
  }
  // Reopen the source overlay if one is set.
  if (returnTo === 'gallery') {
    openGallery();
  } else if (returnTo === 'bookmarks') {
    openBookmarks();
  } else if (returnTo === 'album' && returnBundle) {
    openBundleGallery(returnBundle);
  }
}

$('lb-close').addEventListener('click', closeLightbox);
lightbox.addEventListener('click', e => {
  if (_lbView.dragged) { _lbView.dragged = false; return; }
  if (e.target === lightbox || e.target === lbContent) closeLightbox();
});
lbPrev.addEventListener('click', e => { e.stopPropagation(); if (lbIdx > 0) showLightboxAt(lbIdx - 1); });
lbNext.addEventListener('click', e => { e.stopPropagation(); if (lbIdx < state.imageList.length - 1) showLightboxAt(lbIdx + 1); });
if ($('lb-zoom-in')) $('lb-zoom-in').addEventListener('click', e => { e.stopPropagation(); _lbSetZoom(_lbView.scale * 1.35); });
if ($('lb-zoom-out')) $('lb-zoom-out').addEventListener('click', e => { e.stopPropagation(); _lbSetZoom(_lbView.scale / 1.35); });
if ($('lb-zoom-reset')) $('lb-zoom-reset').addEventListener('click', e => { e.stopPropagation(); _lbResetView(); });
if ($('lb-rotate')) $('lb-rotate').addEventListener('click', e => { e.stopPropagation(); _lbRotate(); });
if ($('lb-exif-btn')) $('lb-exif-btn').addEventListener('click', e => { e.stopPropagation(); _lbToggleExif(); });

/* Lightbox wheel zoom, pointer pan (when zoomed), and touch pinch / swipe. */
lbContent.addEventListener('wheel', e => {
  if (!lightbox.classList.contains('open')) return;
  if (e.target && e.target.closest && e.target.closest('.lb-exif')) return;
  e.preventDefault();
  _lbSetZoom(_lbView.scale * (e.deltaY < 0 ? 1.15 : 1 / 1.15));
}, { passive: false });

(function wireLightboxGestures() {
  const ptrs = new Map();
  let startX = 0, startY = 0, baseTx = 0, baseTy = 0;
  let pinchDist = 0, pinchScale = 1;
  let moved = false;

  const dist = () => {
    const [a, b] = [...ptrs.values()];
    return Math.hypot(a.x - b.x, a.y - b.y);
  };

  lbContent.addEventListener('pointerdown', e => {
    if (e.target && e.target.closest && e.target.closest('.lb-nav, .lb-exif')) return;
    ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (ptrs.size === 1) {
      startX = e.clientX; startY = e.clientY;
      baseTx = _lbView.tx; baseTy = _lbView.ty;
      moved = false;
      if (_lbView.scale > 1.01) lbContent.classList.add('is-dragging');
    } else if (ptrs.size === 2) {
      pinchDist = dist();
      pinchScale = _lbView.scale;
      lbContent.classList.add('is-dragging');
    }
  });

  lbContent.addEventListener('pointermove', e => {
    if (!ptrs.has(e.pointerId)) return;
    ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (ptrs.size === 2 && pinchDist > 10) {
      moved = true;
      _lbSetZoom(pinchScale * (dist() / pinchDist));
    } else if (ptrs.size === 1 && _lbView.scale > 1.01) {
      const dx = e.clientX - startX, dy = e.clientY - startY;
      if (Math.abs(dx) > 4 || Math.abs(dy) > 4) moved = true;
      _lbView.tx = baseTx + dx;
      _lbView.ty = baseTy + dy;
      _lbApplyTransform();
    }
  });

  const endPtr = e => {
    if (!ptrs.has(e.pointerId)) return;
    const dx = e.clientX - startX, dy = e.clientY - startY;
    const wasSingle = ptrs.size === 1;
    ptrs.delete(e.pointerId);
    if (ptrs.size === 0) {
      lbContent.classList.remove('is-dragging');
      if (moved) _lbView.dragged = true;
      // 1-finger touch swipe at 1x zoom: left/right navigates, down closes
      if (wasSingle && _lbView.scale <= 1.01 && e.pointerType === 'touch') {
        if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.4) {
          if (dx < 0 && lbIdx < state.imageList.length - 1) showLightboxAt(lbIdx + 1);
          else if (dx > 0 && lbIdx > 0) showLightboxAt(lbIdx - 1);
        } else if (dy > 90 && dy > Math.abs(dx) * 1.4) {
          closeLightbox();
        }
      }
      moved = false;
    }
  };
  lbContent.addEventListener('pointerup', endPtr);
  lbContent.addEventListener('pointercancel', endPtr);
})();

$('lb-locate').addEventListener('click', e => {
  e.stopPropagation();
  if (lbIdx < 0 || !state.imageList[lbIdx]) return;
  const msgIdx = state.imageList[lbIdx].msgIdx;
  // Locate is an explicit "jump to chat" — drop the return context so
  // closeLightbox doesn't try to re-open the source overlay underneath.
  lbReturnTo = null;
  lbReturnBundle = null;
  closeLightbox();
  if ($('analytics').classList.contains('open')) closeAnalytics();
  goToMessageByIdx(msgIdx);
});
document.addEventListener('keydown', e => {
  if (!lightbox.classList.contains('open')) return;
  if (e.key === 'Escape') closeLightbox();
  else if (e.key === 'ArrowLeft' && lbIdx > 0) showLightboxAt(lbIdx - 1);
  else if (e.key === 'ArrowRight' && lbIdx < state.imageList.length - 1) showLightboxAt(lbIdx + 1);
  else if (e.key === '+' || e.key === '=') { e.preventDefault(); _lbSetZoom(_lbView.scale * 1.35); }
  else if (e.key === '-' || e.key === '_') { e.preventDefault(); _lbSetZoom(_lbView.scale / 1.35); }
  else if (e.key === '0') { e.preventDefault(); _lbResetView(); }
  else if (e.key === 'r' || e.key === 'R') { e.preventDefault(); _lbRotate(); }
  else if (e.key === 'i' || e.key === 'I') { e.preventDefault(); _lbToggleExif(); }
});

/* ============================================================
   IN-PLACE MEDIA PLAYER (video / audio from gallery)

   Mirrors the lightbox shape but is a separate overlay so it can sit on
   top of the gallery without unmounting it. Close → user drops back into
   the gallery at the same scroll position. "Locate in chat" is the
   explicit escape hatch when the user actually wants the message itself.

   Currently used only by the gallery click handler; if other callsites
   ever need video/audio playback they can call openMediaPlayer(msgIdx). */
let _mpCurrentIdx = -1;

let _mpOpenToken = 0;
async function openMediaPlayer(msgIdx) {
  const msg = state.messages[msgIdx];
  if (!msg || !msg.attachment) return;
  const token = ++_mpOpenToken;
  const url = getMediaUrl(msg.attachment) || await getMediaUrlAsync(msg.attachment);
  if (!url || token !== _mpOpenToken) return;
  const type = getMediaType(msg.attachment);
  if (type !== 'video' && type !== 'audio') {
    // Defensive: someone called us with the wrong media type — bail rather
    // than render an empty player (callsite will need to be fixed).
    console.warn('[openMediaPlayer] unsupported media type', type);
    return;
  }

  _mpCurrentIdx = msgIdx;

  const content = $('mp-content');
  content.innerHTML = '';   // wipe any previously-mounted player to free its resources

  if (type === 'video') {
    const v = document.createElement('video');
    v.src = url;
    v.controls = true;
    v.autoplay = true;
    v.playsInline = true;
    content.appendChild(v);
  } else {
    // Audio gets a centred card with a filename label and the native player.
    const card = document.createElement('div');
    card.className = 'mp-audio-card';
    card.innerHTML = `
      <div class="mp-audio-icon"><svg class="ic" aria-hidden="true" focusable="false"><use href="#i-music"/></svg></div>
      <div class="mp-audio-name">${escapeHtml(displayFileName(msg.attachment))}</div>
    `;
    const a = document.createElement('audio');
    a.src = url;
    a.controls = true;
    a.autoplay = true;
    card.appendChild(a);
    content.appendChild(card);
  }

  // Header meta — same shape as the lightbox so visual rhythm matches.
  const senderName = getResolvedDisplayName(msg.sender) || msg.sender || t('lightbox.system');
  $('mp-title').textContent = `${senderName} · ${formatDate(msg.date)} ${formatTime(msg.time)}`;
  $('mp-sub').textContent = displayFileName(msg.attachment);
  $('mp-download').href = url;
  $('mp-download').download = displayFileName(msg.attachment);

  $('media-player').classList.add('open');
}

function closeMediaPlayer() {
  const player = $('media-player');
  if (!player) return;
  player.classList.remove('open');
  // Pause and release any mounted <video>/<audio>. Just clearing innerHTML
  // is enough — the element's media resource is freed when it's detached
  // and GC'd, but we set src='' first to make Chrome stop streaming
  // immediately rather than continuing the network request in the
  // background until next GC.
  const content = $('mp-content');
  if (content) {
    content.querySelectorAll('video, audio').forEach(el => {
      try { el.pause(); el.removeAttribute('src'); el.load(); } catch (_) {}
    });
    content.innerHTML = '';
  }
  _mpCurrentIdx = -1;
}

// Wiring: idempotent guard so a hot-reload / re-init doesn't double-bind.
(function wireMediaPlayer() {
  const player = $('media-player');
  if (!player || player._wired) return;
  player._wired = true;

  $('mp-close').addEventListener('click', closeMediaPlayer);

  // Backdrop click closes (but not clicks on the content / footer / header)
  player.addEventListener('click', e => {
    if (e.target === player) closeMediaPlayer();
  });

  // "Locate in chat" — explicit jump-to-message. Closes the player AND the
  // gallery underneath so the user lands in the actual chat (the symmetric
  // case to the lightbox's lb-locate, where the user has decided they want
  // the message context, not just to consume the media).
  $('mp-locate').addEventListener('click', e => {
    e.stopPropagation();
    const idx = _mpCurrentIdx;
    closeMediaPlayer();
    if (idx >= 0) {
      closeGallery();
      goToMessageByIdx(idx);
    }
  });

  // Esc closes the player. Listen at document level but only react when
  // the player is the topmost open overlay (we DON'T want Esc to close
  // both the player and the gallery in one tap).
  document.addEventListener('keydown', e => {
    if (e.key !== 'Escape') return;
    if (player.classList.contains('open')) {
      closeMediaPlayer();
      // Prevent the existing gallery-Esc handler from also firing on the
      // same keystroke and closing the gallery underneath.
      e.stopPropagation();
    }
  }, true); // capture phase so we beat the gallery's bubble-phase listener
})();

