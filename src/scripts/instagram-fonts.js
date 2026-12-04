const app = document.querySelector('#tool-app');
app.innerHTML = `
  <div class="field"><label for="input">Your text</label><textarea id="input" rows="3" maxlength="200" placeholder="Type something…">Calmer Internet</textarea></div>
  <p class="hint">Only A–Z, a–z and 0–9 change style — Arabic text, emoji and punctuation stay exactly as-is.</p>
  <p id="status" class="status" role="status"></p>
  <div id="styles"></div>`;

// Build a character map from Unicode Mathematical Alphanumeric Symbols.
// upper/lower/digits are the code point of 'A', 'a', '0' in that style;
// exceptions cover the letters that live outside the block (script, fraktur).
function makeMap({ upper, lower, digits, exceptions = {} }) {
  const m = new Map();
  if (upper != null) for (let i = 0; i < 26; i++) m.set(String.fromCharCode(65 + i), String.fromCodePoint(upper + i));
  if (lower != null) for (let i = 0; i < 26; i++) m.set(String.fromCharCode(97 + i), String.fromCodePoint(lower + i));
  if (digits != null) for (let i = 0; i < 10; i++) m.set(String(i), String.fromCodePoint(digits + i));
  for (const [k, v] of Object.entries(exceptions)) m.set(k, v);
  return m;
}

const circled = new Map();
for (let i = 0; i < 26; i++) {
  circled.set(String.fromCharCode(65 + i), String.fromCodePoint(0x24b6 + i));
  circled.set(String.fromCharCode(97 + i), String.fromCodePoint(0x24d0 + i));
}
for (let d = 1; d <= 9; d++) circled.set(String(d), String.fromCodePoint(0x2460 + d - 1));
circled.set('0', '⓪');

// Small caps: Unicode has no full small-caps alphabet, so map to the
// small capital letters that exist (Q and X have none and stay as-is).
const smallCaps = new Map(Object.entries({
  A: 'ᴀ', B: 'ʙ', C: 'ᴄ', D: 'ᴅ', E: 'ᴇ', F: 'ꜰ', G: 'ɢ', H: 'ʜ', I: 'ɪ', J: 'ᴊ',
  K: 'ᴋ', L: 'ʟ', M: 'ᴍ', N: 'ɴ', O: 'ᴏ', P: 'ᴘ', R: 'ʀ', S: 'ꜱ', T: 'ᴛ', U: 'ᴜ',
  V: 'ᴠ', W: 'ᴡ', X: 'x', Y: 'ʏ', Z: 'ᴢ',
  a: 'ᴀ', b: 'ʙ', c: 'ᴄ', d: 'ᴅ', e: 'ᴇ', f: 'ꜰ', g: 'ɢ', h: 'ʜ', i: 'ɪ', j: 'ᴊ',
  k: 'ᴋ', l: 'ʟ', m: 'ᴍ', n: 'ɴ', o: 'ᴏ', p: 'ᴘ', r: 'ʀ', s: 'ꜱ', t: 'ᴛ', u: 'ᴜ',
  v: 'ᴠ', w: 'ᴡ', x: 'x', y: 'ʏ', z: 'ᴢ',
}));

const STYLES = [
  { id: 'bold', name: 'Bold', map: makeMap({ upper: 0x1d400, lower: 0x1d41a, digits: 0x1d7ce }) },
  { id: 'italic', name: 'Italic', map: makeMap({ upper: 0x1d434, lower: 0x1d44e }) },
  { id: 'bold-italic', name: 'Bold Italic', map: makeMap({ upper: 0x1d468, lower: 0x1d482 }) },
  {
    id: 'script', name: 'Script',
    map: makeMap({
      upper: 0x1d49c, lower: 0x1d4b6,
      exceptions: { B: 'ℬ', E: 'ℰ', F: 'ℱ', H: 'ℋ', I: 'ℐ', L: 'ℒ', M: 'ℳ', R: 'ℛ', e: 'ℯ', g: 'ℊ', o: 'ℴ' },
    }),
  },
  {
    id: 'fraktur', name: 'Fraktur',
    map: makeMap({
      upper: 0x1d504, lower: 0x1d51e,
      exceptions: { C: 'ℭ', H: 'ℌ', I: 'ℑ', R: 'ℜ', Z: 'ℨ' },
    }),
  },
  { id: 'monospace', name: 'Monospace', map: makeMap({ upper: 0x1d670, lower: 0x1d68a, digits: 0x1d7f6 }) },
  { id: 'sans', name: 'Sans', map: makeMap({ upper: 0x1d5a0, lower: 0x1d5ba, digits: 0x1d7e2 }) },
  { id: 'circled', name: 'Circled', map: circled },
  { id: 'fullwidth', name: 'Fullwidth', map: makeMap({ upper: 0xff21, lower: 0xff41, digits: 0xff10 }) },
  { id: 'small-caps', name: 'Small Caps', map: smallCaps },
];

const transform = (text, map) => [...text].map((ch) => map.get(ch) ?? ch).join('');

const $ = (s) => document.querySelector(s);
const input = $('#input'), status = $('#status'), stylesEl = $('#styles');

stylesEl.innerHTML = STYLES.map((s) => `
  <div class="font-row">
    <span class="font-name">${s.name}</span>
    <span class="font-preview" id="preview-${s.id}"></span>
    <button type="button" class="button secondary" data-style="${s.id}" aria-label="Copy ${s.name} style">Copy</button>
  </div>`).join('');

function refresh() {
  const text = input.value;
  for (const s of STYLES) {
    const out = transform(text, s.map);
    document.getElementById(`preview-${s.id}`).textContent = out || '—';
  }
}

input.addEventListener('input', refresh);

async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch (_) {
    // Fallback for browsers without async clipboard (or denied permission).
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    let ok = false;
    try { ok = document.execCommand('copy'); } catch (_) { /* ignore */ }
    ta.remove();
    return ok;
  }
}

stylesEl.addEventListener('click', async (e) => {
  const btn = e.target.closest('button[data-style]');
  if (!btn) return;
  const style = STYLES.find((s) => s.id === btn.dataset.style);
  if (!style) return;
  const text = input.value;
  if (!text.trim()) { status.textContent = 'Type some text first.'; status.className = 'status error'; input.focus(); return; }
  const out = transform(text, style.map);
  const ok = await copyText(out);
  if (ok) {
    status.textContent = `Copied ${style.name} style — paste it into your Instagram bio or caption.`;
    status.className = 'status success';
  } else {
    status.textContent = 'Copy failed in this browser — select the styled text and copy it manually.';
    status.className = 'status error';
  }
});

refresh();
