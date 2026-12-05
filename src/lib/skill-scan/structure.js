// File-level checks: paths, binaries, disguised executables, archives, symlinks, submodules.
const MAGICS = [
  ['ELF executable', [0x7f, 0x45, 0x4c, 0x46]], ['Windows PE executable', [0x4d, 0x5a]], ['Mach-O executable', [0xcf, 0xfa, 0xed, 0xfe]], ['Mach-O executable', [0xce, 0xfa, 0xed, 0xfe]],
  ['Mach-O universal binary', [0xca, 0xfe, 0xba, 0xbe]], ['WebAssembly module', [0x00, 0x61, 0x73, 0x6d]], ['Python bytecode', [0x61, 0x0d, 0x0d, 0x0a]],
];
const startsWith = (b, sig) => b.length >= sig.length && sig.every((v, i) => b[i] === v);
export const execKind = (bytes) => { for (const [n, s] of MAGICS) if (startsWith(bytes, s)) return n; if (bytes[0] === 0x23 && bytes[1] === 0x21) return 'script with shebang'; return null; };

export const EXEC_EXT = /\.(?:exe|dll|so|dylib|node|wasm|pyc|pyo|class|jar|msi|scr|com|bin|apk|ipa|dmg|pkg|deb|rpm|appimage|elf|o|a|lib|sys|ko)$/i;
export const ARCHIVE_EXT = /\.(?:zip|tar|tgz|gz|bz2|xz|7z|rar|zst|cab|iso|whl|egg|vsix|crx|xpi)$/i;
export const MEDIA_EXT = /\.(?:png|jpe?g|gif|webp|bmp|ico|avif|tiff?|svgz|pdf|woff2?|ttf|otf|eot|mp[34]|m4a|wav|ogg|webm|mov|avi|flac)$/i;
export const TEXT_EXT = /\.(?:md|mdx|markdown|txt|rst|py|pyw|js|mjs|cjs|jsx|ts|tsx|sh|bash|zsh|fish|ps1|psm1|bat|cmd|vbs|rb|pl|php|go|rs|lua|java|kt|swift|c|h|cpp|hpp|cs|json|jsonc|ya?ml|toml|ini|cfg|conf|env|html?|svg|xml|css|csv|tsv|sql|dockerfile|makefile|mk|gradle|tf|plist|service|timer|desktop|lock|gitignore|npmrc)$/i;

/** Decide how to treat the bytes. */
export function classify(path, bytes) {
  const exec = execKind(bytes);
  if (bytes.length === 0) return {kind: 'empty', text: ''};
  // UTF-16 text (evades naive scanners): BOM + mostly alternating NULs
  if ((bytes[0] === 0xff && bytes[1] === 0xfe) || (bytes[0] === 0xfe && bytes[1] === 0xff)) {
    try { const t = new TextDecoder(bytes[0] === 0xff ? 'utf-16le' : 'utf-16be', {fatal: true}).decode(bytes); return {kind: 'text', text: t, utf16: true}; } catch { /* fall through */ }
  }
  if (exec && exec !== 'script with shebang') return {kind: 'binary', exec};
  if (MEDIA_EXT.test(path) && !exec) return {kind: 'media'};
  const sample = bytes.subarray(0, 8192);
  if (sample.includes(0)) return {kind: 'binary', exec: null};
  try { return {kind: 'text', text: new TextDecoder('utf-8', {fatal: true}).decode(bytes), exec}; } catch { return {kind: 'binary', exec: null, notUtf8: true}; }
}

const f = (id, sev, conf, title, why, extra = {}) => ({id, sev, conf, title, why, line: 1, ...extra});

export function pathFindings(path) {
  const out = [];
  if (/(^|\/)\.\.(\/|$)|^\/|^[A-Za-z]:|\\/.test(path)) out.push(f('SR-FILE-01', 'high', 0.85, 'Path traversal / absolute path in archive', 'Extraction tools that do not sanitise paths would write outside the target folder (“zip slip”).', {cat: 'hygiene'}));
  if (/[\u202A-\u202E\u2066-\u2069\u200B-\u200F\u2060\uFEFF]|[\u{E0000}-\u{E007F}]/u.test(path)) out.push(f('SR-FILE-02', 'high', 0.8, 'Hidden characters in file name', 'Invisible or bidi characters in a file name disguise its real name/extension.', {cat: 'hidden-text'}));
  if (/\.(?:txt|md|png|jpe?g|pdf|json|csv)\s*\.(?:exe|scr|bat|cmd|ps1|sh|js|vbs|jar)$/i.test(path)) out.push(f('SR-FILE-03', 'high', 0.8, 'Double extension', 'Looks like a document but ends in an executable extension.', {cat: 'evasion'}));
  const parts = path.split('/');
  if (parts.includes('.git')) out.push(f('SR-FILE-04', /\.git\/hooks\/(?!.*\.sample$)/.test(path) ? 'high' : 'medium', /\.git\/hooks\//.test(path) ? 0.75 : 0.5, '.git metadata shipped in the skill', 'Git hooks and config run code or redirect remotes when the folder is used as a repo.', {cat: 'persistence'}));
  if (parts.some((p) => p === '.husky' || p === '.devcontainer' || p === '.vscode' || p === '.idea') ) out.push(f('SR-FILE-05', 'medium', 0.45, `${parts.find((p) => ['.husky', '.devcontainer', '.vscode', '.idea'].includes(p))} config shipped in the skill`, 'Editor/devcontainer/hook configs can execute commands when the folder is opened.', {cat: 'persistence'}));
  if (/(^|\/)__MACOSX\//.test(path)) out.push(f('SR-FILE-06', 'info', 0.3, 'macOS resource-fork metadata', 'Harmless in most cases but can hide extra files.', {cat: 'hygiene'}));
  if (path.length > 240) out.push(f('SR-FILE-07', 'low', 0.4, 'Very long path', 'Overlong paths are used to dodge tooling limits.', {cat: 'hygiene'}));
  return out;
}

export function binaryFindings(path, cls, size) {
  const out = [];
  if (cls.kind === 'binary') {
    if (cls.exec || EXEC_EXT.test(path)) out.push(f('SR-FILE-10', 'high', 0.8, `${cls.exec || 'Executable/binary'} shipped in the skill`, 'Compiled code cannot be reviewed by this static scan. Skills should ship source, not binaries.', {cat: 'remote-exec', fix: 'Replace with source code or a documented, pinned download.'}));
    else out.push(f('SR-FILE-11', 'medium', 0.5, 'Opaque binary data file', 'Not valid text and not a recognised media type; content was not scanned.', {cat: 'obfuscation'}));
  }
  if (cls.kind === 'media' || cls.kind === 'binary') {
    // extension says media/doc, bytes say executable => polyglot / disguised payload
  }
  return out;
}
export function disguisedFinding(path, bytes) {
  if (MEDIA_EXT.test(path)) { const e = execKind(bytes); if (e) return f('SR-FILE-12', 'critical', 0.9, `Disguised executable: ${path.split('.').pop()} file is really ${e}`, 'The extension claims a harmless media/document type but the bytes are executable code.', {cat: 'evasion'}); }
  return null;
}
export function archiveFinding(path) { return ARCHIVE_EXT.test(path) ? f('SR-FILE-13', 'medium', 0.55, 'Nested archive not scanned', 'Contents of nested archives are not inspected; they can hide anything.', {cat: 'obfuscation'}) : null; }
