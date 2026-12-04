/* ============================================================
   PHOTOS THE EXPORT CONTAINS TWICE (Lai, 2026-10-14)

   Some exports hold the same picture twice: two files, two lines, a few
   seconds apart ("…-PHOTO-…-07-17-39.jpg" and "…-07-17-41.jpg"), although it
   was sent once (sending in HD is one likely cause). The viewer shows what
   the export says — so it finds these pairs and ASKS before hiding the
   second copy (Lai chose "find and ask once"). A hidden copy is the user's
   own correction (`copy: 'hidden'`): kept in the export, listed and undoable
   in My corrections, carried in backups; it becomes an invisible row like an
   album member, and albums, gallery, search, counts, Numbers, the
   full-screen list and Memories skip it.

   Finding: candidate pairs are photos from the same person at most
   COPY_WINDOW_S seconds apart (at most a minute; the reader can narrow it
   to 30 or 10 s), with at most COPY_WINDOWS[win] of that person's photos
   between them — other messages don't count — O(N · photos per window).
   Each candidate picture is decoded once at 128 px wide and averaged down
   to a 16×16 grey thumbnail, 4×4 colour cells and (2026-12-04) a finer
   32×32 grey grid, plus its aspect ratio and file size. Two pictures are
   compared:
     same   the files are byte for byte identical (sizes equal, then bytes)
     sure   mean difference < 3 and no cell differs by 30 or more
     maybe  mean difference < 6 and no cell differs by 60 or more
   (out of 255), AND the finer grid agrees: the edges in the same places
   (_copyFine; stricter for a nearly plain picture). An HD and a normal copy
   of one photo differ by ~0–1 on average; two burst shots by far more — and
   a still scene where one thing moved has a low mean but a few very
   different cells, which the per-cell cap catches; two pages of text or two
   night shots look alike at 16×16 and only the finer grid tells them apart.
   Matches form groups COMPLETE-LINK: every photo of a group matches the one
   that stays (single-link union–find chained different photos together
   through a third). Each group keeps its SHARPEST copy — the largest file (Lai,
   2026-10-14: "keep the sharper one"; the HD copy is the bigger file), the
   earlier one on a tie — and offers to hide the others, except any copy
   with a caption or reactions of its own: hiding never hides words.
   "Show each once" hides only sure groups; maybe groups are listed,
   unticked, for the reader to look at. Cost: one small decode per
   candidate picture, in the background, never kept in memory.

   Transparent (Lai, 2026-10-15: "I don't know what the 150 duplicates
   removed are … make every operation transparent and readable"): while it
   looks, a quiet line says so with a percentage; the note says how many are
   sure AND how many only look alike; every hidden copy is listed in My
   corrections beside the photo that stayed, with why it was taken for a
   copy and its own "Show again"; Memories → Collections says the same; and
   "Copy numbers for a report" copies only numbers (seconds apart, sizes,
   differences) — never a picture, a name or a date.
   Speed: the pictures are decoded COPY_PARALLEL at a time (decoding and
   unzipping run off the main thread), each file once; the comparisons are
   then O(pairs). On Lai's export (~2,200 photos) one at a time took ~5 min.
   ============================================================ */
const COPY_WINDOW_S = 60, COPY_LOOKAHEAD = 6, COPY_PARALLEL = 4, COPY_FINE = 32;
/* The reader's rule (the copies panel, 2026-11-27: "more accurate, flexible,
   advanced"). Balanced is the rule above — calibrated on Lai's export —
   plus a colour guard; Strict keeps only identical files and the closest
   pairs; Loose lets more through as look-alikes, never as sure.
     mean/cell  grey 16×16 difference (out of 255), as before
     chroma     4×4 colour difference (Cb/Cr, brightness left out): a photo
                and its black-and-white or filtered version are not "the
                same picture" — at most a look-alike to check
     grad/fcell the finer 32×32 grid (2026-12-04): the edges in the same
                places, no fine cell far off (_copyFine)
   A look-alike may also match after exposure is evened out (below). */
const COPY_RULES = {
  strict:   { sure: { mean: 2, cell: 20, chroma: 8, grad: 0.12, fcell: 40 },  maybe: null },
  balanced: { sure: { mean: 3, cell: 30, chroma: 12, grad: 0.15, fcell: 48 }, maybe: { mean: 6, cell: 60, chroma: 24, grad: 0.22, fcell: 64 } },
  loose:    { sure: { mean: 3, cell: 30, chroma: 12, grad: 0.15, fcell: 48 }, maybe: { mean: 10, cell: 90, chroma: 36, grad: 0.25, fcell: 80 } },
};
/* How far apart two photos may be: seconds, and how many photos of the
   same person (any person, when "same person only" is off) may come in
   between. Only those photos count — other people's messages in a busy
   group, and an album of more than six sent again, used to push a copy out
   of reach (test:copies P15, 2026-11-28). The time window is the real bound.
   At most a minute (2026-12-04, Lai: "the copies in an export are seconds
   apart … whether strict or loose, it is impossible that all photos within
   a day are copies; one minute is the maximum"). 5 minutes, 30 minutes and
   a day are gone; a rule saved with one falls back to the default
   (sanitizeSettings, 08). The default stays 1 minute, the widest: an album
   sent again in HD lands its copies later the longer it is (P15: 12 photos,
   each copy 15 s after its photo), and it is the finer fingerprint and the
   complete-link groups below — not a narrower window — that keep different
   photos apart. 10 s and 30 s are there for a reader who wants fewer
   candidates still. */
const COPY_WINDOWS = { 10: 20, 30: 30, 60: 40 };
function copyRule() {
  const r = (typeof settings !== 'undefined' && settings.copyRule) || {};
  return { level: COPY_RULES[r.level] ? r.level : 'balanced', win: COPY_WINDOWS[r.win] ? r.win : COPY_WINDOW_S, same: r.same !== false };
}
const _copyThumbs = new Map();     // file name → { g: Uint8Array(256), c: Uint8Array(32), ar, size, w, h } | null — for one chat
let _copyThumbsGen = -1;

/* A picture someone sent (not a sticker), the kind that can be a copy. */
function isCopyablePhoto(m) {
  return !!m && !m.isSystem && !m.isDeleted && !!m.attachment &&
    isImageExt(m.attachment) && !/STICKER|\.webp$/i.test(m.attachment);
}
function _copyCandidate(m) {
  return isCopyablePhoto(m) && !m.hiddenCopy && hasMedia(m.attachment);
}
/* Hiding it would hide nothing but the picture. */
function _copyBare(m) {
  return !(m.text && m.text.trim()) && !(m.reactions && m.reactions.length);
}
function _copyTime(m) { return parseDateMs(m.date) + timeOfDayMs(m.time); }

