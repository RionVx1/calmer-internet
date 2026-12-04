const app = document.querySelector('#tool-app');
const UPLOAD_ICON = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 16V4m0 0 4 4m-4-4-4 4"/><path d="M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3"/></svg>`;
app.innerHTML = `
  <div class="file-drop" id="drop">
    <label for="file"><span class="drop-icon">${UPLOAD_ICON}</span><span class="drop-title">Choose a photo or drop it here</span><span class="hint">JPG, PNG or WebP · up to 25 MB</span><input id="file" type="file" accept="image/jpeg,image/png,image/webp"/></label>
  </div>
  <div class="file-row hide" id="filerow"><img alt=""><span class="file-row-name"></span><span class="file-row-size"></span><button type="button" class="file-row-change">Change</button></div>
  <p id="status" class="status" role="status"></p>
  <canvas id="canvas" class="preview" style="display:none;max-height:420px"></canvas>
  <div id="controls" class="hide">
    <div class="tool-tabs" role="tablist" aria-label="Watermark type">
      <button type="button" role="tab" data-mode="text" aria-selected="true">Text</button>
      <button type="button" role="tab" data-mode="logo" aria-selected="false">Logo image</button>
    </div>
    <div id="text-fields">
      <div class="field"><label for="text">Watermark text</label><input id="text" type="text" value="© Your name" maxlength="60" placeholder="Your name or brand…"/></div>
      <div class="row">
        <div class="field"><label for="font">Font</label><select id="font"><option value="Inter, sans-serif">Sans — Inter</option><option value="Georgia, serif">Serif — Georgia</option><option value="'Instrument Serif', Georgia, serif">Elegant serif — italic</option><option value="ui-monospace, monospace">Mono</option></select></div>
        <div class="field"><label for="color">Colour</label><span class="row"><input id="color" type="color" value="#ffffff"/><span class="hint" id="colorval">#ffffff</span></span></div>
      </div>
    </div>
    <div id="logo-fields" class="hide">
      <div class="field"><label for="logo">Logo (PNG with transparency works best)</label><input id="logo" type="file" accept="image/png"/></div>
      <p class="hint" id="logo-name">No logo chosen yet.</p>
    </div>
    <div class="field"><label>Position</label><div class="pos-grid" id="posgrid">
      <button type="button" data-pos="tl" aria-pressed="false" aria-label="Top left" title="Top left">TL</button>
      <button type="button" data-pos="tc" aria-pressed="false" aria-label="Top centre" title="Top centre">TC</button>
      <button type="button" data-pos="tr" aria-pressed="false" aria-label="Top right" title="Top right">TR</button>
      <button type="button" data-pos="ml" aria-pressed="false" aria-label="Middle left" title="Middle left">ML</button>
      <button type="button" data-pos="mc" aria-pressed="false" aria-label="Centre" title="Centre">MC</button>
      <button type="button" data-pos="mr" aria-pressed="false" aria-label="Middle right" title="Middle right">MR</button>
      <button type="button" data-pos="bl" aria-pressed="false" aria-label="Bottom left" title="Bottom left">BL</button>
      <button type="button" data-pos="bc" aria-pressed="false" aria-label="Bottom centre" title="Bottom centre">BC</button>
      <button type="button" data-pos="br" aria-pressed="true" aria-label="Bottom right" title="Bottom right">BR</button>
    </div><span class="hint">Bottom right is the classic spot.</span></div>
    <div class="row">
      <div class="field"><label for="size">Size <span id="sizeval" class="range-value">15%</span></label><input id="size" type="range" min="5" max="50" value="15"/></div>
      <div class="field"><label for="opacity">Opacity <span id="opval" class="range-value">60%</span></label><input id="opacity" type="range" min="10" max="100" value="60"/></div>
    </div>
    <div class="row">
      <div class="field"><label for="format">Download as</label><select id="format"><option value="keep">Keep original</option><option value="image/jpeg">JPG</option><option value="image/png">PNG</option><option value="image/webp">WebP</option></select></div>
      <div class="field" id="quality-field"><label for="quality">Quality <span id="qval" class="range-value">92%</span></label><input id="quality" type="range" min="10" max="100" value="92"/></div>
    </div>
  </div>
  <div class="actions"><button id="download" disabled>Download watermarked photo</button><button id="reset" class="button secondary hide" type="button">Start over</button></div>`;

