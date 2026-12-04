const app = document.querySelector('#tool-app');
const UPLOAD_ICON = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 16V4m0 0 4 4m-4-4-4 4"/><path d="M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3"/></svg>`;
app.innerHTML = `
  <div class="file-drop" id="drop">
    <label for="file"><span class="drop-icon">${UPLOAD_ICON}</span><span class="drop-title">Choose a photo or drop it here</span><span class="hint">JPG, PNG or WebP · up to 25 MB</span><input id="file" type="file" accept="image/jpeg,image/png,image/webp"/></label>
  </div>
  <div class="file-row hide" id="filerow"><img alt=""><span class="file-row-name"></span><span class="file-row-size"></span><button type="button" class="file-row-change">Change</button></div>
  <p id="status" class="status" role="status"></p>
  <canvas id="canvas" class="preview" tabindex="0" role="img" aria-label="Photo with your text. Drag the text to move it, or use arrow keys." style="display:none;max-height:420px;touch-action:none;cursor:grab"></canvas>
  <div id="controls" class="hide">
    <div class="field"><label for="text">Your text</label><input id="text" type="text" value="Your text here" maxlength="80" placeholder="Type your text…"/></div>
    <div class="row">
      <div class="field"><label for="font">Font</label><select id="font"><option value="Inter, sans-serif">Sans — Inter</option><option value="Georgia, serif">Serif — Georgia</option><option value="'Instrument Serif', Georgia, serif">Elegant serif — italic</option><option value="ui-monospace, monospace">Mono</option></select></div>
      <div class="field"><label for="size">Text size <span id="sizeval" class="range-value">10%</span></label><input id="size" type="range" min="4" max="30" value="10"/></div>
      <div class="field"><label for="color">Colour</label><span class="row"><input id="color" type="color" value="#ffffff"/><span class="hint" id="colorval">#ffffff</span></span></div>
    </div>
    <div class="toolbar">
      <button type="button" id="pos-top">Top</button>
      <button type="button" id="pos-center">Centre</button>
      <button type="button" id="pos-bottom">Bottom</button>
      <label><input type="checkbox" id="stroke" checked/> Dark outline (readable on any photo)</label>
    </div>
    <div class="row">
      <div class="field"><label for="format">Download as</label><select id="format"><option value="image/jpeg">JPG</option><option value="image/png">PNG</option></select></div>
      <div class="field" id="quality-field"><label for="quality">Quality <span id="qval" class="range-value">92%</span></label><input id="quality" type="range" min="10" max="100" value="92"/></div>
    </div>
    <p class="hint">Drag the text on the photo to move it, or use the arrow keys. Long text shrinks automatically to fit.</p>
  </div>
  <div class="actions"><button id="download" disabled>Download photo with text</button><button id="reset" class="button secondary hide" type="button">Start over</button></div>`;

const $ = (s) => document.querySelector(s);
const file = $('#file'), status = $('#status'), canvas = $('#canvas'), ctx = canvas.getContext('2d');
const textInput = $('#text'), fontSel = $('#font'), sizeSlider = $('#size'), colorInput = $('#color');
const strokeBox = $('#stroke'), format = $('#format'), quality = $('#quality');
let img = null, origType = 'image/jpeg', dragging = false;
// Text position as fractions of the canvas (0–1), so it survives any size.
const text = { x: 0.5, y: 0.5 };

const bytes = (n) => n < 1024 ? `${n} B` : `${(n / 1024).toFixed(1)} KB`;
const fmtName = (m) => ({ 'image/jpeg': 'JPG', 'image/png': 'PNG' }[m] || m);

function fontPx() { return (Number(sizeSlider.value) / 100) * canvas.width; }

function drawText(targetCtx, w, h) {
  const t = textInput.value.trim();
  if (!t) return;
  let px = fontPx();
  const family = fontSel.value;
  const italic = family.includes('Instrument Serif') ? 'italic ' : '';
  targetCtx.save();
  targetCtx.textAlign = 'center';
  targetCtx.textBaseline = 'middle';
  // Shrink the text until it fits 90% of the width.
  const setFont = (size) => { targetCtx.font = `${italic}600 ${size}px ${family}`; };
  setFont(px);
  const maxW = w * 0.9;
  const measured = targetCtx.measureText(t).width;
  if (measured > maxW) { px = Math.max(8, px * maxW / measured); setFont(px); }
  const cx = text.x * w, cy = text.y * h;
  if (strokeBox.checked) {
    targetCtx.lineWidth = Math.max(2, px / 12);
    targetCtx.strokeStyle = 'rgba(16,42,34,0.85)';
    targetCtx.lineJoin = 'round';
    targetCtx.strokeText(t, cx, cy);
  }
  targetCtx.fillStyle = colorInput.value;
  targetCtx.fillText(t, cx, cy);
  targetCtx.restore();
}

function draw() {
  if (!img) return;
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  drawText(ctx, canvas.width, canvas.height);
}

