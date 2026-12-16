/* ---------- ZIP (built in — no library, no network) ----------
   Replaces the old CDN library (L-04). Reading:
     1. EOCD: read only the last ≤ 65,557 bytes and scan backwards for the
        end-of-central-directory record (ZIP64: follow its locator).
     2. Central directory: one slice, parsed into entries — name, method,
        sizes, CRC, local-header offset (ZIP64 extra field 0x0001 when a
        32-bit field is saturated).
     3. Nothing is decompressed at load. An entry is materialised the first
        time something shows it: STORE → Blob.slice (no copy), DEFLATE →
        DecompressionStream('deflate-raw'). The result is cached on the entry.
   Cost: load is O(entries + chat text) instead of O(total uncompressed
   bytes); memory at load is the directory + chat text instead of every
   photo and video in RAM. Each media item costs O(its size) once.
   Names: bit 11 → UTF-8; else Info-ZIP Unicode-path extra (0x7075); else
   strict UTF-8 (macOS Archive Utility omits the flag); else CP437. */
const zipStats = { archives: 0, entries: 0, extracted: 0, peeked: 0 };

class ZipError extends Error {
  constructor(code, detail) { super(detail ? `${code}: ${detail}` : code); this.code = code; }
}

const _CP437_HIGH = 'ÇüéâäàåçêëèïîìÄÅÉæÆôöòûùÿÖÜ¢£¥₧ƒáíóúñÑªº¿⌐¬½¼¡«»░▒▓│┤╡╢╖╕╣║╗╝╜╛┐└┴┬├─┼╞╟╚╔╩╦╠═╬╧╨╤╥╙╘╒╓╫╪┘┌█▄▌▐▀αßΓπΣσµτΦΘΩδ∞φε∩≡±≥≤⌠⌡÷≈°∙·√ⁿ²■ ';
const _utf8Strict = new TextDecoder('utf-8', { fatal: true });
const _utf8 = new TextDecoder('utf-8');

function _decodeZipName(bytes, utf8Flag, unicodePath) {
  if (utf8Flag) return _utf8.decode(bytes);
  if (unicodePath) return unicodePath;
  let ascii = true;
  for (let i = 0; i < bytes.length; i++) if (bytes[i] > 0x7F) { ascii = false; break; }
  if (ascii) return String.fromCharCode.apply(null, bytes);
  try { return _utf8Strict.decode(bytes); } catch (_) { /* not UTF-8 → CP437 */ }
  let s = '';
  for (let i = 0; i < bytes.length; i++) s += bytes[i] < 0x80 ? String.fromCharCode(bytes[i]) : _CP437_HIGH[bytes[i] - 0x80];
  return s;
}

function _u64(dv, off) {
  const v = dv.getBigUint64(off, true);
  if (v > BigInt(Number.MAX_SAFE_INTEGER)) throw new ZipError('corrupt', 'size beyond 2^53');
  return Number(v);
}

/* Parse the central directory of `blob` (a File or Blob). Returns entries
   [{ name, method, flags, crc, csize, usize, offset, zip }] (directories
   omitted). O(entries). Throws ZipError('notZip' | 'corrupt'). */