async function _copyThumb(name) {
  if (_copyThumbsGen !== state.loadGen) { _copyThumbs.clear(); _copyThumbsGen = state.loadGen; }
  const key = name.toLowerCase();
  if (_copyThumbs.has(key)) return _copyThumbs.get(key);
  // Kept from an earlier search of this chat (cached previews): no decode.
  const kept = await cachedCopyThumb(name);
  if (kept) { _copyThumbs.set(key, kept); return kept; }
  let out = null;
  try {
    const blob = await getMediaBlob(name, { keep: false });   // not kept in memory after this
    if (blob) {
      // Decoded small (128 px wide, height in proportion), then averaged
      // ('high', not sampled at 16×16 points: a fine-textured 3000 px photo
      // and its 1200 px copy then agree).
      const info = await _copyImageInfo(blob);
      const mid = await _copyDecodeSmall(blob, info);
      const small = await createImageBitmap(mid, { resizeWidth: 16, resizeHeight: 16, resizeQuality: 'high' });
      const c = typeof OffscreenCanvas === 'function' ? new OffscreenCanvas(16, 16) : Object.assign(document.createElement('canvas'), { width: 16, height: 16 });
      const ctx = c.getContext('2d', { willReadFrequently: true });
      ctx.drawImage(small, 0, 0);
      const d = ctx.getImageData(0, 0, 16, 16).data;
      const g = new Uint8Array(256);
      for (let p = 0; p < 256; p++) g[p] = (d[p * 4] * 299 + d[p * 4 + 1] * 587 + d[p * 4 + 2] * 114) / 1000;
      // Colour, without brightness: 4×4 cells of Cb and Cr (averaged down
      // from the same 128 px picture).
      const tiny = await createImageBitmap(mid, { resizeWidth: 4, resizeHeight: 4, resizeQuality: 'high' });
      ctx.clearRect(0, 0, 16, 16);
      ctx.drawImage(tiny, 0, 0);
      const q = ctx.getImageData(0, 0, 4, 4).data, cc = new Uint8Array(32);
      for (let p = 0; p < 16; p++) {
        const R = q[p * 4], G = q[p * 4 + 1], B = q[p * 4 + 2];
        cc[p * 2] = Math.max(0, Math.min(255, Math.round(128 - 0.1687 * R - 0.3313 * G + 0.5 * B)));
        cc[p * 2 + 1] = Math.max(0, Math.min(255, Math.round(128 + 0.5 * R - 0.4187 * G - 0.0813 * B)));
      }
      // The finer grid (2026-12-04): 32×32 grey from the same 128 px
      // picture — where text, bubbles and lights are, which 16×16 averages away.
      const fine = await createImageBitmap(mid, { resizeWidth: COPY_FINE, resizeHeight: COPY_FINE, resizeQuality: 'high' });
      const c2 = typeof OffscreenCanvas === 'function' ? new OffscreenCanvas(COPY_FINE, COPY_FINE) : Object.assign(document.createElement('canvas'), { width: COPY_FINE, height: COPY_FINE });
      const ctx2 = c2.getContext('2d', { willReadFrequently: true });
      ctx2.drawImage(fine, 0, 0);
      const fd = ctx2.getImageData(0, 0, COPY_FINE, COPY_FINE).data, f = new Uint8Array(COPY_FINE * COPY_FINE);
      for (let p = 0; p < f.length; p++) f[p] = (fd[p * 4] * 299 + fd[p * 4 + 1] * 587 + fd[p * 4 + 2] * 114) / 1000;
      out = { g, c: cc, f, ar: mid.width / Math.max(1, mid.height), size: blob.size, w: info ? info.w : 0, h: info ? info.h : 0 };
      if (mid.close) mid.close();
      if (small.close) small.close();
      if (tiny.close) tiny.close();
      if (fine.close) fine.close();
    }
  } catch (_) { out = null; }       // not a decodable picture: never a copy
  _copyThumbs.set(key, out);
  storeCopyThumb(name, out);
  return out;
}
/* Byte for byte the same file? Read again (not kept) only when the sizes
   are equal, which for different photos almost never happens. O(size). */
async function _copyIdentical(nameA, nameB) {
  const [a, b] = await Promise.all([getMediaBlob(nameA, { keep: false }), getMediaBlob(nameB, { keep: false })]);
  if (!a || !b || a.size !== b.size) return false;
  const [x, y] = await Promise.all([a.arrayBuffer(), b.arrayBuffer()]);
  const u = new Uint8Array(x), v = new Uint8Array(y);
  for (let k = 0; k < u.length; k++) if (u[k] !== v[k]) return false;
  return true;
}
/* A picture's real size from the first bytes of its file — PNG, JPEG, GIF,
   WebP, recognised by their bytes, not the name — without decoding it.
   → [w, h] or null. O(header) (at most 256 KB read, usually a few hundred
   bytes for JPEG's first frame marker). */
async function _copyImageInfo(blob) {
  try {
    const u = new Uint8Array(await blob.slice(0, 262144).arrayBuffer());
    const be16 = i => (u[i] << 8) | u[i + 1], le16 = i => u[i] | (u[i + 1] << 8);
    const be32 = i => ((u[i] << 24) >>> 0) + (u[i + 1] << 16) + (u[i + 2] << 8) + u[i + 3];
    if (u[0] === 0x89 && u[1] === 0x50 && u[2] === 0x4E && u[3] === 0x47) return { type: 'png', w: be32(16), h: be32(20), orient: 1 };
    if (u[0] === 0x47 && u[1] === 0x49 && u[2] === 0x46) return { type: 'gif', w: le16(6), h: le16(8), orient: 1 };
    if (u[0] === 0x52 && u[1] === 0x49 && u[8] === 0x57 && u[9] === 0x45) {           // RIFF … WEBP
      const k = String.fromCharCode(u[12], u[13], u[14], u[15]);
      if (k === 'VP8 ') return { type: 'webp', w: le16(26) & 0x3FFF, h: le16(28) & 0x3FFF, orient: 1 };
      if (k === 'VP8L') { const b = u[21] | (u[22] << 8) | (u[23] << 16) | (u[24] << 24); return { type: 'webp', w: (b & 0x3FFF) + 1, h: ((b >> 14) & 0x3FFF) + 1, orient: 1 }; }
      // VP8X may carry EXIF: not read here, so the careful path is taken.
      if (k === 'VP8X') return { type: 'webp', w: 1 + (u[24] | (u[25] << 8) | (u[26] << 16)), h: 1 + (u[27] | (u[28] << 8) | (u[29] << 16)), orient: (u[20] & 0x08) ? 0 : 1 };
      return null;
    }
    if (u[0] === 0xFF && u[1] === 0xD8) {                                               // JPEG: walk the markers
      let i = 2, orient = 1;
      while (i + 9 < u.length) {
        if (u[i] !== 0xFF) { i++; continue; }
        const m = u[i + 1];
        if (m === 0xD8 || m === 0x01 || (m >= 0xD0 && m <= 0xD7) || m === 0xFF) { i += m === 0xFF ? 1 : 2; continue; }
        if (m === 0xE1 && u[i + 4] === 0x45 && u[i + 5] === 0x78 && u[i + 6] === 0x69 && u[i + 7] === 0x66) orient = _copyExifOrientation(u, i + 10);
        if (m >= 0xC0 && m <= 0xCF && m !== 0xC4 && m !== 0xC8 && m !== 0xCC) return { type: 'jpeg', w: be16(i + 7), h: be16(i + 5), orient };
        i += 2 + be16(i + 2);
      }
    }
  } catch (_) { /* unreadable: no size shown */ }
  return null;
}
/* EXIF orientation (tag 0x0112) from the TIFF block at t. 1 = upright,
   0 = could not tell (treated as "not upright": the careful path). */
