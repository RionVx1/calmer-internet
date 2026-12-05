// Bounded ZIP reader. fflate's unzipSync / UnzipInflate inflate an entire entry before any
// size check can run (verified: a 200 KB zip expands to 200 MB, and lying header sizes are
// ignored), so we parse the central directory ourselves and inflate in small compressed
// slices, checking the running output size after every slice.
import {Inflate} from 'fflate';

export class ZipError extends Error {
  constructor(code, message) { super(message); this.code = code; }
}

const u16 = (b, o) => b[o] | (b[o + 1] << 8);
const u32 = (b, o) => (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0;
const utf8 = new TextDecoder('utf-8');

/**
 * @param {Uint8Array} u8
 * @param {{maxFiles:number,maxTotalBytes:number,maxFileBytes:number}} limits
 * @returns {{entries: Array<{path:string,data:Uint8Array|null,size:number,mode:number,symlink:boolean,error?:string,mismatch?:boolean,encrypted?:boolean,truncated?:boolean}>, notes:string[]}}
 */
export function readZip(u8, limits) {
  const notes = [];
  // locate End Of Central Directory (scan back over at most a 64 KB comment)
  let eocd = -1;
  for (let i = u8.length - 22; i >= Math.max(0, u8.length - 22 - 65535); i--) {
    if (u32(u8, i) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new ZipError('not-zip', 'Not a valid ZIP archive (no end-of-central-directory record).');
  const count = u16(u8, eocd + 10), cdSize = u32(u8, eocd + 12), cdOff = u32(u8, eocd + 16);
  if (count === 0xffff || cdOff === 0xffffffff || cdSize === 0xffffffff) throw new ZipError('zip64', 'ZIP64 archives are not supported (far above the size limit anyway).');
  if (count > limits.maxFiles * 4) throw new ZipError('too-many-files', `Archive lists ${count} entries (limit ${limits.maxFiles}).`);
  if (cdOff + cdSize > u8.length) throw new ZipError('corrupt', 'Central directory points outside the file.');

  const entries = [];
  let p = cdOff, total = 0, fileCount = 0;
  for (let n = 0; n < count; n++) {
    if (u32(u8, p) !== 0x02014b50) throw new ZipError('corrupt', 'Corrupt central directory.');
    const flags = u16(u8, p + 8), method = u16(u8, p + 10);
    const csize = u32(u8, p + 20), usize = u32(u8, p + 24);
    const nameLen = u16(u8, p + 28), extraLen = u16(u8, p + 30), commentLen = u16(u8, p + 32);
    const ext = u32(u8, p + 38), lho = u32(u8, p + 42);
    const name = utf8.decode(u8.subarray(p + 46, p + 46 + nameLen));
    p += 46 + nameLen + extraLen + commentLen;
    if (name.endsWith('/')) continue; // directory
    if (++fileCount > limits.maxFiles) throw new ZipError('too-many-files', `Archive contains more than ${limits.maxFiles} files.`);
    const mode = (ext >>> 16) & 0xffff; // unix mode when created on unix
    const entry = {path: name, data: null, size: usize, mode, symlink: (mode & 0xf000) === 0xa000};
    entries.push(entry);
    if (flags & 1) { entry.error = 'Encrypted entry; cannot be scanned.'; entry.encrypted = true; continue; }
    if (u32(u8, lho) !== 0x04034b50) { entry.error = 'Bad local header.'; continue; }
    const lNameLen = u16(u8, lho + 26), lExtraLen = u16(u8, lho + 28);
    const lname = utf8.decode(u8.subarray(lho + 30, lho + 30 + lNameLen));
    if (lname !== name) entry.mismatch = true; // parser-differential trick: tools may extract either name
    const start = lho + 30 + lNameLen + lExtraLen;
    if (start + csize > u8.length) { entry.error = 'Entry data points outside the file.'; continue; }
    const comp = u8.subarray(start, start + csize);
    try {
      let out;
      if (method === 0) out = comp.slice();
      else if (method === 8) out = inflateCapped(comp, Math.min(limits.maxFileBytes, limits.maxTotalBytes - total));
      else { entry.error = `Unsupported compression method ${method}.`; continue; }
      total += out.length;
      if (total > limits.maxTotalBytes) throw new ZipError('too-large', 'Uncompressed contents exceed the size limit.');
      entry.data = out; entry.size = out.length;
    } catch (e) {
      if (e instanceof ZipError) { if (e.code === 'file-too-large') { entry.data = e.prefix; entry.truncated = true; total += e.prefix.length; entry.size = Math.max(usize, e.prefix.length); continue; } throw e; }
      entry.error = 'Could not decompress entry (corrupt or truncated).';
    }
  }
  return {entries, notes};
}

function inflateCapped(comp, cap) {
  const chunks = []; let size = 0, err = null;
  const inf = new Inflate((chunk) => { chunks.push(chunk); size += chunk.length; });
  const STEP = 4096; // <=~1032:1 deflate ratio => at most ~4 MB of overshoot per slice
  for (let i = 0; i < comp.length; i += STEP) {
    inf.push(comp.subarray(i, Math.min(comp.length, i + STEP)), i + STEP >= comp.length);
    if (size > cap) {
      const err = new ZipError(cap > 0 ? 'file-too-large' : 'too-large', cap > 0 ? 'File exceeds the per-file size limit.' : 'Uncompressed contents exceed the size limit.');
      if (cap > 0) { const all = new Uint8Array(size); let o = 0; for (const c of chunks) { all.set(c, o); o += c.length; } err.prefix = all.slice(0, cap); }
      throw err;
    }
  }
  const out = new Uint8Array(size); let o = 0;
  for (const c of chunks) { out.set(c, o); o += c.length; }
  return out;
}
