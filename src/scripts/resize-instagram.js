// Resize for Instagram — preset social sizes with Fit / Fill modes.
const PRESETS = [
  { id: 'post', label: 'Square post · 1:1', w: 1080, h: 1080 },
  { id: 'portrait', label: 'Portrait · 4:5', w: 1080, h: 1350 },
  { id: 'story', label: 'Story / Reel · 9:16', w: 1080, h: 1920 },
  { id: 'landscape', label: 'Landscape · 1.91:1', w: 1080, h: 566 },
];
const PRESET_OPTIONS = PRESETS.map((p) => `<option value="${p.id}">${p.label} — ${p.w} × ${p.h}</option>`).join('');

const app = document.querySelector('#tool-app');
const UPLOAD_ICON = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 16V4m0 0 4 4m-4-4-4 4"/><path d="M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3"/></svg>`;
app.innerHTML = `
  <div class="file-drop" id="drop">
    <label for="file"><span class="drop-icon">${UPLOAD_ICON}</span><span class="drop-title">Choose a photo or drop it here</span><span class="hint">JPG, PNG or WebP · up to 25 MB</span><input id="file" type="file" accept="image/jpeg,image/png,image/webp"/></label>
  </div>
  <div class="file-row hide" id="filerow"><img alt=""><span class="file-row-name"></span><span class="file-row-size"></span><button type="button" class="file-row-change">Change</button></div>
  <p id="status" class="status" role="status"></p>
  <canvas id="canvas" class="preview" role="img" aria-label="Resized image preview" style="display:none;max-height:420px"></canvas>
  <div id="controls" class="hide">
    <div class="row">
      <div class="field"><label for="preset">Instagram format</label><select id="preset">${PRESET_OPTIONS}</select></div>
      <div class="field"><label for="format">Output format</label><select id="format"><option value="keep">Keep original</option><option value="image/jpeg">JPG</option><option value="image/png">PNG</option><option value="image/webp">WebP</option></select></div>
      <div class="field"><label for="quality">Quality <span id="qval" class="range-value">90%</span></label><input id="quality" type="range" min="10" max="100" value="90"/></div>
    </div>
    <div class="tool-tabs" role="tablist" aria-label="Resize mode">
      <button type="button" role="tab" data-mode="fit" aria-selected="true">Fit — keep whole photo</button>
      <button type="button" role="tab" data-mode="fill" aria-selected="false">Fill — crop to size</button>
    </div>
    <div class="row">
      <div class="field" id="bg-field"><label for="bg">Background (Fit mode)</label><span class="row"><input id="bg" type="color" value="#ffffff"/><span class="hint" id="bgval">#ffffff</span></span></div>
    </div>
    <p class="hint" id="outsize"></p>
  </div>
  <div class="actions"><button id="download" disabled>Download resized image</button><button id="reset" class="button secondary hide" type="button">Start over</button></div>`;

const $ = (s) => document.querySelector(s);
const file = $('#file'), status = $('#status'), canvas = $('#canvas'), ctx = canvas.getContext('2d');
const presetSel = $('#preset'), format = $('#format'), quality = $('#quality');
let img = null, origType = 'image/jpeg', origSize = 0, mode = 'fit', blob = null, url = null;

const bytes = (n) => n < 1024 ? `${n} B` : `${(n / 1024).toFixed(1)} KB`;
const preset = () => PRESETS.find((p) => p.id === presetSel.value) || PRESETS[0];

function render() {
  if (!img) return;
  const { w: W, h: H } = preset();
  canvas.width = W; canvas.height = H;
  ctx.clearRect(0, 0, W, H);
  const s = mode === 'fit'
    ? Math.min(W / img.naturalWidth, H / img.naturalHeight)
    : Math.max(W / img.naturalWidth, H / img.naturalHeight);
  if (mode === 'fit') { ctx.fillStyle = $('#bg').value; ctx.fillRect(0, 0, W, H); }
  const dw = img.naturalWidth * s, dh = img.naturalHeight * s;
  ctx.drawImage(img, (W - dw) / 2, (H - dh) / 2, dw, dh);
  $('#outsize').textContent = `Output: ${W} × ${H}px · ${preset().label} · ${mode === 'fit' ? 'whole photo with background' : 'cropped to fill'}`;
}

function syncMode() {
  document.querySelectorAll('.tool-tabs button').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.mode === mode)));
  $('#bg-field').classList.toggle('hide', mode !== 'fit');
}

document.querySelectorAll('.tool-tabs button').forEach((b) => {
  b.onclick = () => { mode = b.dataset.mode; syncMode(); render(); };
});
presetSel.onchange = render;
format.onchange = render;
quality.addEventListener('input', () => {
  $('#qval').textContent = quality.value + '%';
  quality.style.setProperty('--fill', ((quality.value - quality.min) / (quality.max - quality.min) * 100) + '%');
});
$('#bg').addEventListener('input', () => { $('#bgval').textContent = $('#bg').value; render(); });

file.addEventListener('change', () => {
  const f = file.files[0];
  if (!f) return;
  if (!f.type.startsWith('image/')) { status.textContent = 'Choose an image file (JPG, PNG or WebP).'; status.className = 'status error'; file.value = ''; return; }
  if (f.size > 25 * 1024 * 1024) { status.textContent = 'This image is larger than the 25 MB limit.'; status.className = 'status error'; file.value = ''; return; }
  origType = f.type || 'image/jpeg'; origSize = f.size;
  img = new Image();
  const thumbUrl = URL.createObjectURL(f);
  img.onload = () => {
    canvas.style.display = '';
    render();
    const row = $('#filerow');
    row.querySelector('img').src = thumbUrl;
    row.querySelector('.file-row-name').textContent = f.name;
    row.querySelector('.file-row-size').textContent = bytes(f.size);
    row.classList.remove('hide');
    $('#drop').classList.add('hide');
    $('#controls').classList.remove('hide');
    $('#reset').classList.remove('hide');
    $('#download').disabled = false;
    status.textContent = `Loaded ${img.naturalWidth} × ${img.naturalHeight}px. Pick a format and mode, then download.`;
    status.className = 'status success';
  };
  img.onerror = () => { status.textContent = 'This image could not be opened.'; status.className = 'status error'; };
  img.src = thumbUrl;
});

$('#download').onclick = () => {
  if (!img) return;
  const mime = format.value === 'keep' ? origType : format.value;
  canvas.toBlob((b) => {
    if (!b) { status.textContent = 'This browser cannot create that format. Choose JPG or PNG.'; status.className = 'status error'; return; }
    blob = b;
    if (url) URL.revokeObjectURL(url);
    url = URL.createObjectURL(b);
    const a = document.createElement('a');
    a.href = url;
    a.download = `instagram-${preset().id}.` + (mime === 'image/jpeg' ? 'jpg' : mime.split('/')[1]);
    a.click();
    const { w, h } = preset();
    status.textContent = `Done: ${w} × ${h}px (${bytes(b.size)}).`;
    status.className = 'status success';
  }, mime, Number(quality.value) / 100);
};

$('#reset').onclick = () => {
  file.value = ''; img = null;
  canvas.style.display = 'none';
  status.textContent = ''; status.className = 'status';
  $('#outsize').textContent = '';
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
syncMode();
