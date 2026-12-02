const app = document.querySelector('#tool-app');

app.innerHTML = `
  <section class="file-drop" id="drop" aria-label="Choose a local video">
    <label for="video"><span class="drop-icon"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 16V4m0 0 4 4m-4-4-4 4"/><path d="M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3"/></svg></span><span class="drop-title">Choose a video file already on this device</span><span class="hint">Local files only · maximum 100 MiB · about 2 minutes maximum</span><input id="video" type="file" accept="video/*" /></label>
  </section>
  <div class="file-row hide" id="filerow"><span class="file-row-icon"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="5" width="15" height="14" rx="2"/><path d="m18 10 5-3v10l-5-3z"/></svg></span><span class="file-row-name"></span><span class="file-row-size"></span><button type="button" class="file-row-change">Change</button></div>
  <p id="status" class="status" role="status" aria-live="polite"></p>
  <div class="field"><label for="operation">Operation</label>
    <select id="operation">
      <option value="compress">Compress video</option>
      <option value="convert">Convert format</option>
      <option value="trim">Trim start/end</option>
      <option value="gif">Video to GIF (max 10 seconds / 480 px wide)</option>
      <option value="audio">Extract audio</option>
    </select>
  </div>
  <div class="video-row" id="settings">
    <div class="field" id="quality-wrap"><label for="quality">Target resolution</label>
      <select id="quality"><option value="720">720p · higher quality</option><option value="480">480p · smaller</option></select>
    </div>
    <div class="field" id="quality-value-wrap"><label for="quality-value">Compression quality <span id="quality-value-label" class="range-value">32/42</span></label>
      <input id="quality-value" type="range" min="16" max="42" value="32" />
      <p class="hint">Higher values preserve more detail; lower values make smaller files.</p>
    </div>
    <div class="field hide" id="format-wrap"><label for="format">Output format</label>
      <select id="format"><option value="mp4">MP4</option><option value="webm">WebM</option></select>
    </div>
    <div class="field hide" id="audio-wrap"><label for="audio-format">Audio format</label>
      <select id="audio-format"><option value="mp3">MP3</option><option value="wav">WAV</option></select>
    </div>
    <div class="field" id="start-wrap"><label for="start">Start (seconds)</label>
      <input id="start" type="number" min="0" step="0.1" value="0" />
    </div>
    <div class="field" id="end-wrap"><label for="end">End (seconds)</label>
      <input id="end" type="number" min="0" step="0.1" value="10" />
    </div>
  </div>
  <p id="capability" class="hint">Select a local video to check browser and codec support.</p>
  <video id="preview" class="preview hide" controls playsinline></video>
  <div id="output-area" class="hide">
    <h3>Processed output</h3>
    <video id="output-video" class="preview hide" controls playsinline></video>
    <audio id="output-audio" class="hide" controls></audio>
    <img id="output-image" class="preview hide" alt="Generated GIF preview" />
    <p><a id="download" download>Download processed file</a></p>
  </div>
  <progress id="progress" max="100" value="0" class="hide" aria-label="Processing progress"></progress>
  <div class="toolbar">
    <button id="process" disabled>Process video</button>
    <button id="cancel" disabled>Cancel</button>
    <button id="reset" type="button" class="button secondary hide">Start over</button>
  </div>
  <p class="hint">Processing runs in this tab. Nothing is uploaded. Browser support and codec availability determine which actions can run.</p>
`;

const $ = (selector) => app.querySelector(selector);
const input = $('#video');
const status = $('#status');
const capability = $('#capability');
const operation = $('#operation');
const preview = $('#preview');
const outputVideo = $('#output-video');
const outputAudio = $('#output-audio');
const outputImage = $('#output-image');
const progress = $('#progress');
const processButton = $('#process');
const cancelButton = $('#cancel');
const MAX_BYTES = 100 * 1024 * 1024;
const MAX_DURATION = 120;
const isWebCodecs = typeof VideoEncoder !== 'undefined' && typeof VideoFrame !== 'undefined';
const state = {
  file: null,
  duration: 0,
  inputUrl: null,
  outputUrl: null,
  controller: null,
  encoderSupported: false,
  ffmpeg: null,
  ffmpegLoading: null,
  ffmpegCapabilities: null,
  ffmpegError: null,
  hasAudio: null,
  generation: 0,
  busy: false,
};

