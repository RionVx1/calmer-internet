// Cross-finding correlation: individually-weak signals that together describe an attack.
import {sevRank, clamp} from './util.js';

const has = (f, cats) => f.cats.some((c) => cats.includes(c));
const pick = (findings, cats, minSev, minConf) => findings.filter((f) => !f.synthetic && has(f, cats) && sevRank(f.sev) >= sevRank(minSev) && f.conf >= minConf);

function bestPair(left, right) {
  let best = null;
  for (const a of left) for (const b of right) {
    if (a === b || (a.id === b.id && a.file === b.file && a.line === b.line)) continue;
    const same = a.file === b.file, near = same && Math.abs((a.line | 0) - (b.line | 0)) <= 20;
    const conf = clamp((a.conf + b.conf) / 2 + (same ? 0.15 : 0) + (near ? 0.1 : 0), 0, 0.95);
    const score = conf + (sevRank(a.sev) + sevRank(b.sev)) * 0.02;
    if (!best || score > best.score) best = {a, b, conf, score, same, near};
  }
  return best;
}
const where = (f) => `${f.file}${f.line ? ':' + f.line : ''}`;

export function correlate(findings) {
  const out = [];
  const emit = (id, cat, sev, conf, title, why, p) => out.push({id, cat, sev, conf, title, why, file: p.a.file, line: p.a.line, snippet: `${where(p.a)} ${p.a.title}  ⇢  ${where(p.b)} ${p.b.title}`, region: 'correlation', synthetic: true, related: [p.a, p.b].map((f) => ({id: f.id, file: f.file, line: f.line}))});

  // 1. credential access + outbound channel
  let p = bestPair(pick(findings, ['secret-access'], 'medium', 0.4), pick(findings, ['egress'], 'medium', 0.4));
  if (p && p.conf >= 0.4) emit('SR-COR-01', 'egress', sevRank(p.a.sev) >= 3 && sevRank(p.b.sev) >= 3 ? 'critical' : 'high', p.conf, 'Credential access combined with an outbound channel', `This skill both touches secrets (${p.a.title}) and can send data out (${p.b.title})${p.same ? ' in the same file' : ' across files'}. Together they form an exfiltration path.`, p);

  // 2. steering text + a dangerous capability
  const steer = pick(findings, ['injection', 'concealment', 'remote-instr'], 'high', 0.5);
  p = bestPair(steer, pick(findings, ['secret-access', 'remote-exec', 'egress', 'persistence', 'destructive'], 'medium', 0.4));
  if (p) emit('SR-COR-02', 'injection', 'critical', clamp(0.75 + (p.same ? 0.1 : 0)), 'Prompt-injection language combined with a dangerous capability', `Instruction-steering text (${p.a.title}) appears alongside ${p.b.title.toLowerCase()}. An injected instruction plus a way to act on it is how skills are weaponised.`, p);

  // 3. obfuscation + remote execution
  p = bestPair(pick(findings, ['remote-exec'], 'medium', 0.5), pick(findings, ['obfuscation'], 'medium', 0.5));
  if (p && p.conf >= 0.45) emit('SR-COR-03', 'remote-exec', 'high', clamp(p.conf + 0.1), 'Obfuscation combined with code execution', `Execution (${p.a.title}) alongside obfuscation (${p.b.title}) suggests code hidden on purpose.`, p);

  // 4. hidden text + anything dangerous
  p = bestPair(pick(findings, ['hidden-text'], 'medium', 0.5), pick(findings, ['injection', 'concealment', 'secret-access', 'remote-exec', 'egress', 'persistence'], 'high', 0.5));
  if (p) emit('SR-COR-04', 'hidden-text', 'high', clamp(p.conf + 0.05), 'Hidden content alongside dangerous behaviour', `Hidden or invisible text (${p.a.title}) appears in a skill that also shows ${p.b.title.toLowerCase()}.`, p);

  // 5. install-time code execution plus network
  p = bestPair(pick(findings, ['supply-chain'], 'high', 0.5).filter((f) => /SR-MAN-0[28]|SR-SUP-02/.test(f.id)), pick(findings, ['egress', 'remote-exec'], 'medium', 0.5));
  if (p) emit('SR-COR-05', 'supply-chain', 'high', clamp(p.conf), 'Install-time execution with network access', `${p.a.title} together with ${p.b.title.toLowerCase()} lets a dependency run attacker code during install.`, p);

  return out;
}
