import { parentPort, workerData } from 'node:worker_threads';
import { dirname, join } from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { readFile } from 'node:fs/promises';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
// This installs PDF.js's handler inside our dedicated worker. No auxiliary
// worker URL, remote source or renderer IPC is accepted from the PDF.
import 'pdfjs-dist/legacy/build/pdf.worker.mjs';
import type { FilingPage, FilingParseResult } from '@finagent/core';
import type { PdfWorkerMessage } from './pdf';
import { extractLayout, restoreBalanceUnits, type Continuation } from './pdf-layout';

const root = import.meta.url.endsWith('.ts')
  ? dirname(createRequire(import.meta.url).resolve('pdfjs-dist/package.json'))
  : dirname(fileURLToPath(import.meta.url));

// A PDF can name a CMap. Restrict requests to actual local asset filenames.
class OfflineData {
  async fetch({ kind, filename }: { kind: string; filename: string }) {
    const dir = kind === 'cMapUrl' ? 'cmaps' : kind === 'standardFontDataUrl' ? 'standard_fonts' : null;
    if (!dir || !/^[a-z0-9_-]+\.(?:bcmap|ttf|pfb)$/i.test(filename)) throw new Error('Unsupported asset');
    return new Uint8Array(await readFile(join(root, dir, filename)));
  }
}

const send = (message: PdfWorkerMessage) => parentPort!.postMessage(message);
class TooLarge extends Error {}

async function parse(data: Uint8Array): Promise<FilingParseResult> {
  const task = getDocument({
    data, BinaryDataFactory: OfflineData, useWorkerFetch: false, cMapPacked: true,
    enableXfa: false, useWasm: false, disableAutoFetch: true, stopAtErrors: true,
    maxImageSize: 16_000_000, disableFontFace: true, useSystemFonts: false, verbosity: 0,
  });
  try {
    const pdf = await task.promise;
    const total = pdf.numPages;
    if (total > 800) throw new TooLarge();
    const pages: FilingPage[] = [];
    const segments: FilingParseResult['segments'] = [];
    const warnings = new Set<string>();
    let previous: FilingPage | undefined;
    let continuation: Continuation | undefined;
    let characters = 0;
    send({ page: 0, total });
    for (let page = 1; page <= total; page++) {
      const metadata: FilingPage = { page, width: 0, height: 0, status: 'unreadable' };
      const sheet = await pdf.getPage(page).catch(() => null);
      try {
        if (sheet) {
          const viewport = sheet.getViewport({ scale: 1 });
          metadata.width = viewport.width;
          metadata.height = viewport.height;
          if (![viewport.width, viewport.height].every(value => Number.isFinite(value) && value > 0 && value <= 20_000)) throw new TooLarge();
          const text = await sheet.getTextContent();
          if (text.items.length > 20_000) throw new TooLarge();
          for (const item of text.items) if ('str' in item) characters += item.str.length;
          if (characters > 5_000_000) throw new TooLarge();
          const layout = await extractLayout(sheet, text, continuation);
          if (layout.printedPage !== undefined) {
            metadata.printedPage = layout.printedPage;
            if (previous?.printedPage !== undefined && layout.printedPage > previous.printedPage + page - previous.page) {
              warnings.add('FILING_PAGE_GAP');
            }
            if (layout.printedTotal && layout.printedTotal - layout.printedPage > total - page) {
              warnings.add('FILING_PAGE_GAP');
            }
            previous = metadata;
          }
          continuation = layout.continuation;
          metadata.status = layout.segments.length ? 'text' : 'needs_review';
          for (const segment of layout.segments) segments.push(segment);
          if (segments.length > 80_000) throw new TooLarge();
        }
      } catch (error) {
        if (error instanceof TooLarge) throw error;
        metadata.status = 'unreadable';
      } finally {
        sheet?.cleanup();
      }
      if (metadata.status !== 'text') {
        continuation = undefined;
        warnings.add(metadata.status === 'unreadable' ? 'FILING_UNREADABLE_PAGE' : 'FILING_REVIEW_REQUIRED');
      }
      pages.push(metadata);
      send({ page, total });
    }
    if (!pages.some(p => p.status !== 'unreadable')) throw new Error('Invalid pages');
    if (!warnings.has('FILING_PAGE_GAP')) restoreBalanceUnits(segments);
    return { pages, segments, warnings: [...warnings] };
  } finally {
    await task.destroy();
  }
}

parse(workerData).then(
  result => send({ result }),
  error => send({ error: error instanceof TooLarge ? 'FILING_PDF_TOO_LARGE'
    : error?.name === 'PasswordException' ? 'FILING_PDF_ENCRYPTED' : 'FILING_PDF_INVALID' }),
);
