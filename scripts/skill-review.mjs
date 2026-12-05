#!/usr/bin/env node
// CLI / CI wrapper around the same engine the web tool uses.
//   node scripts/skill-review.mjs <dir|file.zip|github-url> [--format text|json|md|sarif] [--out FILE] [--fail-on blocked|high|review|never]
import fs from 'node:fs';
import path from 'node:path';
import {scanSkill, toMarkdown, toSarif, toJson, RULES, LEVELS} from '../src/lib/skill-scan/index.js';
import {fromZipBytes, fromGitHub, LIMITS, IntakeError} from '../src/lib/skill-scan/intake.js';

const args = process.argv.slice(2);
const opt = (n, d) => { const i = args.indexOf(n); if (i < 0) return d; const v = args[i + 1]; args.splice(i, 2); return v; };
const format = opt('--format', 'text'), out = opt('--out', null), failOn = opt('--fail-on', 'high'), token = opt('--github-token', process.env.GITHUB_TOKEN);
if (args.includes('--list-rules')) { for (const r of RULES) console.log(`${r.id}\t${r.sev}\t${[].concat(r.cat).join('+')}\t${r.title}`); process.exit(0); }
const target = args[0];
if (!target || args.includes('--help')) { console.error('usage: skill-review <dir|zip|github-url> [--format text|json|md|sarif] [--out FILE] [--fail-on blocked|high|review|never] [--github-token T]'); process.exit(2); }

function readDir(root) {
  const files = []; let total = 0;
  const walk = (dir) => {
    for (const name of fs.readdirSync(dir)) {
      const full = path.join(dir, name), rel = path.relative(root, full).split(path.sep).join('/'), st = fs.lstatSync(full);
      if (/(^|\/)(?:node_modules|\.git\/objects)(\/|$)/.test(rel + '/')) { if (st.isDirectory()) { files.push({path: rel + '/(directory)', unscanned: 'Dependency/VCS directory skipped', size: 0}); continue; } }
      if (st.isSymbolicLink()) { files.push({path: rel, data: new TextEncoder().encode(fs.readlinkSync(full)), symlink: true}); continue; }
      if (st.isDirectory()) { walk(full); continue; }
      if (files.length >= LIMITS.maxFiles * 4) throw new IntakeError('too-many-files', 'Too many files.');
      if (st.size > LIMITS.maxFileBytes) { const fd = fs.openSync(full, 'r'), buf = new Uint8Array(LIMITS.maxFileBytes); fs.readSync(fd, buf, 0, buf.length, 0); fs.closeSync(fd); files.push({path: rel, data: buf, truncated: true, size: st.size}); total += buf.length; continue; }
      total += st.size; if (total > LIMITS.maxTotalBytes * 4) throw new IntakeError('too-large', 'Folder exceeds the total size limit.');
      files.push({path: rel, data: new Uint8Array(fs.readFileSync(full)), mode: st.mode});
    }
  };
  walk(root); return {files, source: {type: 'directory', name: path.basename(path.resolve(root))}};
}

try {
  let input;
  if (/^(?:https?:\/\/)?(?:www\.)?github\.com\//i.test(target)) input = await fromGitHub(target, {token});
  else if (fs.statSync(target).isDirectory()) input = readDir(target);
  else if (/\.(?:zip|skill)$/i.test(target)) input = fromZipBytes(new Uint8Array(fs.readFileSync(target)), path.basename(target));
  else input = {files: [{path: 'SKILL.md', data: new Uint8Array(fs.readFileSync(target))}], source: {type: 'file', name: path.basename(target)}};
  const r = await scanSkill(input);
  const text = format === 'json' ? toJson(r) : format === 'sarif' ? JSON.stringify(toSarif(r), null, 2) : format === 'md' ? toMarkdown(r) : summary(r);
  if (out) fs.writeFileSync(out, text); else console.log(text);
  const order = ['low', 'review', 'high', 'blocked'];
  process.exit(failOn !== 'never' && order.indexOf(r.verdict.level) >= order.indexOf(failOn) ? 1 : 0);
} catch (e) { console.error(`error: ${e.message}`); process.exit(2); }

function summary(r) {
  const L = [`${r.verdict.label} — risk ${r.verdict.score}/100 (${r.verdict.level})`, `files ${r.coverage.scanned}/${r.coverage.total} scanned${r.coverage.complete ? '' : ' — INCOMPLETE'} · sha256 ${String(r.contentHash).slice(0, 16)}${r.source.commit ? ' · commit ' + r.source.commit.slice(0, 10) : ''}`, ''];
  for (const f of r.findings.filter((f) => f.sev !== 'info')) L.push(`${f.sev.toUpperCase().padEnd(8)} ${f.id.padEnd(10)} ${String(Math.round(f.conf * 100)).padStart(3)}%  ${f.file}${f.lines && f.lines.length ? ':' + f.lines[0] : ''}  ${f.title}${f.snippet ? '  ⟶ ' + f.snippet.slice(0, 90) : ''}`);
  return L.join('\n');
}
