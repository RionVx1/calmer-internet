// Micro Agents — tiny single-task AI models that run 100% in the browser.
// Seven agents: text similarity, sentiment, image match, a small chat model
// (360M params — the smallest instruct-tuned chat model with a ready browser
// build), speech-to-text, OCR and translation. Library: Transformers.js
// (ONNX + WebAssembly, WebGPU for the chat model when available). Models
// download once from Hugging Face and stay cached in the browser; nothing
// is uploaded anywhere. Every card links its model's source so the original
// authors are credited.
const app = document.querySelector('#tool-app');

// AI runtime (Transformers.js v4) — self-hosted first, CDN fallbacks.
// The library is the npm package, bundled at build time and served from
// our own origin, and the ONNX WASM binaries come from /onnx/ (copied at
// build time from onnxruntime-web). esm.sh / jsDelivr stay as last-resort
// fallbacks so a bad bundle never bricks the page outright. The models
// themselves still download from Hugging Face — only the runtime is local.
const LIB_URLS = [
  'https://esm.sh/@huggingface/transformers@4.3.2',
  'https://cdn.jsdelivr.net/npm/@huggingface/transformers@4.3.2/+esm',
];
// ONNX runtime binaries, served from our own origin. Asyncify is the
// default CPU path Transformers.js itself would pick from the CDN.
const LOCAL_WASM = {
  mjs: '/onnx/ort-wasm-simd-threaded.asyncify.mjs',
  wasm: '/onnx/ort-wasm-simd-threaded.asyncify.wasm',
};
let TF = null; // { pipeline, env, TextStreamer }

const AGENTS = {
  sim: {
    title: 'Text similarity',
    job: 'How close are two texts in meaning? Paste both and get a score.',
    models: [
      { id: 'Xenova/all-MiniLM-L6-v2', label: 'MiniLM-L6-v2 · 23 MB', size: '23 MB' },
      { id: 'Xenova/bge-small-en-v1.5', label: 'bge-small-en-v1.5 · 33 MB', size: '33 MB' },
    ],
    task: 'feature-extraction',
    source: { label: 'sentence-transformers · all-MiniLM-L6-v2', url: 'https://huggingface.co/sentence-transformers/all-MiniLM-L6-v2', build: 'ONNX build: Xenova' },
  },
  sentiment: {
    title: 'Sentiment',
    job: 'Is this text positive or negative, and how confident is the model?',
    models: [
      { id: 'Xenova/distilbert-base-uncased-finetuned-sst-2-english', label: 'DistilBERT SST-2 · 68 MB', size: '68 MB' },
    ],
    task: 'text-classification',
    source: { label: 'DistilBERT · SST-2', url: 'https://huggingface.co/distilbert/distilbert-base-uncased-finetuned-sst-2-english', build: 'ONNX build: Xenova' },
  },
  image: {
    title: 'Image similarity',
    job: 'How similar are two photos? The model compares what is in them, not the file bytes.',
    models: [
      { id: 'Xenova/dinov2-small', label: 'DINOv2-small · 24 MB', size: '24 MB' },
    ],
    task: 'image-feature-extraction',
    source: { label: 'Meta AI · DINOv2-small', url: 'https://huggingface.co/facebook/dinov2-small', build: 'ONNX build: Xenova' },
  },
  chat: {
    title: 'Small chat',
    job: 'A tiny chat model (360M parameters) that answers in your browser. Keep questions short — it is a demo, not a full assistant, and it can be wrong.',
    models: [
      { id: 'onnx-community/SmolLM2-360M-Instruct-ONNX', label: 'SmolLM2-360M-Instruct · 260 MB on GPU / 369 MB on CPU', size: '260 MB' },
    ],
    task: 'text-generation',
    source: { label: 'Hugging Face · SmolLM2-360M-Instruct', url: 'https://huggingface.co/HuggingFaceTB/SmolLM2-360M-Instruct', build: 'ONNX build: onnx-community' },
  },
  stt: {
    title: 'Speech to text',
    job: 'Turn speech into text — upload an audio file or record with your microphone. Runs on your device.',
    models: [
      { id: 'Xenova/whisper-tiny', label: 'Whisper-tiny · 39 MB', size: '39 MB' },
    ],
    task: 'automatic-speech-recognition',
    source: { label: 'OpenAI · Whisper-tiny', url: 'https://huggingface.co/openai/whisper-tiny', build: 'ONNX build: Xenova' },
  },
  ocr: {
    title: 'Read text from images (OCR)',
    job: 'Extract the printed text from a photo or scan. Best with clear printed English text.',
    models: [
      { id: 'Xenova/trocr-small-printed', label: 'TrOCR-small-printed · 61 MB', size: '61 MB' },
    ],
    task: 'image-to-text',
    source: { label: 'Microsoft · TrOCR-small-printed', url: 'https://huggingface.co/microsoft/trocr-small-printed', build: 'ONNX build: Xenova' },
  },
  translate: {
    title: 'Translation',
    job: 'Translate between English, Arabic and French — on your device, offline after the first download.',
    models: [
      { id: 'Xenova/opus-mt-en-ar', label: 'English → Arabic · 106 MB', size: '106 MB' },
      { id: 'Xenova/opus-mt-ar-en', label: 'Arabic → English · 106 MB', size: '106 MB' },
      { id: 'Xenova/opus-mt-ar-fr', label: 'Arabic → French · ~106 MB', size: '106 MB' },
    ],
    task: 'translation',
    pickerLabel: 'Direction',
    source: { label: 'University of Helsinki · OPUS-MT', url: 'https://huggingface.co/Helsinki-NLP/opus-mt-en-ar', build: 'ONNX build: Xenova' },
  },
};

