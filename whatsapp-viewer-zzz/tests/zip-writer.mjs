/* ============================================================
   Minimal ZIP writer for test fixtures (node:zlib only).

   Deliberately independent of the viewer's own ZIP code so the
   two can't share a bug. Writes exactly the structures real
   exporters produce, plus the awkward ones on purpose:

     method      'deflate' (default) | 'store' | number (raw method id,
                 e.g. 99 to simulate an unsupported/encrypted entry)
     utf8Flag    set general-purpose bit 11 (default: true when the
                 name is non-ASCII) — false mimics macOS Archive Utility
     nameBytes   raw name bytes (e.g. CP437) instead of UTF-8
     descriptor  bit 3 + trailing data descriptor (streamed writers)
     zip64       (archive option) force ZIP64 extra fields and the
                 ZIP64 end records even for tiny files, so the reader's
                 ZIP64 path is exercised without a 4 GiB fixture

   Usage:
     import { writeZip, zipDir } from './zip-writer.mjs';
     const buf = writeZip([{ name: '_chat.txt', data }], { zip64: true });
   ============================================================ */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const crc32 = typeof zlib.crc32 === 'function' ? (b) => zlib.crc32(b) >>> 0 : (() => {
  const T = new Uint32Array(256);
  for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; T[n] = c >>> 0; }
  return (b) => { let c = 0xFFFFFFFF; for (let i = 0; i < b.length; i++) c = T[(c ^ b[i]) & 0xFF] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; };
})();

const u16 = v => { const b = Buffer.alloc(2); b.writeUInt16LE(v); return b; };
const u32 = v => { const b = Buffer.alloc(4); b.writeUInt32LE(v >>> 0); return b; };
const u64 = v => { const b = Buffer.alloc(8); b.writeBigUInt64LE(BigInt(v)); return b; };

export function writeZip(entries, { zip64 = false, comment = '' } = {}) {
  const parts = [], central = [];
  let offset = 0;
  for (const e of entries) {
    const data = Buffer.isBuffer(e.data) ? e.data : Buffer.from(e.data);
    const nameBytes = e.nameBytes || Buffer.from(e.name, 'utf8');
    const nonAscii = nameBytes.some(b => b > 0x7F);
    const utf8 = e.nameBytes ? false : (e.utf8Flag ?? nonAscii);
    const methodId = e.method === 'store' ? 0 : (typeof e.method === 'number' ? e.method : 8);
    const comp = methodId === 8 ? zlib.deflateRawSync(data) : data;
    const crc = crc32(data);
    const desc = !!e.descriptor;
    const flags = (utf8 ? 0x0800 : 0) | (desc ? 0x0008 : 0);
    const version = zip64 ? 45 : 20;

    // Local header
    const localExtra = zip64 ? Buffer.concat([u16(0x0001), u16(16), u64(desc ? 0 : data.length), u64(desc ? 0 : comp.length)]) : Buffer.alloc(0);
    const local = Buffer.concat([
      u32(0x04034b50), u16(version), u16(flags), u16(methodId), u16(0), u16(0x21),
      u32(desc ? 0 : crc),
      u32(zip64 ? 0xFFFFFFFF : (desc ? 0 : comp.length)),
      u32(zip64 ? 0xFFFFFFFF : (desc ? 0 : data.length)),
      u16(nameBytes.length), u16(localExtra.length), nameBytes, localExtra,
    ]);
    parts.push(local, comp);
    if (desc) parts.push(Buffer.concat([u32(0x08074b50), u32(crc), ...(zip64 ? [u64(comp.length), u64(data.length)] : [u32(comp.length), u32(data.length)])]));

    // Central directory header
    const cExtra = zip64 ? Buffer.concat([u16(0x0001), u16(24), u64(data.length), u64(comp.length), u64(offset)]) : Buffer.alloc(0);
    central.push(Buffer.concat([
      u32(0x02014b50), u16(0x031E), u16(version), u16(flags), u16(methodId), u16(0), u16(0x21), u32(crc),
      u32(zip64 ? 0xFFFFFFFF : comp.length), u32(zip64 ? 0xFFFFFFFF : data.length),
      u16(nameBytes.length), u16(cExtra.length), u16(0), u16(0), u16(0), u32(0),
      u32(zip64 ? 0xFFFFFFFF : offset), nameBytes, cExtra,
    ]));
    offset = parts.reduce((n, p) => n + p.length, 0);
  }
  const cd = Buffer.concat(central);
  const cdOffset = offset;
  const tail = [];
  if (zip64) {
    const eocd64Offset = cdOffset + cd.length;
    tail.push(Buffer.concat([
      u32(0x06064b50), u64(44), u16(45), u16(45), u32(0), u32(0),
      u64(entries.length), u64(entries.length), u64(cd.length), u64(cdOffset),
    ]));
    tail.push(Buffer.concat([u32(0x07064b50), u32(0), u64(eocd64Offset), u32(1)]));
  }
  const cm = Buffer.from(comment, 'utf8');
  tail.push(Buffer.concat([
    u32(0x06054b50), u16(0), u16(0),
    u16(zip64 ? 0xFFFF : entries.length), u16(zip64 ? 0xFFFF : entries.length),
    u32(zip64 ? 0xFFFFFFFF : cd.length), u32(zip64 ? 0xFFFFFFFF : cdOffset),
    u16(cm.length), cm,
  ]));
  return Buffer.concat([...parts, cd, ...tail]);
}

/* Zip every file of a fixture folder (flat), optionally under a folder
   prefix inside the archive, the way some exporters nest it. */
export function zipDir(dir, { prefix = '', method = 'deflate', zip64 = false, descriptor = false } = {}) {
  const entries = fs.readdirSync(dir).filter(n => fs.statSync(path.join(dir, n)).isFile()).sort()
    .map(n => ({ name: prefix + n, data: fs.readFileSync(path.join(dir, n)), method, descriptor }));
  return writeZip(entries, { zip64 });
}
