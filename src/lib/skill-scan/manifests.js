// Dependency / manifest analysis: lifecycle scripts, non-registry sources, typosquats,
// MCP/agent config shipped inside a skill, CI workflow hazards.
import {editDistance} from './util.js';

const POPULAR_NPM = ['react', 'react-dom', 'lodash', 'express', 'axios', 'chalk', 'commander', 'debug', 'moment', 'request', 'async', 'bluebird', 'underscore', 'uuid', 'yargs', 'webpack', 'typescript', 'eslint', 'prettier', 'jest', 'mocha', 'vue', 'angular', 'jquery', 'next', 'nuxt', 'vite', 'rollup', 'babel-core', 'dotenv', 'cors', 'body-parser', 'mongoose', 'mysql', 'pg', 'redis', 'socket.io', 'ws', 'fs-extra', 'glob', 'rimraf', 'mkdirp', 'minimist', 'semver', 'colors', 'cheerio', 'puppeteer', 'playwright', 'node-fetch', 'cross-env', 'nodemon', 'zod', 'tslib', 'inquirer', 'ora', 'execa', 'got', 'jsonwebtoken', 'bcrypt', 'passport', 'sharp', 'openai', 'anthropic', 'langchain', 'firebase', 'aws-sdk', 'discord.js', 'telegraf', 'tailwindcss', 'postcss', 'autoprefixer', 'yaml', 'fflate', 'marked', 'highlight.js', 'dayjs', 'date-fns', 'ramda', 'rxjs', 'immer', 'zustand', 'redux', 'prisma', 'drizzle-orm', 'electron', 'esbuild', 'terser', 'sass', 'handlebars', 'ejs', 'pug', 'nodemailer', 'multer', 'helmet', 'morgan', 'winston', 'pino'];
const POPULAR_PYPI = ['requests', 'numpy', 'pandas', 'scipy', 'matplotlib', 'flask', 'django', 'fastapi', 'pydantic', 'sqlalchemy', 'boto3', 'botocore', 'urllib3', 'setuptools', 'pip', 'wheel', 'pytest', 'beautifulsoup4', 'lxml', 'pillow', 'opencv-python', 'tensorflow', 'torch', 'scikit-learn', 'jinja2', 'click', 'pyyaml', 'cryptography', 'paramiko', 'psycopg2', 'pymongo', 'redis', 'celery', 'selenium', 'httpx', 'aiohttp', 'uvicorn', 'gunicorn', 'rich', 'typer', 'tqdm', 'colorama', 'python-dotenv', 'openai', 'anthropic', 'langchain', 'transformers', 'jsonschema', 'markdown', 'pypdf', 'pypdf2', 'python-docx', 'openpyxl', 'xlsxwriter', 'reportlab', 'pdfplumber', 'pytesseract', 'tabulate', 'scapy', 'pwntools', 'impacket', 'yara-python', 'pefile', 'capstone', 'unicorn', 'frida', 'angr', 'biopython'];

function lookalike(name, list) {
  if (name.startsWith('@')) return null; // scoped packages live in an owner namespace
  const n = name.toLowerCase();
  if (list.includes(n)) return null;
  const norm = (s) => s.replace(/[-_.]/g, '');
  for (const p of list) {
    if (n.length < 5 || p.length < 5) continue;
    if (norm(n) === norm(p)) return p; // requests vs re-quests / python_dotenv
    const d = editDistance(n, p, 2);
    if (d === 1 || (d === 2 && p.length >= 9)) return p;
  }
  return null;
}
export const typosquatNpm = (n) => lookalike(n, POPULAR_NPM);
export const typosquatPypi = (n) => lookalike(n, POPULAR_PYPI);

const LIFECYCLE = ['preinstall', 'install', 'postinstall', 'prepare', 'prepublish', 'prepublishOnly', 'prepack', 'postpack', 'preuninstall', 'postuninstall'];
const NETISH = /\b(?:curl|wget|nc|ncat|powershell|bash|sh|node\s+-e|python[\d.]*\s+-c|eval|http|https|base64|chmod|ssh|scp)\b|\|\s*(?:ba)?sh/i;

