const app = document.querySelector('#tool-app');
app.innerHTML = `
  <div class="file-drop" id="drop">
    <label for="file"><span class="drop-icon"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 16V4m0 0 4 4m-4-4-4 4"/><path d="M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3"/></svg></span><span class="drop-title">Choose an image or drop it here</span><span id="file-hint" class="hint">JPG, PNG or WebP · up to 25 MB</span><input id="file" type="file" accept="image/jpeg,image/png,image/webp" aria-describedby="file-hint"></label>
  </div>
  <div class="file-row hide" id="filerow"><img alt=""><span class="file-row-name"></span><span class="file-row-size"></span><button type="button" class="file-row-change">Change</button></div>
  <p id="status" class="status" role="status" aria-live="polite"></p>
  <div class="toolbar">
    <label for="ratio">Crop ratio</label>
    <select id="ratio" aria-label="Crop aspect ratio">
      <option value="free">Free</option>
      <option value="1">1:1</option>
      <option value="1.3333333333">4:3</option>
      <option value="1.7777777778">16:9</option>
    </select>
    <button id="reset" type="button" class="button secondary hide">Reset</button>
  </div>
  <div id="crop-empty" class="empty-state"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="9" cy="10" r="1.5"/><path d="m5 17 5-5 3 3 2-2 4 4"/></svg><p>Choose an image to start cropping</p></div>
  <canvas id="canvas" class="preview" tabindex="0" role="img" aria-label="Image crop selection. Use pointer or touch to move and resize the selection. Use arrow keys to move; Shift plus arrow keys to resize." style="display:none;max-height:420px;touch-action:none;cursor:crosshair"></canvas>
  <p class="hint">Drag across the photo to select a crop area. Drag inside the selection to move it, or drag a visible handle to resize. Keyboard: focus the preview and use arrow keys to move; hold Shift with an arrow key to resize.</p>
  <button id="save" type="button" disabled>Download crop</button>
`;

const $ = (selector) => document.querySelector(selector);
const fileInput = $('#file');
const canvas = $('#canvas');
const ctx = canvas.getContext('2d');
const status = $('#status');
const ratioInput = $('#ratio');
const saveButton = $('#save');
const MAX_FILE_SIZE = 25 * 1024 * 1024;
const ALLOWED_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const HANDLE_SIZE = 12;
let source = null;
let sourceWidth = 0;
let sourceHeight = 0;
let selection = null;
let pointerAction = null;
let activeObjectUrl = null;

function announce(message, success = false) {
  status.textContent = message;
  status.className = success ? 'status success' : 'status';
}

function currentRatio() {
  return ratioInput.value === 'free' ? null : Number(ratioInput.value);
}

function largestSelection() {
  const ratio = currentRatio();
  if (!ratio) return { x: 0, y: 0, w: canvas.width, h: canvas.height };
  let w = canvas.width;
  let h = w / ratio;
  if (h > canvas.height) {
    h = canvas.height;
    w = h * ratio;
  }
  return { x: (canvas.width - w) / 2, y: (canvas.height - h) / 2, w, h };
}

function getHandles(box) {
  const midX = box.x + box.w / 2;
  const midY = box.y + box.h / 2;
  return {
    nw: [box.x, box.y], n: [midX, box.y], ne: [box.x + box.w, box.y],
    e: [box.x + box.w, midY], se: [box.x + box.w, box.y + box.h],
    s: [midX, box.y + box.h], sw: [box.x, box.y + box.h], w: [box.x, midY]
  };
}

function draw() {
  if (!source || !canvas.width || !canvas.height) return;
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
  if (!selection) return;

  const box = selection;
  ctx.save();
  ctx.fillStyle = 'rgba(8, 20, 16, 0.45)';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.clearRect(box.x, box.y, box.w, box.h);
  ctx.drawImage(source,
    box.x / canvas.width * sourceWidth,
    box.y / canvas.height * sourceHeight,
    box.w / canvas.width * sourceWidth,
    box.h / canvas.height * sourceHeight,
    box.x, box.y, box.w, box.h);
  ctx.strokeStyle = '#fff';
  ctx.lineWidth = 2;
  ctx.strokeRect(box.x, box.y, box.w, box.h);
  for (const [x, y] of Object.values(getHandles(box))) {
    const half = HANDLE_SIZE / 2;
    const left = Math.max(1, Math.min(canvas.width - HANDLE_SIZE - 1, x - half));
    const top = Math.max(1, Math.min(canvas.height - HANDLE_SIZE - 1, y - half));
    ctx.fillStyle = '#fff';
    ctx.fillRect(left, top, HANDLE_SIZE, HANDLE_SIZE);
    ctx.strokeStyle = '#15372d';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(left, top, HANDLE_SIZE, HANDLE_SIZE);
  }
  ctx.restore();
}

