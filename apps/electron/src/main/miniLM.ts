import { createHash } from 'node:crypto';
import { existsSync, statSync } from 'node:fs';
import { mkdir, mkdtemp, open, rename, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { Worker } from 'node:worker_threads';
import type { DecisionStatus } from '@finagent/core';
import { localDecision, type Decide } from '@finagent/shared';

const revision = '1427fd652930e4ba29e8149678df786c240d8825';
const files = [
  { name: 'tokenizer.json', path: 'tokenizer.json', size: 17082660,
    sha256: '62c24cdc13d4c9952d63718d6c9fa4c287974249e16b7ade6d5a85e7bbb75626' },
  { name: 'model_quint8_avx2.onnx', path: 'onnx/model_quint8_avx2.onnx', size: 118620016,
    sha256: '6c2513767fb63d008a4377bef7a7a3555433d9436342bb53e35a3a72ffc52d4b' },
];
const total = files.reduce((sum, file) => sum + file.size, 0);
const failed = () => new Error('Decision model unavailable');
export type DecisionFetch = (url: string, options: RequestInit) => Promise<Response>;

function workerEntry() {
  const packaged = process.resourcesPath && join(process.resourcesPath, 'filings', 'minilm-worker.mjs');
  return packaged && existsSync(packaged) ? packaged : new URL('../../build/filings/minilm-worker.mjs', import.meta.url);
}

export function managedDecision(dir: string): Decide {
  return async (question, rows, signal) => {
    signal?.throwIfAborted();
    const worker = new Worker(workerEntry(), {
      workerData: { dir, files, question, rows }, env: {}, stdout: true, stderr: true,
    });
    worker.stdout?.resume();
    worker.stderr?.resume();
    const deadline = AbortSignal.timeout(45000);
    const stop = signal ? AbortSignal.any([deadline, signal]) : deadline;
    let cancel!: () => void;
    try {
      return await new Promise<number[]>((resolve, reject) => {
        cancel = () => reject(failed());
        stop.addEventListener('abort', cancel, { once: true });
        worker.once('error', cancel);
        worker.once('exit', cancel);
        worker.once('message', scores => {
          if (!Array.isArray(scores) || scores.length !== rows.length ||
              !scores.every(p => Number.isFinite(p) && p >= 0 && p <= 1)) cancel();
          else resolve(scores);
        });
      });
    } finally {
      stop.removeEventListener('abort', cancel);
      void worker.terminate();
    }
  };
}

export async function probeDecision(decide: Decide, signal?: AbortSignal) {
  const scores = await decide('营业收入增加了多少？', ['营业收入同比增长了百分之十。', '公司办公地址未变。'], signal);
  if (scores.length !== 2 || !scores.every(p => Number.isFinite(p) && p >= 0 && p <= 1)) throw failed();
}

async function download(file: typeof files[number], dir: string, request: DecisionFetch,
  signal: AbortSignal, progress: (bytes: number) => void) {
  const dest = join(dir, file.name);
  for (const site of ['huggingface.co', 'hf-mirror.com']) {
    signal.throwIfAborted();
    const timeout = new AbortController();
    const combined = AbortSignal.any([signal, timeout.signal]);
    const expire = () => timeout.abort();
    const timer = setTimeout(expire, 45000);
    try {
      const url = 'https://' + site + '/cross-encoder/mmarco-mMiniLMv2-L12-H384-v1/resolve/' + revision + '/' + file.path;
      const response = await request(url, { signal: combined, credentials: 'omit', cache: 'no-store' });
      if (!response.ok || !response.body || (response.url && !response.url.startsWith('https://'))) throw failed();
      const reader = response.body.getReader();
      const hash = createHash('sha256');
      const out = await open(dest, 'wx', 0o600);
      let size = 0;
      try {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          timer.refresh();
          combined.throwIfAborted();
          size += value.byteLength;
          if (size > file.size) throw failed();
          hash.update(value);
          await out.writeFile(value);
          progress(size);
        }
      } finally {
        await out.close();
      }
      if (size !== file.size || hash.digest('hex') !== file.sha256) throw failed();
      return;
    } catch {
      timeout.abort();
      await rm(dest, { force: true });
      progress(0);
    } finally {
      clearTimeout(timer);
    }
  }
  throw failed();
}

/** No network on startup or inference. Only an explicit install contacts the fixed model hosts. */
export class MiniLM {
  private readonly dir: string;
  private job?: AbortController;
  private phase?: DecisionStatus['local'];
  private percent = 0;

  constructor(private readonly root: string, private readonly request: DecisionFetch) {
    this.dir = join(root, 'minilm-' + revision.slice(0, 8));
  }

  private installed() {
    return files.every(file => statSync(join(this.dir, file.name), { throwIfNoEntry: false })?.size === file.size);
  }

  status(): Pick<DecisionStatus, 'local' | 'percent'> {
    return { local: this.phase ?? (this.installed() ? 'ready' : localDecision() ? 'manual' : 'missing'),
      percent: this.percent };
  }

  scorer() {
    if (!this.installed()) return localDecision();
    const score = managedDecision(this.dir);
    const run: Decide = async (...args) => {
      try { return await score(...args); }
      catch {
        if (!args[2]?.aborted && !this.job) this.phase = 'failed';
        throw failed();
      }
    };
    return run;
  }

  cancel() { this.job?.abort(); }

  async install() {
    if (this.job) throw failed();
    const job = this.job = new AbortController();
    this.phase = 'downloading';
    this.percent = 0;
    let staging: string | undefined;
    try {
      await mkdir(this.root, { recursive: true });
      staging = await mkdtemp(join(this.root, 'install-'));
      let written = 0;
      for (const file of files) {
        await download(file, staging, this.request, job.signal,
          n => { this.percent = Math.floor(100 * (written + n) / total); });
        written += file.size;
      }
      this.phase = 'checking';
      await probeDecision(managedDecision(staging), job.signal);
      job.signal.throwIfAborted();
      // Keep an existing installation intact until the replacement has passed real inference.
      const prior = staging + '-old';
      const replace = existsSync(this.dir);
      if (replace) await rename(this.dir, prior);
      try { await rename(staging, this.dir); }
      catch (error) {
        if (replace) await rename(prior, this.dir);
        throw error;
      }
      staging = undefined;
      if (replace) await rm(prior, { recursive: true, force: true }).catch(() => undefined);
      this.phase = undefined;
      return true;
    } catch {
      this.phase = job.signal.aborted ? undefined : 'failed';
      return false;
    } finally {
      if (staging) await rm(staging, { recursive: true, force: true }).catch(() => undefined);
      this.job = undefined;
    }
  }
}