function _copyExifOrientation(u, t) {
  try {
    const le = u[t] === 0x49;
    const r16 = i => le ? u[i] | (u[i + 1] << 8) : (u[i] << 8) | u[i + 1];
    const r32 = i => le ? (u[i] | (u[i + 1] << 8) | (u[i + 2] << 16)) + u[i + 3] * 16777216 : u[i] * 16777216 + ((u[i + 1] << 16) | (u[i + 2] << 8) | u[i + 3]);
    const ifd = t + r32(t + 4), n = r16(ifd);
    for (let k = 0; k < n && ifd + 2 + k * 12 + 10 < u.length; k++) {
      const e = ifd + 2 + k * 12;
      if (r16(e) === 0x0112) { const v = r16(e + 8); return v >= 1 && v <= 8 ? v : 0; }
    }
    return 1;
  } catch (_) { return 0; }
}
/* The picture at 128 px wide. Big upright JPEG / WebP photos are decoded
   small by the browser's ImageDecoder (a 48 MP photo: 234 → 45 ms, and
   ~1/64 of the memory — measured 2026-11-27); everything else, and small
   photos (what the thresholds were calibrated on), through
   createImageBitmap as before. A very large picture that can't be decoded
   small (a huge PNG) waits for the one "big" slot, so four of them never
   sit in memory at once. */
const COPY_FAST_PIXELS = 2e6, COPY_BIG_PIXELS = 24e6;
let _copyBigSlot = Promise.resolve();
async function _copyDecodeSmall(blob, info) {
  const px = info ? info.w * info.h : 0;
  if (typeof ImageDecoder === 'function' && info && (info.type === 'jpeg' || info.type === 'webp') && info.orient === 1 && px > COPY_FAST_PIXELS) {
    let dec = null, frame = null;
    try {
      dec = new ImageDecoder({ type: 'image/' + info.type, data: blob.stream(), desiredWidth: 128, desiredHeight: Math.max(1, Math.round(128 * info.h / info.w)) });
      frame = (await dec.decode()).image;
      return await createImageBitmap(frame, { resizeWidth: 128, resizeQuality: 'high' });
    } catch (_) { /* fall back below */ }
    finally { if (frame) frame.close(); if (dec) dec.close(); }
  }
  if (px > COPY_BIG_PIXELS) {
    const turn = _copyBigSlot;
    let done;
    _copyBigSlot = new Promise(r => { done = r; });
    await turn;
    try { return await createImageBitmap(blob, { resizeWidth: 128, resizeQuality: 'high' }); }
    finally { done(); }
  }
  return createImageBitmap(blob, { resizeWidth: 128, resizeQuality: 'high' });
}
/* How different two thumbnails are. O(256).
     mean, cell    grey difference as stored (out of 255), mean and largest
     meanN, cellN  the same after evening out exposure: b is fitted to a by
                   least squares (a ≈ α·b + β, α kept within 0.5–2), so a copy
                   re-exposed or auto-enhanced on the way still lines up,
                   while a scene where something moved still differs in a
                   few cells
     chroma        4×4 colour difference (Cb/Cr), brightness left out
     shape         how far the aspect ratios differ
     alpha, beta   the exposure fit, for the finer grid (_copyFine) */
function _copyDiff(a, b) {
  if (!a || !b) return null;
  let sum = 0, cell = 0, sa = 0, sb = 0, sbb = 0, sab = 0;
  for (let p = 0; p < 256; p++) {
    const x = a.g[p], y = b.g[p], d = Math.abs(x - y);
    sum += d; if (d > cell) cell = d;
    sa += x; sb += y; sbb += y * y; sab += x * y;
  }
  const n = 256, varB = sbb / n - (sb / n) ** 2;
  let alpha = varB > 1 ? (sab / n - (sa / n) * (sb / n)) / varB : 1;
  alpha = Math.max(0.5, Math.min(2, alpha));
  const beta = sa / n - alpha * (sb / n);
  let sumN = 0, cellN = 0;
  for (let p = 0; p < 256; p++) { const d = Math.abs(a.g[p] - (alpha * b.g[p] + beta)); sumN += d; if (d > cellN) cellN = d; }
  let chroma = 0;
  if (a.c && b.c) { for (let p = 0; p < 32; p++) chroma += Math.abs(a.c[p] - b.c[p]); chroma /= 32; }
  return { mean: sum / n, cell, meanN: sumN / n, cellN, chroma, shape: Math.abs(a.ar / b.ar - 1), alpha, beta };
}
/* The finer look (2026-12-04, Lai: "content that is obviously different is
   still identified as duplicates"). 16×16 grey averages away exactly what
   tells two flat pictures apart: two pages of a book under the same lamp
   (mean 2.97, largest cell 15 → "the same picture"), two night shots with
   the lights in other places (0.36 / 11 → "the same picture" even under
   Strict), two list screens with other rows (4.04 / 46 → a look-alike).
   On the 32×32 grid (from the same 128 px decode) it compares STRUCTURE:
     grad    Σ|∇a − ∇b| / Σ(|∇a| + |∇b| + 2) over every pair of neighbouring
             cells (∇ = the step to the right / below): 0 = the same edges in
             the same places, towards 1 = edges elsewhere. The + 2 per step
             keeps a plain picture's JPEG noise from counting as edges.
     cell    the largest single-cell difference (after the exposure fit, when
             one is given)
     detail  how much edge the plainer of the two has (mean |∇|): below
             COPY_FLAT the picture is nearly plain (a night sky, a white
             wall) and the limits tighten by COPY_FLAT_K.
   Measured (test:copies P17; synthetic pictures, real JPEG re-encoding):
   copies at another size / quality 0.00–0.12 (a text screenshot re-encoded
   small at quality 0.6 is the hardest, 0.12); different pages, screens and
   chats 0.18–0.80; night shots 0.22 with detail 0.6. O(F²) = O(1024). */