const setStatus = (message, kind = '') => {
  status.textContent = message;
  status.className = `status${kind ? ` ${kind}` : ''}`;
};
// FFmpeg rejects its load promise with a raw string, not an Error, so read
// .message only when it exists — otherwise the user would see "undefined".
const errorText = (error) => (error && typeof error.message === 'string' ? error.message : String(error ?? 'Unknown error'));
const ffmpegCheckReason = (what) => state.ffmpegError ? `The local FFmpeg fallback failed to load (${state.ffmpegError}).` : `Checking the local FFmpeg fallback for ${what}.`;
const show = (selector, yes) => $(selector).classList.toggle('hide', !yes);
const clearOutput = () => {
  if (state.outputUrl) URL.revokeObjectURL(state.outputUrl);
  state.outputUrl = null;
  outputVideo.pause();
  outputAudio.pause();
  outputVideo.removeAttribute('src');
  outputAudio.removeAttribute('src');
  outputImage.removeAttribute('src');
  $('#download').removeAttribute('href');
  $('#download').removeAttribute('download');
  show('#output-area', false);
  show('#output-video', false);
  show('#output-audio', false);
  show('#output-image', false);
};
const cleanupInput = () => {
  preview.pause();
  preview.removeAttribute('src');
  preview.classList.add('hide');
  if (state.inputUrl) URL.revokeObjectURL(state.inputUrl);
  state.inputUrl = null;
  state.file = null;
  state.duration = 0;
};
const releaseFFmpeg = () => {
  try { state.ffmpeg?.terminate(); } catch {}
  state.ffmpeg = null;
  state.ffmpegLoading = null;
  state.ffmpegCapabilities = null;
  state.ffmpegError = null;
  state.hasAudio = null;
};

function getOperationCapability() {
  if (!state.file || state.duration > MAX_DURATION) return { enabled: false, reason: 'Choose a valid video no longer than about 2 minutes.' };
  const op = operation.value;
  if (op === 'compress' || op === 'trim') {
    if (state.encoderSupported) return { enabled: true, engine: 'webcodecs', note: 'WebCodecs is ready; this action creates a video-only WebM locally.' };
    if (state.ffmpegCapabilities?.webm) return { enabled: true, engine: 'ffmpeg', note: 'Using the locally bundled FFmpeg.wasm fallback to create WebM.' };
    if (!state.ffmpegCapabilities) return { enabled: false, reason: ffmpegCheckReason('a supported WebM encoder') };
    return { enabled: false, reason: 'No supported VP8/WebM encoder is available in this browser.' };
  }
  if (op === 'convert') {
    const format = $('#format').value;
    if (format === 'webm' && state.encoderSupported) return { enabled: true, engine: 'webcodecs', note: 'WebCodecs can transcode to video-only WebM. Audio tracks are not copied.' };
    if (format === 'mp4' && state.ffmpegCapabilities?.mp4) return { enabled: true, engine: 'ffmpeg', note: 'FFmpeg.wasm will convert locally to MP4.' };
    if (format === 'webm' && state.ffmpegCapabilities?.webm) return { enabled: true, engine: 'ffmpeg', note: 'FFmpeg.wasm will convert locally to WebM.' };
    if (!state.ffmpegCapabilities) return { enabled: false, reason: ffmpegCheckReason('this output format') };
    return { enabled: false, reason: `This browser's FFmpeg build has no verified ${format.toUpperCase()} encoder.` };
  }
  if (op === 'gif') {
    if (state.ffmpegCapabilities?.gif) return { enabled: true, engine: 'ffmpeg', note: 'FFmpeg.wasm will create a GIF, limited to 10 seconds and 480 px wide.' };
    return { enabled: false, reason: !state.ffmpegCapabilities ? ffmpegCheckReason('GIF support') : 'This browser has no verified GIF encoder in its FFmpeg build.' };
  }
  if (op === 'audio') {
    const format = $('#audio-format').value;
    const supported = format === 'mp3' ? state.ffmpegCapabilities?.mp3 : state.ffmpegCapabilities?.wav;
    if (state.ffmpegCapabilities && state.hasAudio === false) return { enabled: false, reason: 'This video has no audio track to extract.' };
    if (supported) return { enabled: true, engine: 'ffmpeg', note: `FFmpeg.wasm will extract ${format.toUpperCase()} audio locally.` };
    return { enabled: false, reason: !state.ffmpegCapabilities ? ffmpegCheckReason(`${format.toUpperCase()} support`) : `This browser's FFmpeg build has no verified ${format.toUpperCase()} encoder.` };
  }
  return { enabled: false, reason: 'Select a supported operation.' };
}

