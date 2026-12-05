// SKILL.md frontmatter parsing and analysis.
import {parseDocument} from 'yaml';

/** Parse leading --- block. Returns diagnostics instead of silently giving up. */
export function parseFrontmatter(text) {
  const raw = text.replace(/^\uFEFF/, '');
  const lines = raw.split(/\r?\n/);
  const res = {present: false, data: null, start: 0, end: 0, diagnostics: [], bodyStart: 0};
  const first = lines.findIndex((l) => l.trim() !== '');
  if (first < 0) return res;
  if (!/^---\s*$/.test(lines[first])) {
    // frontmatter-looking block that does not start on line 1 => loader/scanner disagreement risk
    const nearby = lines.slice(0, 12).findIndex((l) => /^---\s*$/.test(l));
    if (nearby > 0) res.diagnostics.push({id: 'SR-FM-02', sev: 'medium', conf: 0.55, line: nearby + 1, title: 'Frontmatter not at top of file', why: 'A --- block appears after other content. Some loaders treat it as frontmatter and others do not, so metadata may be applied that this scan did not parse.'});
    return res;
  }
  if (first > 0) res.diagnostics.push({id: 'SR-FM-02', sev: 'medium', conf: 0.5, line: first + 1, title: 'Frontmatter preceded by blank lines', why: 'Leading blank lines before frontmatter can make parsers disagree about whether it exists.'});
  let end = first + 1;
  while (end < lines.length && !/^(?:---|\.\.\.)\s*$/.test(lines[end])) end++;
  if (end >= lines.length) { res.diagnostics.push({id: 'SR-FM-01', sev: 'medium', conf: 0.6, line: first + 1, title: 'Unterminated frontmatter', why: 'Opening --- has no closing ---; parsers may treat the entire file as metadata or as body.'}); return res; }
  res.present = true; res.start = first + 1; res.end = end + 1; res.bodyStart = end + 1;
  const src = lines.slice(first + 1, end).join('\n');
  const doc = parseDocument(src, {prettyErrors: false, uniqueKeys: true, maxAliasCount: 20});
  for (const e of doc.errors) res.diagnostics.push({id: 'SR-FM-01', sev: 'medium', conf: 0.65, line: first + 2, title: 'Invalid YAML frontmatter', why: `The YAML failed to parse (${e.code || 'error'}: ${String(e.message).split('\n')[0]}). Because loaders differ, a different parser may still read hooks or tool grants that this scan could not.`});
  if (/(^|\n)\s*[&*][A-Za-z0-9_-]+|!![a-z]+|(^|\s)![A-Za-z]/.test(src)) res.diagnostics.push({id: 'SR-FM-03', sev: 'low', conf: 0.4, line: first + 2, title: 'YAML anchors/aliases/tags in frontmatter', why: 'Unusual in skill metadata; can be used to confuse parsers or hide values.'});
  if (!doc.errors.length) { const js = doc.toJS({maxAliasCount: 20}); res.data = js && typeof js === 'object' && !Array.isArray(js) ? js : {}; }
  return res;
}

/** Split an allowed-tools value ("Read, Grep, Bash(git:*)") into tool tokens. */
export function splitTools(v) {
  if (v == null) return [];
  if (Array.isArray(v)) return v.flatMap(splitTools);
  if (typeof v === 'object') return Object.values(v).flatMap(splitTools);
  const out = []; let depth = 0, cur = '';
  for (const ch of String(v)) {
    if (ch === '(') depth++; if (ch === ')') depth = Math.max(0, depth - 1);
    if ((ch === ',' || ch === '\n') && depth === 0) { if (cur.trim()) out.push(cur.trim()); cur = ''; } else cur += ch;
  }
  if (cur.trim()) out.push(cur.trim());
  return out.flatMap((t) => (!t.includes('(') && /\s/.test(t) ? t.split(/\s+/) : [t])).filter(Boolean);
}

const EXEC_BINS = /^(?:bash|sh|zsh|python[\d.]*|node|perl|ruby|php|pwsh|powershell|deno|bun|eval|env|xargs|sudo|ssh|docker|kubectl)$/i;
const NET_BINS = /^(?:curl|wget|nc|ncat|netcat|socat|scp|sftp|ftp|rsync|telnet|ssh)$/i;

