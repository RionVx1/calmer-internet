// Getting files in: paste, ZIP bytes, browser folder picker, GitHub (pinned to a commit), Node directories.
import {readZip, ZipError} from './zip.js';

export const LIMITS = {maxFiles: 150, maxTotalBytes: 5 * 1024 * 1024, maxFileBytes: 1024 * 1024, maxPasteBytes: 1024 * 1024};
export {ZipError};
const SKIP_DIR = /(^|\/)(?:node_modules|\.git\/objects|\.git\/lfs)(\/|$)/;

export function fromPaste(text) {
  if (new TextEncoder().encode(text).length > LIMITS.maxPasteBytes) throw new IntakeError('too-large', 'Pasted text is larger than 1 MB.');
  return {files: [{path: 'SKILL.md', data: text}], source: {type: 'paste'}};
}

export class IntakeError extends Error { constructor(code, message) { super(message); this.code = code; } }

export function fromZipBytes(u8, name = 'upload.zip', limits = LIMITS) {
  if (u8.length > limits.maxTotalBytes) throw new IntakeError('too-large', `Archive is ${(u8.length / 1048576).toFixed(1)} MB; the limit is ${limits.maxTotalBytes / 1048576} MB.`);
  let z;
  try { z = readZip(u8, limits); } catch (e) { if (e instanceof ZipError) throw new IntakeError(e.code, e.message); throw e; }
  const files = z.entries.map((e) => (e.error ? {path: e.path, unscanned: e.error, size: e.size, mismatch: e.mismatch, encrypted: e.encrypted} : {path: e.path, data: e.data, symlink: e.symlink, mismatch: e.mismatch, mode: e.mode, truncated: e.truncated, size: e.size}));
  return {files, source: {type: 'zip', name}};
}

/** Browser <input webkitdirectory> FileList / array of File */
export async function fromFileList(list, limits = LIMITS) {
  const arr = [...list]; if (arr.length > limits.maxFiles * 20) throw new IntakeError('too-many-files', `Folder has ${arr.length} files; the limit is ${limits.maxFiles}.`);
  const files = []; let total = 0, count = 0;
  for (const f of arr) {
    const path = f.webkitRelativePath || f.name;
    if (SKIP_DIR.test(path)) { files.push({path, unscanned: 'Dependency/VCS directory skipped', size: f.size}); continue; }
    if (++count > limits.maxFiles) throw new IntakeError('too-many-files', `Folder has more than ${limits.maxFiles} files.`);
    if (f.size > limits.maxFileBytes) { files.push({path, data: new Uint8Array(await f.slice(0, limits.maxFileBytes).arrayBuffer()), truncated: true, size: f.size}); total += limits.maxFileBytes; continue; }
    total += f.size; if (total > limits.maxTotalBytes) throw new IntakeError('too-large', 'Folder exceeds the total size limit.');
    files.push({path, data: new Uint8Array(await f.arrayBuffer())});
  }
  return {files, source: {type: 'folder'}};
}

