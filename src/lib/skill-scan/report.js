import {RULE_INDEX} from './rules.js';
const esc = (s) => String(s ?? '').replace(/\|/g, '\\|').replace(/\n/g, ' ');
const ticks = (s) => String(s ?? '').replace(/`/g, "'").replace(/\n/g, ' ');

export function toMarkdown(r) {
  const L = [];
  L.push(`# Skill review report`, '');
  L.push(`**Verdict:** ${r.verdict.label} (risk ${r.verdict.score}/100)  `, `**Source:** ${r.source.type}${r.source.url ? ' — ' + r.source.url : ''}${r.source.commit ? ` @ \`${r.source.commit.slice(0, 12)}\`` : ''}  `, `**Content hash (SHA-256):** \`${r.contentHash || 'n/a'}\`  `, `**Scanned:** ${r.scannedAt} with skill-review ${r.tool.version}`, '');
  L.push(r.verdict.recommendation, '');
  if (r.skill) L.push(`**Skill:** ${esc(r.skill.name || '(unnamed)')} — ${esc((r.skill.description || '').slice(0, 300))}`, '');
  L.push(`## Coverage`, '', `${r.coverage.scanned} of ${r.coverage.total} files scanned (${r.coverage.bytesScanned} of ${r.coverage.bytesTotal} bytes).${r.coverage.complete ? '' : ' **Incomplete.**'}`, '');
  for (const s of r.coverage.skipped) L.push(`- not scanned: \`${ticks(s.path)}\` — ${esc(s.reason)}`);
  for (const n of r.coverage.notes) L.push(`- ${esc(n)}`);
  L.push('', `## Findings (${r.findings.length})`, '');
  if (!r.findings.length) L.push('None.');
  for (const f of r.findings) {
    L.push(`### [${f.sev.toUpperCase()}] ${esc(f.title)} \`${f.id}\``, '', `- **Where:** \`${ticks(f.file)}\`${f.lines && f.lines.length ? ` line${f.lines.length > 1 ? 's' : ''} ${f.lines.join(', ')}` : ''}${f.count > 1 ? ` (${f.count} matches)` : ''}`, `- **Confidence:** ${Math.round(f.conf * 100)}%${f.via ? ` · found via ${esc(f.via)}` : ''}${f.region && f.region !== 'prose' && f.region !== 'code' ? ` · region: ${f.region}` : ''}`);
    if (f.snippet) L.push(`- **Evidence:** \`${ticks(f.snippet)}\``);
    L.push(`- **Why it matters:** ${esc(f.why)}`);
    const fix = f.fix || RULE_INDEX.get(f.id)?.fix; if (fix) L.push(`- **Suggested fix:** ${esc(fix)}`);
    if (f.note) L.push(`- **Note:** ${esc(f.note)}`);
    L.push('');
  }
  L.push('---', '*Static analysis only: no code from the skill was executed. A clean result is not proof of safety.*');
  return L.join('\n');
}

const SARIF_LEVEL = {critical: 'error', high: 'error', medium: 'warning', low: 'note', info: 'note'};
export function toSarif(r) {
  const rules = new Map();
  for (const f of r.findings) if (!rules.has(f.id)) rules.set(f.id, {id: f.id, name: f.title, shortDescription: {text: f.title}, fullDescription: {text: f.why}, help: {text: f.fix || RULE_INDEX.get(f.id)?.fix || f.why}, properties: {categories: f.cats, 'security-severity': {critical: '9.5', high: '8.0', medium: '5.0', low: '2.0', info: '0.0'}[f.sev]}});
  return {
    $schema: 'https://json.schemastore.org/sarif-2.1.0.json', version: '2.1.0',
    runs: [{tool: {driver: {name: 'skill-review', version: r.tool.version, rules: [...rules.values()]}}, properties: {verdict: r.verdict, contentHash: r.contentHash, coverage: r.coverage},
      results: r.findings.map((f) => ({ruleId: f.id, level: SARIF_LEVEL[f.sev], message: {text: `${f.title}. ${f.why}${f.snippet ? ' Evidence: ' + f.snippet : ''}`}, locations: [{physicalLocation: {artifactLocation: {uri: f.file}, region: {startLine: Math.max(1, f.line | 0 || 1)}}}], properties: {confidence: f.conf, risk: f.risk, count: f.count}}))}],
  };
}
export const toJson = (r) => JSON.stringify(r, null, 2);
