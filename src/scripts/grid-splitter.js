import { zipSync } from 'fflate';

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
    <div class="tool-tabs" role="tablist" aria-label="Grid size">
      <button type="button" role="tab" data-cols="3" data-rows="3" aria-selected="true">3 × 3 — 9 tiles</button>
      <button type="button" role="tab" data-cols="3" data-rows="2" aria-selected="false">3 × 2 — 6 tiles</button>
      <button type="button" role="tab" data-cols="3" data-rows="1" aria-selected="false">3 × 1 — 3 tiles</button>
    </div>
    <p class="hint">The photo is centre-cropped to fit the grid. Post the tiles in the numbered order below — tile 1 first (bottom-right), tile 9 last (top-left) — because Instagram shows your newest post first, so the grid only reads correctly in that order.</p>
    <div id="tiles" class="tile-list"></div>
  </div>
  <div class="actions"><button id="download-all" disabled>Download all tiles (.zip)</button><button id="reset" class="button secondary hide" type="button">Start over</button></div>`;

const $ = (s) => document.querySelector(s);
const file = $('#file'), status = $('#status'), canvas = $('#canvas'), ctx = canvas.getContext('2d');
let img = null, origName = 'photo';
let cols = 3, rows = 3;
// Centre-crop rectangle for the current grid, in source-image pixels.
let crop = null;

const bytes = (n) => n < 1024 ? `${n} B` : `${(n / 1024).toFixed(1)} KB`;
// Post order: tile 1 is the bottom-right cell, tile N the top-left cell.
const cellForPost = (n) => {
  const i = n - 1;
  return { row: rows - 1 - Math.floor(i / cols), col: cols - 1 - (i % cols) };
};
const postForCell = (row, col) => (rows - 1 - row) * cols + (cols - col);

function computeCrop() {
  if (!img) return;
  const targetAspect = cols / rows;
  const imgAspect = img.naturalWidth / img.naturalHeight;
  let w, h;
  if (imgAspect > targetAspect) { h = img.naturalHeight; w = h * targetAspect; }
  else { w = img.naturalWidth; h = w / targetAspect; }
  crop = { x: (img.naturalWidth - w) / 2, y: (img.naturalHeight - h) / 2, w, h };
}

function drawPreview() {
  if (!img || !crop) return;
  const scale = Math.min(1, 900 / crop.w);
  canvas.width = Math.round(crop.w * scale);
  canvas.height = Math.round(crop.h * scale);
  ctx.drawImage(img, crop.x, crop.y, crop.w, crop.h, 0, 0, canvas.width, canvas.height);
  const tw = canvas.width / cols, th = canvas.height / rows;
  // Grid lines.
  ctx.strokeStyle = 'rgba(255,255,255,0.9)';
  ctx.lineWidth = 2;
  for (let c = 1; c < cols; c++) { ctx.beginPath(); ctx.moveTo(c * tw, 0); ctx.lineTo(c * tw, canvas.height); ctx.stroke(); }
  for (let r = 1; r < rows; r++) { ctx.beginPath(); ctx.moveTo(0, r * th); ctx.lineTo(canvas.width, r * th); ctx.stroke(); }
  // Post-order number in each cell.
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const px = Math.max(14, Math.min(48, tw * 0.28));
  ctx.font = `700 ${px}px Inter, sans-serif`;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const n = postForCell(r, c);
      const cx = (c + 0.5) * tw, cy = (r + 0.5) * th;
      ctx.lineWidth = Math.max(3, px / 8);
      ctx.strokeStyle = 'rgba(16,42,34,0.85)';
      ctx.lineJoin = 'round';
      ctx.strokeText(String(n), cx, cy);
      ctx.fillStyle = '#fff';
      ctx.fillText(String(n), cx, cy);
    }
  }
}

function tileCanvas(n) {
  const { row, col } = cellForPost(n);
  const tw = crop.w / cols, th = crop.h / rows;
  const c = document.createElement('canvas');
  c.width = Math.round(tw); c.height = Math.round(th);
  c.getContext('2d').drawImage(img, crop.x + col * tw, crop.y + row * th, tw, th, 0, 0, c.width, c.height);
  return c;
}

const toBlobP = (c) => new Promise((res) => c.toBlob(res, 'image/png'));

async function buildTiles() {
  const tiles = $('#tiles');
  tiles.innerHTML = '';
  const total = cols * rows;
  for (let n = 1; n <= total; n++) {
    const c = tileCanvas(n);
    const thumb = document.createElement('canvas');
    const ts = 150;
    thumb.width = ts; thumb.height = ts;
    thumb.getContext('2d').drawImage(c, 0, 0, ts, ts);
    const item = document.createElement('div');
    item.className = 'tile-item';
    const label = n === total ? `Tile ${n} — post last (top-left)` : `Tile ${n} — post #${n}`;
    item.innerHTML = `<img alt="Tile ${n} of ${total}"><span class="tile-label">${label}</span><button type="button" class="button secondary" data-tile="${n}">Download PNG</button>`;
    item.querySelector('img').src = thumb.toDataURL('image/png');
    tiles.appendChild(item);
  }
}

