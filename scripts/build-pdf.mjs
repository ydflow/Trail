// Build the background parser outside ASAR and keep the renderer's PDF assets local.
import { copyFileSync, cpSync, mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const shared = join(root, 'packages/shared');
const electron = join(root, 'apps/electron');
const parser = join(electron, 'build/filings');
const viewer = join(electron, 'dist/renderer/pdfjs');
const pdf = dirname(createRequire(join(shared, 'package.json')).resolve('pdfjs-dist/package.json'));
const geometry = createRequire(join(pdf, 'package.json')).resolve('@napi-rs/canvas/geometry.js');
for (const path of [parser, viewer]) {
  mkdirSync(path, { recursive: true });
  for (const name of ['cmaps', 'standard_fonts', 'LICENSE']) cpSync(join(pdf, name), join(path, name), { recursive: true });
}
for (const name of ['wasm', 'iccs']) cpSync(join(pdf, name), join(viewer, name), { recursive: true });

// PDF.js initializes a DOMMatrix even for text-only work. Use the pure JS
// geometry shipped by its canvas dependency, without bundling native addons.
// No native addon, Python environment or runtime download needed for managed local inference.
const require = createRequire(import.meta.url);
const ort = dirname(require.resolve('onnxruntime-web'));
const tokenizer = dirname(require.resolve('@huggingface/tokenizers'));
const runtime = await Bun.build({
  entrypoints: [join(ort, 'ort.node.min.mjs')], outdir: parser,
  naming: 'ort.node.min.mjs', format: 'esm', target: 'node',
});
if (!runtime.success) throw new AggregateError(runtime.logs, 'Failed to bundle ONNX Runtime');
for (const file of ['ort-wasm-simd-threaded.mjs', 'ort-wasm-simd-threaded.wasm']) {
  copyFileSync(join(ort, file), join(parser, file));
}
copyFileSync(join(root, 'docs/third-party/onnxruntime-LICENSE.txt'), join(parser, 'onnxruntime-LICENSE'));
copyFileSync(join(tokenizer, 'tokenizers.min.mjs'), join(parser, 'tokenizers.min.mjs'));
copyFileSync(join(tokenizer, '../LICENSE'), join(parser, 'tokenizers-LICENSE'));
for (const file of ['minilm-worker.mjs', 'decisions.py']) copyFileSync(join(shared, 'src/retrieval', file), join(parser, file));
copyFileSync(geometry, join(parser, 'geometry.cjs'));
copyFileSync(join(dirname(geometry), 'LICENSE'), join(parser, 'geometry-LICENSE'));
const built = await Bun.build({
  entrypoints: [join(shared, 'src/filings/pdf-worker.ts')],
  outdir: parser, naming: 'pdf-worker.mjs', format: 'esm', target: 'node',
  banner: "import geometry from './geometry.cjs'; globalThis.DOMMatrix ??= geometry.DOMMatrix;",
});
if (!built.success) throw new AggregateError(built.logs, 'Failed to build the PDF parser');

const retrieval = await Bun.build({
  entrypoints: [join(shared, 'src/retrieval/worker.ts')],
  outdir: parser, naming: 'retrieval-worker.mjs', format: 'esm', target: 'node',
});
if (!retrieval.success) throw new AggregateError(retrieval.logs, 'Failed to build the filing search worker');
