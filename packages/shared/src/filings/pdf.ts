import { Worker } from 'node:worker_threads';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import type { FilingParseResult } from '@finagent/core';

export interface FilingParseOptions {
  signal?: AbortSignal;
  onProgress?: (page: number, total: number) => void;
}

export type PdfWorkerMessage =
  | { page: number; total: number }
  | { result: FilingParseResult }
  | { error: 'FILING_PDF_INVALID' | 'FILING_PDF_ENCRYPTED' | 'FILING_PDF_TOO_LARGE' };

function parserEntry() {
  if (import.meta.url.endsWith('.ts')) return new URL('./pdf-worker.ts', import.meta.url);
  // Electron ships the parser and its offline assets outside app.asar.
  const resources = (process as NodeJS.Process & { resourcesPath?: string }).resourcesPath;
  const packaged = resources && join(resources, 'filings', 'pdf-worker.mjs');
  if (packaged && existsSync(packaged)) return packaged;
  return new URL('../../build/filings/pdf-worker.mjs', import.meta.url);
}

/** Parse an authorized snapshot off the Electron main thread. Never transfer the caller's buffer. */
export async function parseFilingPdf(bytes: Uint8Array, options: FilingParseOptions = {}): Promise<FilingParseResult> {
  const { signal, onProgress } = options;
  if (signal?.aborted) throw new Error('FILING_CANCELLED');
  if (bytes.byteLength > 32 * 1024 * 1024) throw new Error('FILING_PDF_TOO_LARGE');
  if (!/%PDF-\d\.\d/.test(Buffer.from(bytes.subarray(0, 1024)).toString('latin1')) ||
      !Buffer.from(bytes.subarray(-4096)).includes('%%EOF')) throw new Error('FILING_PDF_INVALID');

  return new Promise((resolve, reject) => {
    const data = new Uint8Array(bytes);
    const worker = new Worker(parserEntry(), {
      workerData: data,
      transferList: [data.buffer],
      env: {},
      resourceLimits: { maxOldGenerationSizeMb: 384 },
      // Native PDF warnings can contain document text or local paths.
      stdout: true,
      stderr: true,
    });
    worker.stdout?.resume();
    worker.stderr?.resume();
    const timeout = setTimeout(() => finish('FILING_PDF_TOO_LARGE'), 120_000);
    const cancel = () => finish('FILING_CANCELLED');
    let settled = false;
    function finish(error?: string, result?: FilingParseResult) {
      if (settled) return;
      settled = true;
      clearTimeout(timeout);
      signal?.removeEventListener('abort', cancel);
      void worker.terminate();
      if (result) resolve(result);
      else reject(new Error(error));
    }
    signal?.addEventListener('abort', cancel, { once: true });
    worker.on('message', (message: PdfWorkerMessage) => {
      if (settled) return;
      if ('result' in message) finish(undefined, message.result);
      else if ('error' in message) finish(message.error);
      else {
        try { onProgress?.(message.page, message.total); }
        catch { cancel(); }
      }
    });
    worker.on('error', (error: NodeJS.ErrnoException) => {
      finish(error.code === 'ERR_WORKER_OUT_OF_MEMORY' ? 'FILING_PDF_TOO_LARGE' : 'FILING_IO');
    });
    worker.on('exit', () => finish('FILING_IO'));
  });
}
