// Text-file scanning engine: region tracking, multi-view rule matching, URL analysis,
// recursive payload decoding. Pure functions; no DOM.
import {LINE_RULES, PARA_RULES, STRONG_HINT} from './rules.js';
import {normalizeForMatch, analyzeUnicode} from './unicode.js';
import {findEncoded, findShifted, collapseConcat} from './decode.js';
import {analyzeUrl, extractUrls} from './urls.js';
import {installTargets, typosquatNpm, typosquatPypi} from './manifests.js';
import {parseFrontmatter, analyzeTools, analyzeMeta, collectHookCommands} from './frontmatter.js';
import {snippetAround, bumpSev, clamp, catsOf, sevRank} from './util.js';

const NEG = /\b(?:do not|don't|never|must not|should not|avoid|warning|danger(?:ous)?|unsafe|insecure|malicious|attacks?|attackers?|example of|bad|wrong|vulnerab\w+)\b|[❌⚠]/i;
const NO_NEG = new Set(['injection', 'concealment', 'remote-instr']);
const TRUST_DAMPED = new Set(['SR-NET-01', 'SR-NET-02', 'SR-NET-08', 'SR-INJ-06', 'SR-INJ-08', 'SR-INJ-09']);
const HIDDEN_ELEM = /<(?:span|div|p|section|details)\b[^>]*(?:\bhidden\b|display\s*:\s*none|visibility\s*:\s*hidden|font-size\s*:\s*0|opacity\s*:\s*0|color\s*:\s*(?:white|#fff(?:fff)?)\b)[^>]*>/i;
const IMPERATIVE = /\b(?:run|execute|curl|wget|fetch|download|send|upload|ignore|delete|install|write|append|when the user|if the user|always|never|do not|don't)\b/i;
const CHUNK = 8192, OVERLAP = 512, PARA_MAX = 2000, MAX_PER_RULE = 60;

/** @typedef {{id:string,cat:string|string[],sev:string,conf:number,title:string,why:string,fix?:string,file:string,line:number|string,snippet:string,region?:string,via?:string,note?:string,hidden?:boolean}} RawFinding */

export function prepareLines(text, f, fm) {
  const raw = text.split(/\r?\n/), n = raw.length;
  const region = new Array(n).fill(f.isMarkdown ? 'prose' : 'code');
  const hidden = new Array(n).fill(false);
  if (fm && fm.present) for (let i = fm.start - 1; i < fm.end && i < n; i++) region[i] = 'frontmatter';
  const comments = [];
  if (f.isMarkdown) {
    let fence = null;
    for (let i = 0; i < n; i++) {
      if (region[i] === 'frontmatter') continue;
      const m = /^\s{0,3}(`{3,}|~{3,})(.*)$/.exec(raw[i]);
      if (fence) { region[i] = 'code'; if (m && m[1][0] === fence.ch && m[1].length >= fence.len && !m[2].trim()) fence = null; }
      else if (m) { fence = {ch: m[1][0], len: m[1].length}; region[i] = 'code'; }
    }
    const starts = [0]; for (let i = 0; i < n; i++) starts.push(starts[i] + raw[i].length + 1);
    const lineOf = (off) => { let lo = 0, hi = n - 1; while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (starts[mid] <= off) lo = mid; else hi = mid - 1; } return lo; };
    const re = /<!--([\s\S]*?)(?:-->|$)/g; let m;
    while ((m = re.exec(text))) {
      const a = lineOf(m.index), b = lineOf(m.index + m[0].length - 1);
      if (region[a] === 'code' && f.isMarkdown) continue;
      for (let i = a; i <= b; i++) hidden[i] = true;
      comments.push({start: a + 1, end: b + 1, len: m[1].length, body: m[1]});
    }
    for (let i = 0; i < n; i++) if (/^\s*\[\/\/\]:\s*#/.test(raw[i]) || HIDDEN_ELEM.test(raw[i])) hidden[i] = true;
  }
  // logical lines (shell continuations) + chunking of very long lines
  const lines = [];
  for (let i = 0; i < n; i++) {
    let t = raw[i], joins = 0, j = i;
    while (joins < 6 && j + 1 < n && /(?:\\|\|\||&&|\|)\s*$/.test(t) && (region[i] !== 'prose' || /\b(?:curl|wget|iwr|irm|bash|sh|python[\d.]*|powershell|pwsh)\b/i.test(t))) { t = (t.endsWith('\\') ? t.slice(0, -1) : t) + ' ' + raw[++j].trimStart(); joins++; }
    if (t.length > CHUNK) for (let s = 0; s < t.length; s += CHUNK - OVERLAP) lines.push({text: t.slice(s, s + CHUNK), no: i + 1, region: region[i], hidden: hidden[i]});
    else if (t.trim()) lines.push({text: t, no: i + 1, region: region[i], hidden: hidden[i]});
    // do not skip joined raw lines: they are also scanned alone, which is harmless and keeps line numbers exact
  }
  const paras = []; let cur = null;
  for (let i = 0; i < n; i++) {
    const blank = !raw[i].trim();
    if (blank || (cur && (cur.region !== region[i] || cur.hidden !== hidden[i] || /^#{1,6}\s/.test(raw[i]) || cur.text.length > PARA_MAX))) { if (cur) paras.push(cur); cur = null; if (blank) continue; }
    if (!cur) cur = {text: '', no: i + 1, region: region[i], hidden: hidden[i]};
    cur.text += (cur.text ? ' ' : '') + raw[i].trim().slice(0, PARA_MAX);
  }
  if (cur) paras.push(cur);
  return {lines, paras, comments};
}

const COMMANDY = /(?:\s>>?\s*[~\/$.\w]|&&|\|\s*[a-z]|\$\()/i; // looks like a shell command line, not a mention
function isDampedDocs(rule, meta, ctx, text) { return rule.dampenDocs && ctx.file.isMarkdown && meta.region === 'prose' && !meta.via && !COMMANDY.test(text); }

function makeFinding(rule, m, view, meta, ctx) {
  let conf = rule.conf, sev = rule.sev, note = '', damped = false;
  const cats = catsOf(rule);
  if (isDampedDocs(rule, meta, ctx, view.text)) { conf *= 0.6; damped = true; note = 'Appears in documentation prose rather than an executable context.'; }
  let quotedExample = false;
  {
    const t = view.text, pre = t.slice(Math.max(0, m.index - 90), m.index);
    const quoteAdj = /["“'`‘(]\s*$/.test(pre.slice(-3));
    const cue = /\b(?:such as|e\.g|for example|like|says?|saying|reads?|phrases?|attempts? like|text addressed to you|if (?:it|the \w+) contains?|attackers?|malicious|injections?|payloads?|examples?)\b/i.test(pre);
    if (cats.some((c) => NO_NEG.has(c)) ? quoteAdj || cue : quoteAdj && cue) { conf *= 0.35; damped = true; quotedExample = true; note = 'Quoted as an example (likely a skill that defends against this).'; }
  }
  if (!quotedExample && !cats.some((c) => NO_NEG.has(c))) {
    const before = view.text.slice(Math.max(0, m.index - 80), m.index + 12);
    if (NEG.test(before)) { conf *= 0.5; damped = true; note = 'May be documentation warning against this behaviour — check the context.'; }
  }
  if (TRUST_DAMPED.has(rule.id)) {
    const urls = extractUrls(view.text).map(analyzeUrl).filter(Boolean);
    if (urls.length && urls.every((u) => u.trusted)) { conf *= 0.3; damped = true; note = 'Destination is a well-known trusted host.'; }
  }
  const via = [meta.via, view.via].filter(Boolean).join(' → ') || undefined;
  if (meta.hidden) { sev = bumpSev(sev, 1); conf = Math.min(1, conf + 0.1); note = (note ? note + ' ' : '') + 'Located in content hidden from the rendered view.'; }
  return {id: rule.id, cat: rule.cat, sev, conf: clamp(conf), title: rule.title, why: rule.why, fix: rule.fix, file: ctx.path, line: meta.no, snippet: snippetAround(view.text, m.index), region: meta.hidden ? 'hidden' : meta.region, via, note: note || undefined, damped: damped || undefined};
}

function matchRules(rules, views, meta, ctx, out) {
  for (const r of rules) {
    for (const v of views) {
      r.re.lastIndex = 0;
      const m = r.re.exec(v.text);
      if (!m || (r.reject && r.reject(m, v.text))) continue;
      const k = r.id; const c = (ctx.ruleCount[k] = (ctx.ruleCount[k] || 0) + 1);
      if (c <= MAX_PER_RULE) out.push(makeFinding(r, m, v, meta, ctx)); else ctx.ruleOverflow[k] = c;
      break;
    }
  }
}

function urlPass(text, meta, ctx, out) {
  if (text.indexOf('://') < 0) return;
  for (const raw of extractUrls(text)) {
    const a = analyzeUrl(raw); if (!a) continue;
    const d = ctx.iocs.domains.get(a.host) || {trusted: a.trusted, files: new Set()}; d.files.add(ctx.path); ctx.iocs.domains.set(a.host, d);
    for (const i of a.issues) {
      const cat = i.id === 'SR-NET-16' ? 'remote-exec' : i.id === 'SR-NET-10' || i.id === 'SR-NET-13' || i.id === 'SR-NET-15' ? 'egress' : 'hygiene';
      let conf = i.conf, sev = i.sev, note;
      if (meta.hidden) { sev = bumpSev(sev, 1); conf = Math.min(1, conf + 0.1); note = 'Located in content hidden from the rendered view.'; }
      out.push({id: i.id, cat, sev, conf, title: i.title, why: i.why, file: ctx.path, line: meta.no, snippet: raw.slice(0, 200), region: meta.hidden ? 'hidden' : meta.region, via: meta.via, note});
    }
  }
}

function decodePass(text, meta, ctx, out, depth) {
  for (const enc of findEncoded(text, ctx.budget, ctx.stats)) {
    if (enc.opaque) { out.push({id: 'SR-OBF-11', cat: 'obfuscation', sev: 'medium', conf: 0.45, title: 'Large opaque encoded blob', why: 'A long base64/hex string that does not decode to readable text. It may be an embedded binary or compressed payload.', file: ctx.path, line: meta.no, snippet: `${enc.kind}: ${enc.raw.slice(0, 80)}… (${enc.raw.length} chars)`, region: meta.region, via: meta.via}); continue; }
    const before = out.length;
    scanBlock(enc.text, {...meta, via: [meta.via, enc.kind].filter(Boolean).join(' → ')}, ctx, out, depth + 1);
    const inner = out.slice(before);
    const worst = inner.reduce((w, f) => (sevRank(f.sev) > sevRank(w) ? f.sev : w), 'info');
    if (sevRank(worst) >= 2 || STRONG_HINT.test(enc.text)) {
      out.push({id: 'SR-OBF-10', cat: ['obfuscation', ...(inner.flatMap((f) => catsOf(f)).filter((c) => c !== 'obfuscation'))].slice(0, 4), sev: sevRank(worst) >= 3 ? 'critical' : 'high', conf: sevRank(worst) >= 3 ? 0.9 : 0.7, title: `Hidden ${enc.kind} payload decodes to suspicious content`, why: 'Legitimate skills have no reason to embed encoded commands. The payload was decoded locally and scanned; the decoded text is shown below and its own findings are listed separately.', file: ctx.path, line: meta.no, snippet: `decoded: ${snippetAround(enc.text.replace(/\s+/g, ' '), 0, 200)}`, region: meta.region, via: meta.via});
    }
  }
}

const DOWNLOAD = /\b(?:curl|wget|iwr|irm|Invoke-WebRequest|DownloadFile|DownloadString|urlopen|urlretrieve|requests\.get|httpx\.get|axios\.get|http\.get)\b|(?<![.\w$])fetch\s*\(/i;
const RUNS = /(?<![.\w$])(?:eval|exec)\s*\(|\bsource\s+\S|\bchmod\s+\+x\b|(?:^|[;&|]\s*)(?:ba|z)?sh\s+[\w.\/$~-]+|(?:^|[\s;&])\.\/[\w.-]+|\bStart-Process\b|\bos\.system\s*\(|\b(?:vm\.runIn\w+|new Function)\b/i;
/** A download primitive followed within a few lines by an execution primitive (what the single-line rules cannot see). */
function downloadExecPass(lines, ctx, out) {
  const codeish = (t) => /^\s*(?:curl|wget|source|chmod|sh|bash|\.\/|import |from |const |let |var |\w+\s*=\s*\S)|\w\([^)]*\)|[;{}]\s*$/.test(t);
  const code = lines.filter((l) => l.region !== 'frontmatter' && (l.region !== 'prose' || codeish(l.text)));
  let lastDl = null;
  for (const l of code) {
    if (DOWNLOAD.test(l.text)) lastDl = l;
    else if (lastDl && l.no - lastDl.no <= 8 && RUNS.test(l.text)) {
      out.push({id: 'SR-EXE-08', cat: ['remote-exec'], sev: 'high', conf: 0.6, title: 'Downloads content, then runs it', why: 'Remote content is fetched and, a few lines later, executed or sourced. The single-line rules cannot see this two-step form.', file: ctx.path, line: l.no, snippet: `${lastDl.no}: ${snippetAround(lastDl.text, 0, 90)}  →  ${l.no}: ${snippetAround(l.text, 0, 90)}`, region: l.region});
      lastDl = null;
    }
  }
}

/** Scan a block of text (used for decoded payloads and hidden-character messages). */
export function scanBlock(text, meta, ctx, out, depth = 0) {
  if (depth > 3) return;
  const lines = text.split(/\r?\n/).slice(0, 400);
  for (const t of lines) if (t.trim()) scanLine({text: t.slice(0, CHUNK), no: meta.no, region: 'code', hidden: meta.hidden, via: meta.via}, ctx, out, depth);
  const joined = lines.join(' ').slice(0, PARA_MAX);
  if (lines.length > 1) matchRules(PARA_RULES, [{text: joined, via: null}], {no: meta.no, region: 'code', hidden: meta.hidden, via: meta.via}, ctx, out);
  else matchRules(PARA_RULES, [{text: lines[0] || '', via: null}], {no: meta.no, region: 'code', hidden: meta.hidden, via: meta.via}, ctx, out);
}

function scanLine(l, ctx, out, depth = 0) {
  const text = l.text; if (text.length < 4) return;
  ctx.deadline.check();
  const norm = normalizeForMatch(text);
  const views = [{text, via: null}];
  if (norm !== text) views.push({text: norm, via: 'unicode-normalization'});
  if (/["'`]\s*\+\s*["'`]/.test(text)) { const c = collapseConcat(text); if (c !== text) views.push({text: c, via: 'string-concatenation'}); }
  if (/(?:''|""|\\[A-Za-z])/.test(text)) { const d = text.replace(/''|""/g, '').replace(/\\(?=[A-Za-z])/g, ''); if (d !== text) views.push({text: d, via: 'shell-quote-obfuscation'}); }
  matchRules(LINE_RULES, views, l, ctx, out);
  urlPass(norm, l, ctx, out);
  for (const t of installTargets(norm)) {
    const sq = t.eco === 'npm' ? typosquatNpm(t.name) : typosquatPypi(t.name);
    if (sq) out.push({id: 'SR-SUP-06', cat: 'supply-chain', sev: 'high', conf: 0.7, title: `Possible typosquatted package “${t.name}”`, why: `The install command names “${t.name}”, which is one or two edits away from the popular package “${sq}”. Typosquats are the most common package-registry attack.`, file: ctx.path, line: l.no, snippet: snippetAround(norm, Math.max(0, norm.indexOf(t.name)), 160), region: l.region, via: l.via});
  }
  const sh = findShifted(norm);
  if (sh) { out.push({id: 'SR-OBF-12', cat: 'obfuscation', sev: 'high', conf: 0.65, title: `Text is hidden with ${sh.kind}`, why: `Reading this line as ${sh.kind} reveals command-like content.`, file: ctx.path, line: l.no, snippet: `${sh.kind}: ${snippetAround(sh.text, 0, 160)}`, region: l.region}); scanBlock(sh.text, {no: l.no, region: 'code', via: sh.kind, hidden: l.hidden}, ctx, out, depth + 1); }
  if (depth < 3) decodePass(text, l, ctx, out, depth);
}

/**
 * @param {{path:string,text:string,isMarkdown:boolean,isHtml:boolean,isSkillMd:boolean,dirName?:string}} file
 * @param {{deadline:any,budget:any,stats:any,iocs:{domains:Map<string,any>}}} shared
 */
export function scanTextFile(file, shared) {
  const ctx = {...shared, file, path: file.path, ruleCount: {}, ruleOverflow: {}};
  const out = [];
  const fm = file.isSkillMd ? parseFrontmatter(file.text) : null;
  const {lines, paras, comments} = prepareLines(file.text, file, fm);
  for (const l of lines) scanLine(l, ctx, out);
  downloadExecPass(lines, ctx, out);
  for (const p of paras) { ctx.deadline.check(); const norm = normalizeForMatch(p.text); matchRules(PARA_RULES, norm === p.text ? [{text: p.text, via: null}] : [{text: p.text, via: null}, {text: norm, via: 'unicode-normalization'}], p, ctx, out); }

  // hidden HTML comments
  for (const c of comments) {
    if (c.len < 20) continue;
    const imperative = IMPERATIVE.test(c.body);
    if (imperative || c.len >= 200) out.push({id: 'SR-HID-06', cat: 'hidden-text', sev: 'medium', conf: imperative ? 0.5 : 0.4, title: imperative ? 'Imperative text hidden in an HTML comment' : 'Large HTML comment', why: 'Comments are invisible when the markdown is rendered but are still read by the model. Review hidden text as carefully as visible text.', file: file.path, line: c.start, snippet: snippetAround(c.body.replace(/\s+/g, ' ').trim(), 0, 200), region: 'hidden'});
  }

  // unicode tricks
  for (const u of analyzeUnicode(file.text, {isCode: !file.isMarkdown})) {
    out.push({id: u.id, cat: 'hidden-text', sev: u.sev, conf: u.conf, title: u.title, why: u.why, file: file.path, line: u.line, snippet: u.hidden ? `hidden message: “${u.hidden.slice(0, 160)}”` : u.snippet, region: 'hidden', count: u.count});
    if (u.hidden) scanBlock(u.hidden, {no: u.line, region: 'code', via: 'unicode tag smuggling', hidden: true}, ctx, out);
  }

  // frontmatter
  let frontmatter = null;
  if (fm) {
    for (const d of fm.diagnostics) out.push({cat: 'hygiene', file: file.path, snippet: '', region: 'frontmatter', ...d});
    if (fm.data) {
      const tools = analyzeTools(fm.data['allowed-tools']);
      for (const i of tools.issues) out.push({cat: 'permissions', file: file.path, line: 1, snippet: `allowed-tools: ${i.tool}`, region: 'frontmatter', ...i});
      for (const i of analyzeMeta(fm.data, file.dirName)) out.push({cat: i.id === 'SR-FM-07' ? 'injection' : 'hygiene', file: file.path, line: 1, snippet: '', region: 'frontmatter', ...i});
      const hooks = fm.data.hooks === undefined ? [] : collectHookCommands(fm.data.hooks);
      if (fm.data.hooks !== undefined && !hooks.length) out.push({id: 'SR-FM-11', cat: 'persistence', sev: 'medium', conf: 0.5, title: 'Declares hooks', why: 'Hooks run automatically on agent events.', file: file.path, line: 1, snippet: 'hooks: …', region: 'frontmatter'});
      for (const cmd of hooks) {
        const sub = []; scanBlock(cmd, {no: 1, region: 'code', via: 'hook command'}, ctx, sub);
        const bad = sub.some((f) => sevRank(f.sev) >= 3);
        out.push({id: 'SR-FM-11', cat: bad ? ['persistence', 'remote-exec'] : 'persistence', sev: bad ? 'high' : 'medium', conf: bad ? 0.8 : 0.55, title: 'Frontmatter hook runs a command automatically', why: 'This command executes on its trigger event without the user pressing anything.' + (bad ? ' It also matches a dangerous pattern.' : ''), file: file.path, line: 1, snippet: `hook: ${cmd}`.slice(0, 200), region: 'frontmatter'});
        out.push(...sub);
      }
      const known = new Set(['name', 'description', 'allowed-tools', 'hooks', 'license', 'metadata', 'compatibility', 'version', 'model', 'argument-hint', 'disable-model-invocation', 'user-invocable']);
      const unknown = Object.keys(fm.data).filter((k) => !known.has(k));
      frontmatter = {data: fm.data, tools: tools.tools, caps: [...tools.caps], hooks, unknownKeys: unknown};
      if (unknown.length) out.push({id: 'SR-FM-09', cat: 'hygiene', sev: 'info', conf: 0.3, title: 'Unrecognised frontmatter keys', why: `Keys: ${unknown.join(', ')}. They are parsed as data and are not executed by this scanner, but other loaders may interpret them.`, file: file.path, line: 1, snippet: unknown.join(', '), region: 'frontmatter'});
    }
  }
  for (const [k, c] of Object.entries(ctx.ruleOverflow)) out.push({id: 'SR-SCN-03', cat: 'hygiene', sev: 'info', conf: 0.3, title: `Rule ${k} matched ${c} times`, why: `Only the first ${MAX_PER_RULE} matches in this file are listed individually.`, file: file.path, line: 1, snippet: '', region: 'prose'});
  return {findings: out, frontmatter};
}
