const app = document.querySelector('#tool-app');
const UPLOAD_ICON = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 16V4m0 0 4 4m-4-4-4 4"/><path d="M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3"/></svg>`;
app.innerHTML = `
  <div class="file-drop" id="drop">
    <label for="file"><span class="drop-icon">${UPLOAD_ICON}</span><span class="drop-title">Choose an image or drop it here</span><span class="hint">JPG, PNG or WebP · up to 25 MB</span><input id="file" type="file" accept="image/jpeg,image/png,image/webp"/></label>
  </div>
  <div class="file-row hide" id="filerow"><img alt=""><span class="file-row-name"></span><span class="file-row-size"></span><button type="button" class="file-row-change">Change</button></div>
  <p id="status" class="status" role="status"></p>
  <canvas id="canvas" class="preview" tabindex="0" role="img" aria-label="Circle crop preview. Drag the circle to move it, use the size slider to resize it, or use arrow keys to move it." style="display:none;max-height:420px;touch-action:none;cursor:grab"></canvas>
  <div id="controls" class="hide">
    <div class="row">
      <div class="field"><label for="size">Circle size <span id="sizeval" class="range-value">100%</span></label><input id="size" type="range" min="20" max="100" value="100"/></div>
      <div class="field"><label for="format">Output</label><select id="format"><option value="image/png">PNG · transparent background</option><option value="image/jpeg">JPG · white background</option></select></div>
      <div class="field hide" id="quality-field"><label for="quality">Quality <span id="qval" class="range-value">92%</span></label><input id="quality" type="range" min="10" max="100" value="92"/></div>
    </div>
    <div class="toolbar"><button type="button" id="fit">Fit largest circle</button><button type="button" id="center">Centre circle</button></div>
  </div>
  <div class="actions"><button id="download" disabled>Download circle image</button><button id="reset" class="button secondary hide" type="button">Start over</button></div>`;

const $ = (s) => document.querySelector(s);
const file = $('#file'), status = $('#status'), canvas = $('#canvas'), ctx = canvas.getContext('2d');
const sizeSlider = $('#size'), format = $('#format'), quality = $('#quality');
let img = null, fileType = '', circle = null, blob = null, url = null, dragging = false;

const bytes = (n) => n < 1024 ? `${n} B` : `${(n / 1024).toFixed(1)} KB`;
const maxR = () => Math.min(canvas.width, canvas.height) / 2;

function clampCircle() {
  if (!circle) return;
  circle.r = Math.max(10, Math.min(circle.r, maxR(), circle.cx, canvas.width - circle.cx, circle.cy, canvas.height - circle.cy));
  circle.cx = Math.max(circle.r, Math.min(canvas.width - circle.r, circle.cx));
  circle.cy = Math.max(circle.r, Math.min(canvas.height - circle.r, circle.cy));
}

function draw() {
  if (!img || !circle) return;
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, canvas.width, canvas.height);
  ctx.arc(circle.cx, circle.cy, circle.r, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(16,42,34,0.55)';
  ctx.fill('evenodd');
  ctx.restore();
  ctx.beginPath();
  ctx.arc(circle.cx, circle.cy, circle.r, 0, Math.PI * 2);
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(circle.cx, circle.cy, 4, 0, Math.PI * 2);
  ctx.fillStyle = '#ffffff';
  ctx.fill();
}

function setFill(el) { el.style.setProperty('--fill', ((el.value - el.min) / (el.max - el.min) * 100) + '%'); }

function toPointer(e) {
  const rect = canvas.getBoundingClientRect();
  return {
    x: (e.clientX - rect.left) * canvas.width / rect.width,
    y: (e.clientY - rect.top) * canvas.height / rect.height,
  };
}

