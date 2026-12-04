# Calmer Internet

**Free tools that run entirely in your browser. No uploads. No account. No tracking.**

🌐 Live site: **https://calmer-internet.vercel.app**

Calmer Internet is a small collection of everyday utilities — compress an image, make a PDF, create a QR code, run a tiny AI model — that do their work on your device and never send your files anywhere. There is no backend, no database, no account system, and no analytics.

## Tools

| Tool | What it does |
| --- | --- |
| [Compress image](/tools/compress-image/) | Shrink JPG, PNG and WebP files without losing the details that matter |
| [Resize & convert](/tools/resize-image/) | Set exact dimensions or switch image formats |
| [Crop image](/tools/crop-image/) | Freeform and preset-ratio cropping, with pointer, touch and keyboard controls |
| [Circle crop](/tools/circle-crop/) | Cut a photo into a perfect circle with a transparent PNG background |
| [Rotate & flip](/tools/rotate-flip/) | Rotate 90° left or right, flip horizontal or vertical |
| [Image format converter](/tools/convert-image/) | Convert between JPG, PNG and WebP — PNG to JPG, JPG to PNG, anything to WebP |
| [Resize for Instagram](/tools/resize-instagram/) | Square posts, portraits, stories and reels — 1:1, 4:5, 9:16 and landscape |
| [Resize for YouTube thumbnail](/tools/resize-youtube-thumbnail/) | Exactly 1280×720, 16:9, fit or cropped |
| [Compress PNG](/tools/compress-png/) | Lossless PNG re-encode, transparency kept |
| [Compress JPG](/tools/compress-jpg/) | JPG quality slider with a live size comparison |
| [Add text to photo](/tools/add-text-to-photo/) | Write on a photo — drag the text into place, pick a font and colour |
| [Grid splitter](/tools/grid-splitter/) | Split one photo into a 3×3, 3×2 or 3×1 grid for your Instagram feed, numbered in posting order |
| [Watermark](/tools/watermark/) | Stamp a photo with a text or logo watermark — position, size and opacity |
| [Images to PDF](/tools/images-to-pdf/) | Turn a set of images into one clean, ordered PDF |
| [Markdown to PDF](/tools/markdown-to-pdf/) | Paste Markdown, preview it live, save it as a real-text PDF |
| [QR code generator](/tools/qr-code/) | QR codes for links, text and Wi-Fi networks |
| [Password & text](/tools/password-generator/) | Secure password generator plus everyday text tools |
| [Video tools](/tools/video/) | Compress, trim and convert video, or extract audio — locally |
| [Skill Review](/tools/skill-review/) | Inspect an AI skill (SKILL.md) for suspicious instructions and code before installing it |
| [Micro Agents](/tools/micro-agents/) | Tiny AI models that run in your browser — chat, speech-to-text, OCR, translation and more |
| [Instagram fonts](/tools/instagram-fonts/) | Bold, italic, script and more — copy-paste fancy text for your Instagram bio and captions |
| [Instagram line breaks](/tools/instagram-line-breaks/) | Keep the blank lines in your Instagram captions with an invisible line-break character |

## How it works

Everything is client-side. Image, PDF, QR, password and text work happens in plain browser JavaScript. Video uses WebCodecs first with an ffmpeg.wasm fallback (headers for that are scoped to `/tools/video/` only). Micro Agents load small open models through Transformers.js and cache them in the browser — nothing is sent to a server. Skill Review scans locally and never executes skill code or calls an LLM; its optional GitHub mode only fetches public files you ask for.

Built with [Astro](https://astro.build) (static output) and vanilla JavaScript and CSS. Fonts are self-hosted (Inter + Instrument Serif via Fontsource). No UI frameworks, no analytics, no ads in V1.

## Run it locally

```sh
npm install
npm run dev      # local dev server
npm run build    # static output in dist/
npm run preview  # serve the production build
```

No environment variables are required. The `prebuild` hook copies the pinned FFmpeg.wasm runtime from `node_modules` into the gitignored `public/ffmpeg/` folder; those generated files are not committed.

## Deploy

The live site is deployed on Vercel from `main` (import the repo, build command `npm run build`, output directory `dist/`). Every push to `main` deploys automatically.

## Project structure

```
src/
  pages/          # home, about, privacy, advertise + one page per tool
  pages/tools/    # tool pages (Astro)
  scripts/        # one vanilla JS module per tool
  components/     # header, footer, tool shell, ad slot (ads off in V1)
  layouts/        # base layout, fonts, SEO
  styles/         # global.css — the whole design system
public/           # favicon, OG image, robots.txt
```

`BUILD_NOTES.md` is the running log of what was built, changed and verified, newest first.

## Privacy

Tools run directly in your browser. Your files stay on your device — no upload queue, no account, no fuss. See [Privacy](https://calmer-internet.vercel.app/privacy/) on the live site.

## Contact

Questions or ideas: **dazai0x13@gmail.com**