function refreshControls() {
  const op = operation.value;
  show('#quality-wrap', op === 'compress');
  show('#quality-value-wrap', op === 'compress');
  show('#format-wrap', op === 'convert');
  show('#audio-wrap', op === 'audio');
  show('#start-wrap', op === 'trim' || op === 'gif');
  show('#end-wrap', op === 'trim' || op === 'gif');
  if (!state.file) {
    processButton.disabled = true;
    capability.textContent = 'Select a local video to check browser and codec support.';
    return;
  }
  const cap = getOperationCapability();
  processButton.disabled = state.busy || !cap.enabled;
  capability.textContent = cap.enabled ? cap.note : `Unavailable: ${cap.reason}`;
}

async function probeWebCodecs() {
  if (!isWebCodecs || typeof VideoEncoder.isConfigSupported !== 'function') return false;
  try {
    const result = await VideoEncoder.isConfigSupported({
      codec: 'vp8', width: 640, height: 360, bitrate: 500_000, framerate: 30,
    });
    return result.supported === true;
  } catch {
    return false;
  }
}

input.addEventListener('change', async () => {
  const file = input.files?.[0];
  if (!file) return;
  if (state.controller) {
    state.controller.abort();
    try { state.controller.cancelFn?.(); } catch {}
  }
  state.generation++;
  state.busy = false;
  state.controller = null;
  releaseFFmpeg();
  clearOutput();
  cleanupInput();
  input.value = '';
  if (!file.type || !file.type.toLowerCase().startsWith('video/')) {
    setStatus('Choose a video file with a video MIME type.', 'error');
    refreshControls();
    return;
  }
  if (file.size > MAX_BYTES) {
    setStatus('This video is over the 100 MiB limit.', 'error');
    refreshControls();
    return;
  }
  state.file = file;
  const row = $('#filerow');
  row.querySelector('.file-row-name').textContent = file.name;
  row.querySelector('.file-row-size').textContent = (file.size / 1024 / 1024).toFixed(1) + ' MB';
  row.classList.remove('hide');
  $('#drop').classList.add('hide');
  $('#reset').classList.remove('hide');
  const fileToken = state.generation;
  state.inputUrl = URL.createObjectURL(file);
  preview.src = state.inputUrl;
  preview.classList.remove('hide');
  preview.onloadedmetadata = async () => {
    state.duration = Number.isFinite(preview.duration) ? preview.duration : 0;
    if (!state.duration || !preview.videoWidth || !preview.videoHeight) {
      cleanupInput();
      setStatus('This file has no readable video track or its metadata could not be decoded.', 'error');
      refreshControls();
      return;
    }
    $('#end').value = Math.min(10, Number(state.duration.toFixed(1)));
    state.encoderSupported = await probeWebCodecs();
    if (fileToken !== state.generation || state.file !== file) return;
    const warnings = [];
    if (preview.videoHeight > 720) warnings.push('Above 720p: processing may be slow and memory-intensive.');
    if (state.duration > MAX_DURATION) warnings.push('This video is longer than the approximately 2-minute limit; processing is disabled.');
    const engineMessage = isWebCodecs
      ? (state.encoderSupported ? 'WebCodecs VP8 encoding detected.' : 'WebCodecs VP8 encoding is unavailable.')
      : 'WebCodecs unavailable; use current Chrome or Edge for best support.';
    setStatus([`Duration ${state.duration.toFixed(1)} s · ${preview.videoWidth}×${preview.videoHeight}.`, engineMessage, ...warnings].join(' '), state.duration > MAX_DURATION ? 'error' : '');
    refreshControls();
    if (!state.encoderSupported) {
      capability.textContent = 'WebCodecs is unavailable for this file; loading the local FFmpeg fallback…';
      getFFmpeg(fileToken).then(refreshControls).catch(() => {
        if (fileToken === state.generation) refreshControls();
      });
    }
  };
  preview.onerror = () => {
    cleanupInput();
    setStatus('This browser cannot decode the selected video. Use a video format supported by current Chrome or Edge.', 'error');
    refreshControls();
  };
  setStatus('Checking local file metadata and available browser codecs…');
  refreshControls();
});