function pointerPosition(event) {
  const rect = canvas.getBoundingClientRect();
  return {
    x: Math.max(0, Math.min(canvas.width, (event.clientX - rect.left) * canvas.width / rect.width)),
    y: Math.max(0, Math.min(canvas.height, (event.clientY - rect.top) * canvas.height / rect.height))
  };
}

function hitHandle(point) {
  if (!selection) return null;
  const handles = getHandles(selection);
  for (const [name, [x, y]] of Object.entries(handles)) {
    if (Math.abs(point.x - x) <= HANDLE_SIZE && Math.abs(point.y - y) <= HANDLE_SIZE) return name;
  }
  return null;
}

function insideSelection(point) {
  return selection && point.x >= selection.x && point.x <= selection.x + selection.w &&
    point.y >= selection.y && point.y <= selection.y + selection.h;
}

function clampSelection(box) {
  const w = Math.max(1, Math.min(canvas.width, box.w));
  const h = Math.max(1, Math.min(canvas.height, box.h));
  return {
    x: Math.max(0, Math.min(canvas.width - w, box.x)),
    y: Math.max(0, Math.min(canvas.height - h, box.y)), w, h
  };
}

function selectionFromDrag(origin, point) {
  const dx = point.x - origin.x;
  const dy = point.y - origin.y;
  const ratio = currentRatio();
  let w = Math.abs(dx);
  let h = Math.abs(dy);
  if (ratio) {
    if (h === 0 || w / Math.max(h, 0.0001) >= ratio) h = w / ratio;
    else w = h * ratio;
    const bound = Math.min(
      dx < 0 ? origin.x : canvas.width - origin.x,
      (dy < 0 ? origin.y : canvas.height - origin.y) * ratio
    );
    if (w > bound) { w = bound; h = w / ratio; }
  }
  w = Math.min(w, dx < 0 ? origin.x : canvas.width - origin.x);
  h = Math.min(h, dy < 0 ? origin.y : canvas.height - origin.y);
  return {
    x: dx < 0 ? origin.x - w : origin.x,
    y: dy < 0 ? origin.y - h : origin.y,
    w: Math.max(1, w), h: Math.max(1, h)
  };
}

function resizeFromPointer(startBox, handle, point) {
  const ratio = currentRatio();
  const leftSide = handle.includes('w');
  const rightSide = handle.includes('e');
  const topSide = handle.includes('n');
  const bottomSide = handle.includes('s');
  const corner = (leftSide || rightSide) && (topSide || bottomSide);
  let x = startBox.x, y = startBox.y, w = startBox.w, h = startBox.h;

  if (!ratio) {
    if (leftSide) { x = Math.min(point.x, startBox.x + startBox.w - 1); w = startBox.x + startBox.w - x; }
    if (rightSide) w = Math.max(1, point.x - startBox.x);
    if (topSide) { y = Math.min(point.y, startBox.y + startBox.h - 1); h = startBox.y + startBox.h - y; }
    if (bottomSide) h = Math.max(1, point.y - startBox.y);
    return clampSelection({ x, y, w, h });
  }

  let anchorX = startBox.x + startBox.w / 2;
  let anchorY = startBox.y + startBox.h / 2;
  let signX = 1, signY = 1;
  if (leftSide) { anchorX = startBox.x + startBox.w; signX = -1; }
  else if (rightSide) { anchorX = startBox.x; signX = 1; }
  if (topSide) { anchorY = startBox.y + startBox.h; signY = -1; }
  else if (bottomSide) { anchorY = startBox.y; signY = 1; }

  let width;
  if (corner) {
    const rawW = Math.abs(point.x - anchorX);
    const rawH = Math.abs(point.y - anchorY);
    width = rawW >= rawH * ratio ? rawW : rawH * ratio;
  } else if (leftSide || rightSide) {
    width = Math.abs(point.x - anchorX);
  } else {
    width = Math.abs(point.y - anchorY) * ratio;
  }
  const availableW = signX < 0 ? anchorX : canvas.width - anchorX;
  const availableH = signY < 0 ? anchorY : canvas.height - anchorY;
  const maxWidth = Math.min(availableW, corner || topSide || bottomSide ? availableH * ratio : (2 * Math.min(anchorY, canvas.height - anchorY)) * ratio);
  width = Math.max(1, Math.min(width, maxWidth));
  h = width / ratio;
  if (corner) {
    x = signX < 0 ? anchorX - width : anchorX;
    y = signY < 0 ? anchorY - h : anchorY;
  } else if (leftSide || rightSide) {
    x = signX < 0 ? anchorX - width : anchorX;
    y = anchorY - h / 2;
  } else {
    x = anchorX - width / 2;
    y = signY < 0 ? anchorY - h : anchorY;
  }
  return clampSelection({ x, y, w: width, h });
}

