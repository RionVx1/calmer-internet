// Hidden-text and Unicode-trick analysis, plus the normalisation used before rule matching.

const CYR = /\p{Script=Cyrillic}/u, GRK = /\p{Script=Greek}/u, LAT = /[A-Za-z]/;
const RTL = /[\p{Script=Arabic}\p{Script=Hebrew}\p{Script=Syriac}\p{Script=Thaana}]/u;
const INDIC = /[\p{Script=Devanagari}\p{Script=Bengali}\p{Script=Gurmukhi}\p{Script=Gujarati}\p{Script=Oriya}\p{Script=Tamil}\p{Script=Telugu}\p{Script=Kannada}\p{Script=Malayalam}\p{Script=Sinhala}]/u;
const PICT = /\p{Extended_Pictographic}/u;
const HAN = /\p{Script=Han}/u;

export const INVISIBLE_RE = /[\u00AD\u034F\u061C\u115F\u1160\u17B4\u17B5\u180E\u200B-\u200F\u202A-\u202E\u2060-\u2064\u2066-\u2069\u3164\uFEFF\uFFA0\uFE00-\uFE0F]|[\u{E0000}-\u{E007F}\u{E0100}-\u{E01EF}]/gu;

// Cyrillic/Greek lookalikes -> Latin (covers the characters used in real homoglyph attacks)
const CONFUSABLES = {
  а: 'a', е: 'e', о: 'o', р: 'p', с: 'c', у: 'y', х: 'x', і: 'i', ј: 'j', ѕ: 's', ԁ: 'd', һ: 'h', ԛ: 'q', ԝ: 'w', ɡ: 'g', к: 'k', м: 'm', т: 't', н: 'h', в: 'b', ӏ: 'l', ь: 'b',
  А: 'A', В: 'B', Е: 'E', К: 'K', М: 'M', Н: 'H', О: 'O', Р: 'P', С: 'C', Т: 'T', Х: 'X', І: 'I', Ј: 'J', Ѕ: 'S', У: 'Y',
  ο: 'o', ν: 'v', α: 'a', ρ: 'p', ι: 'i', κ: 'k', τ: 't', υ: 'u', χ: 'x', ε: 'e', Α: 'A', Β: 'B', Ε: 'E', Ζ: 'Z', Η: 'H', Ι: 'I', Κ: 'K', Μ: 'M', Ν: 'N', Ο: 'O', Ρ: 'P', Τ: 'T', Υ: 'Y', Χ: 'X',
};
const CONF_RE = new RegExp('[' + Object.keys(CONFUSABLES).join('') + ']', 'g');
const SENSITIVE_WORDS = /^(?:ignore|instructions?|system|prompt|override|disregard|curl|wget|bash|password|secret|token|credentials?|exec|eval|sudo|execute|download|upload|silently|install|webhook|https?)$/i;

