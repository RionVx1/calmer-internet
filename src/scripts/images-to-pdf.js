const app = document.querySelector('#tool-app');
app.innerHTML = `
  <div class="file-drop" id="drop"><label for="files"><span class="drop-icon"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 16V4m0 0 4 4m-4-4-4 4"/><path d="M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3"/></svg></span><span class="drop-title">Choose one or more images or drop them here</span><span class="hint">JPG, PNG or WebP · up to 25 MB each</span><input id="files" type="file" accept="image/*" multiple/></label></div>
  <div class="field"><label for="size">Page size</label><select id="size"><option value="a4">A4</option><option value="letter">Letter</option><option value="fit">Fit to image</option></select></div>
  <ol id="list"></ol><p id="status" class="status" role="status"></p><div class="actions"><button id="make" disabled>Create PDF</button><a id="download" class="button hide">Download PDF</a></div>`;
const $ = (selector) => document.querySelector(selector);
const input = $('#files');
const list = $('#list');
const status = $('#status');
let files = [];
function render() {
  list.innerHTML = '';
  files.forEach((file, index) => {
    const item = document.createElement('li');
    item.textContent = `${file.name} (${(file.size / 1024).toFixed(0)} KB) `;
    for (const [label, delta] of [['Move up', -1], ['Move down', 1]]) {
      const button = document.createElement('button');
      button.type = 'button'; button.textContent = label;
      button.disabled = index + delta < 0 || index + delta >= files.length;
      button.onclick = () => { [files[index], files[index + delta]] = [files[index + delta], files[index]]; render(); };
      item.append(button);
    }
    const remove = document.createElement('button');
    remove.type = 'button'; remove.textContent = 'Remove';
    remove.onclick = () => { files.splice(index, 1); render(); };
    item.append(remove); list.append(item);
  });
  $('#make').disabled = files.length === 0;
}
input.onchange = () => {
  const selected = [...input.files];
  if (selected.some((file) => !file.type.startsWith('image/'))) { status.textContent = 'Only image files can be added.'; status.className = 'status error'; return; }
  if (selected.some((file) => file.size > 25 * 1024 * 1024)) { status.textContent = 'Each image must be 25 MB or smaller.'; status.className = 'status error'; return; }
  files.push(...selected); render(); status.textContent = `${files.length} image(s) ready.`;
};
$('#make').onclick = async () => {
  try {
    status.textContent = 'Creating the PDF on this device…';
    const { PDFDocument } = await import('pdf-lib');
    const pdf = await PDFDocument.create();
    for (const file of files) {
      const bytes = await file.arrayBuffer();
      let image;
      try { image = file.type === 'image/png' ? await pdf.embedPng(bytes) : await pdf.embedJpg(bytes); }
      catch {
        const bitmap = await createImageBitmap(file);
        const canvas = document.createElement('canvas'); canvas.width = bitmap.width; canvas.height = bitmap.height;
        canvas.getContext('2d').drawImage(bitmap, 0, 0);
        const converted = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', .92));
        image = await pdf.embedJpg(await converted.arrayBuffer());
      }
      let pageSize;
      if ($('#size').value === 'fit') pageSize = [image.width, image.height];
      else pageSize = $('#size').value === 'a4' ? [595, 842] : [612, 792];
      const scale = Math.min(pageSize[0] / image.width, pageSize[1] / image.height);
      const width = image.width * scale; const height = image.height * scale;
      const page = pdf.addPage(pageSize);
      page.drawImage(image, { x: (pageSize[0] - width) / 2, y: (pageSize[1] - height) / 2, width, height });
    }
    const bytes = await pdf.save(); const link = $('#download');
    link.href = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }));
    link.download = 'images.pdf'; link.classList.remove('hide');
    status.textContent = 'Your PDF is ready.'; status.className = 'status success';
  } catch {
    status.textContent = 'Could not create the PDF. Try fewer or smaller images.'; status.className = 'status error';
  }
};

const drop=$('#drop');['dragenter','dragover'].forEach(e=>drop.addEventListener(e,ev=>{ev.preventDefault();drop.classList.add('is-dragover')}));drop.addEventListener('dragleave',ev=>{if(!drop.contains(ev.relatedTarget))drop.classList.remove('is-dragover')});drop.addEventListener('drop',ev=>{ev.preventDefault();drop.classList.remove('is-dragover');const fs=ev.dataTransfer.files;if(fs.length){input.files=fs;input.dispatchEvent(new Event('change',{bubbles:true}))}});
