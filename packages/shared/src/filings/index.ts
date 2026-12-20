export { AnnouncementSync } from './sync.ts';
export { discoverTushare, downloadOriginal } from './sources.ts';
import { createHash, randomUUID } from 'node:crypto';
import { lstat, mkdir, open, readFile, readdir, realpath, rename, rm, writeFile } from 'node:fs/promises';
import { basename, isAbsolute, join } from 'node:path';
import type {
  EffectiveResearchPlan, FilingDocument, FilingJob, FilingMetadata, FilingParseResult, FilingResponse, FilingScope,
} from '@finagent/core';
import { parseFilingPdf } from './pdf.ts';
import { retrieve } from '../retrieval/path.ts';
import { validateSearch } from './validation.ts';
import { identifier, reject, safeCode, validateCommand, validateMetadata, visibleFrom } from './validation.ts';

const digest = (value: string | Uint8Array) => createHash('sha256').update(value).digest('hex');
const uuid = new RegExp(identifier.pattern!);
const lifetime = 15 * 60_000;
const limit = 32 * 1024 * 1024;
interface Selection {
  path: string;
  identity: string;
  name: string;
  bytes: number;
  expires: number;
}
interface Task {
  job: FilingJob;
  meta: FilingMetadata;
  choice?: Selection;
  controller: AbortController;
}
interface Entry { document: FilingDocument; indexHash: string }

const identity = (s: { dev: number; ino: number; mtimeMs: number; ctimeMs: number; size: number }) =>
  [s.dev, s.ino, s.mtimeMs, s.ctimeMs, s.size].join(':');

async function select(path: string): Promise<Selection> {
  if (!isAbsolute(path) || /^[\\/]{2}/.test(path) || !/\.pdf$/i.test(path)) reject();
  const stat = await lstat(path);
  const canonical = await realpath(path);
  if (!stat.isFile() || stat.isSymbolicLink() || /^[\\/]{2}/.test(canonical)) reject('FILING_DENIED');
  if (stat.size > limit) reject('FILING_PDF_TOO_LARGE');
  return { path: canonical, identity: identity(stat), name: basename(path), bytes: stat.size, expires: Date.now() + lifetime };
}

async function readSelected(choice: Selection) {
  if (choice.expires <= Date.now()) reject('FILING_EXPIRED');
  const current = await select(choice.path);
  if (choice.identity !== current.identity) reject('FILING_EXPIRED');
  const handle = await open(choice.path, 'r');
  try {
    if (identity(await handle.stat()) !== choice.identity) reject('FILING_EXPIRED');
    const bytes = Buffer.alloc(choice.bytes);
    const result = await handle.read(bytes);
    if (result.bytesRead !== choice.bytes || identity(await handle.stat()) !== choice.identity) reject('FILING_EXPIRED');
    return bytes;
  } finally { await handle.close(); }
}

function visible(d: FilingDocument, scope: FilingScope) {
  return d.symbol === scope.symbol && (scope.cutoffMs === undefined || visibleFrom(d.published) <= scope.cutoffMs);
}

/** Single owner per profile. Only the main process supplies file paths. */
export class FilingStore {
  private readonly choices = new Map<string, Selection>();
  private readonly tasks = new Map<string, Task>();
  private queue = Promise.resolve();
  private writes: Promise<unknown> = Promise.resolve();
  private closed = false;

  constructor(private readonly root: string, private readonly parse = parseFilingPdf) {}

  private exclusive<T>(work: () => Promise<T>) {
    const result = this.writes.then(work);
    this.writes = result.catch(() => {});
    return result;
  }

  private prune() {
    for (const [ticket, file] of this.choices) if (file.expires <= Date.now()) this.choices.delete(ticket);
    for (const [id, task] of this.tasks) {
      if (task.job.state === 'parsing' || task.job.state === 'queued') continue;
      if (task.choice && task.choice.expires <= Date.now()) delete task.choice;
      if (this.tasks.size >= 48) this.tasks.delete(id);
    }
  }

  async authorize(paths: string[]) {
    this.prune();
    if (this.closed || paths.length > 12 || paths.length + this.choices.size > 48) reject('FILING_LIMIT');
    try {
      const files = await Promise.all(paths.map(select));
      return files.map(file => {
        const ticket = randomUUID();
        this.choices.set(ticket, file);
        return { ticket, name: file.name, bytes: file.bytes };
      });
    } catch (error) { reject(safeCode(error)); }
  }

