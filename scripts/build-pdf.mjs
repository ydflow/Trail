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
copyFileSync(join(shared, 'src/retrieval/decisions.py'), join(parser, 'decisions.py'));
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
