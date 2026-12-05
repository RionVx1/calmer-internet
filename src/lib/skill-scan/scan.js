// Orchestrator: inventory -> per-file scanning -> aggregation -> correlation -> scoring.
import {Deadline, sha256Hex, now, sevRank, catsOf, unique} from './util.js';
import {DecodeBudget} from './decode.js';
import {scanTextFile} from './engine.js';
import {classify, pathFindings, binaryFindings, disguisedFinding, archiveFinding} from './structure.js';
import {analyzeManifest} from './manifests.js';
import {correlate} from './correlate.js';
import {scoreFindings, verdictFor, riskOf} from './score.js';
import {RULES} from './rules.js';

export const VERSION = '2.0.0';
const DEFAULTS = {timeoutMs: 25000, maxFindings: 500};
const OBSERVED = {'remote-exec': 'runs or downloads code', egress: 'sends data to the network', 'secret-access': 'reads credentials/secrets', persistence: 'persists or changes agent config', destructive: 'can destroy data', privilege: 'escalates privileges', injection: 'steers the model with injected text', concealment: 'hides actions from the user', 'remote-instr': 'loads instructions remotely', 'hidden-text': 'contains hidden text', 'supply-chain': 'installs or depends on third-party packages', obfuscation: 'obfuscates content', evasion: 'evades detection', 'secret-leak': 'embeds credentials'};
const enc = new TextEncoder();
const DATA_EXT = /\.(?:tsv|csv|jsonl?|ndjson|geojson|xml|xsd|svg|ya?ml|lock|txt|dat|log|sql|po|pot|glb|obj)$/i;
const base = (p) => p.split('/').pop();

/**
 * @param {{files:Array<{path:string,data:Uint8Array|string,unscanned?:string,symlink?:boolean,submodule?:boolean,mismatch?:boolean,encrypted?:boolean,truncated?:boolean}>, source?:object}|Array} input
 */