for (const selector of ['#operation', '#quality', '#quality-value', '#format', '#audio-format']) $(selector).addEventListener('change', () => {
  refreshControls();
  const op = operation.value;
  const needsFallback = op === 'gif' || op === 'audio' || (op === 'convert' && ($('#format').value === 'mp4' || !state.encoderSupported)) || ((op === 'compress' || op === 'trim') && !state.encoderSupported);
  if (state.file && needsFallback && !state.ffmpegCapabilities && !state.ffmpegLoading) {
    const token = state.generation;
    capability.textContent = 'Loading the local FFmpeg fallback and checking available encoders…';
    getFFmpeg(token).then(refreshControls).catch(() => {
      if (token === state.generation) refreshControls();
    });
  }
});
const setRangeFill = () => { const r = $('#quality-value'); r.style.setProperty('--fill', ((r.value - r.min) / (r.max - r.min) * 100) + '%'); };
$('#quality-value').addEventListener('input', () => {
  $('#quality-value-label').textContent = $('#quality-value').value + '/42';
  setRangeFill();
  refreshControls();
});
setRangeFill();
for (const selector of ['#start', '#end']) $(selector).addEventListener('input', () => {
  const start = Number($('#start').value);
  const end = Number($('#end').value);
  const op = operation.value;
  if ((op === 'trim' || op === 'gif') && (start < 0 || end <= start || end > state.duration || (op === 'gif' && end - start > 10))) {
    capability.textContent = op === 'gif'
      ? 'Unavailable: choose a valid range of at most 10 seconds within the video.'
      : 'Unavailable: end must be after start and within the video duration.';
    processButton.disabled = true;
  } else refreshControls();
});