const COPY_FLAT = 2, COPY_FLAT_K = { grad: 2 / 3, fcell: 1 / 2 };
function _copyFine(a, b, alpha = 1, beta = 0) {
  if (!a || !b || !a.f || !b.f) return null;
  const F = COPY_FINE, A = a.f, B = b.f;
  let gd = 0, ga = 0, gb = 0, cell = 0;
  for (let p = 0; p < F * F; p++) {
    const d = Math.abs(A[p] - (alpha * B[p] + beta));
    if (d > cell) cell = d;
    if (p % F + 1 < F) { const da = A[p + 1] - A[p], db = (B[p + 1] - B[p]) * alpha; gd += Math.abs(da - db); ga += Math.abs(da); gb += Math.abs(db); }
    if (p + F < F * F) { const da = A[p + F] - A[p], db = (B[p + F] - B[p]) * alpha; gd += Math.abs(da - db); ga += Math.abs(da); gb += Math.abs(db); }
  }
  const n = 2 * F * (F - 1);
  return { grad: gd / (ga + gb + 2 * n), cell, detail: Math.min(ga, gb) / n };
}
/* → 'sure' | 'maybe' | null, under the reader's rule (Balanced: the rule
   calibrated on Lai's export, plus the colour guard and, since 2026-12-04,
   the finer grid: both must agree — more strictly for a nearly plain
   picture). A fingerprint without the finer grid never matches here (a
   cached one is recomputed, never trusted — 27-preview-cache.js). */
function _copyMatch(a, b, rule = COPY_RULES[copyRule().level]) {
  const d = _copyDiff(a, b);
  if (!d || d.shape > 0.03) return null;
  const f = _copyFine(a, b);
  if (!f) return null;
  const flat = f.detail < COPY_FLAT;
  const fineOk = (x, L) => !!x && x.grad < L.grad * (flat ? COPY_FLAT_K.grad : 1) && x.cell < L.fcell * (flat ? COPY_FLAT_K.fcell : 1);
  const S = rule.sure, M = rule.maybe;
  if (d.mean < S.mean && d.cell < S.cell && d.chroma < S.chroma && fineOk(f, S)) return 'sure';
  if (M && d.chroma < M.chroma && ((d.mean < M.mean && d.cell < M.cell && fineOk(f, M)) ||
    (d.meanN < M.mean && d.cellN < M.cell && fineOk(_copyFine(a, b, d.alpha, d.beta), M)))) return 'maybe';
  return null;
}
/* "How alike", for people: 100 % the same pixels at a glance, down by one
   point per third of a grey level (the exposure-evened difference when it
   is smaller). */
function _copyAlike(d) {
  if (!d) return 0;
  return Math.max(0, Math.min(100, Math.round(100 - Math.min(d.mean, d.meanN) * 100 / 32)));
}
/* The last search's numbers, for "Copy numbers for a report" (no picture,
   name or date in them). */
let _copyStats = null;

/* → [{ keep, copy, sure, same }] message indices, by copy in chat order, or
   null when another chat was opened meanwhile. `onProgress(done, of)`. */
async function findPhotoCopies(onProgress, opts = copyRule(), stop = null) {
  const msgs = state.messages, gen = state.loadGen;
  const rule = COPY_RULES[opts.level] || COPY_RULES.balanced;
  const winMs = (opts.win || COPY_WINDOW_S) * 1000, ahead = COPY_WINDOWS[opts.win] || COPY_LOOKAHEAD;
  const pairs = [];
  for (let i = 0; i < msgs.length; i++) {
    if (!_copyCandidate(msgs[i])) continue;
    const ti = _copyTime(msgs[i]);
    let seen = 0;
    for (let j = i + 1; j < msgs.length; j++) {
      const n = msgs[j];
      if (_copyTime(n) - ti > winMs) break;
      if (!_copyCandidate(n) || (opts.same && n.sender !== msgs[i].sender)) continue;
      if (++seen > ahead) break;
      pairs.push([i, j]);
    }
  }
  // Decode every picture that takes part, COPY_PARALLEL at a time, each
  // once (the thumbnails are cached for this chat). This is the slow part.
  const t0 = performance.now();
  const files = [...new Set(pairs.flat().map(i => msgs[i].attachment))];
  let next = 0, decoded = 0, last = performance.now();
  if (onProgress) onProgress(0, files.length);
  const worker = async () => {
    while (next < files.length && gen === state.loadGen && !(stop && stop())) {
      await _copyThumb(files[next++]);
      decoded++;
      if (onProgress && performance.now() - last > 150) { onProgress(decoded, files.length); last = performance.now(); }
    }
  };
  await Promise.all(Array.from({ length: COPY_PARALLEL }, worker));
  if (gen !== state.loadGen || (stop && stop())) return null;
  if (onProgress) onProgress(files.length, files.length);
  const stats = { pairs: pairs.length, files: files.length, ms: 0, rows: [], level: COPY_RULES[opts.level] ? opts.level : 'balanced', win: opts.win || COPY_WINDOW_S };
  // Every pair's verdict: 'same' (identical files), 'sure', 'maybe' or none.
  const link = new Map(), adj = new Map(), key = (i, j) => i < j ? i * 4294967296 + j : j * 4294967296 + i;
  const judge = async (i, j) => {
    const ti = await _copyThumb(msgs[i].attachment), tj = await _copyThumb(msgs[j].attachment);
    const match = _copyMatch(ti, tj, rule), d = _copyDiff(ti, tj);
    // Identical files are always copies, whatever the pictures say.
    const same = (!ti || !tj || ti.size === tj.size) && await _copyIdentical(msgs[i].attachment, msgs[j].attachment);
    const v = same ? { kind: 'same', alike: 100 } : match ? { kind: match, alike: _copyAlike(d) } : null;
    link.set(key(i, j), v);
    return { v, ti, tj, d, match: same ? 'same' : match };
  };
  for (const [i, j] of pairs) {
    if (gen !== state.loadGen || (stop && stop())) return null;
    const { v, ti, tj, d, match } = await judge(i, j);
    const f = _copyFine(ti, tj);
    stats.rows.push({ dt: Math.round((_copyTime(msgs[j]) - _copyTime(msgs[i])) / 1000), dm: j - i,
      sa: ti ? ti.size : 0, sb: tj ? tj.size : 0, d, f, match: match || 'no' });
    if (v) for (const [x, y] of [[i, j], [j, i]]) { if (!adj.has(x)) adj.set(x, []); adj.get(x).push(y); }
  }
  if (gen !== state.loadGen) return null;
  /* Groups are COMPLETE-LINK around the photo that stays (2026-12-04). The
     union–find before chained A~B, B~C into one group though A and C were
     different photos — and hid C as a copy of A. Now, within each connected
     set: the sharpest photo stays (the largest file, the earlier on a tie);
     only the photos that match IT directly are its copies (a pair outside
     the window or of another person never does); the others are split off
     and grouped again among themselves the same way. Each round removes at
     least the photo that stays, so a set of k photos costs O(k²) verdicts
     at worst — sets are a handful of photos; most are a pair. */
  const sizeOf = x => { const th = _copyThumbs.get(msgs[x].attachment.toLowerCase()); return th ? th.size : 0; };
  const verdict = async (a, b) => {
    const k = key(a, b);
    if (link.has(k)) return link.get(k);
    const [i, j] = a < b ? [a, b] : [b, a];
    if (_copyTime(msgs[j]) - _copyTime(msgs[i]) > winMs || (opts.same && msgs[i].sender !== msgs[j].sender)) { link.set(k, null); return null; }
    return (await judge(i, j)).v;
  };
  const components = list => {
    const inList = new Set(list), seen = new Set(), comps = [];
    for (const s of list) {
      if (seen.has(s)) continue;
      const comp = [], todo = [s];
      seen.add(s);
      while (todo.length) {
        const x = todo.pop();
        comp.push(x);
        for (const y of adj.get(x) || []) if (inList.has(y) && !seen.has(y) && link.get(key(x, y))) { seen.add(y); todo.push(y); }
      }
      if (comp.length > 1) comps.push(comp.sort((a, b) => a - b));
    }
    return comps;
  };
  const out = [], groupList = [];
  let todo = components([...adj.keys()].sort((a, b) => a - b));
  while (todo.length) {
    if (gen !== state.loadGen) return null;
    const members = todo.pop();
    let keep = members[0];
    for (const x of members) if (sizeOf(x) > sizeOf(keep)) keep = x;
    const inGroup = [keep], rest = [];
    let sure = true, same = true, alike = 100;
    for (const x of members) {
      if (x === keep) continue;
      const v = await verdict(keep, x);
      if (!v) { rest.push(x); continue; }
      inGroup.push(x);
      if (v.kind === 'maybe') sure = false;
      if (v.kind !== 'same') same = false;
      alike = Math.min(alike, v.alike);
    }
    if (rest.length > 1) todo.push(...components(rest));
    inGroup.sort((a, b) => a - b);
    for (const x of inGroup) if (x !== keep && _copyBare(msgs[x])) out.push({ keep, copy: x, sure, same });
    groupList.push({ members: inGroup, keep, kind: same ? 'same' : sure ? 'sure' : 'maybe', alike: same ? 100 : alike,
      dt: Math.round((_copyTime(msgs[inGroup[inGroup.length - 1]]) - _copyTime(msgs[inGroup[0]])) / 1000) });
  }
  stats.ms = Math.round(performance.now() - t0);
  _copyStats = { gen, ...stats };
  _copyGroups = groupList.sort((a, b) => a.members[0] - b.members[0]);
  _copyGroupsGen = gen;
  return out.sort((a, b) => a.copy - b.copy);
}
/* The last search's groups (the copies panel shows groups, not pairs):
   [{ members: [msg idx], keep, kind: 'same'|'sure'|'maybe', alike: %, dt: s }]. */
