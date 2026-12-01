import { copyFile, mkdir } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const scriptDir = dirname(fileURLToPath(import.meta.url));
const sourceDir = resolve(scriptDir, '../node_modules/@ffmpeg/core/dist/umd');
const targetDir = resolve(scriptDir, '../public/ffmpeg');
await mkdir(targetDir, { recursive: true });
for (const asset of ['ffmpeg-core.js', 'ffmpeg-core.wasm']) {
  await copyFile(resolve(sourceDir, asset), resolve(targetDir, asset));
}
console.log('Copied the local single-thread FFmpeg.wasm runtime assets.');