function setFill(el) { el.style.setProperty('--fill', ((el.value - el.min) / (el.max - el.min) * 100) + '%'); }
function refresh() { draw(); }

textInput.addEventListener('input', refresh);
fontSel.onchange = refresh;
sizeSlider.addEventListener('input', () => { $('#sizeval').textContent = sizeSlider.value + '%'; setFill(sizeSlider); refresh(); });
colorInput.addEventListener('input', () => { $('#colorval').textContent = colorInput.value; refresh(); });
strokeBox.onchange = refresh;
format.onchange = () => { $('#quality-field').classList.toggle('hide', format.value !== 'image/jpeg'); };
quality.addEventListener('input', () => { $('#qval').textContent = quality.value + '%'; setFill(quality); });

$('#pos-top').onclick = () => { text.y = 0.1; draw(); };
$('#pos-center').onclick = () => { text.y = 0.5; draw(); };
$('#pos-bottom').onclick = () => { text.y = 0.9; draw(); };

function toFraction(e) {
  const rect = canvas.getBoundingClientRect();
  return {
    x: Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width)),
    y: Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height)),
  };
}
canvas.addEventListener('pointerdown', (e) => {
  if (!img) return;
  e.preventDefault();
  canvas.setPointerCapture(e.pointerId);
  const p = toFraction(e);
  text.x = p.x; text.y = p.y;
  draw();
  dragging = true;
});
canvas.addEventListener('pointermove', (e) => {
  if (!dragging) return;
  const p = toFraction(e);
  text.x = p.x; text.y = p.y;
  draw();
});
canvas.addEventListener('pointerup', () => { dragging = false; });
canvas.addEventListener('pointercancel', () => { dragging = false; });
canvas.addEventListener('keydown', (e) => {
  if (!img) return;
  const step = e.shiftKey ? 0.05 : 0.01;
  if (e.key === 'ArrowLeft') { text.x = Math.max(0, text.x - step); e.preventDefault(); }
  else if (e.key === 'ArrowRight') { text.x = Math.min(1, text.x + step); e.preventDefault(); }
  else if (e.key === 'ArrowUp') { text.y = Math.max(0, text.y - step); e.preventDefault(); }
  else if (e.key === 'ArrowDown') { text.y = Math.min(1, text.y + step); e.preventDefault(); }
  else return;
  draw();
});

file.addEventListener('change', () => {
  const f = file.files[0];
  if (!f) return;
  if (!f.type.startsWith('image/')) { status.textContent = 'Choose an image file (JPG, PNG or WebP).'; status.className = 'status error'; file.value = ''; return; }
  if (f.size > 25 * 1024 * 1024) { status.textContent = 'This image is larger than the 25 MB limit.'; status.className = 'status error'; file.value = ''; return; }
  origType = f.type || 'image/jpeg';
  text.x = 0.5; text.y = 0.5;
  img = new Image();
  const thumbUrl = URL.createObjectURL(f);
  img.onload = () => {
    canvas.width = img.naturalWidth; canvas.height = img.naturalHeight;
    canvas.style.display = '';
    draw();
    const row = $('#filerow');
    row.querySelector('img').src = thumbUrl;
    row.querySelector('.file-row-name').textContent = f.name;
    row.querySelector('.file-row-size').textContent = bytes(f.size);
    row.classList.remove('hide');
    $('#drop').classList.add('hide');
    $('#controls').classList.remove('hide');
    $('#reset').classList.remove('hide');
    $('#download').disabled = false;
    status.textContent = 'Loaded. Type your text and drag it into place, then download.';
    status.className = 'status success';
  };
  img.onerror = () => { status.textContent = 'This image could not be opened.'; status.className = 'status error'; };
  img.src = thumbUrl;
});

$('#download').onclick = () => {
  if (!img) return;
  if (!textInput.value.trim()) { status.textContent = 'Type some text first.'; status.className = 'status error'; textInput.focus(); return; }
  const c = document.createElement('canvas');
  c.width = img.naturalWidth; c.height = img.naturalHeight;
  const cctx = c.getContext('2d');
  cctx.drawImage(img, 0, 0);
  drawText(cctx, c.width, c.height);
  const mime = format.value;
  c.toBlob((b) => {
    if (!b) { status.textContent = 'This browser cannot create that format. Choose JPG.'; status.className = 'status error'; return; }
    const a = document.createElement('a');
    a.href = URL.createObjectURL(b);
    a.download = 'photo-with-text.' + (mime === 'image/jpeg' ? 'jpg' : 'png');
    a.click();
    status.textContent = `Done: ${c.width} × ${c.height}px, ${fmtName(mime)} (${bytes(b.size)}).`;
    status.className = 'status success';
  }, mime, mime === 'image/jpeg' ? Number(quality.value) / 100 : undefined);
};

$('#reset').onclick = () => {
  file.value = ''; img = null;
  canvas.style.display = 'none';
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
setFill(sizeSlider); setFill(quality);