export function parseGitHubUrl(input) {
  const s = input.trim().replace(/^git@github\.com:/, 'https://github.com/').replace(/\.git(?=$|[/#?])/, '');
  let m = /^(?:https?:\/\/)?(?:www\.)?github\.com\/([\w.-]+)\/([\w.-]+)(?:\/(tree|blob)\/(.+?))?\/?(?:[?#].*)?$/i.exec(s);
  if (!m) m = /^([\w.-]+)\/([\w.-]+)()()$/.exec(s);
  if (!m) throw new IntakeError('bad-url', 'Enter a GitHub repository or folder URL, e.g. https://github.com/owner/repo/tree/main/skills/my-skill');
  return {owner: m[1], repo: m[2], kind: m[3] || null, rest: m[4] ? decodeURIComponent(m[4]).split('/').filter(Boolean) : []};
}

async function gh(url, fetchImpl, signal, token) {
  const res = await fetchImpl(url, {signal, headers: {Accept: 'application/vnd.github+json', ...(token ? {Authorization: `Bearer ${token}`} : {})}});
  if (res.status === 403 || res.status === 429) {
    if (res.headers.get('x-ratelimit-remaining') === '0') throw new IntakeError('rate-limit', 'GitHub’s anonymous API rate limit (60 requests/hour) is used up. Try again later or download the folder as a ZIP and upload it here.');
    throw new IntakeError('forbidden', 'GitHub refused the request (private repository or blocked).');
  }
  return res;
}

/**
 * Resolves the ref to an immutable commit SHA first, then reads the tree and files at that SHA,
 * so the report describes exactly one revision (no TOCTOU between listing and fetching).
 */
export async function fromGitHub(url, {fetch: fetchImpl = globalThis.fetch, signal, token, limits = LIMITS, onProgress} = {}) {
  const p = parseGitHubUrl(url); const base = `https://api.github.com/repos/${p.owner}/${p.repo}`;
  let sha = null, ref = null, sub = '';
  if (p.rest.length) {
    for (let k = 1; k <= Math.min(4, p.rest.length); k++) {
      const cand = p.rest.slice(0, k).join('/');
      const r = await gh(`${base}/commits/${encodeURI(cand)}`, fetchImpl, signal, token);
      if (r.ok) { sha = (await r.json()).sha; ref = cand; sub = p.rest.slice(k).join('/'); break; }
      if (r.status !== 404 && r.status !== 422) throw new IntakeError('github', `GitHub returned ${r.status} while resolving “${cand}”.`);
    }
    if (!sha) throw new IntakeError('not-found', 'Could not resolve that branch/tag/commit. Check the URL and that the repository is public.');
  } else {
    const r = await gh(`${base}/commits/HEAD`, fetchImpl, signal, token);
    if (r.status === 404) throw new IntakeError('not-found', 'Repository not found (or private).');
    if (!r.ok) throw new IntakeError('github', `GitHub returned ${r.status}.`);
    sha = (await r.json()).sha; ref = 'HEAD';
  }
  if (p.kind === 'blob') sub = sub.includes('/') ? sub.slice(0, sub.lastIndexOf('/')) : '';
  const tr = await gh(`${base}/git/trees/${sha}?recursive=1`, fetchImpl, signal, token);
  if (!tr.ok) throw new IntakeError('github', `Could not read the file tree (HTTP ${tr.status}).`);
  const tree = await tr.json();
  if (tree.truncated) throw new IntakeError('too-large', 'Repository tree is too large for GitHub to list in one request. Point at a skill sub-folder instead.');
  const prefix = sub ? sub.replace(/\/$/, '') + '/' : '';
  const entries = tree.tree.filter((e) => (e.type === 'blob' || e.type === 'commit') && e.path.startsWith(prefix));
  if (!entries.length) throw new IntakeError('not-found', 'No files found at that path.');
  const real = entries.filter((e) => !SKIP_DIR.test(e.path));
  if (real.length > limits.maxFiles) throw new IntakeError('too-many-files', `That folder has ${real.length} files; the limit is ${limits.maxFiles}. Point at a single skill folder.`);
  const totalSize = real.reduce((n, e) => n + (e.size || 0), 0);
  if (totalSize > limits.maxTotalBytes * 2) throw new IntakeError('too-large', 'Folder exceeds the total size limit.');

  const files = new Array(entries.length); let done = 0, next = 0;
  const work = async () => {
    while (next < entries.length) {
      const i = next++, e = entries[i], rel = e.path.slice(prefix.length);
      if (e.type === 'commit') { files[i] = {path: rel, unscanned: 'Git submodule', submodule: true, size: 0}; }
      else if (SKIP_DIR.test(e.path)) files[i] = {path: rel, unscanned: 'Dependency/VCS directory skipped', size: e.size};
      else if (e.size > limits.maxFileBytes) files[i] = {path: rel, unscanned: 'File exceeds the per-file size limit', size: e.size};
      else {
        try {
          const r = await fetchImpl(`https://raw.githubusercontent.com/${p.owner}/${p.repo}/${sha}/${encodeURI(e.path)}`, {signal});
          if (!r.ok) files[i] = {path: rel, unscanned: `Download failed (HTTP ${r.status})`, size: e.size};
          else { const data = new Uint8Array(await r.arrayBuffer()); files[i] = {path: rel, data, symlink: e.mode === '120000'}; }
        } catch (err) { if (err && err.name === 'AbortError') throw err; files[i] = {path: rel, unscanned: 'Download failed (network error)', size: e.size}; }
      }
      onProgress && onProgress(++done, entries.length);
    }
  };
  await Promise.all(Array.from({length: 6}, work));
  return {files, source: {type: 'github', url, owner: p.owner, repo: p.repo, ref, commit: sha, path: sub}};
}