let _copyGroups = [], _copyGroupsGen = -1;
/* A thumbnail's facts for the panel: file size, real pixel size. */
function copyThumbFacts(name) {
  const th = _copyThumbs.get(String(name).toLowerCase());
  return th ? { size: th.size || 0, w: th.w || 0, h: th.h || 0 } : null;
}

/* ---- Hiding, and undoing exactly one hide (2026-12-04) ----
   Lai: "the undo is not obvious enough; click another button and it can no
   longer be undone; or one undo reverts everything". Before, a hide said
   "undo any time in My corrections" in a notice that went after 6 s or at
   the next click, and its Undo put back the whole corrections record as it
   was before — any change made since went with it; the auto-hide note's
   "Show them again" went the moment "See them" was pressed.
   Now every hide is an ACTION — the auto-hide, "Show each once", "Hide n
   selected", "Hide this copy" — remembered for this chat with what each of
   its photos was before. Its Undo puts back exactly those photos (only the
   ones this action is still the last to have hidden), nothing else. It is
   offered by a real, labelled button that stays until the next hide or until
   the reader says OK: in a note over the chat (#copy-undo-note) and at the
   top of the copies panel (#cp-undo); the panel's Hidden list keeps "Show
   again" per copy, My corrections "Show them all again". Undoing the last
   offers the one before. Still the reader's own correction: listed, in
   backups, the export untouched. Undo costs O(photos in the action). */
const COPY_ACTS_MAX = 20;
let _copyActs = [], _copyActsGen = -1, _copyActSeq = 0;
const _copyOwner = new Map();      // fp → id of the action that last hid it (this chat)
function _copyActsNow() {
  if (_copyActsGen !== state.loadGen) { _copyActs = []; _copyOwner.clear(); _copyActsGen = state.loadGen; }
  return _copyActs;
}
/* Hide [{ keep, copy, sure, same }] (keep < 0: chosen by hand, no photo
   named) as one action of `kind` ('auto' | 'hide' | 'one'). → the action, or
   null when nothing changed. */
async function _copyHideAction(list, kind) {
  if (!list.length) return null;
  const acts = _copyActsNow(), gen = state.loadGen;
  const act = { id: ++_copyActSeq, kind, n: 0, at: Date.now(), prev: new Map() };
  const changed = await changeCorrections(c => {
    for (const { keep, copy, sure, same } of list) {
      const fp = fpOf(copy);
      const r = c.msgs[fp];
      if (r && r.copy) continue;                    // hidden already: not this action's
      act.prev.set(fp, r ? { keep: r.keep, why: r.why } : null);
      const rec = r || (c.msgs[fp] = { at: Date.now(), snippet: _snippet(state.messages[copy]) });
      rec.copy = 'hidden'; rec.at = Date.now();
      // Remembered so the reader can see which photo stayed, and why.
      if (keep >= 0) rec.keep = fpOf(keep); else delete rec.keep;
      rec.why = kind === 'one' ? 'manual' : same ? 'same' : sure ? 'sure' : 'maybe';
    }
  }, null, null, true);
  if (!changed || gen !== state.loadGen) return null;
  act.n = act.prev.size;
  for (const fp of act.prev.keys()) _copyOwner.set(fp, act.id);
  acts.push(act);
  if (acts.length > COPY_ACTS_MAX) acts.shift();
  _copyUndoShow(act);
  return act;
}
/* Undo exactly one action: its photos go back to what they were, unless a
   later action (or "Show again") has changed them since. */
