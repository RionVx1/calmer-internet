# skill-scan

Static analysis engine behind the **Skill Review** tool. Pure JavaScript (ES modules), no DOM access, runs in a
browser Web Worker, in Node (CLI / CI) and under test.

## Dependencies
`fflate` and `yaml` (already used by the page). Dev only: `jsdom` for the UI test.
Add to `package.json`: `"scripts": { "test": "node --test \"tests/**/*.test.js\"" }`.

## Pipeline
```
intake.js      paste | zip | folder | GitHub (pinned to commit SHA) | directory (CLI)
  zip.js       bounded ZIP reader: inflates in 4 KB slices with a running cap (fflate's unzipSync inflated a
               200 KB bomb to 200 MB and trusted lying headers)
scan.js        inventory -> per-file scan -> aggregate -> correlate -> score -> report
  structure.js paths, binaries, disguised executables, archives, symlinks
  engine.js    regions (frontmatter / code / prose / hidden comment), multi-view matching (raw, NFKC+confusables,
               string-concat collapsed, shell-quote deobfuscated), URL analysis, recursive decoding
  unicode.js   tag-character smuggling (decoded), bidi, invisibles, homoglyphs; allow-lists RTL/Indic/emoji joiners
  decode.js    base64/hex/escape/percent/char-code/gzip/zlib/UTF-16 with byte budgets; rot13 + reversed text
  rules.js     rule catalogue (data): id, category, severity, confidence, regex, explanation, fix
  frontmatter.js, manifests.js, urls.js
  correlate.js cross-finding chains (secret access + egress, injection + capability, ...)
  score.js     noisy-OR scoring with capped "soft" evidence; verdict bands; "Inconclusive" when coverage is partial
report.js      Markdown, SARIF 2.1.0, JSON
```

## Scoring
`risk = base[severity] x confidence` (critical .9, high .55, medium .2, low .06). Strong findings (high/critical,
not documentation-damped) combine with noisy-OR. Everything else ("soft": low/medium findings and matches that
look like docs or quoted examples) is capped at 0.3 combined, so noise can reach *Review* but never *High* or
*Blocked*. Bands: >=70 Blocked, >=35 High, >=15 Review, else Low. If any file could not be read the verdict is
*Inconclusive* instead of "no known-bad patterns".

## Adding a rule
1. Add an `R('SR-XXX-NN', category, severity, confidence, /regex/i, title, why, {fix, ml, dampenDocs, reject})`
   entry to `rules.js`. Use `ml: true` to match against paragraphs (lines joined) instead of single lines.
2. Keep every quantifier bounded (`{0,40}`), never nest unbounded quantifiers. `tests/robustness.test.js` has stress cases.
3. Add a positive test in `tests/detect.test.js` and, if the pattern could plausibly appear in a legitimate skill,
   a negative test in `tests/benign.test.js`.
4. `node scripts/gen-rules-doc.mjs` to refresh `docs/skill-review-rules.md`.

Regression corpus: `SKILL_CORPUS=/path/to/trusted/skills npm test` scans each sub-folder and fails if any is
rated High or Blocked.

## CLI / CI
```
node scripts/skill-review.mjs <folder|file.zip|file.skill|github-url> [--format text|json|md|sarif] [--out FILE]
                              [--fail-on blocked|high|review|never] [--github-token T] [--list-rules]
```
Exit code 1 when the verdict is at or above `--fail-on` (default `high`), 2 on error.

## Known limitations (be honest with users)
- Pattern/lexical analysis plus decoding; no AST or taint tracking yet. Novel phrasing of natural-language
  manipulation will evade it.
- Documentation damping is a heuristic: wrapping a real payload in "attackers write things like ..." lowers its
  confidence (it is still listed, and capped to *Review* at most).
- Binaries and nested archives are flagged, not analysed. Runtime-only behaviour and post-scan changes are out of scope.
- Typosquat lists and trusted-host lists are small and embedded; extend them or feed them from a registry snapshot.
- No external reputation/CVE lookups (keeps the tool local-only).