async function readZipDirectory(blob) {
  const size = blob.size;
  if (size < 22) throw new ZipError('notZip');
  const tailLen = Math.min(size, 22 + 0xFFFF);
  const tailStart = size - tailLen;
  const tail = new DataView(await blob.slice(tailStart).arrayBuffer());
  let eocd = -1;
  for (let p = tailLen - 22; p >= 0; p--) {
    if (tail.getUint32(p, true) === 0x06054b50) { eocd = p; break; }
  }
  if (eocd < 0) throw new ZipError('notZip');
  let count = tail.getUint16(eocd + 10, true);
  let cdSize = tail.getUint32(eocd + 12, true);
  let cdOffset = tail.getUint32(eocd + 16, true);
  const eocdAbs = tailStart + eocd;
  // Where the central directory must end: right before the classic EOCD,
  // or before the ZIP64 end record when there is one.
  let cdEnd = eocdAbs;
  // ZIP64 locator sits immediately before the classic EOCD.
  if (eocd >= 20 && tail.getUint32(eocd - 20, true) === 0x07064b50) {
    const readRec = async at => {
      if (at < 0 || at + 56 > size) return null;
      const r = new DataView(await blob.slice(at, at + 56).arrayBuffer());
      return r.getUint32(0, true) === 0x06064b50 ? r : null;
    };
    let recAt = _u64(tail, eocd - 20 + 8);
    let r = await readRec(recAt);
    if (!r) { recAt = eocdAbs - 20 - 56; r = await readRec(recAt); }   // prepended data, fixed-size record
    if (!r) throw new ZipError('corrupt', 'ZIP64 end record');
    count = _u64(r, 32); cdSize = _u64(r, 40); cdOffset = _u64(r, 48);
    cdEnd = recAt;
  }
  // Data prepended to the archive (self-extractors) shifts every offset.
  const shift = (cdOffset + cdSize <= cdEnd) ? cdEnd - (cdOffset + cdSize) : 0;
  const cdStart = cdOffset + shift;
  if (cdStart < 0 || cdStart + cdSize > size) throw new ZipError('corrupt', 'central directory out of range');
  const cd = new DataView(await blob.slice(cdStart, cdStart + cdSize).arrayBuffer());
  const bytes = new Uint8Array(cd.buffer);
  const entries = [];
  let p = 0;
  while (p + 46 <= cd.byteLength && cd.getUint32(p, true) === 0x02014b50) {
    const flags = cd.getUint16(p + 8, true);
    const method = cd.getUint16(p + 10, true);
    const crc = cd.getUint32(p + 16, true);
    let csize = cd.getUint32(p + 20, true);
    let usize = cd.getUint32(p + 24, true);
    const nlen = cd.getUint16(p + 28, true), xlen = cd.getUint16(p + 30, true), clen = cd.getUint16(p + 32, true);
    let offset = cd.getUint32(p + 42, true);
    const nameBytes = bytes.subarray(p + 46, p + 46 + nlen);
    let unicodePath = null;
    for (let x = p + 46 + nlen, xEnd = x + xlen; x + 4 <= xEnd;) {
      const id = cd.getUint16(x, true), len = cd.getUint16(x + 2, true);
      let q = x + 4;
      if (id === 0x0001) {
        if (usize === 0xFFFFFFFF) { usize = _u64(cd, q); q += 8; }
        if (csize === 0xFFFFFFFF) { csize = _u64(cd, q); q += 8; }
        if (offset === 0xFFFFFFFF) { offset = _u64(cd, q); q += 8; }
      } else if (id === 0x7075 && len > 5) {
        unicodePath = _utf8.decode(bytes.subarray(x + 9, x + 4 + len));
      }
      x += 4 + len;
    }
    const name = _decodeZipName(nameBytes, (flags & 0x0800) !== 0, unicodePath);
    if (!name.endsWith('/')) entries.push({ name, method, flags, crc, csize, usize, offset: offset + shift, zip: blob });
    p += 46 + nlen + xlen + clen;
  }
  if (entries.length === 0 && count > 0) throw new ZipError('corrupt', 'empty central directory');
  zipStats.archives++;
  zipStats.entries += entries.length;
  return entries;
}

function deflateRawSupported() {
  try { new DecompressionStream('deflate-raw'); return true; } catch (_) { return false; }
}

/* Materialise one entry as a Blob (typed by file extension). Cached, and
   concurrent callers share one in-flight read. O(entry size), once.
   `keep: false` (a background look, e.g. comparing photos): read it without
   caching it on the entry, so it is freed as soon as the caller is done. */
