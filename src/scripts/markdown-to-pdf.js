import { marked } from 'marked';
marked.setOptions({ gfm: true, breaks: true });
const app = document.querySelector('#tool-app');
app.innerHTML = `
  <div class="field"><label for="md">Markdown</label><textarea id="md" rows="10" placeholder="# My document&#10;&#10;Write or paste **Markdown** here. The preview updates as you type."></textarea></div>
  <div class="file-drop" id="drop"><label for="file"><span class="drop-icon"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 16V4m0 0 4 4m-4-4-4 4"/><path d="M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3"/></svg></span><span class="drop-title">Or open a .md file</span><span class="hint">The file is read in your browser — nothing is uploaded.</span><input id="file" type="file" accept=".md,.markdown,.txt,text/markdown,text/plain"/></label></div>
  <p id="stats" class="status" role="status"></p>
  <div class="actions"><button id="print">Save as PDF</button><button id="html" class="button secondary" disabled>Download HTML</button><button id="clear" class="button secondary">Clear</button></div>
  <p class="hint">Save as PDF opens your browser's print dialog — choose “Save as PDF” as the destination. The PDF keeps real, selectable text.</p>
  <h2 class="md-preview-title">Preview</h2>
  <div id="preview" class="md-doc"></div>`;
const $ = (s) => document.querySelector(s);
const ta = $('#md'), file = $('#file'), stats = $('#stats'), preview = $('#preview'), printBtn = $('#print'), htmlBtn = $('#html'), clearBtn = $('#clear');
function safe(html) {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  doc.querySelectorAll('script, style, iframe, object, embed, form').forEach((n) => n.remove());
  doc.querySelectorAll('*').forEach((el) => {
    [...el.attributes].forEach((a) => {
      if (/^on/i.test(a.name) || ((a.name === 'href' || a.name === 'src') && /^\s*javascript:/i.test(a.value))) el.removeAttribute(a.name);
    });
  });
  return doc.body.innerHTML;
}
function render() {
  const src = ta.value;
  const words = src.trim() ? src.trim().split(/\s+/).length : 0;
  const heads = (src.match(/^#{1,6}\s/mg) || []).length;
  stats.textContent = src.trim() ? `${words} words · ${heads} heading${heads === 1 ? '' : 's'}` : 'Write or paste Markdown to see the preview.';
  preview.innerHTML = src.trim() ? safe(marked.parse(src)) : '<p class="muted">Nothing to preview yet.</p>';
  htmlBtn.disabled = !src.trim();
}
ta.addEventListener('input', render);
file.addEventListener('change', () => {
  const f = file.files[0];
  if (!f) return;
  const reader = new FileReader();
  reader.onload = () => { ta.value = String(reader.result || ''); render(); stats.textContent = `Loaded ${f.name}. ` + stats.textContent; };
  reader.readAsText(f);
});
printBtn.onclick = () => window.print();
clearBtn.onclick = () => { ta.value = ''; file.value = ''; render(); ta.focus(); };
htmlBtn.onclick = () => {
  const title = (preview.querySelector('h1')?.textContent || 'document').trim().replace(/[^\w\- ]+/g, '').trim() || 'document';
  const css = 'body{font-family:system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;color:#111;line-height:1.6;max-width:720px;margin:40px auto;padding:0 24px}h1{font-size:1.9rem;line-height:1.2}h2{font-size:1.5rem}h3{font-size:1.25rem}h1,h2{border-bottom:1px solid #ddd;padding-bottom:.3em}code{font-family:ui-monospace,Menlo,Consolas,monospace;font-size:.88em;background:#f2f2f2;padding:.1em .3em;border-radius:4px}pre{background:#f2f2f2;padding:14px;border-radius:8px;overflow-x:auto}pre code{background:none;padding:0}blockquote{border-left:3px solid #888;margin:1em 0;padding:.1em 1em;color:#444}table{border-collapse:collapse;width:100%}th,td{border:1px solid #ccc;padding:6px 10px;text-align:left}th{background:#f2f2f2}img{max-width:100%}hr{border:none;border-top:1px solid #ddd}a{color:#0b5fff}';
  const doc = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${title}</title><style>${css}</style></head><body><main>${preview.innerHTML}</main></body></html>`;
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([doc], { type: 'text/html' }));
  a.download = `${title.toLowerCase().replace(/\s+/g, '-')}.html`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
};
render();

const drop=$('#drop');['dragenter','dragover'].forEach(e=>drop.addEventListener(e,ev=>{ev.preventDefault();drop.classList.add('is-dragover')}));drop.addEventListener('dragleave',ev=>{if(!drop.contains(ev.relatedTarget))drop.classList.remove('is-dragover')});drop.addEventListener('drop',ev=>{ev.preventDefault();drop.classList.remove('is-dragover');const fs=ev.dataTransfer.files;if(fs.length){file.files=fs;file.dispatchEvent(new Event('change',{bubbles:true}))}});