const AGENT_KEYS = ['sim', 'sentiment', 'image', 'chat', 'stt', 'ocr', 'translate'];
const state = {}; // key -> { pipe, modelId, status: 'idle'|'loading'|'ready'|'error', device?, history? }

function el(html) { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstElementChild; }
function escapeHtml(s) { return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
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
  const attempts = [
    async () => await import('@huggingface/transformers'),
    ...LIB_URLS.map((url) => async () => await import(/* webpackIgnore: true */ url)),
  ];
  let lastErr = null;
  for (const load of attempts) {
    try {
      TF = await load();
      try {
        TF.env.backends.onnx.wasm.numThreads = 1;
        // ONNX WASM binaries come from our own origin, not a CDN.
        TF.env.backends.onnx.wasm.wasmPaths = LOCAL_WASM;
      } catch (_) { /* single-thread is a best effort; WASM works without it */ }
      return TF;
    } catch (e) { lastErr = e; }
  }
  throw new Error('Could not load the AI runtime. Check the connection and try again.');
}

async function loadChatModel(statusEl, onProgress) {
  // WebGPU first (fast, ~260 MB), WASM fallback (slow, ~369 MB).
  // Only try WebGPU when the browser can actually hand us a GPU adapter:
  // 'gpu' in navigator is true on browsers whose adapter request still
  // fails, and a failed WebGPU attempt wastes the 260 MB download and can
  // leave the runtime in a state where the CPU fallback fails too.
  const { pipeline } = TF;
  const modelId = AGENTS.chat.models[0].id;
  let useWebGpu = false;
  try {
    const adapter = await navigator.gpu?.requestAdapter();
    useWebGpu = !!adapter;
  } catch (_) { useWebGpu = false; }
  if (useWebGpu) {
    try {
      const pipe = await pipeline('text-generation', modelId, { device: 'webgpu', dtype: 'q4f16', progress_callback: onProgress });
      state.chat.device = 'webgpu';
      return pipe;
    } catch (e) {
      statusEl.textContent = 'WebGPU is not available here — loading the slower CPU version…';
    }
  } else {
    statusEl.textContent = 'No GPU here — loading the slower CPU version…';
  }
  // Fresh WASM paths for the CPU attempt: a failed WebGPU attempt must not
  // leave the runtime pointing at the wrong binaries.
  try { TF.env.backends.onnx.wasm.wasmPaths = LOCAL_WASM; } catch (_) {}
  const pipe = await pipeline('text-generation', modelId, { device: 'wasm', dtype: 'q4', progress_callback: onProgress });
  state.chat.device = 'wasm';
  return pipe;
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
    if (key === 'chat') {
      st.pipe = await loadChatModel(statusEl, onProgress);
    } else {
      st.pipe = await pipeline(agent.task, modelId, { dtype: 'q8', progress_callback: onProgress });
    }
  } catch (e) {
    st.status = 'error'; barEl.classList.add('hide');
    statusEl.textContent = 'Could not download this model. Check the connection and try again.';
    statusEl.className = 'status error';
    throw e;
  }
  st.status = 'ready'; barEl.value = 100;
  let readyMsg = 'Ready — ' + modelId + ' is on this device.';
  if (key === 'chat') readyMsg += st.device === 'webgpu' ? ' Running on WebGPU (fast).' : ' Running on CPU — expect a few words per second.';
  statusEl.textContent = readyMsg;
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
  if (key === 'chat') { st.history = []; const log = document.querySelector('#chat-log'); if (log) log.innerHTML = ''; }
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
    ? `<div class="field"><label for="${key}-model">${a.pickerLabel || 'Model'}</label><select id="${key}-model">${modelOptions}</select></div>` : '';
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
  } else if (key === 'image') {
    tryHTML = `<div class="row"><div class="field"><label for="img-a">First image</label><input id="img-a" type="file" accept="image/*"/></div><div class="field"><label for="img-b">Second image</label><input id="img-b" type="file" accept="image/*"/></div></div>
    <div class="actions"><button id="img-run">Compare images</button></div>
    <div id="img-result" class="result hide"></div>`;
  } else if (key === 'chat') {
    tryHTML = `<div id="chat-log" class="chat-log"></div>
    <div class="chat-row"><input id="chat-input" type="text" placeholder="Ask something short…" autocomplete="off"/><button id="chat-send">Send</button></div>
    <div class="actions"><button id="chat-clear" class="button secondary">Clear chat</button></div>`;
  } else if (key === 'stt') {
    tryHTML = `<div class="field"><label for="stt-file">Audio file</label><input id="stt-file" type="file" accept="audio/*"/></div>
    <div class="actions"><button id="stt-run">Transcribe file</button><button id="stt-record" class="button secondary">● Record</button></div>
    <div id="stt-result" class="result hide"></div>
    <p class="muted small">Whisper-tiny is multilingual (Arabic included) but tiny — expect rough transcripts, especially with noise or accents.</p>`;
  } else if (key === 'ocr') {
    tryHTML = `<div class="field"><label for="ocr-file">Image with printed text</label><input id="ocr-file" type="file" accept="image/*"/></div>
    <div class="actions"><button id="ocr-run">Read text</button></div>
    <div id="ocr-result" class="result hide"></div>
    <p class="muted small">TrOCR reads printed English text best — handwriting and Arabic are not its job.</p>`;
  } else if (key === 'translate') {
    tryHTML = `<div class="field"><label for="tr-text">Text to translate</label><textarea id="tr-text" rows="3" placeholder="Hello, how are you?"></textarea></div>
    <div class="actions"><button id="tr-run">Translate</button></div>
    <div id="tr-result" class="result hide"></div>
    <p class="muted small">OPUS-MT translates one direction per model — switch direction above to change it. Idioms and names can come out wrong.</p>`;
  }
  return `<section class="agent" data-agent="${key}">
    <div class="agent-head"><div><h3>${a.title}</h3><p class="muted">${a.job}</p></div><span class="badge">${a.models[0].size}</span></div>
    <p class="muted small">Model: <code>${a.models[0].id}</code>${a.models.length > 1 ? ' — pick below' : ''} · runs on your device · nothing is uploaded</p>
    <p class="muted small">Source: <a href="${a.source.url}" target="_blank" rel="noopener">${a.source.label}</a> · ${a.source.build}</p>
    ${modelPicker}
    <div class="actions"><button id="${key}-download">Download model</button><button id="${key}-remove" class="button secondary hide">Remove</button></div>
    <progress id="${key}-progress" max="100" value="0" class="hide" aria-label="Model download progress"></progress>
    <p id="${key}-status" class="status" role="status">Not downloaded yet.</p>
    <div id="${key}-try" class="agent-try hide">${tryHTML}</div>
  </section>`;
}

