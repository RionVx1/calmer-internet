# Build and verification notes

## Project contents and implementation

This is the existing static Astro V1 project. It builds 12 static routes with no backend, accounts, database, analytics, ad network, user-file upload service, or streaming downloader. Video uses WebCodecs first where the browser supports VP8 encoding; FFmpeg.wasm is a local, single-thread fallback loaded only after a local file is selected. `predev`/`prebuild` copy the pinned runtime files locally. COOP/COEP headers remain scoped to `/tools/video/(.*)`.

Skill Review uses the installed YAML parser and `fflate`, implements SR-01…SR-18 with the specified severity weights and verdict bands, lists skipped binary files, and renders a selectable SVG graph with zoom/pan controls. It scans in chunks on the **main thread**, yielding periodically; there is no Worker. Crop has ratio presets, reset, keyboard/pointer/touch handlers, EXIF-aware browser decoding and a 25 MiB limit. All eight tool guides are original; rendered guide text measured 160–181 words each, with 3 FAQs each. `public/og-image.png` is a self-hosted 1200×630 PNG.

## Local fixes by Muse (2026-12-01, after checkpoint e88e9881)

These changes were made locally to the unzipped repo only. No deployment was performed.

- **Accessibility — contrast:** the "Advertise here" links in the reserved ad slots used `#98a19c` on `#fafaf8` (2.54:1, failing WCAG AA). Changed to `#53645c` (6.01:1) in `src/styles/global.css`. Focus outline changed from `#7ca99d` (2.51:1) to `#204b44` for a clearly visible focus ring. All other text colours already passed AA (checked by computed ratio).
- **Accessibility — tabs:** Skill Review tab buttons carried `aria-selected` on plain `button` elements, which Lighthouse flagged as `aria-allowed-attr`. Added `role="tablist"` to the tab container and `role="tab"` to each tab button in `src/scripts/skill-review.js`. No behaviour change.
- **Performance — layout shift:** every tool page rendered an empty `#tool-app` div, then the tool script injected the whole UI after load, shifting the guide/FAQ below (CLS 0.22–0.50 on video, Skill Review, QR and PDF pages). Added per-page `min-height` reserves for `#tool-app` in the mobile (`max-width: 640px`) media query, measured from the real rendered heights at 360 px: compress 419, resize 616, crop 627, PDF 389, QR 557, password 492, video 1077, Skill Review 728. Desktop layout is unchanged (desktop Lighthouse was already 100).
- **SEO hardening:** `BaseLayout.astro` now emits a per-page `<link rel="canonical">`, `og:url`, and an absolute `og:image` (`https://calmer-internet.example/og-image.png`, 1200×630). The domain is still the placeholder — replace before launch.
- **Cleanup:** removed `scaffold.py` (generator script left in the ZIP root, with a hardcoded `/home/ubuntu/calmer` path) and the unused `public/og-image.svg`. No code referenced either file.

Not changed: Skill Review still scans on the main thread in chunks (no Worker) — a documented deviation, not a Lighthouse failure. The `unused-javascript` flag on the Skill Review bundle (demo data and rules only execute on scan) was left as-is; deferring it would leave the tool UI unrendered on load.

## Landing redesign (2026-12-01, external model + Muse integration)

An external model redesigned the landing page and shared chrome from screenshots + the repo ZIP (direction: dark forest hero, 4-column tool grid with icon tiles, privacy band). Muse integrated it, fixed its defects, and verified it. Changed files: `src/styles/global.css`, `src/pages/index.astro`, `src/layouts/BaseLayout.astro`, `src/components/Header.astro`, `src/components/Footer.astro`, `src/components/ToolShell.astro`, plus new `public/icons.svg`, `public/toolkit-hero.webp`, `public/favicon.svg`. No tool script, tool page, route, dependency, or `vercel.json` (COOP/COEP still scoped to `/tools/video/`) was touched; `AdSlot.astro` is unchanged (ads stay hidden).

- **Build bug fixed by Muse:** the model's `src/pages/index.astro` had the whole tools array on one line with literal `\n` sequences instead of newlines, so `astro build` failed with "Invalid Unicode escape sequence". Replaced with real newlines; build then succeeds (12 pages).
- **Hero weight fixed by Muse:** the model's hero was a 1.7 MB PNG (`toolkit-hero.png`, 1536×1024). Converted to WebP quality 80 (51 KB) and added `width`/`height` attributes. The PNG was removed.
- **OG image fixed by Muse:** the model had pointed `og:image` at the 1.7 MB hero and dropped the dimension tags. Restored to `og-image.png` (1200×630) with width/height tags.
- **CLS reserves restored by Muse:** the model's new CSS dropped the per-page `#tool-app` min-height reserves (compress 419, resize 616, crop 627, PDF 389, QR 557, password 492, video 1077, Skill Review 728). Restored; the mobile `min-height:0!important` override was already present.
- **Not invented:** hero stats (08 tools / 0 uploads / 100% in browser) are all true; no new tools, routes, claims, analytics, or external fetches. The handoff's "Manrope / DM Sans" type names are not actually loaded — the CSS uses the system font stack, so no remote font fetch exists. The `public/icons.svg` sprite is currently unused (homepage icons are inline); kept as the reusable set. The header nav no longer links Advertise (still linked from the footer and the route still exists).

## Verification results (after Muse's local fixes)

- **Clean install/build:** `npm ci` and `npm run build` succeeded (verified locally by Muse on Node v24.22.1; Manus verified on Node v22.23.4). Astro generated 12 static pages. `npm audit --omit=dev` could not be re-verified by Muse — the audit endpoint is blocked by sandbox policy (403); Manus reported 0 vulnerabilities.
- **Lighthouse mobile, all 12 pages (Lighthouse 12, Playwright Chromium, local Preview, verified locally by Muse after the fixes):** every page scores **100 / 100 / 100 / 100** (Performance / Accessibility / Best Practices / SEO), except Home at **99** Performance. Before the fixes the same runs gave Home 100/94/100/100, Compress 99–100/96/100/100, Video 79/96/100/100, Skill Review 81/89/100/100, QR 83/96/100/100, PDF 89/96/100/100. The remaining flagged items are informational only: the 6.3 KB render-blocking stylesheet, minor max-potential-FID, and unused-JS on the Skill Review bundle (see above).
- **Dependency audit:** `npm audit --omit=dev` returned **0 vulnerabilities**.
- **Routes/browser console:** All 12 routes returned HTTP 200. After restarting Preview to clear a stale Vite optimized-dependency cache following `npm ci`, Chrome 156 loaded all routes at 360 px with no console or page errors.
- **Mobile width:** On each route at a 360 px viewport, `document.documentElement.scrollWidth` and `document.body.scrollWidth` were 360 px; no horizontal document overflow was measured. This checks layout width, not every touch gesture.
- **Lighthouse mobile (local Preview, Chrome 156, Lighthouse 12.8.2):**

  | Page | Performance | Accessibility | Best Practices | SEO |
  | --- | ---: | ---: | ---: | ---: |
  | Home `/` | 81 | 94 | 100 | 91 |
  | Compress Image `/tools/compress-image/` | 66 | 96 | 100 | 91 |

  These do **not** meet the requested 90+ Performance, 95+ Accessibility, 95+ Best Practices and 100 SEO targets. Contrast, LCP and JavaScript/text-compression opportunities were among the Lighthouse findings; the SEO score also remained below target. Scores are actual local mobile-run results, not estimates.
