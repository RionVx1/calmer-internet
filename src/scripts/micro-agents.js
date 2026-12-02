// Micro Agents — tiny single-task AI models that run 100% in the browser.
// No chat LLM here by design: each agent does one job (similarity, sentiment,
// image match) with a model of tens of MB. Library: Transformers.js (ONNX +
// WebAssembly). Models download once from Hugging Face and stay cached in the
// browser; nothing is uploaded anywhere.
const app = document.querySelector('#tool-app');

// ESM CDNs for @huggingface/transformers v4 — tried in order until one loads.
const LIB_URLS = [
  'https://esm.sh/@huggingface/transformers@4.3.2',
  'https://cdn.jsdelivr.net/npm/@huggingface/transformers@4.3.2/+esm',
];
let TF = null; // { pipeline, env }

const AGENTS = {
  sim: {
    title: 'Text similarity',
    job: 'How close are two texts in meaning? Paste both and get a score.',
    models: [
      { id: 'Xenova/all-MiniLM-L6-v2', label: 'MiniLM-L6-v2 · 23 MB', size: '23 MB' },
      { id: 'Xenova/bge-small-en-v1.5', label: 'bge-small-en-v1.5 · 33 MB', size: '33 MB' },
    ],
    task: 'feature-extraction',
  },
  sentiment: {
    title: 'Sentiment',
    job: 'Is this text positive or negative, and how confident is the model?',
    models: [
      { id: 'Xenova/distilbert-base-uncased-finetuned-sst-2-english', label: 'DistilBERT SST-2 · 68 MB', size: '68 MB' },
    ],
    task: 'text-classification',
  },
  image: {
    title: 'Image similarity',
    job: 'How similar are two photos? The model compares what is in them, not the file bytes.',
    models: [
      { id: 'Xenova/dinov2-small', label: 'DINOv2-small · 24 MB', size: '24 MB' },
    ],
    task: 'image-feature-extraction',
  },
};

const state = {}; // key -> { pipe, modelId, status: 'idle'|'loading'|'ready'|'error' }

function el(html) { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstElementChild; }
function cosine(a, b) {
  let dot = 0, na = 0, nb = 0;
  for (let i = 0; i < a.length; i++) { dot += a[i] * b[i]; na += a[i] * a[i]; nb += b[i] * b[i]; }
  return dot / (Math.sqrt(na) * Math.sqrt(nb) || 1);
}
function toVector(t) {
  // Tensor.tolist(): [1, hidden] for pooled output, or [1, patches, hidden] unpooled.
  const d = t.tolist()[0];
  if (!Array.isArray(d[0])) return Float32Array.from(d);
  const n = d.length, dim = d[0].length, v = new Float32Array(dim);
  for (const row of d) for (let i = 0; i < dim; i++) v[i] += row[i] / n;
  return v;
}
function pct(x) { return Math.round(x * 100); }

async function loadLibrary(statusEl) {
  if (TF) return TF;
  statusEl.textContent = 'Loading the AI runtime (Transformers.js)…';
  let lastErr = null;
  for (const url of LIB_URLS) {
    try {
      TF = await import(/* webpackIgnore: true */ url);
      try { TF.env.backends.onnx.wasm.numThreads = 1; } catch (_) { /* single-thread is a best effort; WASM works without it */ }
      return TF;
    } catch (e) { lastErr = e; }
  }
  throw new Error('Could not load the AI runtime (esm.sh / jsDelivr). Check the connection and try again.');
}

async function loadModel(key, statusEl, barEl) {
  const agent = AGENTS[key];
  const select = document.querySelector('#' + key + '-model');
  const modelId = select ? select.value : agent.models[0].id;
  const st = (state[key] = state[key] || {});
  if (st.status === 'ready' && st.modelId === modelId) return st.pipe;
  if (st.pipe) { try { await st.pipe.dispose?.(); } catch (_) {} st.pipe = null; }
  st.status = 'loading'; st.modelId = modelId;
  barEl.classList.remove('hide'); barEl.value = 0;
  statusEl.textContent = 'Downloading ' + modelId + '…';
  const { pipeline } = await loadLibrary(statusEl);
  const onProgress = (p) => {
    if (p.status === 'progress' && p.total) {
      barEl.value = Math.round((p.loaded / p.total) * 100);
      statusEl.textContent = 'Downloading ' + (p.file || modelId) + ' — ' + Math.round((p.loaded / p.total) * 100) + '%';
    } else if (p.status === 'done') {
      statusEl.textContent = 'Preparing ' + (p.file || modelId) + '…';
    }
  };
  try {
    st.pipe = await pipeline(agent.task, modelId, { dtype: 'q8', progress_callback: onProgress });
  } catch (e) {
    st.status = 'error'; barEl.classList.add('hide');
    statusEl.textContent = 'Could not download this model. Check the connection and try again.';
    statusEl.className = 'status error';
    throw e;
  }
  st.status = 'ready'; barEl.value = 100;
  statusEl.textContent = 'Ready — ' + modelId + ' is on this device.';
  statusEl.className = 'status success';
  return st.pipe;
}