const gpuNote = ('gpu' in navigator)
  ? 'WebGPU is available on this device — the small chat model can use your GPU and feels fast; the other agents run on the CPU (WASM), which is fast enough for one-job tasks.'
  : 'WebGPU was not detected on this device, so everything runs on the CPU (WASM). The one-job agents stay fast, but the small chat model will be slow — a few words per second.';
app.innerHTML = `<p class="hint">${gpuNote} Each model downloads once and stays cached in your browser — after that it works offline. Remove a model anytime to free the space. Sources are linked on every card: the models come from their original authors on Hugging Face.</p>` +
  AGENT_KEYS.map(agentHTML).join('');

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

for (const key of AGENT_KEYS) {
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

// --- Small chat ---
const CHAT_SYSTEM = 'You are a small, helpful assistant running entirely in the browser. Keep answers short — a few sentences at most.';
function chatBubble(role, text) {
  const d = document.createElement('div');
  d.className = 'chat-msg ' + (role === 'user' ? 'chat-user' : 'chat-assistant');
  d.textContent = text;
  return d;
}
async function runChat() {
  const input = document.querySelector('#chat-input');
  const text = input.value.trim();
  if (!text) return;
  const log = document.querySelector('#chat-log');
  const hist = (state.chat.history = state.chat.history || []);
  hist.push({ role: 'user', content: text });
  input.value = '';
  log.appendChild(chatBubble('user', text));
  const bubble = chatBubble('assistant', '');
  log.appendChild(bubble);
  log.scrollTop = log.scrollHeight;
  const sendBtn = document.querySelector('#chat-send');
  sendBtn.disabled = true;
  await withPipe('chat', async (pipe) => {
    const messages = [{ role: 'system', content: CHAT_SYSTEM }, ...hist];
    let streamed = '';
    let streamer = null;
    try {
      if (TF.TextStreamer && pipe.tokenizer) {
        streamer = new TF.TextStreamer(pipe.tokenizer, {
          skip_prompt: true,
          callback_function: (t) => { streamed += t; bubble.textContent = streamed; log.scrollTop = log.scrollHeight; },
        });
      }
    } catch (_) { streamer = null; }
    const out = await pipe(messages, { max_new_tokens: 150, temperature: 0.7, do_sample: true, top_p: 0.9, ...(streamer ? { streamer } : {}) });
    let reply = streamed;
    if (!reply) {
      // Non-streaming fallback: last assistant message from the returned chat.
      try {
        const arr = Array.isArray(out) ? out : [out];
        const last = arr[arr.length - 1];
        reply = (last && (last.content || last.generated_text)) || '';
      } catch (_) { reply = ''; }
    }
    if (!reply) reply = '(The model returned an empty reply — try rephrasing.)';
    bubble.textContent = reply;
    hist.push({ role: 'assistant', content: reply });
    log.scrollTop = log.scrollHeight;
  });
  if (!bubble.textContent) bubble.textContent = '(Something went wrong — check the status above and try again.)';
  sendBtn.disabled = false;
}
document.querySelector('#chat-send').onclick = runChat;
document.querySelector('#chat-input').addEventListener('keydown', (e) => { if (e.key === 'Enter') runChat(); });
document.querySelector('#chat-clear').onclick = () => {
  state.chat.history = [];
  document.querySelector('#chat-log').innerHTML = '';
};

// --- Speech to text ---
async function decodeTo16k(blob) {
  const buf = await blob.arrayBuffer();
  const ctx = new (window.AudioContext || window.webkitAudioContext)();
  try {
    const decoded = await ctx.decodeAudioData(buf);
    const offline = new OfflineAudioContext(1, Math.ceil(decoded.duration * 16000), 16000);
    const src = offline.createBufferSource();
    src.buffer = decoded;
    src.connect(offline.destination);
    src.start(0);
    const rendered = await offline.startRendering();
    return rendered.getChannelData(0);
  } finally { try { await ctx.close(); } catch (_) {} }
}
async function transcribeAudio(blob) {
  const res = document.querySelector('#stt-result');
  await withPipe('stt', async (pipe) => {
    res.classList.remove('hide'); res.textContent = 'Transcribing…';
    const audio = await decodeTo16k(blob);
    const out = await pipe(audio);
    const text = (out && out.text ? out.text : '').trim();
    res.textContent = text ? 'Transcript: ' + text : '(No speech detected — try a clearer recording.)';
  });
}
document.querySelector('#stt-run').onclick = () => {
  const f = document.querySelector('#stt-file').files[0];
  const res = document.querySelector('#stt-result');
  if (!f) { res.classList.remove('hide'); res.textContent = 'Choose an audio file first, or press Record.'; return; }
  transcribeAudio(f);
};
let mediaRecorder = null, recordChunks = [];
document.querySelector('#stt-record').onclick = async () => {
  const btn = document.querySelector('#stt-record');
  if (mediaRecorder && mediaRecorder.state === 'recording') { mediaRecorder.stop(); return; }
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    recordChunks = [];
    mediaRecorder = new MediaRecorder(stream);
    mediaRecorder.ondataavailable = (e) => { if (e.data.size) recordChunks.push(e.data); };
    mediaRecorder.onstop = () => {
      stream.getTracks().forEach((t) => t.stop());
      btn.textContent = '● Record'; btn.classList.remove('recording');
      const blob = new Blob(recordChunks, { type: mediaRecorder.mimeType || 'audio/webm' });
      if (blob.size) transcribeAudio(blob);
    };
    mediaRecorder.start();
    btn.textContent = '■ Stop recording'; btn.classList.add('recording');
  } catch (_) {
    const res = document.querySelector('#stt-result');
    res.classList.remove('hide'); res.textContent = 'Microphone access was denied or is unavailable — upload an audio file instead.';
  }
};

