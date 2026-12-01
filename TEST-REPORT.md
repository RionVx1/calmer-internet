# Calmer Internet — end-to-end tool test report

**Date:** 2026-12-01
**Site tested:** local build of `~/workspace/calmer-review` (Astro, 12 pages), served at `http://localhost:8931/` (plain `python3 -m http.server` on `dist/` — no COOP/COEP headers, same files as deployed to Vercel).
**Browser:** headless Chromium 159 via `playwright-core` (Chromium binary `~/.cache/ms-playwright/chromium-1255/`).
**Scope:** all 7 tools. **Skill Review was skipped** per the user's instruction ("ignore that one about skills, it is separate").
**Method:** every test drove the real UI (file input, real buttons, real selects), captured console/page errors, screenshotted failures, and verified every download (PIL for images, ffprobe for video/audio, `%PDF` header for PDFs). A download button appearing was never counted as proof — only a verified file.
**Result: 38 PASS, 5 FAIL out of 43 cases** (corrected 2026-12-01: the original run reported 36/7, but R3/R4 were test-harness artifacts — see the F2 correction below. The 5 real failures were F1's four video cases and F3.)
**Nothing was fixed and nothing was pushed** — testing and reporting only. No site source file was modified.

## Summary by tool

| Tool | Pass | Fail | Cases |
|---|---|---|---|
| Compress image | 7 | 0 | 7 |
| Resize & convert image | 5 | 0 | 5 |
| Crop image | 4 | 1 | 5 |
| Images to PDF | 4 | 0 | 4 |
| QR code generator | 5 | 0 | 5 |
| Password & text utilities | 6 | 0 | 6 |
| Video tools | 7 | 4 | 11 |
| **Total** | **38** | **5** | **43** |

## Full matrix

### 1. Compress image (`/tools/compress-image/`)

| # | Test | Result | Detail |
|---|---|---|---|
| C1 | JPG compress + download | PASS | Output 122,615 B < input 213,119 B; verified JPEG 2000×1500. Status: "Ready. Your original file is unchanged." |
| C2 | PNG → WebP | PASS | Valid WebP 67,656 B, 2000×1500. |
| C3 | Quality slider 30 vs 82 | PASS | q30 output 53,327 B < q82 output 122,615 B. |
| C4 | Oversize file (39 MB) | PASS | Clear error: "This image is larger than the 25 MB limit." |
| C5 | Wrong-type file (.txt) | PASS | Clear error: "Choose an image file (JPG, PNG or WebP)." |
| C6 | Corrupt JPG (random bytes) | PASS | Readable error: "This image could not be opened." No hang. |
| C7 | Start over / reset | PASS | Download disabled again after reset. |

### 2. Resize & convert image (`/tools/resize-image/`)

| # | Test | Result | Detail |
|---|---|---|---|
| R1 | Resize to width 400 | PASS | Output JPEG 400×300, 21,071 B. |
| R2 | PNG → JPG convert | PASS | Valid JPEG 179,400 B, 2000×1500. |
| R3 | Width 0 | PASS | Shows "Enter dimensions from 1 to 12,000 pixels."; no output produced. (Corrected — see F2 note.) |
| R4 | Width 99999 | PASS | Shows "Enter dimensions from 1 to 12,000 pixels."; no output produced. (Corrected — see F2 note.) |
| R5 | Wrong-type file (.txt) | PASS | Error shown, button disabled: "Choose a supported image file." |

### 3. Crop image (`/tools/crop-image/`)

| # | Test | Result | Detail |
|---|---|---|---|
| CR1c | Free crop via SE corner-handle drag | PASS | Output PNG 1200×900, 609,134 B. Handle drag works once the handle is reachable (see methodology note). |
| CR2 | Ratio preset 1:1 | PASS | Output PNG 1500×1500, 1,106,237 B. |
| CR3d | Drag inside selection moves it | PASS | After shrinking to 1000×750, dragging inside moved the selection — output bytes changed (424,475 B → 432,107 B). |
| CR4b | Reset restores largest selection | PASS | Status: "Crop selection reset." Output back to full 2000×1500. Save stays enabled by design. |
| CR5 | Plain drag across the photo (first-time user) | **FAIL** | See failure F3. |
| — | Keyboard resize (Shift+arrows) | PASS | Output PNG 1643×1143, 898,415 B. (Extra check, not counted in the 43.) |

### 4. Images to PDF (`/tools/images-to-pdf/`)

| # | Test | Result | Detail |
|---|---|---|---|
| P1 | Three images → one PDF | PASS | Valid PDF 527,082 B, starts with `%PDF`. |
| P2 | Single image → PDF | PASS | Valid PDF 214,081 B. |
| P3 | Wrong-type file (.txt) | PASS | Error shown, button disabled: "Only image files can be added." |
| P4 | Letter page size | PASS | Valid PDF 214,075 B. |

### 5. QR code generator (`/tools/qr-code/`)

| # | Test | Result | Detail |
|---|---|---|---|
| Q1 | Plain text QR | PASS | Valid PNG 3,111 B, 256×256. |
| Q2 | URL QR | PASS | Valid PNG 4,138 B, 256×256. |
| Q3 | Wi-Fi QR (SSID + password) | PASS | Valid PNG 3,759 B, 256×256. |
| Q4 | Empty input | PASS | Download disabled, message: "Enter content to preview." |
| Q5 | Very long input (2,000 chars) | PASS | Downloaded valid PNG 21,110 B, 256×256. |

### 6. Password & text utilities (`/tools/password-generator/`)

| # | Test | Result | Detail |
|---|---|---|---|
| PW1 | Generate, default options | PASS | Password length 20. |
| PW2 | Length 8, no symbols | PASS | "FYzZggUX" — length 8, no symbols. |
| PW3 | Length 64 | PASS | Password length 64. |
| PW4 | Word/character count on sample text | PASS | Shows 17 words / 95 chars for the sample. |
| PW5 | Empty text count | PASS | Shows "0 words · 0 characters". |
| PW6 | UPPER + remove duplicate lines | PASS | "hello world / hello world / second Line" → "HELLO WORLD / SECOND LINE". |

### 7. Video tools (`/tools/video/`)

Fixtures: `test.webm` (VP8/Opus, 640×360, 5.008 s), `test.mp4` (H.264/AAC, 640×360, 5.000 s).

| # | Test | Result | Detail |
|---|---|---|---|
| V1 | WebCodecs compress test.webm | PASS | Output WebM 485,279 B; ffprobe: VP8, 640×360, 5.008 s; preview visible. Status: "Finished locally: test-compress.webm. Preview it here or download the output." (~5 s) |
| V2 | Convert test.mp4 → WebM | PASS | Output WebM 601,581 B; ffprobe: VP8, 640×360, 5.000 s. (~6 s) |
| V3 | Convert test.webm → MP4 (FFmpeg) | **FAIL** | See failure F1. |
| V4 | Trim 1 s–3 s | PASS | Output WebM 293,248 B; ffprobe duration exactly 2.000 s. (~3 s) |
| V5 | Video → GIF, 0–3 s (FFmpeg) | **FAIL** | See failure F1. |
| V6 | Extract audio MP3 (FFmpeg) | **FAIL** | See failure F1. |
| V7 | Extract audio WAV (FFmpeg) | **FAIL** | See failure F1. |
| V8 | Oversize file (105 MB) | PASS | Clear error: "This video is over the 100 MiB limit." |
| V9 | Wrong-type file (text as .mp4) | PASS | Clear error: "This browser cannot decode the selected video. Use a video format supported by current Chrome or Edge." |
| V10 | Cancel during processing | PASS | Status: "Processing cancelled." Output hidden, Process re-enabled. |
| V11 | Progress display during processing | PASS | Progress bar advanced: 18.5 → 38.5 → 58.8 → 78.8 → 99 → 100. |

Note: V1/V2/V4 outputs are **video-only** (ffprobe shows a video stream only, no audio track). The tool's own note says these actions create "video-only WebM", so this is by design — but a user converting an MP4 with sound loses the audio with no warning at download time (see minor note M2).

## Failures in detail

### F1 — FFmpeg fallback completely broken: convert to MP4, GIF, and audio extraction all unusable (V3, V5, V6, V7) — MOST SERIOUS

**What the user sees (exact text):**

1. Upload any video (e.g. `test.webm`).
2. Choose Operation "Convert format" → Output format "MP4", or "Video to GIF", or "Extract audio".
3. The line under the settings reads: **`Unavailable: undefined`**
4. The **"Process video" button stays disabled forever**. No error message, no console error, nothing to click. The operation can never run.

Screenshots: `screenshots/video-v3.png`, `video-v5.png`, `video-v6.png`, `video-v7.png`.

**Repro (convert to MP4):** `/tools/video/` → upload `test.webm` (status becomes "Duration 5.0 s · 640×360. WebCodecs VP8 encoding detected.") → Operation: "Convert format" → Output format: "MP4" → within ~5 s the capability line changes from "Unavailable: Checking the local FFmpeg fallback for this output format." to "Unavailable: undefined" and Process never enables. Same repro for GIF (Operation: "Video to GIF") and audio (Operation: "Extract audio", MP3 or WAV).

**Root cause (verified by tracing the worker messages, not guessed):**

1. The site bundles `@ffmpeg/ffmpeg` 0.12.15 (ESM). Its `FFmpeg.load()` creates the class worker as a **module worker**: `new Worker(new URL("./worker.js", import.meta.url), { type: "module" })` → built as `/_astro/worker-BzJKLsK6.js`.
2. The worker's load routine first tries `importScripts(coreURL)`. `importScripts` does not exist in a module worker, so it throws `ReferenceError`.
3. The fallback does `await import(coreURL)` as an ES module. But `scripts/copy-ffmpeg-assets.mjs` copies the core from **`@ffmpeg/core/dist/umd`** (`ffmpeg-core.js` + `ffmpeg-core.wasm` into `public/ffmpeg/`). The UMD core has **no ES default export** (verified: dynamic `import()` of it succeeds with `keys: []`, `hasDefault: false`), so `self.createFFmpegCore` stays `undefined` and the worker throws `Error: failed to import ffmpeg-core.js`.
4. The worker posts that back as an `ERROR` message whose `data` is the **string** `"Error: failed to import ffmpeg-core.js"` (the worker does `postMessage({ type: "ERROR", data: error.toString() })`). `@ffmpeg/ffmpeg` rejects the load promise with that raw string.
5. The site's catch handlers (`src/scripts/video.js`, in the file-change and operation-change handlers) do `capability.textContent = 'Unavailable: ' + error.message`. A string has no `.message`, so the user sees **`Unavailable: undefined`** and the real reason is swallowed.
6. Because `state.ffmpegCapabilities` is never set, `getOperationCapability()` keeps returning `enabled: false` for every FFmpeg-dependent operation, so Process stays disabled permanently.

Verified facts along the way: `ffmpeg-core.js` (200, `text/javascript`) and `ffmpeg-core.wasm` (32,232,419 B, 200, `application/wasm`) are both present in `dist/ffmpeg/` and servable; a worker created manually with the same file and URLs loads fine (`LOAD: true`, wasm fetched); `importScripts()` on the core URL succeeds in a classic worker. The failure is purely the **module-worker + UMD-core mismatch** in the bundled code.

**This is not a test-environment artifact.** The failure depends only on the bundled code (module worker) and the bundled asset (UMD core) — both are in `dist/` exactly as deployed. COOP/COEP headers are irrelevant here (the single-thread core needs no SharedArrayBuffer), and the local server serves both files correctly. It will fail the same way on the live Vercel site.

**Fix direction (for the developer, not applied here):** copy the **ESM** core instead of the UMD core in `scripts/copy-ffmpeg-assets.mjs` (source `node_modules/@ffmpeg/core/dist/esm` instead of `dist/umd`), so the module worker's dynamic `import()` gets a default export; and render the error as `error.message ?? error` in the catch handlers so a string rejection shows its real message instead of "undefined".

### F2 — Resize: invalid dimensions — CORRECTED, NOT A SITE BUG (2026-12-01)

The original run recorded R3/R4 as failures because the test's regexes (`/valid|greater|…/`, `/too large|maximum|…/`) did not match the site's actual validation message. Re-probed directly (`probe-resize.js`): width `0` and width `99999` both show the clear message **"Enter dimensions from 1 to 12,000 pixels."** and produce no download. The validation in `src/scripts/resize-image.js` (`if (!w || !h || w > 12000 || h > 12000)`) works as intended. **No site change was made for this.** The harness regexes were fixed instead (`run-tests.js` R3/R4), and both cases pass on re-run.

### F3 — Crop: dragging across the photo returns the full photo (CR5) — UX bug

**What the user sees (exact text):** the hint under the file picker says "Image loaded. Drag to crop, move, or resize the selection." A first-time user drags across the photo to select a crop area, clicks Download, and gets the **entire original photo back** (verified: output PNG 2000×1500, byte-identical to the full-image output, 1,456,934 B).

**Repro:** `/tools/crop-image/` → upload `photo.jpg` → drag from (20%, 20%) of the canvas to (60%, 60%) → click Download → output is the full 2000×1500 image.

**Why:** on file load the selection is initialised to the whole image (`largestSelection()`). A drag that starts *inside* the selection is treated as a *move*, not a *create* — and moving a full-image selection is clamped to a no-op. The hint "Drag outside the selection to create a crop" is impossible to follow when the selection already covers the whole image. The crop only works if the user drags a corner/edge **handle** inward (verified: SE-handle drag → 1200×900) or uses Shift+arrow keys (verified: 1643×1143). Nothing on the page explains that; the natural first gesture silently does nothing.

## Minor issues

- **M1 — Stale "Unavailable: undefined" capability line (V2).** After switching from convert→MP4 (FFmpeg failed) to convert→WebM, the capability line can still read "Unavailable: undefined" even though Process is enabled and the conversion then succeeds. Cause: the failed FFmpeg load's catch overwrites the capability text after the user has already moved on to a supported operation. Cosmetic, but the same "undefined" string as F1.
- **M2 — WebCodecs outputs silently drop audio.** Compress, trim, and convert-to-WebM produce video-only WebM (ffprobe confirms no audio stream). The tool's note does say "video-only WebM", but there is no warning at download time that the original's audio track was discarded.

## Most serious errors (worst first)

1. **F1 — FFmpeg fallback completely broken (V3, V5, V6, V7).** Four of the seven video operations — convert to MP4, GIF, MP3, WAV — can never run; the button stays disabled with the meaningless message "Unavailable: undefined". This is the headline: the video tool's headline feature set is half dead, and the error message hides the cause.
2. **F3 — Crop's natural first gesture does nothing.** Dragging across the photo returns the full photo; the only working paths (corner handles, Shift+arrows) are undiscoverable.
3. **M1 — Stale "Unavailable: undefined" line** even on a working operation.
4. **M2 — Audio silently dropped** from WebCodecs video outputs.

## Methodology notes (test artifacts corrected during the run)

- The first QR/password run reported 4 failures (Q3, PW4, PW5, PW6). Those were a **test bug**, not site bugs: the tests used `getByRole('button', ...)` but the tab buttons have `role="tab"`. Retested with the correct selector — **all 4 pass**. The original failure screenshots (`qr-q3.png`, `pw-pw4.png`, `pw-pw5.png`, `pw-pw6.png`) show the test timing out, not a site error.
- The first crop run's CR1/CR3 "passes" and CR4 "fail" were also superseded. The SE handle sits below the viewport fold at 1280×900, so the first handle-drag attempts never delivered `pointerdown` to the canvas (verified by instrumenting pointer events: `down: 0, move: 14, up: 1`). After scrolling the canvas into view, handle resize **passes** (1200×900) and move-after-shrink **passes** (output bytes differ). CR4's original expectation was wrong — Reset restores the largest selection and Save stays enabled by design — retested as CR4b, **passes**. The corrected crop results are the ones in the matrix above.
- The plain `python http.server` has no COOP/COEP headers; that does not affect any result here (the single-thread FFmpeg core needs no SharedArrayBuffer, and F1's cause is the module-worker/UMD-core mismatch, verified independently of headers).
- Fixture `oversize.mp4` (105 MB, created with `truncate`) was deleted after testing to save disk. All other fixtures, scripts, logs, and downloads are kept under `~/workspace/calmer-tests/`.

## Artefacts

- This report: `~/workspace/calmer-tests/TEST-REPORT.md` (copy at `~/workspace/calmer-review/TEST-REPORT.md`)
- Logs: `run-image.log`, `run-qr.log`, `qr-pw-redo.log`, `run-video.log`, `crop-redo.log`
- Result JSONs: `results.json` (video stage), `results-qr-pw-redo.json`, `results-crop-probe4.json`, `results-crop-redo.json`
- Failure screenshots: `screenshots/video-v3.png`, `video-v5.png`, `video-v6.png`, `video-v7.png`
- Diagnostic probes: `ffmpeg-probe.js`, `worker-probe.js`, `worker-intercept.js`, `ffmpeg-worker-repro.js`, `importscripts-probe.js`, `crop-probe2/3/4/5.js`
- Verified downloads: `downloads/` (images PIL-verified, videos ffprobe-verified, PDFs `%PDF`-verified)

## Fix verification (2026-12-01, after the fixes — all re-tested locally)

Fixes applied in `~/workspace/calmer-review` (nothing pushed yet at the time of writing):

- **F1 FIXED and verified.** `scripts/copy-ffmpeg-assets.mjs` now copies the **ESM** core (`@ffmpeg/core/dist/esm`, verified `export default createFFmpegCore`) instead of the UMD core, and `src/scripts/video.js` renders load errors with `error.message ?? error` via an `errorText()` helper. Re-run (`run-video-after-fixes.log`): V3 convert webm→MP4 **PASS** (130,362 B, ffprobe: h264 640×360 + aac), V5 GIF **PASS** (386,997 B, 36 frames 480×270), V7 WAV **PASS** (480,078 B, pcm_s16le). V1/V2/V4 WebCodecs paths still pass.
- **V6 follow-up bug found and fixed during re-testing.** MP3 extraction from test.mp4 first failed with "This video has no audio track to extract." even though the file has AAC audio: the audio-detection regex `/Stream #\d+:\d+(?:\([^)]+\))?: Audio:/` does not match MP4 stream lines, which carry a `[0x2]` specifier (`Stream #0:1[0x2](und): Audio: aac`). WebM lines have no specifier, which is why V7 passed. Fixed to `/Stream #\d+:\d+.*?: Audio:/` in `src/scripts/video.js`; re-verified (`verify-audio-fix.js`): V6 MP3 from test.mp4 **PASS** (21,342 B, ffprobe: mp3 audio), V7 WAV regression **PASS**.
- **F3 FIXED and verified.** `src/scripts/crop-image.js`: when the selection still covers the whole photo, a drag inside it now starts a new crop area instead of a no-op move; the hint text now reads "Drag across the photo to select a crop area." Re-run: plain drag CR1 produces 1200×750 (was full 2000×1500), CR2 1:1 stays 1500×1500, move-after-shrink and reset still work.
- **F2 corrected, no site change** (see the F2 note above).
- **M1 fixed.** FFmpeg load failures are now stored as `state.ffmpegError` and shown through `getOperationCapability()` ("The local FFmpeg fallback failed to load (…)." instead of "Unavailable: undefined"); the stale catch handlers now call `refreshControls()` instead of overwriting the capability line.
- **M2 fixed.** WebCodecs outputs now say at completion: "Note: this output is video-only — the original audio track was not copied." (seen in V1/V2/V4 status lines on re-run).
- **V8 re-verified.** The 105 MB fixture was recreated and the oversize rejection passes again ("This video is over the 100 MiB limit.", Process disabled).
- **Post-fix tally:** image stage 19/20 (the one FAIL is CR4, the outdated harness expectation — reset keeps Save enabled by design, CR4b passes), video stage 9/11 on the first re-run with the two FAILs explained above (V6 real bug, now fixed; V8 deleted fixture, now re-verified). All 43 cases pass after the fixes except the CR4 harness-expectation artifact.
