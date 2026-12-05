import {toMarkdown, toSarif, toJson} from '../lib/skill-scan/index.js';
import {fromPaste, fromZipBytes, fromFileList, fromGitHub, LIMITS, IntakeError} from '../lib/skill-scan/intake.js';

const HARD_TIMEOUT_MS = 45000; // wall-clock guard around the worker (the engine has its own, shorter deadline)
const SEV_ORDER = ['critical', 'high', 'medium', 'low', 'info'];
const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
const kb = (n) => (n >= 1048576 ? (n / 1048576).toFixed(1) + ' MB' : n >= 1024 ? Math.round(n / 1024) + ' KB' : n + ' B');

const app = document.querySelector('#tool-app');
app.innerHTML = `<p><strong>Local files never leave this device.</strong> Nothing is uploaded and no skill code is executed. A GitHub scan contacts GitHub only after you press Scan.</p>
<div class="tool-tabs" role="tablist" aria-label="Skill input method"><button data-input="paste" role="tab" aria-selected="true">Paste SKILL.md</button><button data-input="github" role="tab" aria-selected="false">GitHub URL</button><button data-input="upload" role="tab" aria-selected="false">ZIP or folder</button></div>
<section id="paste"><div class="field"><label for="skilltext">Paste skill contents</label><textarea id="skilltext" rows="7" placeholder="Paste SKILL.md text here"></textarea></div></section>
<section id="github" class="hide"><div class="field"><label for="gh">Public GitHub repository or folder URL</label><input id="gh" type="url" placeholder="https://github.com/owner/repo/tree/main/path"/></div><p class="hint">The ref is resolved to an exact commit first and every file is read at that commit, so the report describes one immutable revision. Anonymous GitHub API limit: 60 requests/hour (a scan uses two).</p></section>
<section id="upload" class="hide"><div class="field"><label for="zip">Upload ZIP or .skill</label><input id="zip" type="file" accept=".zip,.skill,application/zip"/></div><div class="field"><label for="folder">Select skill folder</label><input id="folder" type="file" webkitdirectory multiple/></div><p class="hint">Up to ${LIMITS.maxTotalBytes / 1048576} MB and ${LIMITS.maxFiles} files. Archives are inflated with hard size caps. Binaries are listed and flagged, never run.</p></section>
<button id="scan">Scan locally</button> <button id="cancel" class="hide" type="button">Cancel</button>
<p id="status" class="status" role="status" aria-live="polite"></p><div id="results" tabindex="-1"></div>`;

let mode = 'paste', abort = null, lastReport = null;
const setStatus = (t) => { $('#status').textContent = t; };
for (const b of document.querySelectorAll('[data-input]')) b.onclick = () => {
  mode = b.dataset.input;
  for (const x of document.querySelectorAll('[data-input]')) x.setAttribute('aria-selected', String(x === b));
  for (const id of ['paste', 'upload', 'github']) $('#' + id).classList.toggle('hide', id !== mode);
};

// ───────────── scanning (worker with in-thread fallback and a hard timeout) ─────────────
function runScan(input) {
  return new Promise((resolve, reject) => {
    let w;
    try { w = new Worker(new URL('./skill-review.worker.js', import.meta.url), {type: 'module'}); }
    catch { import('../lib/skill-scan/index.js').then((m) => m.scanSkill(input)).then(resolve, reject); return; }
    const timer = setTimeout(() => { w.terminate(); reject(Object.assign(new Error('timeout'), {code: 'timeout'})); }, HARD_TIMEOUT_MS);
    w.onmessage = (e) => { clearTimeout(timer); w.terminate(); e.data.ok ? resolve(e.data.report) : reject(new Error(e.data.error)); };
    w.onerror = (e) => { clearTimeout(timer); w.terminate(); reject(new Error(e.message || 'Worker failed')); };
    w.postMessage({input});
  });
}

async function collect() {
  if (mode === 'paste') {
    const t = $('#skilltext').value; if (!t.trim()) throw new IntakeError('empty', 'Paste a SKILL.md first.');
    return fromPaste(t);
  }
  if (mode === 'upload') {
    const zip = $('#zip').files[0], folder = $('#folder').files;
    if (zip) { if (zip.size > LIMITS.maxTotalBytes) throw new IntakeError('too-large', `That file is ${kb(zip.size)}; the limit is ${LIMITS.maxTotalBytes / 1048576} MB.`); setStatus('Reading archive…'); return fromZipBytes(new Uint8Array(await zip.arrayBuffer()), zip.name); }
    if (folder.length) { setStatus(`Reading ${folder.length} files…`); return fromFileList(folder); }
    throw new IntakeError('empty', 'Choose a ZIP or a folder first.');
  }
  const url = $('#gh').value.trim(); if (!url) throw new IntakeError('empty', 'Enter a GitHub URL first.');
  abort = new AbortController(); $('#cancel').classList.remove('hide');
  setStatus('Resolving commit…');
  return fromGitHub(url, {signal: abort.signal, onProgress: (d, n) => setStatus(`Fetching files… ${d}/${n}`)});
}