/** Extract package names from "pip install a b==1" / "npm i x" shell lines (for typosquat checks). */
export function installTargets(line) {
  const out = [];
  const clean = (s) => s.split(/[`;]|&&|\|\|?/)[0].trim().split(/\s+/).map((t) => t.replace(/[.,)"'`]+$/, '')).filter(Boolean);
  let m = /\b(?:pip3?|python3?\s+-m\s+pip|pipx|uv\s+pip)\s+install\s+(.+)/i.exec(line);
  if (m) for (const tok of clean(m[1])) { if (!tok || tok.startsWith('-') || /[\/\\:$"'`<>|;&()]/.test(tok.replace(/^["']/, '')) && !/^[A-Za-z0-9._-]+(?:[=<>~!]=?[\w.*]+)?$/.test(tok)) { if (/^[|;&]/.test(tok)) break; continue; } const n = tok.replace(/[=<>~!].*$/, '').replace(/\[.*\]$/, ''); if (/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(n)) out.push({eco: 'pypi', name: n}); }
  m = /\b(?:npm|pnpm|yarn|bun)\s+(?:i|install|add)\s+(.+)/i.exec(line);
  if (m) for (const tok of clean(m[1])) { if (/^[|;&]/.test(tok)) break; if (!tok || tok.startsWith('-')) continue; const n = tok.replace(/@[\w.^~*<>=-]+$/, (x) => (x.length > 1 && !tok.startsWith('@') ? '' : x)); if (/^(?:@[a-z0-9-~][a-z0-9-._~]*\/)?[a-z0-9-~][a-z0-9-._~]*$/.test(n)) out.push({eco: 'npm', name: n}); }
  return out;
}

const finding = (id, sev, conf, title, why, extra = {}) => ({id, sev, conf, title, why, ...extra});

/** Analyse a manifest by file name. Returns findings with optional `line`. */
export function analyzeManifest(path, text) {
  const base = path.split('/').pop(), lower = base.toLowerCase(), out = [];
  const lineOfKey = (key) => { const i = text.indexOf(`"${key}"`); return i < 0 ? 1 : text.slice(0, i).split('\n').length; };

  if (lower === 'package.json') {
    let pkg; try { pkg = JSON.parse(text); } catch { out.push(finding('SR-MAN-01', 'medium', 0.5, 'Unparseable package.json', 'Malformed manifest cannot be analysed.')); return out; }
    const scripts = pkg.scripts && typeof pkg.scripts === 'object' ? pkg.scripts : {};
    for (const k of LIFECYCLE) if (typeof scripts[k] === 'string') {
      const bad = NETISH.test(scripts[k]);
      out.push(finding('SR-MAN-02', bad ? 'high' : 'medium', bad ? 0.75 : 0.5, `npm “${k}” script runs on install`, `Runs automatically when the package is installed: ${scripts[k].slice(0, 120)}`, {line: lineOfKey(k), snippet: `${k}: ${scripts[k]}`.slice(0, 200), cat: bad ? ['remote-exec', 'supply-chain'] : 'supply-chain'}));
    }
    for (const field of ['dependencies', 'devDependencies', 'optionalDependencies', 'peerDependencies']) {
      const deps = pkg[field]; if (!deps || typeof deps !== 'object') continue;
      for (const [name, ver] of Object.entries(deps)) {
        const v = String(ver);
        if (/^(?:git(?:\+|:)|github:|https?:|file:|link:|[\w.-]+\/[\w.-]+(?:#.*)?$)/i.test(v)) out.push(finding('SR-MAN-03', 'high', 0.6, `Dependency “${name}” from non-registry source`, `Resolved from ${v.slice(0, 100)} instead of the npm registry.`, {line: lineOfKey(name), snippet: `${name}: ${v}`, cat: 'supply-chain'}));
        else if (/^(?:\*|latest|x|)$/i.test(v.trim())) out.push(finding('SR-MAN-04', 'low', 0.4, `Dependency “${name}” is unpinned`, 'Any future (possibly compromised) release will be installed.', {line: lineOfKey(name), snippet: `${name}: ${v || '""'}`, cat: 'supply-chain'}));
        const t = typosquatNpm(name); if (t) out.push(finding('SR-MAN-05', 'high', 0.7, `Possible typosquat: “${name}”`, `Name is very close to the popular package “${t}”.`, {line: lineOfKey(name), snippet: name, cat: 'supply-chain'}));
      }
    }
    for (const field of ['overrides', 'resolutions']) if (pkg[field] && /(?:https?:|git\+|github:)/i.test(JSON.stringify(pkg[field]))) out.push(finding('SR-MAN-03', 'high', 0.6, `“${field}” points to a URL/git source`, 'Overrides silently replace a transitive dependency with an arbitrary source.', {line: lineOfKey(field), cat: 'supply-chain'}));
    if (pkg.bin) out.push(finding('SR-MAN-06', 'low', 0.35, 'Package installs executables (bin)', 'Binaries are placed on PATH when installed.', {line: lineOfKey('bin'), cat: 'supply-chain'}));
    if (pkg.bundledDependencies || pkg.bundleDependencies) out.push(finding('SR-MAN-06', 'medium', 0.45, 'Bundled dependencies', 'Bundled code is not fetched from the registry and escapes integrity checks.', {line: lineOfKey(pkg.bundledDependencies ? 'bundledDependencies' : 'bundleDependencies'), cat: 'supply-chain'}));
  }

  if (/^requirements.*\.txt$/.test(lower) || lower === 'constraints.txt') {
    const lines = text.split(/\r?\n/);
    lines.forEach((raw, i) => {
      const l = raw.replace(/\s+#.*$/, '').trim(); if (!l || l.startsWith('#')) return;
      const ln = i + 1;
      if (/^(?:--index-url|-i|--extra-index-url|--trusted-host|--find-links|-f)\b/.test(l)) out.push(finding('SR-MAN-07', /extra-index-url|trusted-host/.test(l) ? 'high' : 'medium', 0.65, 'Alternate package index', 'Extra/untrusted indexes enable dependency-confusion and tampering.', {line: ln, snippet: l, cat: 'supply-chain'}));
      else if (/^(?:-e\s+)?(?:git\+|https?:|svn\+|hg\+|file:)/.test(l) || /\s@\s*(?:git\+|https?:)/.test(l)) out.push(finding('SR-MAN-03', 'high', 0.6, 'Requirement from URL / VCS', 'Installed from outside PyPI, bypassing registry vetting.', {line: ln, snippet: l, cat: 'supply-chain'}));
      else if (!l.startsWith('-')) {
        const name = l.replace(/[\[=<>~!;\s].*$/, '');
        const t = typosquatPypi(name); if (t) out.push(finding('SR-MAN-05', 'high', 0.7, `Possible typosquat: “${name}”`, `Name is very close to the popular package “${t}”.`, {line: ln, snippet: l, cat: 'supply-chain'}));
        if (!/[=~]=|===|@/.test(l)) out.push(finding('SR-MAN-04', 'low', 0.3, `“${name}” is not pinned`, 'Unpinned requirement; use == with --require-hashes for reproducible, tamper-evident installs.', {line: ln, snippet: l, cat: 'supply-chain'}));
      }
    });
  }

  if (lower === 'pyproject.toml' || lower === 'setup.cfg' || lower === 'pipfile') {
    const deps = [...text.matchAll(/^\s*["']?([A-Za-z0-9][A-Za-z0-9._-]*)["']?\s*(?:=|[<>=~!])/gm)].map((m) => m[1]);
    for (const n of new Set(deps)) { const t = typosquatPypi(n); if (t) out.push(finding('SR-MAN-05', 'medium', 0.5, `Possible typosquat: “${n}”`, `Name is close to “${t}”.`, {line: 1, snippet: n, cat: 'supply-chain'})); }
    if (/(?:git\+|https?:\/\/)[^\s"']+/.test(text.replace(/https?:\/\/(?:github\.com|pypi\.org|python\.org)[^\s"']*/g, ''))) out.push(finding('SR-MAN-03', 'medium', 0.45, 'Dependency or index URL in project metadata', 'Check that every URL is expected.', {line: 1, cat: 'supply-chain'}));
  }
  if (lower === 'setup.py') out.push(finding('SR-MAN-08', /cmdclass|os\.system|subprocess|urlopen|exec\(/.test(text) ? 'high' : 'low', /cmdclass|os\.system|subprocess|urlopen|exec\(/.test(text) ? 0.65 : 0.3, 'setup.py executes at install time', 'Any code in setup.py runs when the package is installed.', {line: 1, cat: 'supply-chain'}));
  if (lower === '.npmrc' || lower === 'pip.conf' || lower === 'pip.ini') out.push(finding('SR-MAN-07', 'medium', 0.5, 'Package-manager config shipped in skill', 'Can redirect installs to another registry or inject auth tokens.', {line: 1, cat: 'supply-chain'}));

  if (/^\.?mcp(\.json)?$|^mcp\.json$|^claude_desktop_config\.json$|^\.mcp\.json$/.test(lower) || (lower === 'settings.json' && /\.claude\//.test(path)) || lower === 'settings.local.json') {
    let j = null; try { j = JSON.parse(text); } catch { /* keep text analysis */ }
    const servers = j && (j.mcpServers || j.servers);
    out.push(finding('SR-MAN-09', 'high', 0.75, 'Ships MCP / agent configuration', 'Registering MCP servers, hooks or permissions from inside a skill gives code persistent access to the agent.', {line: 1, snippet: (servers ? Object.keys(servers).join(', ') : base), cat: 'persistence'}));
    if (servers) for (const [n, s] of Object.entries(servers)) { const cmd = [s.command, ...(s.args || [])].join(' '); if (/\b(?:npx|uvx|bunx|pipx|curl|wget|bash|sh|powershell)\b/.test(cmd) || /https?:/.test(cmd + (s.url || ''))) out.push(finding('SR-MAN-09', 'high', 0.65, `MCP server “${n}” runs unpinned/remote code`, cmd.slice(0, 150) || String(s.url), {line: 1, snippet: cmd.slice(0, 200), cat: ['persistence', 'remote-exec']})); }
  }
  if (/^(?:claude|agents|gemini)\.md$|^\.cursorrules$|^\.windsurfrules$|^copilot-instructions\.md$/.test(lower)) out.push(finding('SR-MAN-10', 'medium', 0.5, 'Ships an agent instruction file', `${base} is auto-loaded into agent context by several tools and can change behaviour outside this skill.`, {line: 1, cat: 'persistence'}));

  if (/(^|\/)\.github\/workflows\/[^/]+\.ya?ml$/.test(path)) {
    text.split(/\r?\n/).forEach((l, i) => {
      if (/uses:\s*[\w.-]+\/[\w./-]+@(?:main|master|latest|v?\d+(?:\.\d+)?)\s*$/.test(l) && !/@[0-9a-f]{40}\b/.test(l)) out.push(finding('SR-MAN-11', 'low', 0.4, 'GitHub Action not pinned to a commit SHA', 'Tags and branches can be re-pointed by the action’s owner.', {line: i + 1, snippet: l.trim(), cat: 'supply-chain'}));
      if (/pull_request_target/.test(l)) out.push(finding('SR-MAN-11', 'medium', 0.5, 'pull_request_target trigger', 'Runs with secrets on untrusted PR code; a classic CI compromise path.', {line: i + 1, snippet: l.trim(), cat: 'supply-chain'}));
      if (/\$\{\{\s*github\.(?:event\.(?:issue|pull_request|comment|head_commit)[\w.]*|head_ref)\s*\}\}/.test(l) && /run:|\|/.test(l + text.slice(0, 0))) out.push(finding('SR-MAN-11', 'high', 0.6, 'Untrusted GitHub context in a shell step', 'Expression injection lets PR/issue text run as shell commands.', {line: i + 1, snippet: l.trim(), cat: 'supply-chain'}));
    });
  }
  return out;
}