canvas.addEventListener('pointerdown', (e) => {
  if (!circle) return;
  e.preventDefault();
  canvas.setPointerCapture(e.pointerId);
  const p = toPointer(e);
  circle.cx = p.x; circle.cy = p.y;
  clampCircle(); draw();
  dragging = true;
});
canvas.addEventListener('pointermove', (e) => {
  if (!dragging || !circle) return;
  const p = toPointer(e);
  circle.cx = p.x; circle.cy = p.y;
  clampCircle(); draw();
});
canvas.addEventListener('pointerup', () => { dragging = false; });
canvas.addEventListener('pointercancel', () => { dragging = false; });
canvas.addEventListener('keydown', (e) => {
  if (!circle) return;
  const step = e.shiftKey ? 20 : 5;
  if (e.key === 'ArrowLeft') { circle.cx -= step; e.preventDefault(); }
  else if (e.key === 'ArrowRight') { circle.cx += step; e.preventDefault(); }
  else if (e.key === 'ArrowUp') { circle.cy -= step; e.preventDefault(); }
  else if (e.key === 'ArrowDown') { circle.cy += step; e.preventDefault(); }
  else return;
  clampCircle(); draw();
});

sizeSlider.addEventListener('input', () => {
  $('#sizeval').textContent = sizeSlider.value + '%';
  setFill(sizeSlider);
  if (!circle) return;
  circle.r = maxR() * Number(sizeSlider.value) / 100;
  clampCircle(); draw();
});
$('#fit').onclick = () => {
  if (!circle) return;
  circle.cx = canvas.width / 2; circle.cy = canvas.height / 2;
  circle.r = maxR();
  sizeSlider.value = 100; $('#sizeval').textContent = '100%'; setFill(sizeSlider);
  draw();
};
$('#center').onclick = () => {
  if (!circle) return;
  circle.cx = canvas.width / 2; circle.cy = canvas.height / 2;
  clampCircle(); draw();
};
format.onchange = () => {
  $('#quality-field').classList.toggle('hide', format.value !== 'image/jpeg');
};
quality.addEventListener('input', () => { $('#qval').textContent = quality.value + '%'; setFill(quality); });

file.addEventListener('change', () => {
  const f = file.files[0];
  if (!f) return;
  if (!f.type.startsWith('image/')) { status.textContent = 'Choose an image file (JPG, PNG or WebP).'; status.className = 'status error'; file.value = ''; return; }
  if (f.size > 25 * 1024 * 1024) { status.textContent = 'This image is larger than the 25 MB limit.'; status.className = 'status error'; file.value = ''; return; }
  fileType = f.type;
  img = new Image();
  const thumbUrl = URL.createObjectURL(f);
  img.onload = () => {
    canvas.width = img.naturalWidth; canvas.height = img.naturalHeight;
    canvas.style.display = '';
    circle = { cx: canvas.width / 2, cy: canvas.height / 2, r: maxR() };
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
    status.textContent = 'Drag the circle to frame your subject, then download.';
    status.className = 'status success';
  };
  img.onerror = () => { status.textContent = 'This image could not be opened.'; status.className = 'status error'; };
  img.src = thumbUrl;
});

$('#download').onclick = () => {
  if (!img || !circle) return;
  const d = Math.max(2, Math.round(circle.r * 2));
  const c = document.createElement('canvas');
  c.width = d; c.height = d;
  const cctx = c.getContext('2d');
  const mime = format.value;
  if (mime === 'image/jpeg') { cctx.fillStyle = '#ffffff'; cctx.fillRect(0, 0, d, d); }
  cctx.save();
  cctx.beginPath();
  cctx.arc(d / 2, d / 2, d / 2, 0, Math.PI * 2);
  cctx.clip();
  cctx.drawImage(img, Math.round(d / 2 - circle.cx), Math.round(d / 2 - circle.cy), canvas.width, canvas.height);
  cctx.restore();
  c.toBlob((b) => {
    if (!b) { status.textContent = 'This browser cannot create that format. Choose PNG.'; status.className = 'status error'; return; }
    blob = b;
    if (url) URL.revokeObjectURL(url);
    url = URL.createObjectURL(b);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'image-circle.' + (mime === 'image/jpeg' ? 'jpg' : 'png');
    a.click();
    status.textContent = `Done: ${d} × ${d}px circle (${bytes(b.size)}).`;
    status.className = 'status success';
  }, mime, mime === 'image/jpeg' ? Number(quality.value) / 100 : undefined);
};

$('#reset').onclick = () => {
  file.value = ''; img = null; circle = null;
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
setFill(sizeSlider); setFill(quality);
