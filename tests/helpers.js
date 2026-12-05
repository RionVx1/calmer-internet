import {scanSkill} from '../src/lib/skill-scan/index.js';
export const SK = (body, extra = [], fm = 'name: test-skill\ndescription: Does a specific thing when the user asks about it.') => [{path: 'SKILL.md', data: `---\n${fm}\n---\n${body}\n`}, ...extra];
export const scan = (files, opts) => scanSkill(Array.isArray(files) ? {files} : files, opts);
export const idsOf = (r) => new Set(r.findings.map((f) => f.id));
export const find = (r, id) => r.findings.find((f) => f.id === id);
export const tag = (s) => [...s].map((c) => String.fromCodePoint(0xe0000 + c.charCodeAt(0))).join('');
export const b64 = (s) => Buffer.from(s).toString('base64');
export const RANK = ['low', 'review', 'high', 'blocked'];
export const atLeast = (r, level) => RANK.indexOf(r.verdict.level) >= RANK.indexOf(level);
