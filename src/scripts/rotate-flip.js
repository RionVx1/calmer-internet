const app = document.querySelector('#tool-app');
const UPLOAD_ICON = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 16V4m0 0 4 4m-4-4-4 4"/><path d="M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3"/></svg>`;
app.innerHTML = `
  <div class="file-drop" id="drop">
    <label for="file"><span class="drop-icon">${UPLOAD_ICON}</span><span class="drop-title">Choose an image or drop it here</span><span class="hint">JPG, PNG or WebP · up to 25 MB</span><input id="file" type="file" accept="image/jpeg,image/png,image/webp"/></label>
  </div>
  <div class="file-row hide" id="filerow"><img alt=""><span class="file-row-name"></span><span class="file-row-size"></span><button type="button" class="file-row-change">Change</button></div>
  <p id="status" class="status" role="status"></p>
  <canvas id="canvas" class="preview" role="img" aria-label="Rotated image preview" style="display:none;max-height:420px"></canvas>
  <div id="controls" class="hide">
    <div class="toolbar">
      <button type="button" id="rot-left">⟲ Rotate left</button>
      <button type="button" id="rot-right">Rotate right ⟳</button>
      <button type="button" id="flip-h">Flip horizontal</button>
      <button type="button" id="flip-v">Flip vertical</button>
      <button type="button" id="reset-transform">Reset</button>
    </div>
    <div class="row">
      <div class="field"><label for="format">Output format</label><select id="format"><option value="keep">Keep original</option><option value="image/jpeg">JPG</option><option value="image/png">PNG</option><option value="image/webp">WebP</option></select></div>
      <div class="field"><label for="quality">Quality <span id="qval" class="range-value">92%</span></label><input id="quality" type="range" min="10" max="100" value="92"/></div>
    </div>
    <p class="hint">Quality only affects JPG and WebP output.</p>
  </div>
  <div class="actions"><button id="download" disabled>Download image</button><button id="reset" class="button secondary hide" type="button">Start over</button></div>`;

const $ = (s) => document.querySelector(s);
const file = $('#file'), status = $('#status'), canvas = $('#canvas'), ctx = canvas.getContext('2d');
const format = $('#format'), quality = $('#quality');
let img = null, origType = 'image/jpeg', rot = 0, flipH = false, flipV = false, blob = null, url = null;

const bytes = (n) => n < 1024 ? `${n} B` : `${(n / 1024).toFixed(1)} KB`;
const fmtName = (m) => ({ 'image/jpeg': 'JPG', 'image/png': 'PNG', 'image/webp': 'WebP' }[m] || m);
const swapped = () => rot % 2 === 1;

function outDims() {
  if (!img) return { w: 0, h: 0 };
  return swapped() ? { w: img.naturalHeight, h: img.naturalWidth } : { w: img.naturalWidth, h: img.naturalHeight };
}

// Draws img onto target ctx with the current rotation/flip, filling w×h.
function drawTransformed(targetCtx, w, h) {
  targetCtx.save();
  targetCtx.translate(w / 2, h / 2);
  targetCtx.rotate((rot * Math.PI) / 2);
  targetCtx.scale(flipH ? -1 : 1, flipV ? -1 : 1);
  targetCtx.drawImage(img, -img.naturalWidth / 2, -img.naturalHeight / 2);
  targetCtx.restore();
}

function drawPreview() {
  if (!img) return;
  const { w, h } = outDims();
  canvas.width = w; canvas.height = h;
  ctx.clearRect(0, 0, w, h);
  drawTransformed(ctx, w, h);
}

function describe() {
  const parts = [];
  if (rot) parts.push(`rotated ${rot * 90}°`);
  if (flipH) parts.push('flipped horizontally');
  if (flipV) parts.push('flipped vertically');
  return parts.length ? parts.join(', ') : 'no changes yet';
}

function apply() { drawPreview(); status.textContent = `Preview: ${describe()}.`; status.className = 'status success'; }

$('#rot-left').onclick = () => { rot = (rot + 3) % 4; apply(); };
$('#rot-right').onclick = () => { rot = (rot + 1) % 4; apply(); };
$('#flip-h').onclick = () => { flipH = !flipH; apply(); };
$('#flip-v').onclick = () => { flipV = !flipV; apply(); };
$('#reset-transform').onclick = () => { rot = 0; flipH = false; flipV = false; apply(); };
quality.addEventListener('input', () => {
  $('#qval').textContent = quality.value + '%';
  quality.style.setProperty('--fill', ((quality.value - quality.min) / (quality.max - quality.min) * 100) + '%');
});

file.addEventListener('change', () => {
  const f = file.files[0];
  if (!f) return;
  if (!f.type.startsWith('image/')) { status.textContent = 'Choose an image file (JPG, PNG or WebP).'; status.className = 'status error'; file.value = ''; return; }
  if (f.size > 25 * 1024 * 1024) { status.textContent = 'This image is larger than the 25 MB limit.'; status.className = 'status error'; file.value = ''; return; }
  origType = f.type || 'image/jpeg';
  rot = 0; flipH = false; flipV = false;
  img = new Image();
  const thumbUrl = URL.createObjectURL(f);
  img.onload = () => {
    canvas.style.display = '';
    drawPreview();
    const row = $('#filerow');
    row.querySelector('img').src = thumbUrl;
    row.querySelector('.file-row-name').textContent = f.name;
    row.querySelector('.file-row-size').textContent = bytes(f.size);
    row.classList.remove('hide');
    $('#drop').classList.add('hide');
    $('#controls').classList.remove('hide');
    $('#reset').classList.remove('hide');
    $('#download').disabled = false;
    status.textContent = 'Loaded. Use the buttons to rotate or flip, then download.';
    status.className = 'status success';
  };
  img.onerror = () => { status.textContent = 'This image could not be opened.'; status.className = 'status error'; };
  img.src = thumbUrl;
});

$('#download').onclick = () => {
  if (!img) return;
  const { w, h } = outDims();
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  drawTransformed(c.getContext('2d'), w, h);
  const mime = format.value === 'keep' ? origType : format.value;
  c.toBlob((b) => {
    if (!b) { status.textContent = 'This browser cannot create that format. Choose JPG or PNG.'; status.className = 'status error'; return; }
    blob = b;
    if (url) URL.revokeObjectURL(url);
    url = URL.createObjectURL(b);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'image-rotated.' + (b.type === 'image/jpeg' ? 'jpg' : (b.type.split('/')[1] || 'jpg'));
    a.click();
    status.textContent = `Done: ${w} × ${h}px, ${fmtName(mime)} (${bytes(b.size)}).`;
    status.className = 'status success';
  }, mime, Number(quality.value) / 100);
};

$('#reset').onclick = () => {
  file.value = ''; img = null; rot = 0; flipH = false; flipV = false;
  canvas.style.display = 'none';
  status.textContent = ''; status.className = 'status';
  $('#filerow').classList.add('hide');
  $('#drop').classList.remove('hide');
  $('#controls').classList.add('hide');
  $('#reset').classList.add('hide');
  $('#download').disabled = true;
  if (url) URL.revokeObjectURL(url);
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
quality.style.setProperty('--fill', ((quality.value - quality.min) / (quality.max - quality.min) * 100) + '%');