async function undoCopyAction(act) {
  const acts = _copyActsNow();
  const at = acts.indexOf(act);
  if (at < 0) return;
  acts.splice(at, 1);
  const mine = [...act.prev].filter(([fp]) => _copyOwner.get(fp) === act.id);
  let back = 0;
  await changeCorrections(c => {
    for (const [fp, was] of mine) {
      const r = c.msgs[fp];
      if (!r || r.copy !== 'hidden') continue;
      back++;
      delete r.copy; delete r.keep; delete r.why;
      if (was) { if (was.keep !== undefined) r.keep = was.keep; if (was.why !== undefined) r.why = was.why; }
      r.at = Date.now();
      _pruneMsgRecord(c, fp);
    }
  }, null, null, true);
  for (const [fp] of mine) _copyOwner.delete(fp);
  showCorrToast(back ? t(back === 1 ? 'copies.undoneOne' : 'copies.undone', { n: back.toLocaleString() }) : t('copies.undoNothing'));
  // The one before can be undone next (if it is still this chat's).
  _copyUndoShow(acts[acts.length - 1] || null);
  if ($('copies-modal').classList.contains('open')) _cpRender();
  if ($('corr-modal').classList.contains('open')) renderCorrModal();
}
/* The Undo, said where the reader is: a note over the chat, and the top of
   the copies panel. Both show the latest action; OK puts both away (the
   Hidden list and My corrections still show every copy again). */
function _copyUndoShow(act) {
  const old = document.getElementById('copy-undo-note');
  if (old) old.remove();
  if (typeof cpRenderUndo === 'function') cpRenderUndo();
  if (!act) return;
  const gen = state.loadGen;
  const note = _corrEl('div', 'media-note copy-note');
  note.id = 'copy-undo-note';
  note.setAttribute('role', 'status');
  const say = act.kind === 'auto' ? t(act.n === 1 ? 'copies.autoOne' : 'copies.auto', { n: act.n.toLocaleString() })
    : t(act.n === 1 ? 'copies.hidOne' : 'copies.hid', { n: act.n.toLocaleString() });
  note.appendChild(_corrEl('span', 'who-q', say));
  for (const b of _copyUndoButtons(act, gen, () => note.remove())) note.appendChild(b);
  floatNote(note);
}
/* "See them", "Undo — show these n again" (a real button, named for what it
   does) and OK. `gone` takes the note or bar away. */
function _copyUndoButtons(act, gen, gone, noSee) {
  const out = [];
  const btn = (text, run, cls) => {
    const b = _corrEl('button', 'pm-btn' + (cls ? ' ' + cls : ''), text);
    b.type = 'button';
    b.addEventListener('click', () => { if (state.loadGen === gen) run(); });
    out.push(b);
    return b;
  };
  // Looking does not take the Undo away.
  if (!noSee) btn(t('copies.seeThem'), openHiddenCopies);
  const u = btn(t(act.n === 1 ? 'copies.undoOne' : 'copies.undoN', { n: act.n.toLocaleString() }), () => undoCopyAction(act), 'primary copy-undo-btn');
  u.setAttribute('aria-label', t(act.n === 1 ? 'copies.undoOneLabel' : 'copies.undoNLabel', { n: act.n.toLocaleString() }));
  btn(t('copies.autoOk'), () => { gone(); _copyActsNow().length = 0; _copyUndoShow(null); });
  return out;
}
function hidePhotoCopies(list) {
  return _copyHideAction(list, 'hide');
}
function setCopyHidden(idx, hide) {
  if (hide) return _copyHideAction([{ keep: -1, copy: idx, sure: false, same: false }], 'one');
  const fp = fpOf(idx);
  return changeCorrections(c => {
    const r = c.msgs[fp] || (c.msgs[fp] = { at: Date.now(), snippet: _snippet(state.messages[idx]) });
    delete r.copy; delete r.keep; delete r.why;
    r.at = Date.now();
    _pruneMsgRecord(c, fp);
  });
}
/* The hidden copies: the copies panel, on its Hidden list (35). */
function openHiddenCopies() { openCopiesPanel('hidden'); }
function hiddenCopyCount() {
  let n = 0;
  for (const m of state.messages) if (m.hiddenCopy) n++;
  return n;
}

/* Once per chat, after it is on screen: look in the background, then ask. */
let _copyFound = null, _copyFoundGen = -1;   // last finding: [{keep, copy, sure}], and for which chat
let _copyScanGen = -1;                       // a scan is running (or ran) for this chat
let _copyProgress = null;                    // { gen, pct } while the background search runs
async function scanPhotoCopiesOnce() {
  const meta = state.chatMeta, gen = state.loadGen;
  if (!meta || meta.copyScan || _copyScanGen === gen || !state.messages.some(_copyCandidate)) return;
  _copyScanGen = gen;
  const list = await findPhotoCopies((d, n) => _copyShowProgress(gen, Math.round(100 * d / Math.max(1, n))));
  _copyShowProgress(gen, null);
  if (!list || gen !== state.loadGen || state.chatMeta !== meta) return;
  _copyFound = list; _copyFoundGen = gen;
  meta.copyScan = { at: Date.now(), n: list.length };
  // Add only our mark to what is stored NOW, in one transaction: the scan
  // can take a while, and writing back any earlier read would undo what was
  // saved meanwhile (a backup import, a new name or photo).
  await dbUpdate(meta.chatId, stored => { stored.copyScan = meta.copyScan; });   // false: asked again next time
  if (!list.length) return;
  // (2026-11-29, Lai: "hundreds of copies — must people tick them one by
  // one? When they are this alike it is the export's doing: remove them
  // safely.") The same file, or the same picture at the "sure" level (sent
  // by the same person seconds apart), is hidden at once; only look-alikes
  // are asked about. Still a correction — listed, undoable, the export
  // untouched — and said plainly in a note that stays until it is read.
  const sure = settings.autoHideCopies !== false ? list.filter(p => p.sure) : [];
  const rest = list.filter(p => !sure.includes(p));
  if (sure.length) await autoHidePhotoCopies(sure, gen);
  if (rest.length && gen === state.loadGen) showCopyNote(rest);
}
/* Hide the sure copies and say so: how many, See them, Undo, OK — one
   action, its note staying until it is answered. */
async function autoHidePhotoCopies(list, gen) {
  if (gen !== state.loadGen) return;
  await _copyHideAction(list, 'auto');
}
/* While the background search runs, a quiet line says so (it floats, so the
   chat doesn't move) — and Memories → Collections shows the same. */
function _copyShowProgress(gen, pct) {
  _copyProgress = pct === null || gen !== state.loadGen ? null : { gen, pct };
  let el = document.getElementById('copy-progress');
  if (!_copyProgress) { if (el) el.remove(); }
  else {
    if (!el) {
      el = _corrEl('div', 'copy-progress');
      el.id = 'copy-progress';
      el.setAttribute('role', 'status');
      mainStage.appendChild(el);
    }
    el.textContent = t('copies.scanning', { pct });
  }
  const col = document.getElementById('mem-copy-status');
  if (col && _copyProgress) col.textContent = t('copies.scanning', { pct });
}
/* A note floating over the bottom of the chat — it takes no room, so the
   messages being read don't move when it appears, however late the scan
   finishes. It lives in #main-stage, which a new chat clears. */