const toBytes = (value) => new TextEncoder().encode(value);
const concatBytes = (...parts) => {
  const size = parts.reduce((n, p) => n + p.length, 0);
  const out = new Uint8Array(size);
  let offset = 0;
  for (const part of parts) { out.set(part, offset); offset += part.length; }
  return out;
};
const uintBytes = (n, length) => {
  const bytes = new Uint8Array(length);
  for (let i = length - 1; i >= 0; i--) { bytes[i] = n & 255; n = Math.floor(n / 256); }
  return bytes;
};
const idBytes = (hex) => Uint8Array.from(hex.match(/.{2}/g), (b) => parseInt(b, 16));
function ebmlSize(n) {
  for (let length = 1; length <= 8; length++) {
    if (n < (2 ** (7 * length)) - 1) return uintBytes(n + 2 ** (7 * length), length);
  }
  throw new Error('WebM segment is too large.');
}
function element(id, payload) { return concatBytes(idBytes(id), ebmlSize(payload.length), payload); }
const stringElement = (id, value) => element(id, toBytes(value));
const uintElement = (id, value, length = 1) => element(id, uintBytes(value, length));
function makeWebM(chunks, width, height, durationMs) {
  const ebmlHeader = element('1a45dfa3', concatBytes(
    uintElement('4286', 1), uintElement('42f7', 1), uintElement('42f2', 4), uintElement('42f3', 8),
    stringElement('4282', 'webm'), uintElement('4287', 4), uintElement('4285', 2),
  ));
  const info = element('1549a966', concatBytes(
    uintElement('2ad7b1', 1_000_000, 3),
    stringElement('4d80', 'Calmer local video tool'), stringElement('5741', 'Calmer local video tool'),
    element('4489', new Uint8Array(new Float64Array([durationMs]).buffer).reverse()),
  ));
  const video = element('e0', concatBytes(uintElement('b0', width, 2), uintElement('ba', height, 2)));
  const track = element('ae', concatBytes(
    uintElement('d7', 1), uintElement('73c5', 1), uintElement('83', 1), stringElement('86', 'V_VP8'), video,
  ));
  const tracks = element('1654ae6b', track);
  const clusters = [];
  for (const chunk of chunks) {
    const timestamp = Math.max(0, Math.round(chunk.timestamp / 1000));
    const frame = new Uint8Array(chunk.byteLength);
    chunk.copyTo(frame);
    const block = concatBytes(Uint8Array.of(0x81, 0, 0, chunk.type === 'key' ? 0x80 : 0), frame);
    clusters.push(element('1f43b675', concatBytes(uintElement('e7', timestamp, 4), element('a3', block))));
  }
  const segmentPayload = concatBytes(info, tracks, ...clusters);
  return new Blob([ebmlHeader, idBytes('18538067'), ebmlSize(segmentPayload.length), segmentPayload], { type: 'video/webm' });
}

function checkRange(op) {
  const start = Number($('#start').value);
  const end = Number($('#end').value);
  if ((op === 'trim' || op === 'gif') && (!Number.isFinite(start) || !Number.isFinite(end) || start < 0 || end <= start || end > state.duration)) {
    throw new Error('Set a valid start and end within the video duration.');
  }
  if (op === 'gif' && end - start > 10) throw new Error('GIF duration is limited to 10 seconds.');
  return op === 'trim' || op === 'gif' ? { start, end } : { start: 0, end: state.duration };
}
function assertActive(token) {
  if (token !== state.generation || state.controller?.signal.aborted) throw new DOMException('Processing cancelled.', 'AbortError');
}

async function runWebCodecs(cap, token, range) {
  const source = preview;
  const targetHeight = operation.value === 'compress' ? Number($('#quality').value) : source.videoHeight;
  const scale = Math.min(1, targetHeight / source.videoHeight);
  const width = Math.max(2, Math.floor(source.videoWidth * scale / 2) * 2);
  const height = Math.max(2, Math.floor(source.videoHeight * scale / 2) * 2);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d', { alpha: false });
  if (!ctx) throw new Error('Canvas video processing is unavailable in this browser.');
  const chunks = [];
  let encoderError = null;
  const encoder = new VideoEncoder({
    output: (chunk) => chunks.push(chunk),
    error: (error) => { encoderError = error; },
  });
  state.controller.cancelFn = () => { try { encoder.close(); } catch {} source.pause(); };
  const quality = Number($('#quality-value').value);
  const bitrate = Math.round(quality * (targetHeight === 720 ? 60_000 : 30_000));
  encoder.configure({ codec: 'vp8', width, height, bitrate, framerate: 24, latencyMode: 'realtime' });
  try {
    source.pause();
    if (Math.abs(source.currentTime - range.start) > 0.05) {
      source.currentTime = range.start;
      await new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error('Could not seek to the selected start time.')), 8000);
        source.addEventListener('seeked', () => { clearTimeout(timer); resolve(); }, { once: true });
      });
    }
    await source.play();
    const startedAt = performance.now();
    let lastTimestamp = -1;
    await new Promise((resolve, reject) => {
      const tick = () => {
        try {
          assertActive(token);
          if (encoderError) throw encoderError;
          const elapsed = source.currentTime - range.start;
          progress.value = Math.min(99, Math.max(0, elapsed / (range.end - range.start) * 100));
          if (source.currentTime >= range.end || source.ended) { source.pause(); resolve(); return; }
          if (source.readyState >= 2 && elapsed >= 0 && performance.now() - startedAt >= 0) {
            const timestamp = Math.round(elapsed * 1_000_000);
            if (timestamp > lastTimestamp && encoder.encodeQueueSize < 8) {
              ctx.drawImage(source, 0, 0, width, height);
              const frame = new VideoFrame(canvas, { timestamp });
              encoder.encode(frame, { keyFrame: chunks.length === 0 || timestamp % 2_000_000 < 50_000 });
              frame.close();
              lastTimestamp = timestamp;
            }
          }
          requestAnimationFrame(tick);
        } catch (error) { reject(error); }
      };
      requestAnimationFrame(tick);
    });
    await encoder.flush();
    if (encoderError) throw encoderError;
    if (!chunks.length) throw new Error('No video frames could be encoded.');
    const blob = makeWebM(chunks, width, height, (range.end - range.start) * 1000);
    return { blob, name: `${safeStem(state.file.name)}-${operation.value}.webm`, kind: 'video' };
  } finally {
    source.pause();
    try { if (encoder.state !== 'closed') encoder.close(); } catch {}
    canvas.width = 1;
    canvas.height = 1;
  }
}

