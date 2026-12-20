import { defineConfig, normalizePath } from 'vite';
import { createRequire } from 'node:module';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const rootPkg = resolve(__dirname, '../..');

const deskPreview = process.env.TRAIL_DESK_V2 === '1' || process.env.TRAIL_DESK_PREVIEW === '1';
export default defineConfig({
  define: { __TRAIL_DESK_PREVIEW__: JSON.stringify(deskPreview) },
  plugins: [react(), tailwindcss(), {
    name: 'trail-desktop-identity',
    generateBundle() {
      if (deskPreview) this.emitFile({ type: 'asset', fileName: 'desk-preview.json', source: '{"desktop":2}' });
    },
  }, {
    // build-pdf.mjs copies these assets for file://. In development, let
    // Vite serve only the corresponding files from the installed UI package.
    name: 'trail-pdf-assets',
    apply: 'serve',
    configureServer(server) {
      const ui = createRequire(resolve(rootPkg, 'packages/ui/package.json'));
      const pdf = dirname(ui.resolve('pdfjs-dist/package.json'));
      server.middlewares.use((req, _res, next) => {
        const asset = /^\/pdfjs\/(cmaps|standard_fonts|wasm|iccs)\/([\w-]+\.(?:bcmap|pfb|ttf|wasm|icc|js))$/.exec(req.url ?? '');
        if (asset) req.url = '/@fs/' + normalizePath(resolve(pdf, asset[1], asset[2]));
        next();
      });
    },
  }],
  root: resolve(__dirname, 'src/renderer'),
  base: './',
  build: {
    outDir: resolve(__dirname, 'dist/renderer'),
    emptyOutDir: true,
  },
  resolve: {
    alias: {
      '@finagent/ui': resolve(rootPkg, 'packages/ui/src'),
      '@finagent/core': resolve(rootPkg, 'packages/core/src'),
      '@finagent/shared': resolve(rootPkg, 'packages/shared/src'),
      '@finagent/i18n': resolve(rootPkg, 'packages/i18n/src'),
      '@finagent/longbridge-tools': resolve(rootPkg, 'packages/longbridge-tools/src'),
      '@finagent/pi-extension': resolve(rootPkg, 'packages/pi-extension/src'),
    },
  },
  server: {
    port: 5173,
    strictPort: true,
  },
  // Disable dependency optimization to work around bun rolldown issue
  optimizeDeps: {
    exclude: ['@finagent/*'],
  },
});