function setAgentUI(key, ready) {
  document.querySelector('#' + key + '-try').classList.toggle('hide', !ready);
  document.querySelector('#' + key + '-remove').classList.toggle('hide', !ready);
  document.querySelector('#' + key + '-download').textContent = ready ? 'Model ready ✓' : 'Download model';
  document.querySelector('#' + key + '-download').disabled = ready;
}

async function removeModel(key, statusEl, barEl) {
  const st = state[key] || {};
  if (st.pipe) { try { await st.pipe.dispose?.(); } catch (_) {} st.pipe = null; }
  st.status = 'idle'; st.modelId = null;
  // Best-effort cache clear: Transformers.js keeps model files in Cache Storage.
  try {
    const names = await caches.keys();
    let cleared = 0;
    for (const n of names) {
      if (/transformer|onnx/i.test(n)) { await caches.delete(n); cleared++; }
    }
    statusEl.textContent = cleared ? 'Model removed from this device.' : 'Model unloaded. Cached files were already gone.';
  } catch (_) {
    statusEl.textContent = 'Model unloaded.';
  }
  statusEl.className = 'status';
  barEl.classList.add('hide'); barEl.value = 0;
  setAgentUI(key, false);
}

function agentHTML(key) {
  const a = AGENTS[key];
  const modelOptions = a.models.map((m, i) => `<option value="${m.id}"${i === 0 ? ' selected' : ''}>${m.label}</option>`).join('');
  const modelPicker = a.models.length > 1
    ? `<div class="field"><label for="${key}-model">Model</label><select id="${key}-model">${modelOptions}</select></div>` : '';
  let tryHTML = '';
  if (key === 'sim') {
    tryHTML = `<div class="field"><label for="sim-a">First text</label><textarea id="sim-a" rows="3" placeholder="The cat sits on the mat"></textarea></div>
    <div class="field"><label for="sim-b">Second text</label><textarea id="sim-b" rows="3" placeholder="A feline rests on the rug"></textarea></div>
    <div class="actions"><button id="sim-run">Compare</button></div>
    <div id="sim-result" class="result hide"></div>`;
  } else if (key === 'sentiment') {
    tryHTML = `<div class="field"><label for="sent-text">Text</label><textarea id="sent-text" rows="3" placeholder="I loved this — simple, fast and exactly what I needed."></textarea></div>
    <div class="actions"><button id="sent-run">Analyse sentiment</button></div>
    <div id="sent-result" class="result hide"></div>`;
  } else {
    tryHTML = `<div class="row"><div class="field"><label for="img-a">First image</label><input id="img-a" type="file" accept="image/*"/></div><div class="field"><label for="img-b">Second image</label><input id="img-b" type="file" accept="image/*"/></div></div>
    <div class="actions"><button id="img-run">Compare images</button></div>
    <div id="img-result" class="result hide"></div>`;
  }
  return `<section class="agent" data-agent="${key}">
    <div class="agent-head"><div><h3>${a.title}</h3><p class="muted">${a.job}</p></div><span class="badge">${a.models[0].size}</span></div>
    <p class="muted small">Model: <code>${a.models[0].id}</code>${a.models.length > 1 ? ' — pick below' : ''} · runs on your device · nothing is uploaded</p>
    ${modelPicker}
    <div class="actions"><button id="${key}-download">Download model</button><button id="${key}-remove" class="button secondary hide">Remove</button></div>
    <progress id="${key}-progress" max="100" value="0" class="hide" aria-label="Model download progress"></progress>
    <p id="${key}-status" class="status" role="status">Not downloaded yet.</p>
    <div id="${key}-try" class="agent-try hide">${tryHTML}</div>
  </section>`;
}

