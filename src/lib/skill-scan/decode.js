// Multi-layer payload decoding. Finds encoded blobs in a line, decodes them (with hard size
// budgets), and hands the decoded text back to the engine so the *same* rules run on it.
import {Gunzip, Unzlib} from 'fflate';
import {STRONG_HINT} from './rules.js';

export class DecodeBudget {
  constructor({maxBytes = 512 * 1024, maxCandidatesPerFile = 300} = {}) { this.left = maxBytes; this.maxCandidatesPerFile = maxCandidatesPerFile; this.exhausted = false; }
  take(n) { if (n > this.left) { this.exhausted = true; return false; } this.left -= n; return true; }
}

const PRINTABLE_MIN = 0.93;
function printableRatio(s) { let ok = 0; for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); if (c === 9 || c === 10 || c === 13 || (c >= 32 && c < 127) || c > 159) ok++; } return s.length ? ok / s.length : 0; }

function inflateCapped(bytes, Ctor, cap) {
  const chunks = []; let size = 0;
  const d = new Ctor((c) => { chunks.push(c); size += c.length; });
  const STEP = 1024;
  for (let i = 0; i < bytes.length; i += STEP) {
    d.push(bytes.subarray(i, Math.min(bytes.length, i + STEP)), i + STEP >= bytes.length);
    if (size > cap) throw new Error('cap');
  }
  const out = new Uint8Array(size); let o = 0; for (const c of chunks) { out.set(c, o); o += c.length; }
  return out;
}

/** bytes -> text if it plausibly is text (utf-8, utf-16le, or gzip/zlib wrapping either) */
export function bytesToText(bytes, depth = 0) {
  if (bytes.length < 6) return null;
  if (bytes[0] === 0x1f && bytes[1] === 0x8b && depth < 2) { try { return bytesToText(inflateCapped(bytes, Gunzip, 256 * 1024), depth + 1); } catch { return null; } }
  if (bytes[0] === 0x78 && (bytes[1] === 0x9c || bytes[1] === 0x01 || bytes[1] === 0xda) && depth < 2) { try { return bytesToText(inflateCapped(bytes, Unzlib, 256 * 1024), depth + 1); } catch { return null; } }
  // UTF-16LE (PowerShell -EncodedCommand): every odd byte is 0
  let zeros = 0; for (let i = 1; i < Math.min(bytes.length, 200); i += 2) if (bytes[i] === 0) zeros++;
  if (zeros > Math.min(bytes.length, 200) / 2 * 0.8) { const t = new TextDecoder('utf-16le').decode(bytes); return printableRatio(t) >= PRINTABLE_MIN ? t : null; }
  let t; try { t = new TextDecoder('utf-8', {fatal: true}).decode(bytes); } catch { return null; }
  return printableRatio(t) >= PRINTABLE_MIN && t.trim().length >= 6 ? t : null;
}

function b64ToBytes(s) {
  let t = s.replace(/-/g, '+').replace(/_/g, '/').replace(/=+$/, '');
  if (t.length % 4 === 1) t = t.slice(0, -1);
  while (t.length % 4) t += '=';
  try { const bin = atob(t); const u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return u; } catch { return null; }
}
function hexToBytes(s) { if (s.length % 2) return null; const u = new Uint8Array(s.length / 2); for (let i = 0; i < u.length; i++) u[i] = parseInt(s.substr(i * 2, 2), 16); return u; }
const rot13 = (s) => s.replace(/[a-z]/gi, (c) => String.fromCharCode((c <= 'Z' ? 90 : 122) >= (c = c.charCodeAt(0) + 13) ? c : c - 26));

function looksRandom(s) {
  const freq = new Map(); for (const c of s) freq.set(c, (freq.get(c) || 0) + 1);
  if (freq.size < 12) return false; // long runs of few symbols: numeric constants, padding
  let h = 0; for (const n of freq.values()) { const p = n / s.length; h -= p * Math.log2(p); }
  return h >= (/^[0-9a-fA-F]+$/.test(s) ? 3.2 : 4.2);
}

// Things that look like blobs but are benign: integrity hashes, data URIs, lockfiles
const BENIGN_BLOB_LINE = /\b(?:sha(?:1|256|384|512)-|integrity|checksum|sha256sum|data:(?:image|font|audio|video)\/|"resolved"|etag)\b/i;
const HASH_LENGTHS = new Set([32, 40, 56, 64, 96, 128]);

/**
 * Collapse adjacent string literals: "AWS_"+"SECRET" -> "AWS_SECRET" (and Python implicit concat)
 */
