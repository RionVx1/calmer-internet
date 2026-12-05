export const SEVERITIES = ['info', 'low', 'medium', 'high', 'critical'];
export const sevRank = (s) => SEVERITIES.indexOf(s);
export const bumpSev = (s, n = 1) => SEVERITIES[Math.max(0, Math.min(SEVERITIES.length - 1, sevRank(s) + n))];
export const clamp = (n, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, n));
export const now = () => (globalThis.performance && performance.now ? performance.now() : Date.now());
export const unique = (a) => [...new Set(a)];
export const catsOf = (x) => (Array.isArray(x.cat) ? x.cat : [x.cat]);

/** Window of `len` chars around index `idx`, single-line, no control chars. */
export function snippetAround(text, idx, len = 200) {
  const start = Math.max(0, idx - Math.floor(len / 4));
  let s = text.slice(start, start + len).replace(/[\u0000-\u001f\u007f]+/g, ' ');
  if (start > 0) s = '…' + s;
  if (start + len < text.length) s += '…';
  return s.trim();
}

/** Damerau–Levenshtein (adjacent transpositions cost 1) with early exit above `max`. */
export function editDistance(a, b, max = 3) {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let pp = null, prev = Array.from({length: b.length + 1}, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i]; let rowMin = i;
    for (let j = 1; j <= b.length; j++) {
      let v = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (pp && i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) v = Math.min(v, pp[j - 2] + 1);
      cur[j] = v; if (v < rowMin) rowMin = v;
    }
    if (rowMin > max) return max + 1;
    pp = prev; prev = cur;
  }
  return prev[b.length];
}

export class Deadline {
  constructor(ms) { this.end = ms ? now() + ms : Infinity; this.ticks = 0; }
  /** cheap check; call in hot loops */
  check() {
    if ((++this.ticks & 63) === 0 && now() > this.end) { const e = new Error('Scan deadline exceeded'); e.code = 'deadline'; throw e; }
  }
}

export async function sha256Hex(bytes) {
  const subtle = globalThis.crypto && globalThis.crypto.subtle;
  if (!subtle) return null;
  const d = await subtle.digest('SHA-256', bytes);
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