const $ = (s) => document.querySelector(s);
const file = $('#file'), status = $('#status'), canvas = $('#canvas'), ctx = canvas.getContext('2d');
const textInput = $('#text'), fontSel = $('#font'), colorInput = $('#color');
const logoInput = $('#logo'), sizeSlider = $('#size'), opacitySlider = $('#opacity');
const format = $('#format'), quality = $('#quality');
let img = null, logo = null, origType = 'image/jpeg';
let mode = 'text', pos = 'br';
// Position anchors: horizontal and vertical fractions (0, .5, 1) with a 4% margin from the edge.
const POS = {
  tl: { x: 0, y: 0 }, tc: { x: 0.5, y: 0 }, tr: { x: 1, y: 0 },
  ml: { x: 0, y: 0.5 }, mc: { x: 0.5, y: 0.5 }, mr: { x: 1, y: 0.5 },
  bl: { x: 0, y: 1 }, bc: { x: 0.5, y: 1 }, br: { x: 1, y: 1 },
};
const MARGIN = 0.04;

const bytes = (n) => n < 1024 ? `${n} B` : `${(n / 1024).toFixed(1)} KB`;
const fmtName = (m) => ({ 'image/jpeg': 'JPG', 'image/png': 'PNG', 'image/webp': 'WebP' }[m] || m);
const ext = (m) => ({ 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' }[m] || 'img');
const resolvedMime = () => (format.value === 'keep' ? origType : format.value);

function setFill(el) { el.style.setProperty('--fill', ((el.value - el.min) / (el.max - el.min) * 100) + '%'); }

function drawMark(targetCtx, w, h) {
  const p = POS[pos];
  const opacity = Number(opacitySlider.value) / 100;
  targetCtx.save();
  targetCtx.globalAlpha = opacity;
  if (mode === 'logo' && logo) {
    const lw = (Number(sizeSlider.value) / 100) * w;
    const lh = lw * (logo.naturalHeight / logo.naturalWidth);
    const x = p.x === 0 ? MARGIN * w : p.x === 1 ? w - MARGIN * w - lw : (w - lw) / 2;
    const y = p.y === 0 ? MARGIN * h : p.y === 1 ? h - MARGIN * h - lh : (h - lh) / 2;
    targetCtx.drawImage(logo, x, y, lw, lh);
  } else {
    const t = textInput.value.trim();
    if (t) {
      const family = fontSel.value;
      const italic = family.includes('Instrument Serif') ? 'italic ' : '';
      const px = (Number(sizeSlider.value) / 100) * w;
      targetCtx.font = `${italic}600 ${px}px ${family}`;
      targetCtx.textAlign = p.x === 0 ? 'left' : p.x === 1 ? 'right' : 'center';
      targetCtx.textBaseline = p.y === 0 ? 'top' : p.y === 1 ? 'bottom' : 'middle';
      const x = p.x === 0 ? MARGIN * w : p.x === 1 ? w - MARGIN * w : w / 2;
      const y = p.y === 0 ? MARGIN * h : p.y === 1 ? h - MARGIN * h : h / 2;
      targetCtx.lineWidth = Math.max(2, px / 14);
      targetCtx.strokeStyle = 'rgba(16,42,34,0.7)';
      targetCtx.lineJoin = 'round';
      targetCtx.strokeText(t, x, y);
      targetCtx.fillStyle = colorInput.value;
      targetCtx.fillText(t, x, y);
    }
  }
  targetCtx.restore();
}

function draw() {
  if (!img) return;
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  drawMark(ctx, canvas.width, canvas.height);
}

function refresh() { draw(); }

function syncQuality() {
  $('#quality-field').classList.toggle('hide', resolvedMime() === 'image/png');
}

document.querySelectorAll('.tool-tabs button').forEach((b) => {
  b.addEventListener('click', () => {
    mode = b.dataset.mode;
    document.querySelectorAll('.tool-tabs button').forEach((x) => x.setAttribute('aria-selected', String(x === b)));
    $('#text-fields').classList.toggle('hide', mode !== 'text');
    $('#logo-fields').classList.toggle('hide', mode !== 'logo');
    refresh();
  });
});

document.querySelectorAll('#posgrid button').forEach((b) => {
  b.addEventListener('click', () => {
    pos = b.dataset.pos;
    document.querySelectorAll('#posgrid button').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
    refresh();
  });
});

textInput.addEventListener('input', refresh);
fontSel.onchange = refresh;
colorInput.addEventListener('input', () => { $('#colorval').textContent = colorInput.value; refresh(); });
sizeSlider.addEventListener('input', () => { $('#sizeval').textContent = sizeSlider.value + '%'; setFill(sizeSlider); refresh(); });
opacitySlider.addEventListener('input', () => { $('#opval').textContent = opacitySlider.value + '%'; setFill(opacitySlider); refresh(); });
format.onchange = () => { syncQuality(); };
quality.addEventListener('input', () => { $('#qval').textContent = quality.value + '%'; setFill(quality); });

logoInput.addEventListener('change', () => {
  const f = logoInput.files[0];
  if (!f) return;
  if (f.type !== 'image/png') { status.textContent = 'Choose a PNG logo (transparency works best).'; status.className = 'status error'; logoInput.value = ''; return; }
  const l = new Image();
  const url = URL.createObjectURL(f);
  l.onload = () => {
    logo = l;
    $('#logo-name').textContent = `${f.name} — ${l.naturalWidth} × ${l.naturalHeight}px.`;
    status.textContent = 'Logo loaded. Pick a position, size and opacity, then download.';
    status.className = 'status success';
    refresh();
  };
  l.onerror = () => { status.textContent = 'This logo could not be opened.'; status.className = 'status error'; };
  l.src = url;
});

file.addEventListener('change', () => {
  const f = file.files[0];
  if (!f) return;
  if (!f.type.startsWith('image/')) { status.textContent = 'Choose an image file (JPG, PNG or WebP).'; status.className = 'status error'; file.value = ''; return; }
  if (f.size > 25 * 1024 * 1024) { status.textContent = 'This image is larger than the 25 MB limit.'; status.className = 'status error'; file.value = ''; return; }
  origType = f.type || 'image/jpeg';
  img = new Image();
  const url = URL.createObjectURL(f);
  img.onload = () => {
    canvas.width = img.naturalWidth; canvas.height = img.naturalHeight;
    canvas.style.display = '';
    draw();
    const row = $('#filerow');
    row.querySelector('img').src = url;
    row.querySelector('.file-row-name').textContent = f.name;
    row.querySelector('.file-row-size').textContent = bytes(f.size);
    row.classList.remove('hide');
    $('#drop').classList.add('hide');
    $('#controls').classList.remove('hide');
    $('#reset').classList.remove('hide');
    $('#download').disabled = false;
    syncQuality();
    status.textContent = 'Loaded. Set your watermark, then download.';
    status.className = 'status success';
  };
  img.onerror = () => { status.textContent = 'This image could not be opened.'; status.className = 'status error'; };
  img.src = url;
});

$('#download').onclick = () => {
  if (!img) return;
  if (mode === 'text' && !textInput.value.trim()) { status.textContent = 'Type your watermark text first.'; status.className = 'status error'; textInput.focus(); return; }
  if (mode === 'logo' && !logo) { status.textContent = 'Choose a logo image first.'; status.className = 'status error'; logoInput.focus(); return; }
  const c = document.createElement('canvas');
  c.width = img.naturalWidth; c.height = img.naturalHeight;
  const cctx = c.getContext('2d');
  cctx.drawImage(img, 0, 0);
  drawMark(cctx, c.width, c.height);
  const mime = resolvedMime();
  c.toBlob((b) => {
    if (!b) { status.textContent = 'This browser cannot create that format. Choose JPG.'; status.className = 'status error'; return; }
    const a = document.createElement('a');
    a.href = URL.createObjectURL(b);
    a.download = `watermarked.${ext(mime)}`;
    a.click();
    status.textContent = `Done: ${c.width} × ${c.height}px, ${fmtName(mime)} (${bytes(b.size)}).`;
    status.className = 'status success';
  }, mime, mime === 'image/png' ? undefined : Number(quality.value) / 100);
};

$('#reset').onclick = () => {
  file.value = ''; logoInput.value = ''; img = null; logo = null;
  canvas.style.display = 'none';
  $('#logo-name').textContent = 'No logo chosen yet.';
  status.textContent = ''; status.className = 'status';
  $('#filerow').classList.add('hide');
  $('#drop').classList.remove('hide');
  $('#controls').classList.add('hide');
  $('#reset').classList.add('hide');
  $('#download').disabled = true;
};

const drop = $('#drop');
drop.addEventListener('dragenter', (e) => { e.preventDefault(); drop.classList.add('is-dragover'); });
drop.addEventListener('dragover', (e) => { e.preventDefault(); drop.classList.add('is-dragover'); });
drop.addEventListener('dragleave', (e) => { if (!drop.contains(e.relatedTarget)) drop.classList.remove('is-dragover'); });
drop.addEventListener('drop', (e) => {
  e.preventDefault(); drop.classList.remove('is-dragover');
  const f = e.dataTransfer.files;
  if (f.length) { file.files = f; file.dispatchEvent(new Event('change', { bubbles: true })); }
});
$('#filerow .file-row-change').onclick = () => file.click();
setFill(sizeSlider); setFill(opacitySlider); setFill(quality);