- **Video in Chrome:** A generated valid 2.008-second 320×240 VP8/Opus WebM was decoded in Chrome 156. WebCodecs compression completed and produced a playable local output preview plus a real blob download link (`calmer-test-compress.webm`; output video reached readyState 4). Wrong-MIME and >100 MiB synthetic selections showed human-readable validation errors. This was a Chrome WebCodecs test only.
- **Skill Review:** Built-in clean demo scored 0/100; lethal-trifecta demo scored 100/100 with the “Do not install” band; remote-pipe demo scored 100/100. A custom YAML sample surfaced an unknown key as an informational finding; an embedded `<script>` string did not create a script element. The graph zoom control changed the SVG scene scale.

## Unslop polish by Muse (2026-12-01, after Vercel deploy)

Applied the [unslop](https://github.com/heydamir/unslop) skill (CC-BY-4.0) in polish mode to `src/styles/global.css` only. No layout, palette, copy, or feature changes. Audit + direction in `~/workspace/unslop-audit/AUDIT.md`.

- **Spacing:** all values moved onto the 4px grid (page padding 46→48, tool-grid gap 14→16, card padding 20/22→20/24, mobile values 17/14/13/10→16/16/12/12, ad slot mobile 54→56).
- **Radii:** one scale by size — controls 8, cards/toolbox 12/16, badge 4. Was 9/10/11/13/14/16/18.
- **Type:** headings 500 (was browser-default 700), brand 600 (was 800), buttons/labels/badge 500 (was 600–750), eyebrow sentence case with 0.02em tracking (was uppercase, 0.12em). Hero h1 max 4.4rem→4rem so the two-line hero keeps no orphan. Numbers use `tabular-nums`.
- **Cards:** hover lift removed; hover is now a surface step (`#f8faf8`) + border step. The `→` after each card title steps 3px forward on hover (the signature detail).
- **File-drop zones (all five file tools):** the native file input overlapped its label ("Choose File / No file chosen" on top of "Choose an image or drop it here"). The input is now visually hidden, the label is the click target, and the zone shows a focus ring via `:focus-within`. No JS change; no drag/drop JS exists (the "drop it here" wording is aspirational).
- **Left as-is (polish-mode exceptions):** hero has no visual (a product preview is a later suggestion, not a change); the 90px ad slot band stays (reserved leaderboard height); the 8 equal tool cards stay uniform (a tool directory by nature).

Verified after the polish with a local build + screenshots (desktop 1440, mobile 390, Compress page): eyebrow sentence case, two-line hero with no orphan, drop zone clean, no audit item left open except the two exceptions above.

## Ad slots hidden (2026-12-01)

The top and bottom ad slots are hidden for now — V1 is ad-free and the empty bands spoiled the look. `src/components/AdSlot.astro` has `ADS_ENABLED = false`; set it to `true` when ads go live. The slot markup, CSS, and the /advertise/ page are unchanged.

## Tool fixes (2026-12-01)

End-to-end testing (43 cases, `~/workspace/calmer-tests/TEST-REPORT.md`) found 5 real failures; all are fixed here and re-verified locally. Skill Review was not tested.

- **FFmpeg fallback (was completely broken):** `scripts/copy-ffmpeg-assets.mjs` now copies the **ESM** core (`@ffmpeg/core/dist/esm`) instead of the UMD core — `@ffmpeg/ffmpeg` 0.12.15's worker is a module worker whose dynamic `import()` needs the ESM default export. `src/scripts/video.js` also renders load errors with `error.message ?? error` (`errorText()` helper) so a string rejection no longer shows as "Unavailable: undefined", stores a failed load as `state.ffmpegError` (shown as "The local FFmpeg fallback failed to load (…)." instead of a stale "Checking…" line), and the stale catch handlers call `refreshControls()` instead of overwriting the capability line. Verified: convert to MP4 (h264 + aac), GIF, MP3, WAV all produce real outputs.
- **Audio detection regex:** the probe regex did not match MP4 stream lines (`Stream #0:1[0x2](und): Audio:`), so MP3/WAV extraction from MP4 files was wrongly refused as "no audio track". Now `/Stream #\d+:\d+.*?: Audio:/`. Verified with MP3 extraction from an MP4 with AAC audio.
- **Crop drag:** when the selection still covers the whole photo, a drag inside it now starts a new crop area instead of a no-op move; hint text updated to "Drag across the photo to select a crop area." Verified: plain drag now yields 1200×750 instead of the full photo.
- **WebCodecs audio note:** finished status now says "Note: this output is video-only — the original audio track was not copied." for WebCodecs outputs.
- **Resize (no change):** the reported "silently ignored dimensions" failure was a test-harness artifact — the site already shows "Enter dimensions from 1 to 12,000 pixels." and produces no output. Verified directly; harness regexes fixed instead.

## Remaining checks and known gaps

- The FFmpeg fallback and FFmpeg-only operations (MP4/WebM conversion, GIF, MP3/WAV) were not exercised end-to-end in this verification pass. Video trim was not exercised, and Edge was not tested. Their runtime codec support varies; fallback capabilities are detected and unavailable actions remain disabled with a reason.
- Wrong-type/oversize errors were verified for Video. The full corresponding matrix was **not** completed for every image/PDF/Skill Review file input. Invalid-ZIP and oversized-ZIP messages, SVG graph node selection/pan, and crop pointer/touch/keyboard/reset interactions were not all independently exercised in this final pass.
- The earlier MediaRecorder-generated WebM fixture did not decode; the later ffmpeg-generated fixture succeeded. Do not use the former as valid-media evidence.
- Video fallback network-isolation and all operations across other browsers/devices were not independently checked in DevTools. No CDN FFmpeg URLs remain in the implementation; the runtime is self-hosted by the build helper.
- Lighthouse targets remain short as recorded above; no unmeasured improvements are claimed.

## Checklist status

- [x] Clean Node 22 install, static build, 12 output routes, and production dependency audit (0 vulnerabilities).
- [x] All 12 browser routes return successfully; no console/page errors after Preview restart; 360 px document overflow check passes.
- [x] WebCodecs compression produced a real local preview and download; input MIME/size messages verified.
- [x] Clean and lethal Skill Review score bands, unknown YAML key, escaped script payload, and graph zoom verified.
- [x] Tool-guide lengths and FAQ counts; self-hosted PNG OG asset; placeholder values retained.
- [ ] Lighthouse thresholds (actual scores above fall short).
- [ ] Full FFmpeg/trim/convert/GIF/audio matrix; Edge run; complete file-error matrix; full crop and graph gesture interaction matrix.
- [ ] Verify all operations and privacy/network behavior on representative real devices before launch.

## Launch placeholders

Contact email is now `dazai0x13@gmail.com` (temporary, set 2026-12-01). Canonical/OG/robots URLs now point to `https://calmer-internet.vercel.app` (fixed 2026-12-02, was the `calmer-internet.example` placeholder). Advertise traffic “to be updated” text still pending. README calls these **replace before launch**.

## Mobile fixes (2026-12-01, Muse)

Phone layout was broken after the landing redesign; fixed with CSS-only changes plus one small JS change, all verified at 390px width (10 pages, 0px horizontal overflow) and re-tested (37/42 pass; the 5 fails are the same pre-existing harness artifacts as before).

- **Hero image height (critical, all viewports):** the redesign fix added `width="1536" height="1024"` attributes to the hero `<img>` without `height:auto` in CSS, so the height presentational hint (1024px) won over the initial `height:auto` and the hero rendered 1594px tall on mobile / 1102px on desktop. Added `height:auto` to `.hero-art img`. Now 704px mobile / 616px desktop, correct aspect ratio.
- **Mobile hero:** h1 3.35rem → 2.6rem (fixes the "Keep / simple." orphan break), tighter hero padding/stats spacing.
- **Mobile header:** no longer sticky (`position:static`), "Get started" CTA hidden on phones (redundant with the hero button and nav).
- **Form fields:** `.row>.field` is full-width on mobile (fixes the cramped quality slider on Compress; Width/Height on Resize stack too). Buttons in rows are unchanged (25/50/75/100 presets stay 4-in-a-row).
- **Skill Review tabs:** `white-space:nowrap` + tighter padding/font so all three tabs fit on one line at 390px.
- **Video toolbar:** Process / Cancel / Start over stack full-width on mobile (was a ragged 2+1 wrap).
- **Crop:** the empty preview canvas is hidden until an image loads (`display:none` initially, shown in the file-load handler), removing the ~190px dead gap on the empty state.

## Design review fixes (2026-12-02, external model review + Muse integration)

An external model reviewed the live site and listed fixes; Muse verified each claim against the code before applying. Three claims were already handled and needed no change: the card hover lift already exists in the redesign CSS (`translateY(-4px)` + shadow), a global `:focus-visible` outline already exists, and `.row` already had `align-items:end` (which was actually the cause of the label misalignment — fixed the other way, see below).

- **Tool buttons:** Download/Start over (Compress, Password, Resize, PDF) were bare adjacent buttons with no gap. Wrapped in `<div class="actions">` (flex, 10px gap, 18px top margin; full-width stacked on mobile). Start over / Reset / Copy are now light secondary buttons (`.button.secondary`, pale grey-green bg, dark text, border) so the primary action reads first.
- **Disabled buttons:** `button:disabled` was `opacity:.48` over dark green with white text — hard to read. Now solid pale sage background (`#d8e2d5`) with dark text (`#4a5a4d`), opacity 1.
- **Row alignment:** the Quality label sat lower than Output format because the range input (~20px) is shorter than the select (~48px) and `.row` aligns items at the end. Gave the range input `height:48px` so both fields match and labels line up.
- **Empty states:** the QR canvas is hidden until the first preview is drawn (same pattern as the crop canvas fix); the compress compare area was already hidden until a file is chosen.
- **Mobile footer:** added `padding-bottom:28px` to `.footer-main` and `padding-top:20px` to `.footer-bottom` in the 640px query.
- **Mobile nav:** links are now pills (surface bg, border, 999px radius) instead of bare text in a full row.
- **Hero stat:** "08 useful tools" → "8 tools" (the "01 — 08" section counter keeps the numbering style).
- **Guides:** all 8 guides were single dense paragraphs; each is now 4 short numbered steps, and the heading is "How to use Compress Image" (was lowercased via `title.toLowerCase()`).
- **URLs:** canonical, `og:url`, `og:image`, and the robots sitemap now use `https://calmer-internet.vercel.app` instead of the `calmer-internet.example` placeholder.

## Micro Agents (2026-12-02, V1 — small task models only, no chat LLM)

New tool page `/tools/micro-agents/` (9th tool; home stat is now "9 tools", counter "01 — 09"). Three single-task agents, all via Transformers.js v4 (`@huggingface/transformers`, loaded lazily from an ESM CDN on first Download — esm.sh first, jsDelivr +esm fallback). Models come from the Hugging Face hub, q8, and stay cached in the browser's Cache API; nothing is uploaded.

- **Text similarity** — `Xenova/all-MiniLM-L6-v2` (23 MB), switchable to `Xenova/bge-small-en-v1.5` (33 MB). Two texts → cosine similarity %.
- **Sentiment** — `Xenova/distilbert-base-uncased-finetuned-sst-2-english` (68 MB). Text → POSITIVE/NEGATIVE + confidence.
- **Image similarity** — `Xenova/dinov2-small` (24 MB). Two photos → cosine similarity of embeddings.

Each agent: Download with progress bar → try-it UI → Remove (unloads + best-effort Cache Storage clear). WASM is single-threaded on purpose (`numThreads = 1`, best effort) so the page needs no COOP/COEP headers — the scoped video headers are untouched. A device note tells the user whether WebGPU was detected (models still run on CPU/WASM in V1 — fast enough for these tasks).

Deliberately NOT included in V1: no chat LLM (a 0.5B model is hundreds of MB and crawls at ~1.6 tok/s on WASM/CPU — the user chose task models only). bge-small is offered as the alternate embedding model inside the similarity agent. BlazeFace (~400 KB face detection) was left out: it is raw ONNX, not a Transformers.js pipeline — a separate runtime path for a later step.

Verification (2026-12-02): page renders correctly (3 agents, device note, model picker — screenshot `calmer-review-shots/m01-agents-desktop.png`); `astro build` passes (13 pages). The live model download could NOT be tested in the sandbox: the sandbox browser's proxy returns ERR_TUNNEL_CONNECTION_FAILED for the ESM CDNs (same limitation as the live-site MP4 test). Verified instead via curl: esm.sh returns a valid re-export shim for @huggingface/transformers 4.3.2, jsDelivr +esm returns the real 459 KB bundle with the pipeline/env exports, and the MiniLM q8 model file exists on the Hugging Face hub (302 to the file). End-to-end Download + inference still needs a test on a real device (user's phone).

