const app = document.querySelector('#tool-app');
app.innerHTML = `
  <div class="field"><label for="input">Your caption</label><textarea id="input" rows="6" placeholder="Write your caption here — use blank lines between paragraphs…"></textarea></div>
  <div class="counters" id="counters">
    <span class="pill" id="c-chars">0 / 2,200 characters</span>
    <span class="pill" id="c-tags">0 / 30 hashtags</span>
    <span class="pill" id="c-words">0 words</span>
    <span class="pill" id="c-lines">0 lines</span>
  </div>
  <p id="status" class="status" role="status"></p>
  <div class="field"><label>Preview — how it will look on Instagram</label><div id="preview" class="caption-preview">Your formatted caption will appear here.</div></div>
  <p class="hint">Blank lines are kept with an invisible character Instagram can't strip — paste the copied text straight into Instagram.</p>
  <div class="actions"><button id="copy">Copy caption with line breaks</button><button id="clear" class="button secondary" type="button">Clear</button></div>`;

// Instagram collapses empty lines in a caption. Replacing each empty line
// with U+2800 (braille pattern blank — invisible, but a real character)
// makes Instagram keep the line break.
const BLANK = '\u2800';
const formatCaption = (text) => text.split('\n').map((line) => (line.trim() === '' ? BLANK : line)).join('\n');

const $ = (s) => document.querySelector(s);
const input = $('#input'), status = $('#status'), preview = $('#preview');

function refresh() {
  const text = input.value;
  const chars = [...text].length;
  const tags = (text.match(/#[\p{L}\p{N}_]+/gu) || []).length;
  const words = text.trim() === '' ? 0 : text.trim().split(/\s+/).length;
  const lines = text === '' ? 0 : text.split('\n').length;
  const charsEl = $('#c-chars'), tagsEl = $('#c-tags');
  charsEl.textContent = `${chars.toLocaleString()} / 2,200 characters`;
  charsEl.classList.toggle('over', chars > 2200);
  tagsEl.textContent = `${tags} / 30 hashtags`;
  tagsEl.classList.toggle('over', tags > 30);
  $('#c-words').textContent = `${words.toLocaleString()} words`;
  $('#c-lines').textContent = `${lines} line${lines === 1 ? '' : 's'}`;
  const formatted = formatCaption(text);
  preview.textContent = formatted || 'Your formatted caption will appear here.';
  if (chars > 2200) {
    status.textContent = 'Over the 2,200 character caption limit — Instagram will cut the rest off.';
    status.className = 'status error';
  } else if (tags > 30) {
    status.textContent = 'Over the 30 hashtag limit — Instagram ignores the extras.';
    status.className = 'status error';
  } else if (status.className === 'status error') {
    status.textContent = '';
    status.className = 'status';
  }
}

input.addEventListener('input', refresh);

async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch (_) {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    let ok = false;
    try { ok = document.execCommand('copy'); } catch (_) { /* ignore */ }
    ta.remove();
    return ok;
  }
}

$('#copy').onclick = async () => {
  const text = input.value;
  if (!text.trim()) { status.textContent = 'Write a caption first.'; status.className = 'status error'; input.focus(); return; }
  const ok = await copyText(formatCaption(text));
  if (ok) {
    status.textContent = 'Copied with line breaks kept — paste it into Instagram and the blank lines will stay.';
    status.className = 'status success';
  } else {
    status.textContent = 'Copy failed in this browser — select the preview text and copy it manually.';
    status.className = 'status error';
  }
};

$('#clear').onclick = () => {
  input.value = '';
  refresh();
  status.textContent = '';
  status.className = 'status';
  input.focus();
};

refresh();