export function collapseConcat(line) {
  let t = line, prev;
  for (let i = 0; i < 6 && t !== prev; i++) { prev = t; t = t.replace(/(["'`])\s*(?:\+|\.|,\s*)?\s*\1(?=[^"'`\n]*)/g, (m, q, off, s) => (/\+/.test(m) || /^\s*["'`]\s*["'`]/.test(m) ? '' : m)); }
  return t;
}

/**
 * @returns {Array<{kind:string, raw:string, text:string|null, opaque?:boolean, index:number}>}
 */
export function findEncoded(line, budget, stats) {
  const out = [];
  if (line.length < 16) return out;
  const push = (kind, raw, index, bytes) => {
    if (stats.candidates++ > budget.maxCandidatesPerFile) { budget.exhausted = true; return; }
    if (!budget.take(raw.length)) return;
    const text = bytes ? bytesToText(bytes) : null;
    if (bytes && !text) return; // decodable bytes that are not text (numeric tables etc.): not interesting
    out.push({kind, raw, text, index, opaque: !bytes});
  };
  const benign = BENIGN_BLOB_LINE.test(line);
  let m;
  const b64 = /(?<![A-Za-z0-9+/_=-])[A-Za-z0-9+/_-]{24,}={0,2}(?![A-Za-z0-9+/_-])/g;
  while ((m = b64.exec(line))) { const bytes = b64ToBytes(m[0]); const text = bytes && bytesToText(bytes); if (text) push('base64', m[0], m.index, bytes); else if (!benign && m[0].length >= 160 && looksRandom(m[0]) && /[A-Z]/.test(m[0]) && /[a-z]/.test(m[0]) && /\d/.test(m[0]) && !/^[A-Za-z]+$/.test(m[0]) && !/\//.test(m[0].slice(0, 40)) ) push('base64', m[0], m.index, null); }
  const hx = /(?<![0-9A-Za-z])(?:[0-9a-fA-F]{2}){16,}(?![0-9A-Za-z])/g;
  while ((m = hx.exec(line))) { const bytes = hexToBytes(m[0]); const text = bytes && bytesToText(bytes); if (text) push('hex', m[0], m.index, bytes); else if (!benign && !HASH_LENGTHS.has(m[0].length) && m[0].length >= 160 && looksRandom(m[0])) push('hex', m[0], m.index, null); }
  const esc = /(?:\\x[0-9a-fA-F]{2}){6,}|(?:\\u[0-9a-fA-F]{4}){4,}|(?:\\[0-7]{3}){6,}/g;
  while ((m = esc.exec(line))) {
    const s = m[0].replace(/\\x([0-9a-fA-F]{2})|\\u([0-9a-fA-F]{4})|\\([0-7]{3})/g, (_, x, u, o) => String.fromCharCode(x ? parseInt(x, 16) : u ? parseInt(u, 16) : parseInt(o, 8)));
    if (printableRatio(s) >= PRINTABLE_MIN && s.length >= 6) push('escape-sequence', m[0], m.index, new TextEncoder().encode(s));
  }
  const pct = /(?:%[0-9a-fA-F]{2}){8,}/g;
  while ((m = pct.exec(line))) { try { const s = decodeURIComponent(m[0]); if (printableRatio(s) >= PRINTABLE_MIN) push('percent-encoding', m[0], m.index, new TextEncoder().encode(s)); } catch { /* ignore */ } }
  const arr = /(?:\b\d{2,3}\s*,\s*){7,}\d{2,3}\b/g;
  while ((m = arr.exec(line))) { const nums = m[0].split(/\s*,\s*/).map(Number); if (nums.every((n) => n >= 9 && n <= 255)) push('char-code array', m[0], m.index, Uint8Array.from(nums)); }
  const chr = /(?:\bchr\(\s*(\d{1,3})\s*\)\s*(?:\+|\.|,)?\s*){6,}/gi;
  while ((m = chr.exec(line))) { const nums = [...m[0].matchAll(/chr\(\s*(\d{1,3})\s*\)/gi)].map((x) => +x[1]); if (nums.every((n) => n >= 9 && n <= 255)) push('chr() chain', m[0], m.index, Uint8Array.from(nums)); }
  return out;
}

/** rot13 / reversed text that suddenly turns into something dangerous */
export function findShifted(line) {
  if (line.length < 12 || line.length > 2000) return null;
  if (STRONG_HINT.test(line)) return null;
  if (!/[a-zA-Z]{4,}/.test(line)) return null;
  const r = rot13(line); if (STRONG_HINT.test(r)) return {kind: 'rot13', text: r};
  const v = [...line].reverse().join(''); if (STRONG_HINT.test(v)) return {kind: 'reversed text', text: v};
  return null;
}