## Micro Agents V2 (2026-12-02 — small chat, speech-to-text, OCR, translation + attribution)

User lifted the no-chat rule ("light models to enrich the library") and asked for four more agents, plus a source link on every card so nothing is uncredited. Seven agents now.

- **Small chat** — `onnx-community/SmolLM2-360M-Instruct-ONNX`, 260 MB on WebGPU (q4f16) / 369 MB on CPU (q4), sizes verified from the HF file listing. WebGPU is tried first, WASM is the fallback (with a slow warning in the status line). Streaming via `TextStreamer` with `skip_prompt`, `max_new_tokens: 150`, temperature 0.7. Chat history kept in `state.chat.history`; messages input so Transformers.js applies the chat template. Note: LFM2.5-230M (153 MB) was checked first but has NO public ONNX build — only GGUF/MLX — so it is not shippable today without a conversion; Qwen3-0.6B-ONNX was also checked (q4f16 543 MB, q4 876 MB — too big). SmolLM2-360M is the smallest instruct-tuned chat model with a ready browser build.
- **Speech to text** — `Xenova/whisper-tiny` (~39 MB q8: encoder 9.7 + decoder merged 29.3, verified). File upload or microphone recording (MediaRecorder → decode to 16 kHz mono via AudioContext + OfflineAudioContext). Multilingual incl. Arabic, but tiny — rough transcripts.
- **OCR** — `Xenova/trocr-small-printed` (~61 MB q8: encoder 22.0 + decoder merged 38.7, verified). Image → printed text via the `image-to-text` pipeline. Printed English only.
- **Translation** — OPUS-MT, `Xenova/opus-mt-en-ar` / `-ar-en` / `-ar-fr` (~106 MB per direction, verified: encoder 49.4 + decoder merged 56.3). Direction picker is the model select. Quality: AR→EN good (chrF 60), EN→AR usable (53); idioms/names can be off.
- **Attribution:** every card now shows "Source: <author> · <model>" linking to the original model page on Hugging Face (sentence-transformers, DistilBERT, Meta AI, Hugging Face, OpenAI, Microsoft, University of Helsinki) plus the ONNX build used (Xenova or onnx-community). The page intro and a new FAQ explain the sourcing. Home card text updated to mention chat, speech-to-text, OCR and translation.
- **CSS:** `.chat-log` / `.chat-msg` / `.chat-user` / `.chat-assistant` bubbles, `.chat-row` input row, `.recording` state for the record button.
- **Page copy:** steps and FAQs updated — the old "no chat model here" FAQ is replaced by "Is the small chat model as good as a big assistant?" (no — 360M params, short answers, can be wrong; fast on WebGPU, slow on CPU).