function showCopyNote(list) {
  const old = document.getElementById('copy-note');
  if (old) old.remove();
  if (!list.length) return;
  const sure = list.filter(p => p.sure);
  const gen = state.loadGen;
  const note = _corrEl('div', 'media-note copy-note');
  note.id = 'copy-note';
  note.setAttribute('role', 'group');
  note.setAttribute('aria-label', t('copies.section'));
  const n = sure.length || list.length;
  const key = sure.length ? (n === 1 ? 'copies.foundOne' : 'copies.found') : (n === 1 ? 'copies.maybeOne' : 'copies.maybe');
  // Both numbers, said plainly: what "Show each once" will hide, and what
  // only looks alike (left for the reader to check).
  const alike = sure.length ? list.length - sure.length : 0;
  note.appendChild(_corrEl('span', 'who-q', t(key, { n: n.toLocaleString() }) + (alike ? ' ' + t('copies.plusAlike', { m: alike.toLocaleString() }) : '')));
  const btn = (k, run) => {
    const b = _corrEl('button', 'pm-btn', t(k));
    b.type = 'button';
    b.addEventListener('click', () => { note.remove(); if (state.loadGen === gen) run(); });
    note.appendChild(b);
  };
  if (sure.length) btn('copies.showOnce', () => hidePhotoCopies(sure));
  btn('copies.review', () => openCopiesPanel('all'));
  btn('copies.notNow', () => {});
  floatNote(note);
}

/* Notes that float over the bottom of the chat ("photos sent twice", "a
   newer export of …") go into one stack, one above the other — two of them
   at once used to lie exactly on top of each other (2026-11-29 scan). The
   chat gets that much room at its bottom while they show, so the last
   message can still be scrolled out from under them (padding at the bottom:
   nothing being read moves). */
function floatNote(note) {
  let host = document.getElementById('float-notes');
  if (!host || host.parentNode !== mainStage) {
    host = document.createElement('div');
    host.id = 'float-notes';
    mainStage.appendChild(host);
    if (window.ResizeObserver) {
      let _fnRaf = 0;
      new ResizeObserver(() => {
        if (_fnRaf) return;
        _fnRaf = requestAnimationFrame(() => {
          _fnRaf = 0;
          const ca = state.chatArea, h = host.isConnected && host.childElementCount ? host.offsetHeight : 0;
          // At the very bottom the newest message stays in sight, above the notes.
          const atEnd = ca && state.renderEndIdx >= state.messages.length && ca.scrollTop + ca.clientHeight >= ca.scrollHeight - 2;
          if (ca) ca.style.paddingBottom = h ? (h + 28) + 'px' : '';
          if (atEnd) ca.scrollTop = ca.scrollHeight;
          // "Back to …", "Undo" and ↓ stack above the notes (33-river-day.js).
          document.documentElement.style.setProperty('--float-h', h ? (h + 8) + 'px' : '0px');
        });
      }).observe(host);
    }
  }
  host.appendChild(note);
}

/* A pair's two pictures, loaded only when they scroll into view and never
   kept: the blob URL is let go once the picture is on screen. */
let _copyPairObserver = null;
function _copyPairImg(name) {
  const img = _corrEl('img', 'copy-thumb');
  img.alt = '';
  img.dataset.copyName = name;
  if (!_copyPairObserver) {
    _copyPairObserver = new IntersectionObserver(entries => {
      for (const e of entries) {
        if (!e.isIntersecting) continue;
        const el = e.target;
        _copyPairObserver.unobserve(el);
        const gen = state.loadGen;
        getMediaBlob(el.dataset.copyName, { keep: false }).then(b => {
          if (!b || gen !== state.loadGen || !el.isConnected) return;
          const u = URL.createObjectURL(b);
          el.addEventListener('load', () => URL.revokeObjectURL(u), { once: true });
          el.addEventListener('error', () => URL.revokeObjectURL(u), { once: true });
          el.src = u;
        });
      }
    }, { rootMargin: '200px' });
  }
  _copyPairObserver.observe(img);
  return img;
}

/* The "Photos the export contains twice" section of My corrections: what is
   hidden (undo all), and — after a search — every pair found, side by side,
   each with a tick (sure pairs ticked, look-alikes not), to hide only the
   ones that really are the same photo. */
function renderCopiesSection(inner) {
  const sec = _corrEl('div', 'corr-sec');
  sec.id = 'corr-copies';
  sec.appendChild(_corrEl('h4', null, t('copies.section')));
  sec.appendChild(_corrEl('div', 'corr-hint', t('copies.hint')));
  const hidden = hiddenCopyCount();
  const row = _corrEl('div', 'corr-row');
  if (hidden) {
    row.appendChild(_corrEl('span', null, t(hidden === 1 ? 'copies.hiddenNOne' : 'copies.hiddenN', { n: hidden.toLocaleString() })));
    const all = _corrEl('button', 'pm-btn', t('copies.showAll'));
    all.type = 'button';
    all.addEventListener('click', () => changeCorrections(c => {
      for (const [fp, r] of Object.entries(c.msgs)) if (r.copy) { delete r.copy; delete r.keep; delete r.why; _pruneMsgRecord(c, fp); }
    }).then(() => { _copyActsNow().length = 0; _copyUndoShow(null); renderCorrModal(); }));   // nothing hidden is left to undo
    row.appendChild(all);
  }
  // Looking, choosing and comparing happen in the copies panel (35).
  const open = _corrEl('button', 'pm-btn', t('cp.open'));
  open.type = 'button';
  open.addEventListener('click', () => openCopiesPanel('all'));
  row.appendChild(open);
  if (_copyStats && _copyStats.gen === state.loadGen) {
    const rep = _corrEl('button', 'pm-btn', t('copies.report'));
    rep.type = 'button';
    rep.addEventListener('click', async () => showCorrToast(t(await copyToClipboard(copyReport()) ? 'copies.reportCopied' : 'corr.copyFailed')));
    row.appendChild(rep);
  }
  sec.appendChild(row);
  if (hidden) sec.appendChild(renderHiddenCopies());
  inner.appendChild(sec);
}

/* Every hidden copy, beside the photo that stayed: when, why it was taken
   for a copy, and "Show again" for that one. Rows are built 30 at a time
   and pictures load only when they scroll into view. O(N) to list + O(rows). */
