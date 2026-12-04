import { copyFile, mkdir, readdir } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const scriptDir = dirname(fileURLToPath(import.meta.url));
const sourceDir = resolve(scriptDir, '../node_modules/onnxruntime-web/dist');
const targetDir = resolve(scriptDir, '../public/onnx');
await mkdir(targetDir, { recursive: true });
// The ONNX runtime binaries Transformers.js loads at runtime. All four
// simd-threaded variants: asyncify (the default CPU path), jsep (WebGPU),
// jspi and plain threaded (fallbacks other browsers/paths may pick).
// Served from our own origin so Micro Agents never depend on a CDN for
// the runtime itself — the models still come from Hugging Face.
const files = (await readdir(sourceDir)).filter((f) => f.startsWith('ort-wasm-'));
for (const file of files) {
  await copyFile(resolve(sourceDir, file), resolve(targetDir, file));
}
console.log(`Copied ${files.length} self-hosted ONNX runtime assets.`);