const safeStem = (name) => name.replace(/\.[^.]+$/, '').replace(/[^\p{L}\p{N}_-]+/gu, '-').slice(0, 80) || 'video';
async function getFFmpeg(token) {
  if (!state.ffmpegLoading) state.ffmpegLoading = (async () => {
    const { FFmpeg } = await import('@ffmpeg/ffmpeg');
    const ffmpeg = new FFmpeg();
    let logText = '';
    ffmpeg.on('log', ({ message }) => { logText += `${message}\n`; });
    ffmpeg.on('progress', ({ progress: ratio }) => {
      if (state.busy && state.controller && !state.controller.signal.aborted) progress.value = Math.max(0, Math.min(99, Math.round(ratio * 100)));
    });
    await ffmpeg.load({
      coreURL: new URL('/ffmpeg/ffmpeg-core.js', window.location.href).href,
      wasmURL: new URL('/ffmpeg/ffmpeg-core.wasm', window.location.href).href,
    });
    if (token !== state.generation) { try { ffmpeg.terminate(); } catch {} throw new DOMException('Processing cancelled.', 'AbortError'); }
    let mediaInfo = '';
    if (state.file) {
      await ffmpeg.writeFile('probe-input', new Uint8Array(await state.file.arrayBuffer()));
      logText = '';
      try { await ffmpeg.exec(['-hide_banner', '-i', 'probe-input']); } catch {}
      mediaInfo = logText;
      try { await ffmpeg.deleteFile('probe-input'); } catch {}
    }
    state.hasAudio = /Stream #\d+:\d+.*?: Audio:/.test(mediaInfo);
    logText = '';
    await ffmpeg.exec(['-hide_banner', '-encoders']);
    const encoderList = logText;
    if (token !== state.generation) { try { ffmpeg.terminate(); } catch {} throw new DOMException('Processing cancelled.', 'AbortError'); }
    state.ffmpegCapabilities = {
      mp4: /\blibx264\b/.test(encoderList) && (!state.hasAudio || /\baac\b/.test(encoderList)),
      webm: /\blibvpx-vp9\b/.test(encoderList) && (!state.hasAudio || /\blibopus\b/.test(encoderList)),
      gif: /\bgif\b/.test(encoderList),
      mp3: /\blibmp3lame\b/.test(encoderList),
      wav: /\bpcm_s16le\b/.test(encoderList),
    };
    state.ffmpeg = ffmpeg;
    return ffmpeg;
  })().catch((error) => { state.ffmpegLoading = null; state.ffmpegError = errorText(error); throw error; });
  const ffmpeg = await state.ffmpegLoading;
  assertActive(token);
  refreshControls();
  return ffmpeg;
}