// --- OCR ---
document.querySelector('#ocr-run').onclick = () => withPipe('ocr', async (pipe) => {
  const f = document.querySelector('#ocr-file').files[0];
  const res = document.querySelector('#ocr-result');
  if (!f) { res.classList.remove('hide'); res.textContent = 'Choose an image first.'; return; }
  res.classList.remove('hide'); res.textContent = 'Reading…';
  const out = await pipe(await loadImage(f));
  const text = (out && out[0] && out[0].generated_text ? out[0].generated_text : '').trim();
  res.innerHTML = text ? '<strong>Text found:</strong><br>' + escapeHtml(text) : '(No text found in this image — TrOCR reads printed English text best.)';
});

// --- Translation ---
document.querySelector('#tr-run').onclick = () => withPipe('translate', async (pipe) => {
  const text = document.querySelector('#tr-text').value.trim();
  const res = document.querySelector('#tr-result');
  if (!text) { res.classList.remove('hide'); res.textContent = 'Write some text first.'; return; }
  res.classList.remove('hide'); res.textContent = 'Translating…';
  const out = await pipe(text);
  const translated = (out && out[0] && out[0].translation_text ? out[0].translation_text : '').trim();
  res.innerHTML = translated ? '<strong>Translation:</strong><br>' + escapeHtml(translated) : '(No translation returned — try a shorter sentence.)';
});
