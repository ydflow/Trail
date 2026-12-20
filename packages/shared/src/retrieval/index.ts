import { Worker } from 'node:worker_threads';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import type { EffectiveResearchPlan, FilingQuery, KeywordSearch } from '@finagent/core';
import type { FilingSource } from '../filings/facts.ts';
import { eligible, type rank, type Bridge } from './search.ts';
import { createCodeError } from '../agent/errors.ts';

function entry() {
  if (import.meta.url.endsWith('.ts')) return new URL('./worker.ts', import.meta.url);
  const resources = (process as NodeJS.Process & { resourcesPath?: string }).resourcesPath;
  const packaged = resources && join(resources, 'filings', 'retrieval-worker.mjs');
  return packaged && existsSync(packaged) ? packaged : new URL('../../build/filings/retrieval-worker.mjs', import.meta.url);
}

export function planQuery(plan: EffectiveResearchPlan, query = plan.request.question, cutoffMs = Date.now()): FilingQuery {
  const { symbol, allowedSources, filingRefs } = plan.request;
  const documentIds = allowedSources.includes('company') ? [...new Set(filingRefs?.map(s => s.documentId))] : [];
  const decisionRoute = plan.request.options?.decisionRoute;
  return { query, documentIds, symbol, ...(decisionRoute && { decisionRoute }), cutoffMs: Math.min(cutoffMs, plan.cutoffMs ?? Infinity, Date.now()) };
}

/** No persistent corpus or model access. Each worker owns a single snapshot. */
export async function search(request: FilingQuery, sources: FilingSource[], signal?: AbortSignal, bridge?: Bridge): Promise<KeywordSearch> {
  signal?.throwIfAborted();
  const start = performance.now();
  const cutoffMs = Math.min(request.cutoffMs ?? Date.now(), Date.now());
  const files = eligible({ ...request, cutoffMs }, sources);
  const failure = () => createCodeError('FILING_SEARCH', 'Unable to search the selected originals.');
  const worker = new Worker(entry(), {
    workerData: { request: { ...request, cutoffMs }, files, bridge }, env: {}, stdout: true, stderr: true,
    resourceLimits: { maxOldGenerationSizeMb: 256 },
  });
  worker.stdout?.resume();
  worker.stderr?.resume();
  let cancel: () => void;
  let timer: ReturnType<typeof setTimeout>;
  try {
    const result = await new Promise<ReturnType<typeof rank>>((resolve, reject) => {
      cancel = () => reject(signal?.reason ?? failure());
      timer = setTimeout(cancel, 15000);
      signal?.addEventListener('abort', cancel, { once: true });
      worker.once('message', resolve);
      worker.once('error', () => reject(failure()));
      worker.once('exit', () => reject(failure()));
    });
    return { ...result, cutoffMs, elapsedMs: Math.ceil(performance.now() - start) };
  } finally {
    clearTimeout(timer!);
    signal?.removeEventListener('abort', cancel!);
    void worker.terminate();
  }
}