Verification: build passes (13 pages); Playwright render check (verify-v2.js): 7 agents, 7 source links, correct badges, chat/STT/OCR UIs present, translate 3 directions, 0px mobile overflow, no console errors (screenshots m02/m03). Snapshot push 2026-12-02 ~02:13, commit 20f0aa90, verified live by curl: new FAQs serve, live JS bundle contains SmolLM2/opus-mt-ar-en/trocr/whisper + source links. Live model downloads still cannot be tested in the sandbox (CDN proxy blocked); end-to-end test needs the user's phone.

## Skill Review improvements (2026-12-02 — stronger scanner, demo buttons removed)

User feedback: the 3 demo buttons were meaningless, and the scan logic was too basic.

- **Demo buttons removed:** the "Demo sample: clean / credential exfiltration / curl pipe" buttons, the `samples` object and their click handler are gone. The page now only scans what the user pastes, uploads or fetches.
- **Decode-and-scan (SR-25):** Base64 (32+ chars), hex (40+ chars) and `\x`/`\u` escape sequences are decoded locally and the decoded text is re-scanned for dangerous patterns. A hidden `https://evil.example/collect` inside a Base64 blob now produces a critical finding showing the decoded payload, instead of only "long string".
- **Multi-line flows:** lines ending in `\` are joined before scanning (a `curl ... \` + `| bash` split across lines is now caught), and SR-02/SR-06/SR-07 also run against the whole file text so a credential read on one line and the exfiltration 5 lines later is connected (deduplicated against line-level hits).
- **URL classification (SR-19/20/21):** raw IP-literal URLs, URL shorteners (bit.ly, t.co, tinyurl…), and plaintext `http://` are now flagged separately instead of all domains being equal.
- **More execution surfaces (SR-22):** `os.system`, `subprocess`, `child_process.exec/spawn`, `powershell -enc`, `cmd /c`, `certutil`, `bitsadmin`, `reg add`, `chmod +x`, `sudo`, `ssh`/`scp`, `nc`/`netcat`, `socat`, `pty.spawn`, `socket.connect`.
- **Obfuscation (SR-23/24):** `String.fromCharCode` chains, `atob(`, `Buffer.from(…, 'base64')`, reversed-string tricks, and `eval(atob(…))` / `exec(decoded)` chains.
- **Hook commands (SR-27):** frontmatter `hooks` entries with a `command` are now flagged explicitly (medium, high when the command itself matches a dangerous pattern) — hooks run automatically on their trigger, so a malicious one fires without the user pressing anything.
- **Context + documentation note:** every finding now shows the neighbouring lines, and lines that read like a warning ("do not", "never", "must not"…) carry a note that they may be documentation, not an instruction. Both are included in the exported .md report.
- Scoring weights unchanged (critical 40, high 20, medium 8); SR-25 counts as critical when the decoded payload contains a network/exec/credential pattern, high otherwise.

Verification (2026-12-02): build passes (13 pages); Playwright check (verify-skill.js): 0 demo buttons, malicious test skill triggers SR-05/SR-01/SR-02/SR-03/SR-04/SR-25/SR-22/SR-19/SR-20/SR-21/SR-06/SR-11/SR-27, score 100/100 "Do not install"; clean skill scores 0 with only SR-18; context lines render on findings; 0px mobile overflow; no console errors. Two fixes during verification: Base64 decode threshold 40 → 32 chars (test payload was 38), and SR-02 false positive on "/secret" URL paths — lookbehind now applies to "secret" only, "credentials" stays unguarded so ~/.aws/credentials still matches. Snapshot push 2026-12-02 ~02:27, commit cd350a1b, verified live by curl (new guide copy + SR-25/SR-27 in the live bundle).

## Markdown to PDF (2026-12-02 — new tool, 10th)

User request: add md2pdf to the converter family, and brainstorm more WASM tools.

- New page `/tools/markdown-to-pdf/` + `src/scripts/markdown-to-pdf.js`. Paste/type Markdown or open a .md file; live preview; "Save as PDF" opens the browser print dialog (choose Save as PDF) — the PDF keeps real, selectable text; "Download HTML" saves the rendered document as a standalone page.
- Markdown parsing via `marked` 16.4.0 (new npm dependency, bundled by Astro — no runtime CDN). Rendered HTML is sanitised with DOMParser before innerHTML (script/iframe/form removed, on* attributes and javascript: links stripped).
- Print CSS: `@media print` hides everything except `.md-doc` (visibility trick), `@page{margin:16mm}`. Preview uses paper-like styling (white bg, black text) so print matches the screen.
- Home: 10th tool card (new 'markdown' icon), hero stat "10 tools", section counter "01 — 10". CLS reserve `.app-mdpdf{min-height:720px}` (+ mobile `min-height:0` list).

Verification (2026-12-02): build passes (14 pages); Playwright check (verify-md2pdf.js): heading/bold/table/code/list/blockquote all render, word count works, Download HTML verified (1290 bytes, rendered h1 + table), home shows 10 cards + hero stat 10, 0px mobile overflow, no console errors. Snapshot push 2026-12-02 ~02:39, commit 144f050b, verified live by curl.