async function runFFmpeg(token, op, range) {
  const ffmpeg = await getFFmpeg(token);
  const inputName = 'input-video';
  const format = op === 'convert' ? $('#format').value : op === 'audio' ? $('#audio-format').value : op === 'gif' ? 'gif' : 'webm';
  if (op === 'compress' || op === 'trim' || (op === 'convert' && format === 'webm')) {
    if (!state.ffmpegCapabilities?.webm) throw new Error('The loaded FFmpeg build does not include the VP8/Opus encoders required for WebM.');
  }
  if (op === 'convert' && format === 'mp4' && !state.ffmpegCapabilities?.mp4) throw new Error('This FFmpeg build does not include both H.264 and AAC encoders required for MP4.');
  if (op === 'gif' && !state.ffmpegCapabilities?.gif) throw new Error('This FFmpeg build does not include a GIF encoder.');
  if (op === 'audio' && state.hasAudio === false) throw new Error('This video has no audio track to extract.');
  if (op === 'audio' && !(format === 'mp3' ? state.ffmpegCapabilities?.mp3 : state.ffmpegCapabilities?.wav)) throw new Error(`This FFmpeg build does not include the ${format.toUpperCase()} encoder.`);
  let outputName = `output.${format}`;
  let args = ['-y', '-i', inputName];
  if (op === 'trim' || op === 'gif') args.push('-ss', String(range.start), '-t', String(range.end - range.start));
  if (op === 'compress') {
    const h = Number($('#quality').value);
    const quality = Number($('#quality-value').value);
    args.push('-vf', `scale=-2:min(${h}\\,ih)`, '-c:v', 'libvpx-vp9', '-deadline', 'realtime', '-cpu-used', '8', '-b:v', '0', '-crf', String(58 - quality), '-c:a', 'libopus');
  } else if (op === 'trim' || (op === 'convert' && format === 'webm')) {
    args.push('-c:v', 'libvpx-vp9', '-deadline', 'realtime', '-cpu-used', '8', '-crf', '32', '-c:a', 'libopus');
  } else if (op === 'convert' && format === 'mp4') {
    args.push('-c:v', 'libx264', '-preset', 'ultrafast', '-crf', '28', '-c:a', 'aac', '-movflags', '+faststart');
  } else if (op === 'gif') {
    args.push('-filter_complex', "[0:v]fps=12,scale=w='min(480,iw)':h=-1:flags=lanczos,split[a][b];[a]palettegen=stats_mode=diff[pal];[b][pal]paletteuse=dither=bayer[v]", '-map', '[v]');
  } else if (op === 'audio') {
    args.push('-vn');
    if (format === 'mp3') args.push('-c:a', 'libmp3lame', '-q:a', '4');
    else args.push('-c:a', 'pcm_s16le');
  }
  args.push(outputName);
  state.controller.cancelFn = () => { try { ffmpeg.terminate(); } catch {} state.ffmpeg = null; state.ffmpegLoading = null; state.ffmpegCapabilities = null; };
  try {
    await ffmpeg.writeFile(inputName, new Uint8Array(await state.file.arrayBuffer()));
    assertActive(token);
    const resultCode = await ffmpeg.exec(args);
    assertActive(token);
    if (resultCode !== 0) throw new Error('FFmpeg could not process this video with the available local codecs.');
    const data = await ffmpeg.readFile(outputName);
    if (!(data instanceof Uint8Array) || !data.length) throw new Error('The encoder returned an empty output file.');
    const mime = format === 'mp4' ? 'video/mp4' : format === 'webm' ? 'video/webm' : format === 'gif' ? 'image/gif' : format === 'mp3' ? 'audio/mpeg' : 'audio/wav';
    return { blob: new Blob([data], { type: mime }), name: `${safeStem(state.file.name)}-${op}.${format}`, kind: op === 'audio' ? 'audio' : op === 'gif' ? 'image' : 'video', ffmpeg, inputName, outputName };
  } finally {
    try { await ffmpeg.deleteFile(inputName); } catch {}
    try { await ffmpeg.deleteFile(outputName); } catch {}
  }
}