function zipEntryBlob(e, { keep = true } = {}) {
  if (e._blob) return Promise.resolve(e._blob);
  if (e._pending) return e._pending;
  if (!keep) { zipStats.peeked++; return _zipInflate(e); }
  e._pending = (async () => {
    e._blob = await _zipInflate(e);   // wraps, no copy
    zipStats.extracted++;
    return e._blob;
  })();
  e._pending.then(() => { e._pending = null; }, () => { e._pending = null; });
  return e._pending;
}
/* A zip bomb: an entry that would unpack to over 1,000 times its stored size
   (no export does — a chat's text packs about 5 : 1, photos and videos 1 : 1),
   or to more than its own header says. The first is refused before anything is
   unpacked, the second as soon as it passes its size: a 1 MB file that unpacks
   to 1 GB ran the tab out of memory (test:fuzz zip:bomb-*). O(1) + O(bytes). */
const ZIP_BOMB_RATIO = 1000, ZIP_BOMB_MIN = 16 * 1048576;
async function _zipInflate(e) {
  if (e.flags & 0x0001) throw new ZipError('unsupported', 'encrypted');
  if (e.method !== 0 && e.method !== 8) throw new ZipError('unsupported', 'method ' + e.method);
  const h = new DataView(await e.zip.slice(e.offset, e.offset + 30).arrayBuffer());
  if (h.byteLength < 30 || h.getUint32(0, true) !== 0x04034b50) throw new ZipError('corrupt', 'local header');
  const start = e.offset + 30 + h.getUint16(26, true) + h.getUint16(28, true);
  const raw = e.zip.slice(start, start + e.csize);
  let data = raw;
  if (e.method === 8) {
    if (!deflateRawSupported()) throw new ZipError('noInflate');
    if (e.usize > ZIP_BOMB_MIN && e.usize > ZIP_BOMB_RATIO * Math.max(1, e.csize)) throw new ZipError('bomb', e.name);
    let seen = 0, over = false;
    const cap = new TransformStream({
      transform(chunk, ctl) {
        seen += chunk.byteLength;
        if (seen > e.usize) { over = true; ctl.error(new Error('longer than its header says')); return; }
        ctl.enqueue(chunk);
      },
    });
    try {
      data = await new Response(raw.stream().pipeThrough(new DecompressionStream('deflate-raw')).pipeThrough(cap)).blob();
    } catch (err) {
      // Damaged deflate data reached the reader as "Failed to fetch" (English, any language).
      throw new ZipError(over ? 'bomb' : 'corrupt', e.name + ': ' + (err && err.message));
    }
  }
  const base = e.name.split('/').pop();
  return new Blob([data], { type: _mimeForFilename(base) });
}

/* CRC-32 (IEEE), table-driven: O(bytes). Used to verify the chat text read
   from a zip and to write the gallery's STORE zips. */
const _CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; }
  return t;
})();
function crc32Update(crc, bytes) {
  let c = crc ^ 0xFFFFFFFF;
  for (let i = 0; i < bytes.length; i++) c = _CRC_TABLE[(c ^ bytes[i]) & 0xFF] ^ (c >>> 8);
  return (c ^ 0xFFFFFFFF) >>> 0;
}
async function crc32OfBlob(blob) {
  let crc = 0;
  const reader = blob.stream().getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    crc = crc32Update(crc, value);
  }
  return crc;
}

/* Write a STORE zip from [{ name, blob }] → Blob. Media is already
   compressed, so STORE costs no CPU beyond the CRC and gives up ~0 % size.
   File bytes are never copied: the output Blob references the inputs.
   ZIP64 records are added only when a size, offset or count needs them.
   O(total bytes) for the CRCs; onProgress(done, total) after each file. */