  async command(input: unknown): Promise<FilingResponse> {
    try {
      if (this.closed) reject('FILING_DENIED');
      const cmd = validateCommand(input);
      this.prune();
      switch (cmd.action) {
        case 'release':
          for (const ticket of cmd.tickets) this.choices.delete(ticket);
          return {};
        case 'import': {
          const { symbol, published, period, ticket } = cmd;
          const meta = { symbol, published, period };
          validateMetadata(meta);
          const choice = this.choices.get(ticket);
          if (!choice) reject('FILING_EXPIRED');
          if (this.tasks.size >= 48) reject('FILING_LIMIT');
          this.choices.delete(ticket);
          const job: FilingJob = { id: randomUUID(), symbol, name: choice.name, state: 'queued', page: 0, total: 0 };
          const task = { job, choice, meta, controller: new AbortController() };
          this.tasks.set(job.id, task);
          this.enqueue(task);
          return { job: { ...job } };
        }
        case 'retry':
        case 'cancel': {
          const task = this.tasks.get(cmd.jobId);
          if (!task) reject('FILING_NOT_FOUND');
          if (cmd.action === 'cancel') {
            if (['queued', 'parsing'].includes(task.job.state)) {
              task.controller.abort();
              task.job.state = 'cancelled';
            }
          } else {
            if (!task.choice) reject('FILING_EXPIRED');
            if (!['failed', 'cancelled'].includes(task.job.state)) reject('FILING_BUSY');
            task.controller = new AbortController();
            Object.assign(task.job, { state: 'queued', page: 0, total: 0, error: undefined });
            this.enqueue(task);
          }
          return { job: { ...task.job } };
        }
        case 'list':
          return await this.exclusive(async () => {
            const { documents, unreadableEntries } = await this.documents();
            return {
              documents: documents.filter(d => visible(d, cmd)), unreadableEntries,
              jobs: cmd.cutoffMs === undefined ? Array.from(this.tasks.values())
                .filter(t => t.meta.symbol === cmd.symbol).map(t => ({ ...t.job })).reverse() : [],
            };
          });
        case 'delete':
          return await this.exclusive(async () => {
            await this.entry(cmd.documentId, cmd);
            await rm(join(this.root, cmd.documentId), { recursive: true });
            for (const [id, task] of this.tasks) {
              if (task.job.documentId === cmd.documentId) this.tasks.delete(id);
            }
            return {};
          });
        case 'open':
        case 'correct':
          return await this.exclusive(async () => {
            const { document, index, bytes } = await this.load(cmd.documentId, cmd);
            const target = cmd.action === 'open' ? cmd.segmentId : undefined;
            const page = target ? index.segments.find(s => s.id === target)?.page : cmd.page ?? 1;
            if (!page || !index.pages[page - 1]) reject('FILING_NOT_FOUND');
            if (cmd.action === 'correct') {
              const paragraph = index.segments.reduce((n, s) => s.page === page ? Math.max(n, s.paragraph) : n, 0) + 1;
              index.segments.push({
                id: randomUUID(), manual: true, page, paragraph, bounds: { ...cmd.bounds }, kind: 'paragraph',
                printedPage: cmd.printedPage ?? index.pages[page - 1].printedPage, unit: cmd.unit, text: cmd.text.trim(),
              });
              document.segmentCount = index.segments.length;
              await this.saveIndex(join(this.root, document.id), document, index);
            }
            return { document, page, pages: index.pages, segments: index.segments.filter(s => s.page === page),
              ...(cmd.action === 'open' && cmd.includeBytes && { bytes: new Uint8Array(bytes) }) };
          });
      }
    } catch (error) { reject(safeCode(error)); }
  }