function presentOutput(result) {
  clearOutput();
  state.outputUrl = URL.createObjectURL(result.blob);
  const link = $('#download');
  link.href = state.outputUrl;
  link.download = result.name;
  if (result.kind === 'video') { outputVideo.src = state.outputUrl; show('#output-video', true); }
  else if (result.kind === 'audio') { outputAudio.src = state.outputUrl; show('#output-audio', true); }
  else { outputImage.src = state.outputUrl; show('#output-image', true); }
  show('#output-area', true);
}

processButton.addEventListener('click', async () => {
  if (!state.file || state.busy) return;
  const cap = getOperationCapability();
  if (!cap.enabled) { capability.textContent = `Unavailable: ${cap.reason}`; return; }
  const op = operation.value;
  let range;
  try { range = checkRange(op); }
  catch (error) { setStatus(error.message, 'error'); return; }
  clearOutput();
  state.busy = true;
  const token = ++state.generation;
  state.controller = new AbortController();
  progress.value = 0;
  progress.classList.remove('hide');
  cancelButton.disabled = false;
  processButton.disabled = true;
  setStatus('Processing locally in this tab…');
  try {
    let result;
    if (cap.engine === 'webcodecs') result = await runWebCodecs(cap, token, range);
    else result = await runFFmpeg(token, op, range);
    assertActive(token);
    presentOutput(result);
    progress.value = 100;
    setStatus(`Finished locally: ${result.name}. Preview it here or download the output.${cap.engine === 'webcodecs' ? ' Note: this output is video-only — the original audio track was not copied.' : ''}`, 'success');
  } catch (error) {
    if (error?.name === 'AbortError' || state.controller?.signal.aborted) setStatus('Processing cancelled.');
    else setStatus(error ? errorText(error) : 'Processing failed. The input file was not uploaded.', 'error');
  } finally {
    if (token === state.generation) {
      state.busy = false;
      state.controller = null;
      cancelButton.disabled = true;
      refreshControls();
    }
  }
});

cancelButton.addEventListener('click', () => {
  if (!state.controller) return;
  state.controller.abort();
  try { state.controller.cancelFn?.(); } catch {}
  state.generation++;
  state.busy = false;
  state.controller = null;
  progress.classList.add('hide');
  cancelButton.disabled = true;
  refreshControls();
  setStatus('Processing cancelled. Temporary output will be discarded.');
});

$('#reset').addEventListener('click', () => {
  if (state.controller) {
    state.controller.abort();
    try { state.controller.cancelFn?.(); } catch {}
  }
  state.generation++;
  releaseFFmpeg();
  state.busy = false;
  state.controller = null;
  clearOutput();
  cleanupInput();
  input.value = '';
  $('#filerow').classList.add('hide');
  $('#drop').classList.remove('hide');
  $('#reset').classList.add('hide');
  $('#start').value = '0';
  $('#end').value = '10';
  progress.value = 0;
  progress.classList.add('hide');
  cancelButton.disabled = true;
  setStatus('');
  refreshControls();
});

if (!isWebCodecs) {
  capability.textContent = 'WebCodecs is unavailable. Use current Chrome or Edge; some actions may use the FFmpeg.wasm fallback if isolation and codecs are available.';
}
refreshControls();

const drop=$('#drop');['dragenter','dragover'].forEach(e=>drop.addEventListener(e,ev=>{ev.preventDefault();drop.classList.add('is-dragover')}));drop.addEventListener('dragleave',ev=>{if(!drop.contains(ev.relatedTarget))drop.classList.remove('is-dragover')});drop.addEventListener('drop',ev=>{ev.preventDefault();drop.classList.remove('is-dragover');const fs=ev.dataTransfer.files;if(fs.length){input.files=fs;input.dispatchEvent(new Event('change',{bubbles:true}))}});document.querySelector('.file-row-change').onclick=()=>input.click();