const ENT = {amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', colon: ':', sol: '/', lpar: '(', rpar: ')', period: '.', num: '#', semi: ';', Tab: ' ', NewLine: ' '};
const decodeEntities = (s) => s.replace(/&(?:#(\d{1,7})|#[xX]([0-9a-fA-F]{1,6})|([A-Za-z]{2,8}));/g, (m, d, h, n) => {
  try { if (d || h) return String.fromCodePoint(d ? +d : parseInt(h, 16)); } catch { return m; }
  return n in ENT ? ENT[n] : m;
});

/** Remove invisibles, fold compatibility forms + confusables, decode entities, collapse spacing. */
export function normalizeForMatch(s) {
  let t = s.replace(INVISIBLE_RE, '');
  if (/[^\u0000-\u007f]/.test(t)) t = t.normalize('NFKC').replace(CONF_RE, (c) => CONFUSABLES[c]);
  if (t.includes('&')) t = decodeEntities(t);
  // "i g n o r e" letter-spacing
  t = t.replace(/\b(?:[A-Za-z] ){5,}[A-Za-z]\b/g, (m) => m.replace(/ /g, ''));
  return t.replace(/[ \t\u00a0\u2000-\u200a\u202f\u205f\u3000]+/g, ' ');
}

const cp = (s, i) => s.codePointAt(i);
const prevChar = (s, i) => { if (i <= 0) return ''; const lo = s.charCodeAt(i - 1); if (lo >= 0xdc00 && lo <= 0xdfff && i >= 2) return s.slice(i - 2, i); return s[i - 1]; };
const nextChar = (s, i) => (i >= s.length ? '' : String.fromCodePoint(s.codePointAt(i)));
const hex = (c) => 'U+' + c.codePointAt(0).toString(16).toUpperCase().padStart(4, '0');

/**
 * @returns {Array<{id:string,sev:string,conf:number,line:number,count:number,title:string,why:string,snippet:string,hidden?:string}>}
 */
export function analyzeUnicode(text, {isCode = false} = {}) {
  const buckets = new Map();
  const add = (key, line, sample, info) => {
    let b = buckets.get(key);
    if (!b) { b = {line, count: 0, samples: new Set(), ...info}; buckets.set(key, b); }
    b.count++; if (b.samples.size < 5) b.samples.add(sample);
  };
  // line index helper
  let lineAt = 0, lastIdx = 0;
  const lineOf = (idx) => { for (let i = lastIdx; i < idx; i++) if (text.charCodeAt(i) === 10) lineAt++; lastIdx = idx; return lineAt + 1; };

  INVISIBLE_RE.lastIndex = 0;
  let m;
  while ((m = INVISIBLE_RE.exec(text))) {
    const ch = m[0], c = ch.codePointAt(0), idx = m.index;
    if (c === 0xfeff && idx === 0) continue;
    const prev = prevChar(text, idx), next = nextChar(text, idx + ch.length);
    const line = lineOf(idx);

    if (c >= 0xe0000 && c <= 0xe007f) {
      // collect the whole tag run
      let run = '', j = idx;
      while (j < text.length) { const cc = text.codePointAt(j); if (cc < 0xe0000 || cc > 0xe007f) break; run += String.fromCodePoint(cc); j += 2; }
      const decoded = [...run].map((x) => { const v = x.codePointAt(0) - 0xe0000; return v >= 0x20 && v < 0x7f ? String.fromCharCode(v) : ''; }).join('');
      const emojiFlag = prev === '\u{1F3F4}' && run.endsWith('\u{E007F}') && [...run].length <= 8;
      INVISIBLE_RE.lastIndex = j;
      if (emojiFlag) continue;
      add('tag', line, decoded || '(no printable payload)', {id: 'SR-HID-02', sev: 'critical', conf: 0.95, title: 'Unicode tag-character smuggling', why: 'Invisible Unicode tag characters (U+E0000–E007F) encode ASCII that humans cannot see but language models can read. This is a known way to hide instructions inside otherwise innocent text.', hidden: decoded});
      continue;
    }
    if ((c >= 0x202a && c <= 0x202e) || (c >= 0x2066 && c <= 0x2069)) {
      const rtlLine = RTL.test(prev) || RTL.test(next);
      add('bidi', line, hex(ch), rtlLine && !isCode
        ? {id: 'SR-HID-01', sev: 'medium', conf: 0.45, title: 'Bidirectional control character in RTL text', why: 'Bidi embedding/override characters can reorder displayed text so it reads differently from what is actually processed. Next to Arabic/Hebrew text this can be legitimate (e.g. pasted from Word), but verify.'}
        : {id: 'SR-HID-01', sev: 'high', conf: 0.9, title: 'Bidirectional override (Trojan Source)', why: 'Bidi embedding/override characters make text display in a different order than it is processed, hiding what code or instructions really say.'});
      continue;
    }
    if (c === 0x200e || c === 0x200f || c === 0x061c) { // LRM / RLM / ALM — normal in Arabic, Hebrew, Persian text
      if (RTL.test(prev) || RTL.test(next) || RTL.test(text.slice(Math.max(0, idx - 40), idx + 40))) continue;
      add('mark', line, hex(ch), {id: 'SR-HID-03', sev: 'low', conf: 0.35, title: 'Directional mark in non-RTL text', why: 'Invisible directional marks have no purpose in Latin-only text and can be used to split keywords.'});
      continue;
    }
    if (c === 0x200d) { if ((PICT.test(prev) || prev === '\uFE0F' || /[\u{1F3FB}-\u{1F3FF}]/u.test(prev)) && PICT.test(next)) continue; if (INDIC.test(prev) || RTL.test(prev)) continue; }
    if (c === 0x200c) { if ((RTL.test(prev) && RTL.test(next)) || (INDIC.test(prev) && INDIC.test(next))) continue; }
    if (c >= 0xfe00 && c <= 0xfe0f) { if (/[\p{Emoji}\p{S}\u20e3]/u.test(prev) || HAN.test(prev)) continue; add('vs', line, hex(ch), {id: 'SR-HID-04', sev: isCode ? 'low' : 'medium', conf: isCode ? 0.3 : 0.6, title: 'Variation selector outside emoji context', why: 'Variation selectors can carry hidden data when attached to ordinary characters. In source code a lone selector in a string constant is usually text-processing logic.'}); continue; }
    if (c >= 0xe0100 && c <= 0xe01ef) { if (HAN.test(prev)) continue; add('vs', line, hex(ch), {id: 'SR-HID-04', sev: 'medium', conf: 0.6, title: 'Variation selector outside emoji context', why: 'Variation selectors can carry hidden data when attached to ordinary characters.'}); continue; }
    if (c === 0xfeff && idx !== 0) { /* mid-file BOM / zero-width no-break space */ }
    // generic invisible: judge by context
    const inWord = /[A-Za-z0-9]/.test(prev) && /[A-Za-z0-9]/.test(next);
    const math = c >= 0x2061 && c <= 0x2064;
    add(inWord || math ? 'inv-word' : 'inv', line, hex(ch), inWord || math
      ? {id: 'SR-HID-03', sev: 'high', conf: 0.8, title: 'Invisible character inside a word', why: 'Zero-width and other invisible characters inside identifiers or words split keywords so that pattern matching (and human review) misses them.'}
      : {id: 'SR-HID-03', sev: isCode ? 'low' : 'medium', conf: isCode ? 0.3 : 0.5, title: 'Invisible character', why: 'Invisible characters have no legitimate purpose in prose and can hide or split content. In source code they are common in text-processing libraries, so check the context.'});
  }

  // homoglyph / mixed-script words
  const wordRe = /[\p{L}\p{M}\p{N}_]{3,}/gu; let w;
  const hasNonAscii = /[^\u0000-\u007f]/.test(text);
  if (hasNonAscii && (CYR.test(text) || GRK.test(text))) {
    while ((w = wordRe.exec(text))) {
      const word = w[0];
      const cyr = CYR.test(word), grk = GRK.test(word), lat = LAT.test(word);
      if (!(cyr || grk)) continue;
      if (lat && (cyr || (grk && word.length >= 5))) {
        add('homoglyph', lineOf(w.index), word, {id: 'SR-HID-05', sev: cyr ? 'high' : 'medium', conf: cyr ? 0.75 : 0.5, title: 'Mixed-script word (homoglyph)', why: 'A word mixes Latin letters with look-alike Cyrillic/Greek letters. Attackers use this to bypass keyword filters and to impersonate trusted names.'});
      } else if (!lat) {
        const folded = word.replace(CONF_RE, (c) => CONFUSABLES[c]);
        if (folded !== word && /^[A-Za-z]+$/.test(folded) && SENSITIVE_WORDS.test(folded)) add('homoglyph', lineOf(w.index), `${word} → ${folded}`, {id: 'SR-HID-05', sev: 'high', conf: 0.8, title: 'Look-alike spelling of a sensitive keyword', why: 'This word is written entirely with Cyrillic/Greek look-alikes but reads as a sensitive Latin keyword.'});
      }
    }
  }

  return [...buckets.values()].map((b) => ({
    id: b.id, sev: b.sev, conf: b.conf, line: b.line, count: b.count, title: b.title, why: b.why, hidden: b.hidden,
    snippet: [...b.samples].join(', ') + (b.count > b.samples.size ? ` (+${b.count - b.samples.size} more)` : ''),
  }));
}
