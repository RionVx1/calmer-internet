const app = document.querySelector('#tool-app');
const UPLOAD_ICON = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 16V4m0 0 4 4m-4-4-4 4"/><path d="M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3"/></svg>`;
const EMPTY_COMPARE = `<div class="empty-state"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="9" cy="10" r="1.5"/><path d="m5 17 5-5 3 3 2-2 4 4"/></svg><p>Your result will appear here</p></div>`;
app.innerHTML = `
  <div class="file-drop" id="drop">
    <label for="file"><span class="drop-icon">${UPLOAD_ICON}</span><span class="drop-title">Choose a JPG photo or drop it here</span><span class="hint">JPG only · up to 25 MB</span><input id="file" type="file" accept="image/jpeg"/></label>
  </div>
  <div class="file-row hide" id="filerow"><img alt=""><span class="file-row-name"></span><span class="file-row-size"></span><button type="button" class="file-row-change">Change</button></div>
  <p id="status" class="status" role="status"></p>
  <div class="row"><div class="field"><label for="quality">Quality <span id="qval" class="range-value">85%</span></label><input id="quality" type="range" min="10" max="100" value="85"/></div></div>
  <div id="compare" class="result">${EMPTY_COMPARE}</div>
  <div class="actions"><button id="download" disabled>Download compressed JPG</button><button id="reset" class="button secondary hide" type="button">Start over</button></div>`;

const $ = (s) => document.querySelector(s);
const file = $('#file'), status = $('#status'), compare = $('#compare'), quality = $('#quality');
let img = null, origSize = 0, blob = null, url = null;

const bytes = (n) => n < 1024 ? `${n} B` : `${(n / 1024).toFixed(1)} KB`;

function setFill() { quality.style.setProperty('--fill', ((quality.value - quality.min) / (quality.max - quality.min) * 100) + '%'); }

function run() {
  if (!img) return;
  $('#download').disabled = true;
  const c = document.createElement('canvas');
  c.width = img.naturalWidth; c.height = img.naturalHeight;
  c.getContext('2d').drawImage(img, 0, 0);
  c.toBlob((b) => {
    if (!b) { status.textContent = 'This browser cannot create JPG files here.'; status.className = 'status error'; return; }
    blob = b;
    if (url) URL.revokeObjectURL(url);
    url = URL.createObjectURL(b);
    const pct = Math.round((1 - b.size / origSize) * 100);
    const pill = pct > 0 ? `−${pct}%` : pct < 0 ? `+${-pct}%` : '0%';
    compare.innerHTML = `<div class="compare-grid"><div class="compare-col"><span class="compare-label">Original</span><strong>${bytes(origSize)}</strong><span class="compare-meta">${img.width} × ${img.height} px</span></div><span class="compare-pill">${pill}</span><div class="compare-col"><span class="compare-label">Compressed</span><strong>${bytes(b.size)}</strong><span class="compare-meta">JPG · quality ${quality.value}%</span></div></div>`;
    $('#download').disabled = false;
    status.textContent = `Ready at quality ${quality.value}%. Your original file is unchanged.`;
    status.className = 'status success';
  }, 'image/jpeg', Number(quality.value) / 100);
}

file.addEventListener('change', () => {
  const f = file.files[0];
  if (!f) return;
  if (f.type !== 'image/jpeg') { status.textContent = 'This tool compresses JPG photos. Choose a JPG image.'; status.className = 'status error'; file.value = ''; return; }
  if (f.size > 25 * 1024 * 1024) { status.textContent = 'This image is larger than the 25 MB limit.'; status.className = 'status error'; file.value = ''; return; }
  origSize = f.size;
  img = new Image();
  const thumbUrl = URL.createObjectURL(f);
  img.onload = () => {
    const row = $('#filerow');
    row.querySelector('img').src = thumbUrl;
    row.querySelector('.file-row-name').textContent = f.name;
    row.querySelector('.file-row-size').textContent = bytes(f.size);
    row.classList.remove('hide');
    $('#drop').classList.add('hide');
    $('#reset').classList.remove('hide');
    run();
  };
  img.onerror = () => { status.textContent = 'This image could not be opened.'; status.className = 'status error'; };
  img.src = thumbUrl;
});

quality.addEventListener('input', () => { $('#qval').textContent = quality.value + '%'; setFill(); run(); });

$('#download').onclick = () => {
  if (!blob) return;
  const a = document.createElement('a');
  a.href = url;
  a.download = 'image-compressed.jpg';
  a.click();
};

$('#reset').onclick = () => {
  file.value = ''; img = null;
  status.textContent = ''; status.className = 'status';
  compare.innerHTML = EMPTY_COMPARE;
  $('#filerow').classList.add('hide');
  $('#drop').classList.remove('hide');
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
setFill();