function refresh() {
  computeCrop();
  drawPreview();
  buildTiles();
}

document.querySelectorAll('.tool-tabs button').forEach((b) => {
  b.addEventListener('click', () => {
    cols = Number(b.dataset.cols); rows = Number(b.dataset.rows);
    document.querySelectorAll('.tool-tabs button').forEach((x) => x.setAttribute('aria-selected', String(x === b)));
    refresh();
  });
});

$('#tiles').addEventListener('click', async (e) => {
  const btn = e.target.closest('button[data-tile]');
  if (!btn || !img) return;
  const n = Number(btn.dataset.tile);
  const blob = await toBlobP(tileCanvas(n));
  if (!blob) { status.textContent = 'This browser cannot create a PNG tile.'; status.className = 'status error'; return; }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `grid-${n}.png`;
  a.click();
  status.textContent = `Tile ${n} downloaded (grid-${n}.png).`;
  status.className = 'status success';
});

$('#download-all').onclick = async () => {
  if (!img) return;
  const btn = $('#download-all');
  btn.disabled = true;
  status.textContent = 'Building your ZIP…';
  status.className = 'status';
  try {
    const total = cols * rows;
    const entries = {};
    for (let n = 1; n <= total; n++) {
      const blob = await toBlobP(tileCanvas(n));
      if (!blob) throw new Error('PNG export failed');
      entries[`grid-${n}.png`] = new Uint8Array(await blob.arrayBuffer());
    }
    const zip = zipSync(entries, { level: 6 });
    const blob = new Blob([zip], { type: 'application/zip' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'instagram-grid.zip';
    a.click();
    status.textContent = `Done: ${total} tiles in instagram-grid.zip (${bytes(blob.size)}). Post tile 1 first, tile ${total} last.`;
    status.className = 'status success';
  } catch (_) {
    status.textContent = 'The ZIP could not be built — download the tiles one by one instead.';
    status.className = 'status error';
  }
  btn.disabled = false;
};

file.addEventListener('change', () => {
  const f = file.files[0];
  if (!f) return;
  if (!f.type.startsWith('image/')) { status.textContent = 'Choose an image file (JPG, PNG or WebP).'; status.className = 'status error'; file.value = ''; return; }
  if (f.size > 25 * 1024 * 1024) { status.textContent = 'This image is larger than the 25 MB limit.'; status.className = 'status error'; file.value = ''; return; }
  origName = f.name.replace(/\.[^.]+$/, '') || 'photo';
  img = new Image();
  const url = URL.createObjectURL(f);
  img.onload = () => {
    canvas.style.display = '';
    refresh();
    const row = $('#filerow');
    row.querySelector('img').src = url;
    row.querySelector('.file-row-name').textContent = f.name;
    row.querySelector('.file-row-size').textContent = bytes(f.size);
    row.classList.remove('hide');
    $('#drop').classList.add('hide');
    $('#controls').classList.remove('hide');
    $('#reset').classList.remove('hide');
    $('#download-all').disabled = false;
    status.textContent = `Loaded: ${img.naturalWidth} × ${img.naturalHeight}px. Pick a grid size, then download the tiles in post order.`;
    status.className = 'status success';
  };
  img.onerror = () => { status.textContent = 'This image could not be opened.'; status.className = 'status error'; };
  img.src = url;
});

$('#reset').onclick = () => {
  file.value = ''; img = null; crop = null;
  canvas.style.display = 'none';
  $('#tiles').innerHTML = '';
  status.textContent = ''; status.className = 'status';
  $('#filerow').classList.add('hide');
  $('#drop').classList.remove('hide');
  $('#controls').classList.add('hide');
  $('#reset').classList.add('hide');
  $('#download-all').disabled = true;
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