canvas.addEventListener('pointerdown', (event) => {
  if (!source) return;
  const point = pointerPosition(event);
  const handle = hitHandle(point);
  // When the selection still covers the whole photo there is nothing to move,
  // so a drag inside it starts a new crop area instead of a no-op move.
  const fullSelection = selection && selection.x <= 0 && selection.y <= 0 &&
    selection.x + selection.w >= canvas.width && selection.y + selection.h >= canvas.height;
  const action = handle ? 'resize' : insideSelection(point) && !fullSelection ? 'move' : 'create';
  pointerAction = {
    type: action, point, original: { ...selection }, handle,
    offsetX: selection ? point.x - selection.x : 0,
    offsetY: selection ? point.y - selection.y : 0
  };
  if (action === 'create') selection = { x: point.x, y: point.y, w: 1, h: 1 };
  canvas.setPointerCapture(event.pointerId);
  draw();
});

canvas.addEventListener('pointermove', (event) => {
  if (!pointerAction) return;
  const point = pointerPosition(event);
  if (pointerAction.type === 'create') {
    selection = selectionFromDrag(pointerAction.point, point);
  } else if (pointerAction.type === 'move') {
    selection = clampSelection({
      ...pointerAction.original,
      x: point.x - pointerAction.offsetX,
      y: point.y - pointerAction.offsetY
    });
  } else {
    selection = resizeFromPointer(pointerAction.original, pointerAction.handle, point);
  }
  draw();
});

function finishPointer() {
  if (pointerAction && selection && (selection.w < 2 || selection.h < 2)) selection = largestSelection();
  pointerAction = null;
  draw();
}
canvas.addEventListener('pointerup', finishPointer);
canvas.addEventListener('pointercancel', finishPointer);

ratioInput.addEventListener('change', () => {
  if (!source) return;
  selection = largestSelection();
  draw();
  announce(`Crop ratio set to ${ratioInput.selectedOptions[0].text}.`);
});

$('#reset').addEventListener('click', () => {
  if (!source) { announce('Choose an image before resetting the crop.'); return; }
  selection = largestSelection();
  draw();
  announce('Crop selection reset.');
});

canvas.addEventListener('keydown', (event) => {
  if (!selection || !['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key)) return;
  event.preventDefault();
  const amount = event.shiftKey ? 10 : 1;
  if (!event.shiftKey) {
    selection.x += event.key === 'ArrowLeft' ? -amount : event.key === 'ArrowRight' ? amount : 0;
    selection.y += event.key === 'ArrowUp' ? -amount : event.key === 'ArrowDown' ? amount : 0;
    selection = clampSelection(selection);
  } else {
    const right = selection.x + selection.w;
    const bottom = selection.y + selection.h;
    const ratio = currentRatio();
    let w = selection.w + (event.key === 'ArrowRight' ? amount : event.key === 'ArrowLeft' ? -amount : 0);
    let h = selection.h + (event.key === 'ArrowDown' ? amount : event.key === 'ArrowUp' ? -amount : 0);
    if (ratio) {
      if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') h = w / ratio;
      else w = h * ratio;
    }
    w = Math.max(1, Math.min(canvas.width - selection.x, w));
    h = Math.max(1, Math.min(canvas.height - selection.y, h));
    if (ratio) {
      if (w / h > ratio) w = h * ratio;
      else h = w / ratio;
    }
    selection = clampSelection({ x: selection.x, y: selection.y, w, h });
    if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') {
      const keepRight = Math.min(canvas.width, right);
      const keepBottom = Math.min(canvas.height, bottom);
      selection.x = Math.max(0, keepRight - selection.w);
      selection.y = Math.max(0, keepBottom - selection.h);
    }
  }
  draw();
});

function loadFallback(file) {
  return new Promise((resolve, reject) => {
    const image = new Image();
    const url = URL.createObjectURL(file);
    activeObjectUrl = url;
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('Could not open this image.'));
    image.src = url;
  });
}