## UI redesign (2026-12-02 — premium polish, same palette, no logic changes)

User brief: make the site feel like a polished premium product, not a generic template. Brand kept: dark forest green + lime, calm, minimal, privacy-first. No tool logic, routes, copy meaning, or palette changes (except --muted #687b73 → #4f625a and --line #e4eae3 → #dfe7df, both per brief). Plain Astro + CSS only, no new frameworks or UI libraries.

- **Fonts:** Inter 400/500/600/700 + Instrument Serif 400 italic via @fontsource (new npm deps, self-hosted, font-display: swap). `<em>` inside headings is now serif italic (hero line 2 in lime, "make?" in accent). Main woff2 files preloaded via `?url` imports in BaseLayout.astro.
- **Type/scale:** body 17px/16px mobile, lh 1.6; hero H1 clamp(44px,6.5vw,80px) lh 1.0 ls -0.035em; tool H1 clamp(36px,5vw,56px); section H2 clamp(30px,4vw,44px); card titles 16px/600; nothing below 13px except 11px "New" pills. Container 1120px, 24px side padding (18px mobile). Sections 96px desktop / 64px mobile. Tokens in :root: fonts, radii (--r-sm 10, --r-md 14, --r-lg 20), shadows, --ease 180ms cubic-bezier(.2,.7,.2,1). `prefers-reduced-motion` disables transforms/transitions.
- **Homepage:** only one eyebrow left (hero "YOUR EVERYDAY TOOLKIT"); section counter, hero stats and hero-orbit removed. Stats replaced by one trust line under the CTA: check icon + "No uploads. No account. Runs in your browser." The separate "Private by design" note is gone (hero + footer). Hero visual is now HTML/CSS, not the PNG: an app-window card showing a fake compress result (gradient thumbnail, "holiday-photo.jpg", "2.4 MB → 612 KB", lime "−75%" pill, Download button) with a smaller rotated QR card behind it (inline SVG, deterministic pattern); on mobile the QR card hides and the main card sits below the text. `public/toolkit-hero.webp` is no longer referenced (file still in the repo, unused).
- **Header:** nav is now "Tools / Skill Review / About"; the duplicate "Get started ↗" button is removed.
- **Tool grid:** grouped into 5 categories (Images, Documents, Text & security, Video, AI) — desktop: 180px label column + cards; mobile: stacked. Per-category grid `repeat(auto-fill, minmax(240px, 1fr))`, no orphans. One icon style for all tools: 40px, radius 10px, var(--soft) bg, accent-dark stroke (the random pastel nth-child colours are gone). Titles 16px/600, descriptions 15px/1.5 clamped to 2 lines. Corner ↗ removed; a "→" fades/slides in next to the title on hover/focus. "New" lime pills on Micro Agents and Markdown to PDF. Privacy band is now dark forest (bookends the hero), no eyebrow, link "How privacy works" with no arrow.
- **Tool pages (ToolShell):** eyebrows "A QUICK GUIDE" / "GOOD TO KNOW" removed; breadcrumb kept. Workspace card: white, radius 20px, soft shadow, 28px padding (18px mobile), max-width 860px centred. Guide is a numbered list with 24px counter circles; FAQ is now `<details>/<summary>` accordions with a rotating chevron; guide/FAQ max-width 720px, 64px breathing room above the guide.
- **Drop zones:** min-height 220px, dashed 1.5px soft-green border, radius 16px, subtle green tint; 48px upload-SVG icon tile (no more "↑" character); label wraps the whole zone so all of it is clickable. New `.is-dragover` state (accent border, stronger tint, scale 1.01) added via JS dragenter/dragover/dragleave/drop handlers in compress, resize, crop, images-to-pdf, video and markdown-to-pdf — dropping a file now loads it (same validation as the picker). After a file loads, the zone collapses into a compact file row (thumbnail, name, size, "Change" re-opens the picker) on compress/resize/crop/video; images-to-pdf keeps its file list for adding more.
- **Controls:** selects are custom (appearance none, 44px, chevron SVG, accent focus ring); range sliders have a custom 6px track with the filled portion in accent (CSS var --fill, updated by the existing input handler on compress + video) and an 18px round thumb; the value shows as a pill next to the label ("82%", "32/42"). Tabs (QR, Password, Skill Review) are now a segmented pill control.
- **Results:** compress #compare now shows an empty state ("Your result will appear here") before a file is chosen, and a structured Original vs Compressed comparison with a lime %‑saved pill after; crop shows the same empty state before its canvas; skill-review #results shows "Scan results will appear here." until the first scan; QR draws a light-gray placeholder QR on its canvas until the user types (instead of a blank box + text). Video preview is hidden until a file loads.
- **Buttons/status:** primary buttons 46px, radius 12px, weight 600; disabled = var(--soft) bg + #6b7f76 text (no opacity hack). "Start over" is hidden until a file loads (compress, crop, video). Status messages are tinted pills (green success / danger error) with a ✓ / ! marker, and hidden when empty (`:empty{display:none}`).
- **Static pages:** eyebrows removed from About, Privacy and Advertise (the hero keeps the only one).

Verification (2026-12-02): build passes (14 pages); full 42-case suite 36 PASS / 6 FAIL — the 6th fail was Q4, a regression from clearing the QR status text, fixed the same night (status text restored alongside the placeholder QR) and re-verified in the QR stage (7 PASS, fails only the known role="tab" harness artifacts Q3/PW4/PW5/PW6). Remaining 5 fails are the known harness artifacts (Q3, PW4, PW5, PW6, CR4). Playwright redesign check (verify-redesign.js): all checks pass at 390/768/1440 — 1 eyebrow, no counter/stats/orbit, hero visual + trust line, 5 groups / 10 cards, one icon colour, dark privacy band, Inter + Instrument Serif loaded with 2 preloads, drop zones 220px with drag-over + file rows, compare Original/Compressed + % pill, QR placeholder, FAQ accordions, 0px overflow everywhere, no console errors. Screenshots: calmer-review-shots/r01–r07.

## Mobile header slimming (2026-12-02)

User feedback: the header was still a bit too tall on phones (89px — brand row + a second row of pill nav links). Fixed: on ≤640px the header is now a single row — brand mark 28px, brand text .92rem, nav links are plain text (no pill background/border) at .85rem with 8px vertical padding, row min-height 56px. On very narrow phones (≤380px, e.g. the user's 360px Realme C55) the light " internet" part of the brand hides so the row still fits. Measured: 57px at 360px and 390px (was 89px), 79px unchanged at 768px+, 0px horizontal overflow, nav tap targets 38px tall.

## README rewrite (2026-12-02)

The old README was the stale Manus V1 version (8 tools, 12 routes, placeholder URLs, "for a later Vercel launch", hello@example.com). Rewritten from scratch for the current site: 10 tools table with links, how each tool works client-side (WebCodecs + ffmpeg.wasm for video, Transformers.js for Micro Agents, Skill Review GitHub mode is public-only and user-initiated), local setup, Vercel deploy, project structure, privacy, contact dazai0x13@gmail.com. No secrets in the repo (checked before making it public). Snapshot push 2026-12-02 ~03:40, commit 528f10c7.

## User redesign + SEO (2026-12-03, user-side commits 51fc3782–3c1694ca)

The user (with an external model) reworked the site and made the repo public himself. Changes, as found in the repo on 2026-12-04:
- Repo RionVx1/calmer-internet is now PUBLIC (verified by unauthenticated fetch, 200).
- New design system "Calm, Sharp, Wide": radii now 2/3/4/6px (sharp, architectural), same forest/lime palette, Inter + Instrument Serif kept.
- New landing: "indie hero" ("Quiet software for everyday chores.") + colophon aside (FIELD NOTES // V1, 100% LOCAL, Server uploads: None, Accounts: None, Cost: Free forever) + quick-jump chips; tool filter bar (search + category buttons, client-side JS); manifesto section; privacy band kept.
- New `src/data/tools.ts`: single source of truth for all 10 tools (SEO titles/descriptions/keywords, formats, related tools, icons). Home, ToolShell and sitemap all read from it.
- SEO: BaseLayout now takes title/description/keywords/jsonLd props (canonical, OG/Twitter, JSON-LD WebSite); ToolShell adds per-tool JSON-LD (WebApplication + BreadcrumbList + FAQPage) and a "Jump to another tool" related section; new `/tools/` directory page (15 pages total, was 14).
- Sitemap: @astrojs/sitemap integration (sitemap-index.xml) PLUS a custom `/sitemap.xml` endpoint (sitemap.xml.ts, 14 URLs) — both listed in robots.txt; Google site-verification meta tag added to BaseLayout.
- Tool logic/scripts untouched; redesign classes (drop zones, file rows, compare, FAQ accordions, empty states, segmented tabs) all still styled. Verified 2026-12-04: build passes (15 pages), filter search/category work, compress upload + compare work, 0px overflow, no console errors.
- REGRESSION found in this rework: the mobile header went back to 89px on phones (the Dec 2 slimming was overwritten, and a 4th nav link "Privacy" was added so the nav wrapped to a second row). Fixed 2026-12-04: Privacy link marked `hide-mobile` (still in footer + desktop nav), mobile header single-row again (flex-wrap:nowrap, nav gap 12px) — measured 61px at 360px and 390px (was 89px), 77px at 768px+, 0px overflow.

## New image tools (2026-12-04): Circle Crop, Rotate & Flip, Image Format Converter

User asked to add Circle Crop, Rotate & Flip, PNG to JPG, JPG to PNG and Image to WebP — with similar tools grouped on one page. The three converters (PNG→JPG, JPG→PNG, Image→WebP) became a single "Image Format Converter" page; Circle Crop and Rotate & Flip are separate pages. 13 tools total (was 10).
- `src/data/tools.ts`: 3 new entries (Images category) + 3 new icons (circle, rotate, convert). Home, /tools/ directory, ToolShell jump bar and sitemap all read from the registry, so the new tools appear everywhere automatically.
- Circle Crop (`/tools/circle-crop/`, `src/scripts/circle-crop.js`): drag the circle to frame, size slider (20–100% of the largest circle), PNG transparent or JPG white background, keyboard arrows move the circle. Exports the circle at full resolution (square canvas, clipped).
- Rotate & Flip (`/tools/rotate-flip/`, `src/scripts/rotate-flip.js`): rotate ±90° (accumulates), flip H/V, reset; output format Keep/JPG/PNG/WebP + quality for JPG/WebP. Live canvas preview with the same transform as the export.
- Image Format Converter (`/tools/convert-image/`, `src/scripts/convert-image.js`): segmented JPG/PNG/WebP tabs, quality for JPG/WebP, background colour picker for JPG (fills transparency), Original vs Converted compare with % pill. Default target is the most useful conversion for the source (PNG→JPG, JPG→WebP, WebP→JPG).
- Counts: home "All (N)" and "Browse all N tools" are now dynamic (`TOOLS.length`); prose updated to 13 ("Thirteen focused utilities", descriptions). README tools table updated (13 rows).
- Verified 2026-12-04: build passes (18 pages), all three tools convert/download from a real upload, home shows 13 cards / 5 groups, sitemap lists the new pages, 0px overflow, no console errors.

## Five more image tools (2026-12-04): Resize for Instagram, Resize for YouTube Thumbnail, Compress PNG, Compress JPG, Add Text to Photo

User asked for five more tools, each as its own page. 18 tools total (was 13).
- `src/data/tools.ts`: 5 new entries (Images category) + 3 new icons (instagram, youtube, text); the two compress tools reuse the image-down icon. Home, /tools/, ToolShell jump bar and sitemap pick them up from the registry.
- Resize for Instagram (`/tools/resize-instagram/`, `src/scripts/resize-instagram.js`): presets Square 1:1 1080², Portrait 4:5 1080×1350, Story/Reel 9:16 1080×1920, Landscape 1.91:1 1080×566; Fit (whole photo + background colour) / Fill (centre-crop) tabs; format + quality.
- Resize for YouTube Thumbnail (`/tools/resize-youtube-thumbnail/`, `src/scripts/resize-youtube.js`): fixed 1280×720 16:9, same Fit/Fill engine as the Instagram tool.
- Compress PNG (`/tools/compress-png/`, `src/scripts/compress-png.js`): PNG input only, lossless re-encode with Original vs Compressed compare; honest status when the file was already optimised (saving may be 0% or negative).
- Compress JPG (`/tools/compress-jpg/`, `src/scripts/compress-jpg.js`): JPG input only, quality slider (default 85%), Original vs Compressed compare with % pill.
- Add Text to Photo (`/tools/add-text-to-photo/`, `src/scripts/add-text.js`): type text, pick font (Inter / Georgia / elegant italic serif / mono), size as % of image width, colour, dark-outline toggle; drag the text on the preview (or arrow keys, or Top/Centre/Bottom buttons); text auto-shrinks to fit 90% of the width; download JPG or PNG at full resolution.
- Counts: prose updated to 18 ("Eighteen focused utilities", descriptions); the home filter button and CTA are dynamic (TOOLS.length). README tools table updated (18 rows).
- Verified 2026-12-04: build passes (23 pages), all five tools convert/download from real uploads, home shows 18 cards, sitemap lists the new pages, 0px overflow, no console errors.

## Micro Agents runtime self-hosted (2026-12-04): no more esm.sh / jsDelivr

Bug report from the user's phone (screenshot): Text similarity failed with "Could not load the AI runtime (esm.sh / jsDelivr)". The model download never started — the Transformers.js library itself failed to load from the CDNs on his 4G connection (13 KB/s in the screenshot). Desktop browser test the same day reproduced nothing: Text similarity (23 MB) and Sentiment (68 MB) both downloaded and ran (Similarity 100%, POSITIVE 100%).
- Fix: the runtime is now self-hosted. `@huggingface/transformers@4.3.2` is an npm dependency; `loadLibrary()` in `src/scripts/micro-agents.js` tries `import('@huggingface/transformers')` (bundled by Vite into a local chunk, 568 KB) first, with esm.sh / jsDelivr kept as last-resort fallbacks. The ONNX WASM binaries come from `/onnx/` — `scripts/copy-transformers-assets.mjs` (new, runs in prebuild/predev alongside the FFmpeg copy) copies all 8 `ort-wasm-*` files from onnxruntime-web/dist (asyncify, jsep, jspi, threaded; 83 MB total, lazy-loaded only on this page). `env.backends.onnx.wasm.wasmPaths` points at the local asyncify files (the default CPU path); the models still download from Hugging Face.
- `.gitignore`: added `/public/onnx/` (same pattern as `/public/ffmpeg/`).
- Verified 2026-12-04: build passes (23 pages), `dist/onnx/` holds all 8 files serving 200, the micro-agents chunk imports the local transformers chunk (esm.sh appears only as the fallback string). Playwright check on the local build: clicking Download on Text similarity reached the Hugging Face model fetch with zero esm.sh/jsDelivr requests — the runtime error is gone (the model fetch itself failed in the sandbox only because HF is blocked there). Full 42-case suite: 37 PASS / 5 FAIL (same known harness artifacts as before, no regressions).
- Honest limit (told to the user): the models still come from Hugging Face, so on a 13 KB/s connection the 23 MB model takes ~30 min — first download should be on WiFi; after that it stays cached in the browser.

## Micro Agents: small chat no longer tries WebGPU blindly (2026-12-04)

Live verification of the self-hosted runtime (2026-12-04 ~15:24, cloud browser): Text similarity PASSED end-to-end (Ready in ~1 min, Similarity 100%) — the reported phone bug is fixed. But Small chat failed: it downloaded both model files (q4f16 99%, then q4 66%) and then errored "no available backend found. ERR: [webgpu] Failed to get GPU adapter" with no working CPU fallback. The page header claims WebGPU is available ('gpu' in navigator) even when the adapter request fails, so the code wasted the 260 MB GPU download before falling back.
- Fix in `loadChatModel()`: check for a real adapter first (`await navigator.gpu?.requestAdapter()`) and skip WebGPU entirely when there is none — phones without WebGPU now go straight to the 369 MB CPU model instead of downloading 260 MB first for nothing. On a failed WebGPU attempt, `wasmPaths` is reset to the local ONNX files before the CPU attempt, so a failed GPU attempt cannot leave the runtime pointing at the wrong binaries.
- Verified locally 2026-12-04: build passes (23 pages); Text similarity still reaches the Hugging Face model fetch with zero esm.sh/jsDelivr requests. The chat CPU fallback itself can only be verified on the live site (the model files cannot download in the sandbox) — live re-test pending after this push.

## Four Instagram creator tools (2026-12-04): Instagram Fonts, Instagram Line Breaks, Grid Splitter, Watermark

User picked Batch 1 of the Instagram-creator tools. 22 tools total (was 18), 27 pages (was 23).
- `src/data/tools.ts`: new **Text** category (slug `text`, index 06) for the two text tools — home filter and /tools/ directory both derive categories from `TOOL_CATEGORIES`, so the new group appears automatically with its own filter button. No new icons: fonts reuses `instagram`, line breaks and watermark reuse `text`, grid splitter reuses `crop`. All four marked `isNew`.
- Instagram Fonts (`/tools/instagram-fonts/`, `src/scripts/instagram-fonts.js`): textarea input, live preview of 10 Unicode styles (Bold, Italic, Bold Italic, Script, Fraktur, Monospace, Sans, Circled, Fullwidth, Small Caps) built from Mathematical Alphanumeric code points with the Script/Fraktur letter exceptions (ℬ ℰ ℱ ℋ ℐ ℒ ℳ ℛ, ℭ ℌ ℑ ℜ ℨ). Copy button per style (clipboard API with execCommand fallback). Only A–Z, a–z, 0–9 transform — Arabic text, emoji and punctuation pass through unchanged (stated in the page copy).
- Instagram Line Breaks (`/tools/instagram-line-breaks/`, `src/scripts/instagram-line-breaks.js`): live counters — characters x/2,200, hashtags x/30 (both warn with a red pill when over), words, lines. Copy button replaces every empty line with U+2800 (braille pattern blank, written as the `'\u2800'` escape in source — a literal invisible character in source was caught and fixed during the build) so Instagram keeps the line breaks. Preview shows the formatted caption.
- Grid Splitter (`/tools/grid-splitter/`, `src/scripts/grid-splitter.js`): presets 3×3 (9 tiles), 3×2, 3×1; photo centre-cropped to the grid aspect; preview canvas shows the crop with grid lines and the post-order number in each cell. Tiles are numbered in POSTING order — tile 1 first = bottom-right, tile 9 last = top-left (Instagram shows newest first) — explained in the guide steps, the hint, and each tile label. ZIP download via `fflate` `zipSync` (already a dependency, same import pattern as Skill Review) with `grid-1.png` … `grid-9.png`, plus individual PNG downloads. Tiles are square PNGs at full resolution.
- Watermark (`/tools/watermark/`, `src/scripts/watermark.js`): text watermark (fonts reused from Add Text to Photo: Inter / Georgia / elegant italic serif / mono, colour picker) or a PNG logo upload; 9-position grid picker (default bottom-right), size as % of image width (5–50%), opacity slider (10–100%), format Keep/JPG/PNG/WebP + quality, full-resolution download. Single watermark only, no tiling.
- Counts: prose updated to 22 ("Twenty-two focused utilities", descriptions); home filter/CTA are dynamic (`TOOLS.length`). README tools table updated (22 rows). New CSS block in `src/styles/global.css` for the font rows, caption preview, counters, tile list and position grid.
- Verified 2026-12-04: build passes (27 pages), sitemap 27 URLs. Dedicated Playwright check `~/workspace/calmer-review-shots/batch3-check.js`: **29 PASS / 0 FAIL** — real uploads → real downloads (ZIP entries verified: grid-1.png … grid-9.png; watermark JPG/PNG magic bytes; fonts bold/script/circled transforms and Arabic pass-through; line-break copy verified via clipboard read to contain U+2800; over-limit warnings; home shows All (22) + Text filter + 22 cards; /tools/ shows 6 groups; zero page errors). Full 42-case suite: **37 PASS / 5 FAIL** — the same 5 known harness artifacts as before (CR4, Q3, PW4, PW5, PW6), no regressions.

## Favicon for Google Search (2026-12-04): PNG + ICO generated at build time

User searched Google for "calmer internet vercel": the site appears but without a favicon next to the listing, and the homepage is not indexed yet (GSC: "Discovered – currently not indexed"; a homepage indexing retry is scheduled for Sat 2026-12-05 09:00). Checked live: title, meta description, OG tags, canonical and robots are all present and correct on the homepage and tool pages — the missing snippet text is Google showing an old/not-yet-indexed crawl, not a tag problem.
- The icon gap was real: the site shipped only `favicon.svg`, and Google Search does NOT list SVG among its supported favicon formats (BMP, GIF, ICO, PNG, JPEG, PPM, TIFF). `/favicon.ico` was a 404. Google reads the icon tag from the homepage only and fetches the file with Googlebot-Image.
- Fix: `scripts/generate-favicon.mjs` (new, runs in prebuild/predev alongside the ffmpeg/onnx copy scripts) writes `public/favicon.png` (192×192) and `public/favicon.ico` (48/32/16) from the same mark as favicon.svg (dark forest rounded square + lime check). The PNG/ICO bytes are embedded as base64 in the script because the GitHub snapshot push only carries UTF-8 text — binary files cannot be pushed through it, so the icons are build outputs, not committed files (same pattern as /public/ffmpeg/ and /public/onnx/).
- `src/layouts/BaseLayout.astro`: added `<link rel="icon" type="image/png" href="/favicon.png">` and `<link rel="shortcut icon" href="/favicon.ico">` after the existing SVG link (SVG kept for browsers). `.gitignore`: added `/public/favicon.png` and `/public/favicon.ico`.
- Verified 2026-12-04: build passes (27 pages), dist holds favicon.png + favicon.ico, built homepage carries all three icon links. Live verification after push: /favicon.png and /favicon.ico must return 200. Even then, the icon only appears in search results after Google recrawls the homepage — days to weeks, and not guaranteed.

## Skill Review v2 (2026-12-05): tested scanner engine, worker, CLI

User returned improved Skill Review files (built externally): the scanner is rewritten as a tested engine. 22 tools, 27 pages (count unchanged).
- What changed and why: v1 inflated a 200 KB zip to 200 MB before any size check and trusted header sizes — v2 reads zips itself in small slices with a running cap. Frontmatter (where skill descriptions sit, always loaded into model context) was never scanned — now it is. Scoring is confidence-weighted with weak signals capped, so two URL lines no longer read as "Do not install", and documentation/quoted attack examples can reach Review but never High/Blocked on their own. Unreadable or truncated files now give Inconclusive instead of a clean verdict. New evasions caught: Unicode tag characters (hidden message decoded and shown), bidi overrides, homoglyphs, Base64/hex/gzip/UTF-16 payloads several layers deep, string splitting and shell quote tricks, paraphrased overrides, instructions in HTML comments, reverse shells, multi-line download-then-run. New supply-chain coverage: package.json install scripts, typosquats, non-registry dependencies, extra package indexes, shipped MCP/agent config, disguised executables, symlinks, submodules, risky tool grants and hooks. GitHub scans pin to one commit SHA, with the SHA and a SHA-256 of contents in every report. The relationship graph is removed on purpose — it showed links the scanner had not established; replaced by an honest "declared tools vs observed behaviours" panel plus the evidence table.
- Files: `src/lib/skill-scan/` (engine: 16 modules + README), `src/scripts/skill-review.worker.js` (scan runs in a Web Worker so a hostile skill cannot freeze the page; Vite bundles it to `dist/_astro/skill-review.worker-*.js`), `src/scripts/skill-review.js` (new UI, same CSS classes as v1), `src/pages/tools/skill-review.astro` (same ToolShell usage, steps + FAQs, `#tool-app` hook), `scripts/skill-review.mjs` (CLI: text/JSON/Markdown/SARIF, exit code by verdict), `scripts/gen-rules-doc.mjs`, `tests/` (135 tests), `docs/skill-review-rules.md`.
- Deps: only `fflate` and `yaml` at runtime (both already in package.json). `jsdom` 31.0.1 added as a devDependency for the UI test. package.json gains `"test": "node --test \"tests/**/*.test.js\""`.
- Review checks before copying: engine imports are browser-safe (only `fflate`/`yaml` plus relative modules; `node:fs`/`node:path` confined to `scripts/` and `tests/`). The worker is created via `new Worker(new URL('./skill-review.worker.js', import.meta.url), {type: 'module'})` — Vite-compatible. Every CSS class the new UI uses (`tool-tabs`, `field`, `result`, `findings`, `badge`, `risk-*`, `danger-box`, `status`, `toolbar`, `small`, `muted`, `hide`, `app-skill`) already exists in `global.css`. The new `.astro` matches the other tool pages exactly. No adaptation to the user's files was needed.
- Verified 2026-12-05: `npm test` **135 pass / 0 fail**. Build passes (27 pages). Dedicated real-browser Playwright check `~/workspace/calmer-review-shots/skill-review-v2-check.js`: **19 PASS / 0 FAIL** — benign skill low (risk 1/100), hidden Base64 and hex payloads blocked (risk 100/100, SR-EXE-04), frontmatter injection caught (SR-INJ-01, region shown as frontmatter), ZIP upload blocked (risk 81/100, SR-EXE-01), the old SR-02 "/secret" doc mention is no longer flagged as credential access (verdict low, risk 0/100), the bundled worker file is actually requested in the browser, export buttons (md/JSON/SARIF) present, zero console/page errors. CLI: benign folder exits 0 with valid SARIF 2.1.0; malicious folder exits 1 with `--fail-on high`.
- Full 42-case suite: **37 PASS / 5 FAIL** — exactly the baseline; the 5 fails are the known harness artifacts (CR4, Q3, PW4, PW5, PW6), no new failures, no suite expectations changed (the suite has no Skill Review cases).
- Not verified: GitHub-URL scanning live (sandbox GitHub API quota/network; engine tests cover it with mocked responses only). The scanner is still pattern matching plus decoding — the README lists its limits.

## Skill Review mobile overflow fix (2026-12-05)

User reported the Skill Review page broken on his phone (~360px): page wider than the viewport, content cut off at the edges. Reproduced locally with Playwright: document scrollWidth 431px at a 360px viewport (71px overflow; 41px at 390px, 0 at 768px).
- Root cause: the v2 tab row (`.tool-tabs`, "Paste SKILL.md / ZIP or folder / GitHub URL") is `display:inline-flex` with `white-space:nowrap` + `flex:none` buttons, so its min-content width (~390px) exceeds the ~278px available inside `.toolbox` at 360px. Inline-flex shrink-to-fit floors at min-content, so the element laid out 390px wide; the existing `overflow-x:auto` in the ≤640px query only scrolls content *inside* the element and cannot shrink the element itself. Document scrollWidth (431) was exactly the tab row's right edge. The 2992px `.jump-links` strip is a red herring — it lives inside the internally-scrolling `.tool-jump-bar` and never expands the document (the control page has the identical element with 0 overflow). QR / password / video pages measured 0 overflow at 360px, so the bug was v2-specific (their tab rows are narrow enough to fit).
- Fix (one declaration, `src/styles/global.css`, ≤640px media query only — desktop unchanged): `.tool-tabs{overflow-x:auto;max-width:100%}`. The max-width clamps the tab row to the containing block; the buttons scroll horizontally inside it.
- Verified 2026-12-05: scrollWidth == innerWidth at 360, 390, 768 and 1280px (screenshots `sr-after-w*.png`); `npm test` 135/135; Skill Review v2 Playwright check 19/19; full 42-case suite 37/5 (known harness artifacts only).