  private enqueue(task: Task) {
    const { job, choice, controller: { signal }, meta } = task;
    this.queue = this.queue.then(async () => {
      if (signal.aborted || !choice) return;
      try {
        job.state = 'parsing';
        const bytes = await readSelected(choice);
        const result = await this.ingest(bytes, { ...meta, name: choice.name, source: 'local' }, signal,
          (page, total) => { if (!signal.aborted) Object.assign(job, { page, total }); });
        if (signal.aborted || task.controller.signal !== signal) return;
        job.state = result.duplicate ? 'duplicate' : 'ready';
        job.documentId = result.document.id;
        job.page = job.total = result.document.pageCount;
        delete task.choice;
      } catch (error) {
        if (!signal.aborted) {
          job.error = safeCode(error);
          job.state = 'failed';
        }
      }
    });
  }

  async ingest(bytes: Uint8Array,
    meta: FilingMetadata & Pick<FilingDocument, 'name' | 'source' | 'announcementId' | 'previousId'>,
    signal: AbortSignal, onProgress?: (page: number, total: number) => void) {
    validateMetadata(meta);
    signal.throwIfAborted();
    const hash = digest(bytes);
    const sameCompany = async () => (await this.documents()).documents.filter(d => d.symbol === meta.symbol);
    const duplicate = async (docs: FilingDocument[]) => {
      const document = docs.find(d => d.hash === hash);
      if (!document) return;
      if (meta.source === 'local' && (document.published !== meta.published || document.period !== meta.period)) reject('FILING_CONFLICT');
      await this.load(document.id, meta);
      signal.throwIfAborted();
      return { document, duplicate: true };
    };
    // Avoid parsing large duplicates. Recheck under the write lock in case
    // another source published the same bytes while the parser was running.
    const existing = await this.exclusive(async () => duplicate(await sameCompany()));
    if (existing) return existing;
    const index = await this.parse(bytes, { signal, onProgress });
    return this.exclusive(async () => {
      const docs = await sameCompany();
      const match = await duplicate(docs);
      if (match) return match;
      signal.throwIfAborted();
      const previous = meta.source === 'local' ? docs.find(d => d.period === meta.period && d.name === meta.name)
        : docs.find(d => d.id === meta.previousId && d.published < meta.published);
      const document: FilingDocument = {
        ...meta, id: randomUUID(), hash, bytes: bytes.length, importedAt: Date.now(),
        pageCount: index.pages.length, segmentCount: index.segments.length, warnings: index.warnings,
        access: 'local-only', previousId: previous?.id,
      };
      const staging = join(this.root, '.' + document.id);
      await mkdir(staging, { mode: 0o700 });
      try {
        await writeFile(join(staging, 'raw.pdf'), bytes, { mode: 0o600 });
        await this.saveIndex(staging, document, index);
        signal.throwIfAborted();
        await rename(staging, join(this.root, document.id));
        if (signal.aborted) {
          await rm(join(this.root, document.id), { recursive: true });
          signal.throwIfAborted();
        }
        return { document, duplicate: false };
      } catch (error) {
        await rm(staging, { force: true, recursive: true });
        throw error;
      }
    });
  }

  /** The caller supplies a main-process plan. Do not expose this snapshot over IPC. */
  async readSources(plan: EffectiveResearchPlan) {
    const { symbol, filingRefs, allowedSources } = plan.request;
    if (!filingRefs?.length || !allowedSources.includes('company')) return [];
    return this.exclusive(() => this.snapshots({ symbol, cutoffMs: plan.cutoffMs }, filingRefs.map(ref => ref.documentId)));
  }

  /** Main process only. Re-open the signed index and raw bytes under the same scope on every scan. */
  async trackingSources(symbol: string, cutoffMs: number, authorized: ReadonlySet<string>) {
    return this.exclusive(async () => {
      const scope = { symbol, cutoffMs };
      const docs = (await this.documents()).documents.filter(d => visible(d, scope) &&
        (d.source === 'local' || authorized.has(d.id)));
      return this.snapshots(scope, docs.map(d => d.id));
    });
  }

  /** Local, explicitly invoked tool. No transcript or model can request a path. */
  async search(input: unknown, authorize?: (query: import('@finagent/core').FilingQuery) =>
    Promise<import('../retrieval/decisions.ts').Decide | null>) {
    const request = validateSearch(input);
    if (request.decisionRoute && !authorize) reject('FILING_DENIED');
    const decide = request.decision && authorize ? await authorize(request) : undefined;
    return this.exclusive(async () => retrieve(request, await this.snapshots(request, request.documentIds), { decide }));
  }