fileInput.addEventListener('change', async () => {
  const file = fileInput.files && fileInput.files[0];
  if (!file) return;
  saveButton.disabled = true;
  source = null;
  selection = null;
  if (activeObjectUrl) { URL.revokeObjectURL(activeObjectUrl); activeObjectUrl = null; }
  if (!ALLOWED_TYPES.has(file.type.toLowerCase())) {
    announce('Unsupported image type. Choose a JPG, PNG, or WebP image.');
    return;
  }
  if (file.size > MAX_FILE_SIZE) {
    announce('This image is larger than 25 MB. Choose a smaller file.');
    return;
  }
  const thumbUrl = URL.createObjectURL(file);

  announce('Loading image…');
  try {
    let loaded;
    if (typeof createImageBitmap === 'function') {
      try {
        loaded = await createImageBitmap(file, { imageOrientation: 'from-image' });
      } catch (_) {
        // Some browsers reject the orientation option; their Image fallback applies native EXIF handling.
      }
    }
    if (!loaded) loaded = await loadFallback(file);
    source = loaded;
    sourceWidth = loaded.width || loaded.naturalWidth;
    sourceHeight = loaded.height || loaded.naturalHeight;
    if (!sourceWidth || !sourceHeight) throw new Error('Could not read the image dimensions.');
    const scale = Math.min(1, 760 / sourceWidth, 420 / sourceHeight);
    canvas.width = Math.max(1, Math.round(sourceWidth * scale));
    canvas.height = Math.max(1, Math.round(sourceHeight * scale));
    canvas.style.display = '';
    $('#crop-empty').classList.add('hide');
    const row = $('#filerow');
    row.querySelector('img').src = thumbUrl;
    row.querySelector('.file-row-name').textContent = file.name;
    row.querySelector('.file-row-size').textContent = (file.size / 1024).toFixed(0) + ' KB';
    row.classList.remove('hide');
    $('#drop').classList.add('hide');
    $('#reset').classList.remove('hide');
    selection = largestSelection();
    draw();
    saveButton.disabled = false;
    announce('Image loaded. Drag to crop, move, or resize the selection.');
  } catch (error) {
    source = null;
    selection = null;
    announce(error.message || 'Could not open this image.');
  }
});

saveButton.addEventListener('click', () => {
  if (!source || !selection) return;
  const left = Math.max(0, Math.floor(selection.x / canvas.width * sourceWidth));
  const top = Math.max(0, Math.floor(selection.y / canvas.height * sourceHeight));
  const right = Math.min(sourceWidth, Math.ceil((selection.x + selection.w) / canvas.width * sourceWidth));
  const bottom = Math.min(sourceHeight, Math.ceil((selection.y + selection.h) / canvas.height * sourceHeight));
  const output = document.createElement('canvas');
  output.width = Math.max(1, right - left);
  output.height = Math.max(1, bottom - top);
  output.getContext('2d').drawImage(source, left, top, output.width, output.height, 0, 0, output.width, output.height);
  output.toBlob((blob) => {
    if (!blob) { announce('Could not create the cropped image.'); return; }
    const downloadUrl = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = downloadUrl;
    link.download = 'image-cropped.png';
    link.click();
    setTimeout(() => URL.revokeObjectURL(downloadUrl), 1000);
    announce('Cropped PNG downloaded. Your image stayed on this device.', true);
  }, 'image/png');
});

const drop=$('#drop');['dragenter','dragover'].forEach(e=>drop.addEventListener(e,ev=>{ev.preventDefault();drop.classList.add('is-dragover')}));drop.addEventListener('dragleave',ev=>{if(!drop.contains(ev.relatedTarget))drop.classList.remove('is-dragover')});drop.addEventListener('drop',ev=>{ev.preventDefault();drop.classList.remove('is-dragover');const fs=ev.dataTransfer.files;if(fs.length){fileInput.files=fs;fileInput.dispatchEvent(new Event('change',{bubbles:true}))}});document.querySelector('.file-row-change').onclick=()=>fileInput.click();