async function buildStoreZip(files, onProgress) {
  const enc = new TextEncoder();
  const parts = [], central = [];
  let offset = 0;
  const now = new Date();
  const dosTime = (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1);
  const dosDate = ((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate();
  const MAX32 = 0xFFFFFFFF;   // "see ZIP64 extra" sentinel
  const LIMIT = MAX32;        // values >= LIMIT go into ZIP64 fields
  for (let i = 0; i < files.length; i++) {
    const { name, blob } = files[i];
    const nameBytes = enc.encode(name);
    const crc = await crc32OfBlob(blob);
    const size = blob.size;
    const big = size >= LIMIT;
    const local = new DataView(new ArrayBuffer(30 + nameBytes.length + (big ? 20 : 0)));
    local.setUint32(0, 0x04034b50, true); local.setUint16(4, big ? 45 : 20, true);
    local.setUint16(6, 0x0800, true); local.setUint16(8, 0, true);
    local.setUint16(10, dosTime, true); local.setUint16(12, dosDate, true);
    local.setUint32(14, crc, true);
    local.setUint32(18, big ? MAX32 : size, true); local.setUint32(22, big ? MAX32 : size, true);
    local.setUint16(26, nameBytes.length, true); local.setUint16(28, big ? 20 : 0, true);
    new Uint8Array(local.buffer, 30).set(nameBytes);
    if (big) {
      const x = 30 + nameBytes.length;
      local.setUint16(x, 0x0001, true); local.setUint16(x + 2, 16, true);
      local.setBigUint64(x + 4, BigInt(size), true); local.setBigUint64(x + 12, BigInt(size), true);
    }
    // Central record: ZIP64 extra carries whichever fields don't fit.
    const z64 = [];
    if (big) z64.push(size, size);
    if (offset >= LIMIT) z64.push(offset);
    const c = new DataView(new ArrayBuffer(46 + nameBytes.length + (z64.length ? 4 + 8 * z64.length : 0)));
    c.setUint32(0, 0x02014b50, true); c.setUint16(4, 0x031E, true); c.setUint16(6, z64.length ? 45 : 20, true);
    c.setUint16(8, 0x0800, true); c.setUint16(10, 0, true);
    c.setUint16(12, dosTime, true); c.setUint16(14, dosDate, true);
    c.setUint32(16, crc, true);
    c.setUint32(20, big ? MAX32 : size, true); c.setUint32(24, big ? MAX32 : size, true);
    c.setUint16(28, nameBytes.length, true); c.setUint16(30, z64.length ? 4 + 8 * z64.length : 0, true);
    c.setUint32(38, 0o100644 << 16, true);
    c.setUint32(42, offset >= LIMIT ? MAX32 : offset, true);
    new Uint8Array(c.buffer, 46).set(nameBytes);
    if (z64.length) {
      let x = 46 + nameBytes.length;
      c.setUint16(x, 0x0001, true); c.setUint16(x + 2, 8 * z64.length, true); x += 4;
      for (const v of z64) { c.setBigUint64(x, BigInt(v), true); x += 8; }
    }
    parts.push(local.buffer, blob);
    central.push(c.buffer);
    offset += local.byteLength + size;
    if (onProgress) onProgress(i + 1, files.length);
  }
  const cdSize = central.reduce((n, b) => n + b.byteLength, 0);
  const needs64 = files.length >= 0xFFFF || offset >= LIMIT || cdSize >= LIMIT;
  const tail = [];
  if (needs64) {
    const r = new DataView(new ArrayBuffer(56 + 20));
    r.setUint32(0, 0x06064b50, true); r.setBigUint64(4, 44n, true);
    r.setUint16(12, 45, true); r.setUint16(14, 45, true);
    r.setBigUint64(24, BigInt(files.length), true); r.setBigUint64(32, BigInt(files.length), true);
    r.setBigUint64(40, BigInt(cdSize), true); r.setBigUint64(48, BigInt(offset), true);
    r.setUint32(56, 0x07064b50, true); r.setBigUint64(64, BigInt(offset + cdSize), true); r.setUint32(72, 1, true);
    tail.push(r.buffer);
  }
  const e = new DataView(new ArrayBuffer(22));
  e.setUint32(0, 0x06054b50, true);
  e.setUint16(8, needs64 ? 0xFFFF : files.length, true); e.setUint16(10, needs64 ? 0xFFFF : files.length, true);
  e.setUint32(12, needs64 ? MAX32 : cdSize, true); e.setUint32(16, needs64 ? MAX32 : offset, true);
  tail.push(e.buffer);
  return new Blob([...parts, ...central, ...tail], { type: 'application/zip' });
}