let _copyHiddenShown = 30;
const COPY_WHY = { same: 'copies.why.same', sure: 'copies.why.sure', maybe: 'copies.why.maybe', manual: 'copies.why.manual' };
function renderHiddenCopies(opts = {}) {
  const box = _corrEl('div', 'copy-hidden');
  if (!opts.noId) box.id = 'corr-copies-hidden';
  const after = opts.after || renderCorrModal;
  box.appendChild(_corrEl('div', 'corr-hint', t('copies.hiddenListHint')));
  const c = corrStore(false), msgs = state.messages;
  const idx = [];
  for (let i = 0; i < msgs.length; i++) if (msgs[i].hiddenCopy) idx.push(i);
  let byFp = null;
  const keptOf = i => {
    const r = c && c.msgs[fpOf(i)];
    if (r && r.keep) {
      if (!byFp) { byFp = new Map(); for (let k = 0; k < msgs.length; k++) { const f = fpOf(k); if (!byFp.has(f)) byFp.set(f, k); } }
      if (byFp.has(r.keep)) return byFp.get(r.keep);
    }
    // Older records don't name it: the nearest shown photo from the same person.
    for (let d = 1; d <= COPY_LOOKAHEAD; d++) for (const k of [i - d, i + d]) {
      const m = msgs[k];
      if (m && !m.hiddenCopy && isCopyablePhoto(m) && m.sender === msgs[i].sender) return k;
    }
    return -1;
  };
  const list = _corrEl('div', 'copy-pairs');
  for (const i of idx.slice(0, _copyHiddenShown)) {
    const r = c && c.msgs[fpOf(i)];
    const why = r && r.why ? r.why : 'manual';
    const k = keptOf(i);
    const item = _corrEl('div', 'copy-pair copy-pair-hidden');
    item.appendChild(k >= 0 ? _copyPairImg(msgs[k].attachment) : _corrEl('span', 'copy-thumb copy-thumb-none'));
    const gone = _copyPairImg(msgs[i].attachment);
    gone.classList.add('copy-thumb-hidden');
    item.appendChild(gone);
    item.appendChild(_corrEl('span', 'corr-hint', `${formatDate(msgs[i].date)} ${formatTime(msgs[i].time)} · ${t(COPY_WHY[why] || COPY_WHY.manual)}`));
    const back = _corrEl('button', 'pm-btn', t('copies.showAgain'));
    back.type = 'button';
    back.setAttribute('aria-label', t('copies.showAgainLabel', { date: formatDate(msgs[i].date), time: formatTime(msgs[i].time) }));
    back.addEventListener('click', () => setCopyHidden(i, false).then(after));
    item.appendChild(back);
    list.appendChild(item);
  }
  box.appendChild(list);
  if (idx.length > _copyHiddenShown) {
    const more = _corrEl('button', 'pm-btn', t('copies.showMore', { n: Math.min(30, idx.length - _copyHiddenShown).toLocaleString() }));
    more.type = 'button';
    more.addEventListener('click', () => { _copyHiddenShown += 30; after(); });
    box.appendChild(more);
  }
  return box;
}

/* Memories → Collections → Photos says the same, where the doubles show:
   still looking (live %), found and not yet answered, or hidden — each with
   its action. */
function copyCollectionsLine() {
  if (_copyProgress && _copyProgress.gen === state.loadGen)
    return `<div class="mem-copies" id="mem-copy-status" role="status">${_ME(t('copies.scanning', { pct: _copyProgress.pct }))}</div>`;
  const open = (_copyFoundGen === state.loadGen && _copyFound ? _copyFound : []).filter(p => state.messages[p.copy] && !state.messages[p.copy].hiddenCopy);
  const sure = open.filter(p => p.sure).length, hidden = hiddenCopyCount();
  let h = '';
  if (open.length) {
    h += `<span>${_ME(t('copies.colFound', { n: open.length.toLocaleString() }))}</span>`;
    if (sure) h += `<button type="button" class="mem-link" data-mem-copies="once">${_ME(t('copies.showOnce'))}</button>`;
    h += `<button type="button" class="mem-link" data-mem-copies="check">${_ME(t('copies.review'))}</button>`;
  }
  if (hidden) h += `<span>${_ME(t(hidden === 1 ? 'copies.hiddenNOne' : 'copies.hiddenN', { n: hidden.toLocaleString() }))}</span>` +
    `<button type="button" class="mem-link" data-mem-copies="see">${_ME(t('copies.seeThem'))}</button>`;
  return h ? `<div class="mem-copies" id="mem-copy-status">${h}</div>` : '';
}
function copyCollectionsAction(what) {
  if (what === 'once') {
    const sure = (_copyFoundGen === state.loadGen && _copyFound ? _copyFound : []).filter(p => p.sure && state.messages[p.copy] && !state.messages[p.copy].hiddenCopy);
    hidePhotoCopies(sure).then(() => { if ($('analytics').classList.contains('open')) refreshAnalyticsBody(); });
  } else openCopiesPanel(what === 'see' ? 'hidden' : 'all');
}

/* Numbers only, to calibrate the rule on real exports without sharing them:
   per compared pair the seconds and messages apart, both file sizes, the
   shape difference, the picture differences (16×16, colour, and the finer
   32×32 grid's edges), and the verdict. No picture, file name, person or
   date. The rule line is the rule the search ran under (it said Balanced's
   numbers whatever the level until 2026-12-04). */
function copyReport() {
  const s = _copyStats;
  const meta = state.chatMeta || {};
  const lim = L => L ? `mean<${L.mean} & cell<${L.cell} & colour<${L.chroma} & edges<${L.grad} & fine cell<${L.fcell}` : 'none';
  const head = [`photo copies · ${s.pairs} pairs compared · ${s.files} pictures · ${s.ms} ms · ${COPY_PARALLEL} at a time`,
    `rule: ${s.level} · within ${s.win} s · sure ${lim(COPY_RULES[s.level].sure)}; maybe ${lim(COPY_RULES[s.level].maybe)}; shape ≤ 3 %; plain pictures (edges < ${COPY_FLAT}) stricter`,
    `hidden now: ${hiddenCopyCount()} · asked before: ${meta.copyScan ? 'yes' : 'no'}`, ''];
  const kb = n => Math.round(n / 1024);
  const rows = s.rows.slice(0, 5000).map(r => r.d
    ? `${r.dt}s ${r.dm}msg ${kb(r.sa)}/${kb(r.sb)}KB shape ${(r.d.shape * 100).toFixed(1)}% mean ${r.d.mean.toFixed(1)} cell ${r.d.cell} colour ${r.d.chroma.toFixed(1)}` +
      (r.f ? ` edges ${r.f.grad.toFixed(3)} fine cell ${r.f.cell} detail ${r.f.detail.toFixed(1)}` : '') + ` → ${r.match}`
    : `${r.dt}s ${r.dm}msg (a picture could not be read) → ${r.match}`);
  return head.concat(rows).join('\n');
}