  private async snapshots(scope: FilingScope, ids: string[]) {
    const sources = [];
    for (const id of new Set(ids)) {
      try {
        const { document, index, indexHash } = await this.load(id, scope);
        sources.push({ document, segments: index.segments, version: digest(JSON.stringify([
          document.hash, indexHash, document.symbol, document.period, document.published,
        ])) });
      } catch { /* Deleted, denied and unknown IDs are indistinguishable. */ }
    }
    return sources;
  }

  async assertReferences(plan: EffectiveResearchPlan) {
    const { symbol, filingRefs, allowedSources } = plan.request;
    if (!filingRefs?.length) return;
    if (!allowedSources.includes('company')) reject('FILING_DENIED');
    try {
      await this.exclusive(async () => {
        for (const id of new Set(filingRefs.map(r => r.documentId))) {
          const { index } = await this.load(id, { symbol, cutoffMs: plan.cutoffMs });
          if (filingRefs.some(r => r.documentId === id && !index.segments.some(s => s.id === r.segmentId))) reject('FILING_NOT_FOUND');
        }
      });
    } catch (error) { reject(safeCode(error)); }
  }

  private async documents() {
    await mkdir(this.root, { recursive: true, mode: 0o700 });
    if (!(await lstat(this.root)).isDirectory()) reject('FILING_DENIED');
    const docs: FilingDocument[] = [];
    let unreadableEntries = 0;
    for (const dir of await readdir(this.root, { withFileTypes: true })) {
      if (!dir.isDirectory() || !uuid.test(dir.name)) continue;
      try { docs.push((await this.entry(dir.name)).document); }
      catch { unreadableEntries++; }
    }
    return { documents: docs.sort((a, b) => b.importedAt - a.importedAt), unreadableEntries };
  }

  private async entry(id: string, scope?: FilingScope): Promise<Entry> {
    if (!uuid.test(id)) reject();
    const dir = join(this.root, id);
    try {
      if (!(await lstat(this.root)).isDirectory() || !(await lstat(dir)).isDirectory()) reject();
      const file = join(dir, 'metadata.json');
      if (!(await lstat(file)).isFile()) reject();
      const entry: Entry = JSON.parse(await readFile(file, 'utf8'));
      if (entry.document.id !== id || !/^[a-f0-9]{64}$/.test(entry.indexHash) ||
          (scope && !visible(entry.document, scope))) reject();
      validateMetadata(entry.document);
      if (entry.document.access !== 'local-only' || !/^[a-f0-9]{64}$/.test(entry.document.hash) ||
          typeof entry.document.name !== 'string' || !Array.isArray(entry.document.warnings)) reject();
      return entry;
    } catch { reject('FILING_NOT_FOUND'); }
  }

  private async load(id: string, scope: FilingScope) {
    const { document, indexHash } = await this.entry(id, scope);
    const raw = join(this.root, id, 'raw.pdf');
    const file = join(this.root, id, indexHash + '.json');
    const stat = await lstat(raw);
    if (!stat.isFile() || stat.size !== document.bytes || stat.size > limit || !(await lstat(file)).isFile()) reject();
    const bytes = await readFile(raw);
    const json = await readFile(file, 'utf8');
    if (digest(bytes) !== document.hash || digest(json) !== indexHash) reject('FILING_CONFLICT');
    return { document, bytes, indexHash, index: JSON.parse(json) as FilingParseResult };
  }

  private async saveIndex(dir: string, document: FilingDocument, index: FilingParseResult) {
    const json = JSON.stringify(index);
    const indexHash = digest(json);
    await writeFile(join(dir, indexHash + '.json'), json, { mode: 0o600, flag: 'wx' });
    const temp = join(dir, randomUUID() + '.tmp');
    await writeFile(temp, JSON.stringify({ document, indexHash }), { mode: 0o600 });
    await rename(temp, join(dir, 'metadata.json'));
    for (const file of await readdir(dir)) {
      if (/^[a-f0-9]{64}\.json$/.test(file) && file !== indexHash + '.json') await rm(join(dir, file));
    }
  }

  idle() { return this.queue; }
  dispose() {
    this.closed = true;
    for (const task of this.tasks.values()) task.controller.abort();
    this.choices.clear();
    this.tasks.clear();
  }
}