const gpuNote = ('gpu' in navigator)
  ? 'WebGPU is available on this device — these small models run on the CPU (WASM) here, which is fast enough for one-job tasks.'
  : 'WebGPU was not detected on this device, so the models run on the CPU (WASM). Small task models stay fast; a chat model would crawl here.';
app.innerHTML = `<p class="hint">${gpuNote} Each model downloads once (tens of MB) and stays cached in your browser — after that it works offline. Remove a model anytime to free the space.</p>` +
  ['sim', 'sentiment', 'image'].map(agentHTML).join('');

async function withPipe(key, fn) {
  const statusEl = document.querySelector('#' + key + '-status');
  const barEl = document.querySelector('#' + key + '-progress');
  try {
    const pipe = await loadModel(key, statusEl, barEl);
    setAgentUI(key, true);
    await fn(pipe);
  } catch (e) {
    if ((state[key] || {}).status !== 'ready') {
      statusEl.textContent = 'Something went wrong: ' + (e && e.message ? e.message : 'could not run the model.');
      statusEl.className = 'status error';
    }
  }
}

for (const key of ['sim', 'sentiment', 'image']) {
  document.querySelector('#' + key + '-download').onclick = () => withPipe(key, async () => {});
  document.querySelector('#' + key + '-remove').onclick = () => removeModel(key, document.querySelector('#' + key + '-status'), document.querySelector('#' + key + '-progress'));
  const sel = document.querySelector('#' + key + '-model');
  if (sel) sel.onchange = () => { const st = state[key] || {}; if (st.status === 'ready') removeModel(key, document.querySelector('#' + key + '-status'), document.querySelector('#' + key + '-progress')); };
}

document.querySelector('#sim-run').onclick = () => withPipe('sim', async (pipe) => {
  const a = document.querySelector('#sim-a').value.trim(), b = document.querySelector('#sim-b').value.trim();
  const res = document.querySelector('#sim-result');
  if (!a || !b) { res.classList.remove('hide'); res.textContent = 'Write both texts first.'; return; }
  res.classList.remove('hide'); res.textContent = 'Comparing…';
  const va = toVector(await pipe(a, { pooling: 'mean', normalize: true }));
  const vb = toVector(await pipe(b, { pooling: 'mean', normalize: true }));
  const s = cosine(va, vb);
  res.innerHTML = `Similarity: <strong>${pct(s)}%</strong> — ${s > 0.75 ? 'very close in meaning' : s > 0.5 ? 'related' : s > 0.25 ? 'only loosely related' : 'different topics'}.`;
});

document.querySelector('#sent-run').onclick = () => withPipe('sentiment', async (pipe) => {
  const text = document.querySelector('#sent-text').value.trim();
  const res = document.querySelector('#sent-result');
  if (!text) { res.classList.remove('hide'); res.textContent = 'Write some text first.'; return; }
  res.classList.remove('hide'); res.textContent = 'Analysing…';
  const out = await pipe(text);
  const top = out[0];
  res.innerHTML = `<strong>${top.label}</strong> — ${pct(top.score)}% confident.`;
});

function loadImage(file) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => { URL.revokeObjectURL(img.src); resolve(img); };
    img.onerror = reject;
    img.src = URL.createObjectURL(file);
  });
}
document.querySelector('#img-run').onclick = () => withPipe('image', async (pipe) => {
  const fa = document.querySelector('#img-a').files[0], fb = document.querySelector('#img-b').files[0];
  const res = document.querySelector('#img-result');
  if (!fa || !fb) { res.classList.remove('hide'); res.textContent = 'Choose both images first.'; return; }
  res.classList.remove('hide'); res.textContent = 'Comparing…';
  const va = toVector(await pipe(await loadImage(fa), { pooling: 'mean', normalize: true }));
  const vb = toVector(await pipe(await loadImage(fb), { pooling: 'mean', normalize: true }));
  const s = cosine(va, vb);
  res.innerHTML = `Similarity: <strong>${pct(s)}%</strong> — ${s > 0.75 ? 'very similar photos' : s > 0.5 ? 'similar subject or scene' : s > 0.25 ? 'only loosely similar' : 'different photos'}.`;
});