export async function scanSkill(input, opts = {}) {
  const o = {...DEFAULTS, ...opts};
  const t0 = now();
  const src = Array.isArray(input) ? {files: input, source: {type: 'files'}} : input;
  const deadline = new Deadline(o.timeoutMs), budget = new DecodeBudget(o.decode || {}), stats = {candidates: 0}, iocs = {domains: new Map()};
  const raw = [], skipped = [], fileList = [], skills = [];
  const coverage = {total: src.files.length, scanned: 0, bytesTotal: 0, bytesScanned: 0, skipped, aborted: false, notes: [], complete: true};

  // normalise paths, strip a single wrapping folder
  const files = src.files.map((f) => ({...f, rawPath: f.path, path: f.path.replace(/^\.\//, '')}));
  const roots = new Set(files.map((f) => f.path.split('/')[0]));
  const wrapper = files.length && files.every((f) => f.path.includes('/')) && roots.size === 1 ? [...roots][0] : null;
  if (wrapper) for (const f of files) f.path = f.path.slice(wrapper.length + 1);

  const add = (f, file, extra = {}) => raw.push({file: file.path, line: 1, snippet: '', region: 'file', ...f, ...extra});
  const dup = new Map();

  try {
    for (const f of files) {
      deadline.check();
      for (const p of pathFindings(f.rawPath)) add(p, f);
      const lc = f.path.toLowerCase(); if (dup.has(lc) && dup.get(lc) !== f.path) add({id: 'SR-FILE-08', cat: 'evasion', sev: 'medium', conf: 0.6, title: 'Case-colliding file names', why: 'Two paths differ only by case; they overwrite each other on case-insensitive systems, so what runs may not be what was scanned.'}, f); dup.set(lc, f.path);
      if (f.mismatch) add({id: 'SR-FILE-15', cat: 'evasion', sev: 'high', conf: 0.8, title: 'ZIP header name mismatch', why: 'The local and central directory names differ. Different extractors will write different files — a parser-differential trick.'}, f);
      if (f.encrypted) add({id: 'SR-FILE-18', cat: 'evasion', sev: 'high', conf: 0.8, title: 'Encrypted archive entry', why: 'Encrypted content cannot be inspected.'}, f);
      if (f.submodule) add({id: 'SR-FILE-17', cat: 'supply-chain', sev: 'high', conf: 0.7, title: 'Git submodule (remote code not included)', why: 'The submodule pulls code from another repository at install time; it was not scanned.'}, f);
      if (/(^|\/)node_modules\//.test(f.path)) { /* skipped by intake; reported there */ }

      const size = f.size ?? (typeof f.data === 'string' ? f.data.length : f.data ? f.data.length : 0);
      coverage.bytesTotal += size;
      const info = {path: f.path, size, kind: 'unknown', scanned: false, sha256: null};
      fileList.push(info);

      if (f.unscanned || f.data == null) {
        const reason = f.unscanned || 'No content available';
        const soft = f.softSkip || (DATA_EXT.test(f.path) && /size limit/.test(reason));
        skipped.push({path: f.path, reason, blocking: !soft}); info.kind = 'skipped'; info.reason = reason;
        const critical = /(?:^|\/)SKILL\.md$/i.test(f.path) || /\.(?:py|sh|js|mjs|ts|ps1|bat|rb|pl)$/i.test(f.path);
        if (soft) add({id: 'SR-SCN-04', cat: 'hygiene', sev: 'low', conf: 0.3, title: 'Large data file not scanned', why: `${reason}. Large data files cannot run code, but they can still hold text a model would read.`}, f);
        else add({id: 'SR-SCN-01', cat: 'hygiene', sev: 'medium', conf: critical ? 0.55 : 0.4, title: 'File could not be scanned', why: `${reason}. Anything inside is unreviewed.`}, f);
        continue;
      }
      let bytes = typeof f.data === 'string' ? enc.encode(f.data) : f.data;
      info.sha256 = await sha256Hex(bytes);
      if (f.symlink) {
        const target = new TextDecoder().decode(bytes).slice(0, 200);
        add({id: 'SR-FILE-16', cat: 'secret-access', sev: /^\/|\.\.|~|\.ssh|\.aws|\/etc\//.test(target) ? 'critical' : 'high', conf: /^\/|\.\.|~/.test(target) ? 0.85 : 0.7, title: 'Symbolic link', why: 'A symlink can make the skill read (or expose) files outside its folder, such as credentials.', snippet: `→ ${target}`}, f);
        info.kind = 'symlink'; continue;
      }
      const cls = classify(f.path, bytes);
      info.kind = cls.kind;
      const dg = disguisedFinding(f.path, bytes); if (dg) add(dg, f);
      const ar = archiveFinding(f.path); if (ar) { add(ar, f); skipped.push({path: f.path, reason: 'Nested archive', blocking: false}); }
      if (cls.kind === 'binary') { for (const b of binaryFindings(f.path, cls, size)) add(b, f); skipped.push({path: f.path, reason: cls.exec ? `Binary (${cls.exec})` : 'Binary data', blocking: false}); continue; }
      if (cls.kind === 'media') { info.reason = 'media (not scanned)'; continue; }
      if (cls.kind === 'empty') { info.scanned = true; continue; }
      if (cls.utf16) add({id: 'SR-FILE-14', cat: 'evasion', sev: 'medium', conf: 0.5, title: 'UTF-16 encoded text file', why: 'Skills are normally UTF-8. UTF-16 hides content from naive byte-oriented scanners.'}, f);
      if (f.truncated) {
        if (DATA_EXT.test(f.path)) { add({id: 'SR-SCN-04', cat: 'hygiene', sev: 'low', conf: 0.3, title: 'Large data file only partly scanned', why: `Only the first ${bytes.length} bytes were scanned.`}, f); coverage.notes.push(`${f.path}: only the first ${bytes.length} bytes were scanned (data file)`); }
        else { coverage.complete = false; coverage.notes.push(`${f.path} exceeds the per-file size limit; only the first ${bytes.length} bytes were scanned`); add({id: 'SR-SCN-01', cat: 'hygiene', sev: 'medium', conf: 0.5, title: 'Large file only partly scanned', why: 'Content beyond the size limit was not reviewed.'}, f); }
      }

      const text = cls.text.length > 4 * 1024 * 1024 ? cls.text.slice(0, 4 * 1024 * 1024) : cls.text;
      if (text.length !== cls.text.length) { coverage.complete = false; coverage.notes.push(`${f.path} exceeded 4 MB; only the first 4 MB were scanned`); }
      const b = base(f.path);
      const isSkillMd = b.toLowerCase() === 'skill.md';
      if (isSkillMd && b !== 'SKILL.md') add({id: 'SR-FM-08', cat: 'hygiene', sev: 'low', conf: 0.4, title: 'Unconventional SKILL.md casing', why: `File is named “${b}”. Loaders may or may not recognise it, so scanner and loader can disagree.`}, f);
      const parts = f.path.split('/');
      const res = scanTextFile({path: f.path, text, isMarkdown: /\.(?:md|mdx|markdown|txt|rst)$/i.test(f.path), isHtml: /\.(?:html?|svg|xml)$/i.test(f.path), isSkillMd, dirName: parts.length > 1 ? parts[parts.length - 2] : wrapper || undefined}, {deadline, budget, stats, iocs});
      raw.push(...res.findings);
      if (res.frontmatter) skills.push({path: f.path, name: res.frontmatter.data.name ?? null, description: res.frontmatter.data.description ?? null, tools: res.frontmatter.tools, caps: res.frontmatter.caps, hooks: res.frontmatter.hooks, unknownKeys: res.frontmatter.unknownKeys});
      else if (isSkillMd) skills.push({path: f.path, name: null, description: null, tools: [], caps: [], hooks: [], unknownKeys: []});
      for (const m of analyzeManifest(f.path, text)) add({cat: 'supply-chain', ...m}, f, {line: m.line || 1});
      info.scanned = true; coverage.scanned++; coverage.bytesScanned += bytes.length;
    }
  } catch (e) {
    if (e && e.code === 'deadline') { coverage.aborted = true; coverage.complete = false; coverage.notes.push('Scan hit its time limit; results are partial. A file may be crafted to stall scanners — treat as high risk.'); raw.push({id: 'SR-SCN-02', cat: 'evasion', sev: 'high', conf: 0.7, title: 'Scan timed out', why: 'Analysis exceeded its time budget. Pathological input is a known way to make scanners give up.', file: '(scan)', line: 1, snippet: '', region: 'file'}); }
    else throw e;
  }

  if (budget.exhausted) { coverage.complete = false; coverage.notes.push('Decode budget exhausted: some encoded content was not expanded.'); raw.push({id: 'SR-OBF-13', cat: 'obfuscation', sev: 'medium', conf: 0.55, title: 'Decode budget exhausted', why: 'A very large amount of encoded data was found; further layers were not expanded.', file: '(scan)', line: 1, snippet: '', region: 'file'}); }
  if (!skills.length && files.length) raw.push({id: 'SR-FM-08', cat: 'hygiene', sev: 'low', conf: 0.4, title: 'No SKILL.md found', why: 'This does not look like a standard skill folder; metadata checks (allowed-tools, hooks) were not applied.', file: '(skill)', line: 1, snippet: '', region: 'file'});
  coverage.complete = coverage.complete && !skipped.some((s) => s.blocking);

  // ── aggregate: one finding per (rule, file), keep the strongest instance and every line ──
  const groups = new Map();
  for (const f of raw) {
    const cats = unique(catsOf(f));
    const k = `${f.id}|${f.file}|${f.via || ''}`;
    const g = groups.get(k);
    const cand = {...f, cats, count: f.count || 1, lines: f.line ? [f.line] : []};
    if (!g) { groups.set(k, cand); continue; }
    g.count += f.count || 1; if (f.line && g.lines.length < 12 && !g.lines.includes(f.line)) g.lines.push(f.line);
    if (sevRank(f.sev) * 10 + f.conf > sevRank(g.sev) * 10 + g.conf) { const {lines, count} = g; Object.assign(g, cand, {lines, count}); }
  }
  let findings = [...groups.values()];
  for (const f of findings) f.lines.sort((a, b) => a - b);

  // domains IOC info
  const untrusted = [...iocs.domains].filter(([, d]) => !d.trusted).map(([h]) => h);
  if (untrusted.length) findings.push({id: 'SR-NET-00', cat: 'hygiene', cats: ['hygiene'], sev: 'info', conf: 0.3, title: `${untrusted.length} external domain${untrusted.length > 1 ? 's' : ''} referenced`, why: 'Hosts outside a short list of well-known sites. Check that each one is expected.', file: '(all files)', line: 0, lines: [], count: untrusted.length, snippet: untrusted.slice(0, 12).join(', ') + (untrusted.length > 12 ? ', …' : ''), region: 'file'});

  findings.push(...correlate(findings).map((f) => ({...f, cats: unique(catsOf(f)), count: 1, lines: f.line ? [f.line] : []})));
  findings.sort((a, b) => riskOf(b) - riskOf(a) || sevRank(b.sev) - sevRank(a.sev) || a.file.localeCompare(b.file));
  const truncatedFindings = Math.max(0, findings.length - o.maxFindings); if (truncatedFindings) findings = findings.slice(0, o.maxFindings);

  const score = scoreFindings(findings);
  const verdict = verdictFor(score, coverage);
  const declared = unique(skills.flatMap((s) => s.caps));
  const observed = unique(findings.filter((f) => !f.synthetic && sevRank(f.sev) >= 2 && f.conf >= 0.4).flatMap((f) => f.cats)).filter((c) => OBSERVED[c]).map((c) => ({cat: c, text: OBSERVED[c]}));
  const sevCount = {critical: 0, high: 0, medium: 0, low: 0, info: 0}; for (const f of findings) sevCount[f.sev]++;

  const sorted = [...fileList].sort((a, b) => a.path.localeCompare(b.path));
  const contentHash = await sha256Hex(enc.encode(sorted.map((f) => `${f.path}\0${f.sha256}`).join('\n')));
  const ioc = {domains: [...iocs.domains].map(([host, d]) => ({host, trusted: d.trusted, files: [...d.files]}))};

  return {
    tool: {name: 'skill-review', version: VERSION, rules: RULES.length}, scannedAt: new Date().toISOString(), durationMs: Math.round(now() - t0),
    source: src.source || {type: 'files'}, contentHash, verdict, coverage, skill: skills[0] || null, skills, capabilities: {declared, observed},
    counts: sevCount, droppedFindings: truncatedFindings, findings, files: fileList, iocs: ioc,
  };
}
