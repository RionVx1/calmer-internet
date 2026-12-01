# Calmer Internet

A static, ad-free collection of browser-first tools. The visual system uses one signature accent, **calm evergreen (`#31685f`)**, against warm off-white. Astro generates static pages; interactive tools are vanilla browser JavaScript loaded per page. There is no application backend, account system, database, analytics, ad network, file-upload endpoint, or streaming downloader.

## Install, run, build, and preview

```sh
npm ci
npm run dev
npm run build
npm run preview
```

The static production output is `dist/`. No environment variables are required. The `predev` and `prebuild` lifecycle hooks copy the pinned single-thread FFmpeg.wasm runtime from `node_modules` into ignored `public/ffmpeg/` assets; those generated files are not committed or included in the source ZIP.

## Deploy

For a later Vercel launch, import the project and use `npm run build` with output directory `dist`. Deployment is not performed by this repository handoff. COOP/COEP response headers in `vercel.json` are scoped only to `/tools/video/(.*)`.

## Routes and local processing

The site has 12 static routes: home, About, Privacy, Advertise, and eight tools—compress image, resize image, crop image, images to PDF, QR code, password/text utilities, video, and Skill Review. `public/manus-routes.json` mirrors the page routes.

Image, PDF, QR, password, text, and Skill Review operations run locally. Skill Review's optional public GitHub mode makes only user-initiated public GitHub requests; local files are never sent. ZIP/folder scanning is **chunked on the main thread** (it periodically yields to the browser); it does not use a Web Worker. It uses a bundled YAML parser, escapes findings, and never executes skill code or calls an LLM. Video input is limited to 100 MiB and about two minutes; WebCodecs is preferred where available, while the FFmpeg.wasm fallback is lazy-loaded from local bundled assets after a file is selected. Unsupported operations are disabled with a reason. Crop includes pointer/touch/keyboard controls, aspect presets, reset, and browser-native EXIF-aware decoding.

## Replace before launch

`https://calmer-internet.example` is a deliberate placeholder; update it and the sitemap reference in `public/robots.txt` before launch. `hello@example.com` and Advertise traffic text “to be updated” are also placeholders. **Replace before launch**; do not treat these values as real contact or traffic information.