$('#cancel').onclick = () => { if (abort) abort.abort(); };
$('#scan').onclick = async () => {
  const btn = $('#scan'); btn.disabled = true; $('#results').innerHTML = ''; lastReport = null;
  try {
    const input = await collect();
    setStatus(`Scanning ${input.files.length} file${input.files.length === 1 ? '' : 's'}…`);
    const report = await runScan(input);
    lastReport = report; render(report); setStatus('Scan complete.'); $('#results').focus();
  } catch (e) {
    if (e && e.name === 'AbortError') setStatus('Cancelled.');
    else if (e && e.code === 'timeout') { setStatus(''); $('#results').innerHTML = `<section class="result"><h2>Scan timed out</h2><p><strong>Treat this skill as high risk.</strong> Analysis did not finish within ${HARD_TIMEOUT_MS / 1000} seconds. Hostile files can be crafted to stall scanners, or the skill is simply very large. Try scanning individual folders.</p></section>`; }
    else setStatus(e instanceof IntakeError ? e.message : `Could not scan: ${(e && e.message) || e}`);
  } finally { btn.disabled = false; abort = null; $('#cancel').classList.add('hide'); }
};

// ───────────── rendering ─────────────
const LEVEL_CLASS = {blocked: 'risk-critical', high: 'risk-high', review: 'risk-medium', low: 'risk-low'};
function render(r) {
  const s = r.skill, v = r.verdict, c = r.counts, cov = r.coverage;
  const hidden = r.findings.filter((f) => f.sev === 'info').length;
  const drivers = r.findings.filter((f) => f.sev !== 'info').slice(0, 3);
  const declared = r.capabilities.declared, observed = r.capabilities.observed;
  $('#results').innerHTML = `<section class="result"><h2>TL;DR</h2>
<p>${s && s.name ? `<strong>${esc(s.name)}</strong> · ` : ''}${esc(s && s.description ? s.description : 'No skill description found.')}</p>
<p class="${LEVEL_CLASS[v.level]}"><strong>${esc(v.label)} · risk ${v.score}/100</strong></p>
<p>Critical ${c.critical} · High ${c.high} · Medium ${c.medium} · Low ${c.low} · Info ${c.info}</p>
<p>${esc(v.recommendation)}</p>
${drivers.length ? `<p class="small"><strong>Biggest drivers:</strong> ${drivers.map((f) => `<a href="#finding-${r.findings.indexOf(f)}">${esc(f.title)}</a>`).join(' · ')}</p>` : ''}
${cov.complete ? '' : `<p class="danger-box"><strong>Coverage is incomplete.</strong> ${esc(cov.notes.join(' '))}${cov.skipped.filter((x) => x.blocking).length ? ' Not scanned: ' + cov.skipped.filter((x) => x.blocking).map((x) => `<code>${esc(x.path)}</code> (${esc(x.reason)})`).join(', ') : ''}</p>`}
<p class="small muted">${cov.scanned} of ${cov.total} files scanned (${kb(cov.bytesScanned)}) · ${r.durationMs} ms · v${esc(r.tool.version)}${r.source.commit ? ` · commit <code>${esc(r.source.commit.slice(0, 12))}</code>` : ''}<br/>Content SHA-256 <code>${esc(r.contentHash || 'n/a')}</code></p>
<h3>What this skill appears to do</h3>
<p class="small"><strong>Declared tools:</strong> ${declared.length ? esc(s ? s.tools.join(', ') : '') : 'none declared'}<br/><strong>Observed in files:</strong> ${observed.length ? observed.map((o) => esc(o.text)).join('; ') : 'nothing notable'}</p>
${s && s.hooks.length ? `<p class="danger-box"><strong>Hooks run automatically:</strong> ${s.hooks.map((h) => `<code>${esc(h.slice(0, 160))}</code>`).join(', ')}</p>` : ''}
${r.iocs.domains.length ? `<details><summary>External domains (${r.iocs.domains.length})</summary><ul>${r.iocs.domains.map((d) => `<li><code>${esc(d.host)}</code>${d.trusted ? ' <span class="small muted">well-known</span>' : ''} — ${esc(d.files.slice(0, 3).join(', '))}${d.files.length > 3 ? '…' : ''}</li>`).join('')}</ul></details>` : ''}
<details><summary>Files (${r.files.length})</summary><div style="overflow:auto"><table class="findings"><thead><tr><th>Path</th><th>Type</th><th>Size</th><th>SHA-256</th></tr></thead><tbody>${r.files.map((f) => `<tr><td><code>${esc(f.path)}</code></td><td>${esc(f.reason || f.kind)}${f.scanned ? ' · scanned' : ''}</td><td>${kb(f.size)}</td><td><code>${esc((f.sha256 || '').slice(0, 12))}</code></td></tr>`).join('')}</tbody></table></div></details>
</section>
<h2>Findings</h2>
<div class="toolbar"><label for="minsev">Show</label> <select id="minsev"><option value="info">all (${r.findings.length})</option><option value="low">low and above</option><option value="medium">medium and above</option><option value="high">high and above</option></select></div>
<div style="overflow:auto"><table class="findings"><thead><tr><th>Severity</th><th>Rule</th><th>File:line</th><th>Evidence &amp; explanation</th><th>Confidence</th></tr></thead><tbody id="rows">${r.findings.map((f, i) => row(f, i)).join('')}</tbody></table></div>
${r.droppedFindings ? `<p class="small muted">${r.droppedFindings} lower-ranked findings omitted from the list.</p>` : ''}
${r.findings.length ? '' : '<p>No findings.</p>'}
<p class="danger-box"><strong>Limits of static analysis:</strong> this is a pattern, structure and decoding scan. It cannot prove a skill is safe: logic that only misbehaves at runtime, content that changes after you scan, and well-disguised instructions can all evade it. “${esc(LEVEL_LABEL_LOW)}” means lower risk, not safe. Install only from sources you trust and pin to the commit shown above. No skill code is executed and no LLM is used.</p>
<p><button id="export-md">Download report (.md)</button> <button id="export-json">JSON</button> <button id="export-sarif">SARIF</button></p>`;
  const filter = () => { const min = SEV_ORDER.indexOf($('#minsev').value); for (const tr of document.querySelectorAll('#rows tr')) tr.classList.toggle('hide', SEV_ORDER.indexOf(tr.dataset.sev) > min); };
  $('#minsev').onchange = filter; $('#minsev').value = hidden && r.findings.length > 12 ? 'low' : 'info'; filter();
  const dl = (name, text, type) => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], {type})); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000); };
  const stem = `skill-review-${(s && s.name ? s.name : 'skill').replace(/[^\w.-]+/g, '-')}-${(r.contentHash || '').slice(0, 8)}`;
  $('#export-md').onclick = () => dl(stem + '.md', toMarkdown(r), 'text/markdown');
  $('#export-json').onclick = () => dl(stem + '.json', toJson(r), 'application/json');
  $('#export-sarif').onclick = () => dl(stem + '.sarif', JSON.stringify(toSarif(r), null, 2), 'application/json');
}
const LEVEL_LABEL_LOW = 'No known-bad patterns found';

function row(f, i) {
  const where = `${f.file}${f.lines && f.lines.length ? ':' + f.lines.slice(0, 4).join(',') + (f.count > 4 ? '…' : '') : ''}`;
  const tags = [f.via && `via ${f.via}`, f.region && !['prose', 'code', 'file'].includes(f.region) && f.region, f.count > 1 && `${f.count} matches`].filter(Boolean);
  return `<tr id="finding-${i}" data-sev="${esc(f.sev)}"><td class="risk-${esc(f.sev)}"><span class="badge">${esc(f.sev)}</span></td><td>${esc(f.id)}</td><td><code>${esc(where)}</code></td><td><strong>${esc(f.title)}</strong>${f.snippet ? `<br/><code>${esc(f.snippet)}</code>` : ''}<br/>${esc(f.why)}${f.fix ? `<br/><span class="small"><strong>Fix:</strong> ${esc(f.fix)}</span>` : ''}${f.note ? `<br/><em class="small">${esc(f.note)}</em>` : ''}${tags.length ? `<br/><span class="small muted">${esc(tags.join(' · '))}</span>` : ''}</td><td>${Math.round(f.conf * 100)}%</td></tr>`;
}