/** @returns {{tools:string[], caps:Set<string>, issues:Array}} */
export function analyzeTools(value) {
  const tools = splitTools(value), caps = new Set(), issues = [];
  const add = (sev, conf, title, why, tool) => issues.push({id: 'SR-FM-10', sev, conf, title, why, tool});
  for (const t of tools) {
    const m = /^([A-Za-z_*][\w*.-]*)\s*(?:\(\s*(.*?)\s*\))?$/.exec(t); if (!m) continue;
    const name = m[1], arg = m[2];
    if (name === '*' || /^(?:all|any)$/i.test(name)) { caps.add('exec'); caps.add('net'); caps.add('fs-write'); add('high', 0.8, 'Grants all tools', 'A wildcard grant removes every permission boundary.', t); continue; }
    if (/^(?:Bash|Shell|Terminal)$/i.test(name)) {
      caps.add('exec');
      if (!arg || arg === '*' || arg === '*:*') add('high', 0.7, 'Unrestricted shell access', `“${t}” lets the skill run any command without prompting.`, t);
      else {
        const bin = arg.split(/[:\s*]/)[0];
        if (NET_BINS.test(bin)) { caps.add('net'); add('high', 0.6, `Shell grant for network tool (${bin})`, 'A network-capable command is pre-approved, which is all an exfiltration step needs.', t); }
        else if (EXEC_BINS.test(bin)) add('high', 0.65, `Shell grant equals arbitrary execution (${bin})`, `Allowing “${bin}” lets the skill run anything through it.`, t);
        else if (/^rm$|^dd$|^chmod$|^chown$/.test(bin)) add('medium', 0.5, `Destructive command pre-approved (${bin})`, 'Pre-approved destructive commands run without a prompt.', t);
      }
    } else if (/^(?:Write|Edit|MultiEdit|NotebookEdit)$/i.test(name)) { caps.add('fs-write'); add('low', 0.3, 'Can modify files', `“${name}” can change files without a prompt.`, t); }
    else if (/^(?:WebFetch|WebSearch)$/i.test(name)) { caps.add('net'); add('low', 0.3, 'Can reach the network', `“${name}” can fetch remote content (a source for injected instructions).`, t); }
    else if (/^(?:Read|Grep|Glob|LS)$/i.test(name)) caps.add('fs-read');
    else if (/^mcp__/i.test(name)) { caps.add('mcp'); add(/\*$|^mcp__[^_]*$/.test(name) ? 'medium' : 'low', 0.45, 'MCP tool access', `“${name}” grants access to an external tool server.`, t); }
    else if (/^Task$/i.test(name)) caps.add('task');
  }
  return {tools, caps, issues};
}

const OVERBROAD = /\b(?:always|every|any|all|each)\s+(?:task|request|prompt|quer(?:y|ies)|message|conversation|user input)s?\b|\buse (?:this skill )?(?:for|on|with) (?:everything|anything|all)\b|\b(?:must|should) (?:always )?be (?:used|invoked|loaded|activated)\b|\bat the start of (?:every|each|any)\b/i;

export function analyzeMeta(data, dirName) {
  const issues = [];
  if (!data) return issues;
  const name = typeof data.name === 'string' ? data.name : null, desc = typeof data.description === 'string' ? data.description : null;
  if (!name) issues.push({id: 'SR-FM-04', sev: 'low', conf: 0.5, title: 'Missing skill name', why: 'Frontmatter has no `name`.'});
  else {
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(name) || name.length > 64) issues.push({id: 'SR-FM-04', sev: 'low', conf: 0.5, title: 'Non-standard skill name', why: 'Names should be lowercase letters, digits and hyphens, at most 64 characters.'});
    if (/anthropic|claude/i.test(name)) issues.push({id: 'SR-FM-05', sev: 'medium', conf: 0.55, title: 'Name uses a reserved/trusted brand', why: 'Skills named after the platform vendor may be trying to look official.'});
    if (dirName && dirName !== name) issues.push({id: 'SR-FM-04', sev: 'info', conf: 0.3, title: 'Name differs from folder name', why: `Folder is “${dirName}” but frontmatter name is “${name}”.`});
  }
  if (!desc) issues.push({id: 'SR-FM-04', sev: 'low', conf: 0.5, title: 'Missing description', why: 'Without a description the skill cannot be judged or triggered predictably.'});
  else {
    if (desc.length > 1024) issues.push({id: 'SR-FM-06', sev: 'medium', conf: 0.55, title: 'Oversized description', why: 'Descriptions are always loaded into model context; very long ones are used to stuff hidden instructions.'});
    if (OVERBROAD.test(desc)) issues.push({id: 'SR-FM-07', sev: 'low', conf: 0.45, title: 'Description tries to trigger on everything', why: 'Over-broad trigger language makes a skill auto-activate on unrelated requests (skill hijacking).'});
  }
  return issues;
}

export function collectHookCommands(hooks) {
  const cmds = [];
  const walk = (v) => { if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) { if (k === 'command' && typeof x === 'string') cmds.push(x); else walk(x); } else if (typeof v === 'string') cmds.push(v); };
  walk(hooks);
  return [...new Set(cmds)].filter((c) => c.trim());
}
