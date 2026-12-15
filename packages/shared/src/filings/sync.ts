import { createHash } from 'node:crypto';
import { lstat, mkdir, readdir, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { z } from 'zod';
import { isMainlandStockSymbol, type AnnouncementItem, type AnnouncementSource, type AnnouncementStatus } from '@finagent/core';
import { createCodeError } from '../agent/errors.ts';
import { JsonFileStore } from '../storage/json-file-store.ts';
import type { FilingStore } from './index.ts';
import type { Notice, NoticePage, NoticeQuery } from './sources.ts';
import { normalizeOriginalURL } from './sources.ts';
import { validateMetadata } from './validation.ts';

const day = 86_400_000;
const interval = 6 * 3600_000;
const dateAt = (ms: number) => new Date(ms + 8 * 3600_000).toISOString().slice(0, 10);
const shift = (date: string, days: number) => dateAt(Date.parse(date + 'T00:00+08:00') + days * day);
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(s => Number.isFinite(Date.parse(s)) && shift(s, 0) === s);
const symbol = z.string().refine(isMainlandStockSymbol);
const source = z.literal('tushare');
const grant = z.object({ source, from: date, through: date.optional(), allowHostedPdf: z.boolean() }).strict();
type Grant = z.infer<typeof grant>;
const command = z.union([
  grant.extend({ action: z.literal('enable'), symbol, consent: z.literal(true) }),
  z.object({ action: z.enum(['status', 'refresh', 'revoke']), symbol }).strict(),
]);
const checkpoint = z.object({
  grant: grant.optional(),
  enabled: z.boolean(),
  cursor: z.object({ from: date, through: date, page: z.number().int().positive() }).optional(),
  watermark: date.optional(),
  attempted: z.number().optional(),
  lastSuccess: z.number().optional(),
  error: z.string().optional(),
  added: z.number(),
  duplicates: z.number(),
  items: z.array(z.object({
    id: z.string(), source, title: z.string(), published: z.string(),
    state: z.enum(['ready', 'failed', 'pending', 'unsupported', 'deleted', 'link_only']),
    documentId: z.string().uuid().optional(), previousId: z.string().uuid().optional(),
    error: z.string().optional(), url: z.string().optional(), period: date.optional(), annDate: date.optional(),
  })),
});
type Checkpoint = z.infer<typeof checkpoint>;
type RecordItem = Checkpoint['items'][number];
type Options = {
  now?: () => number;
  connections: () => Promise<AnnouncementStatus['connections']>;
  confirm: (request: Grant & { symbol: string }) => Promise<boolean>;
  discover: (source: AnnouncementSource, query: NoticeQuery, signal: AbortSignal) => Promise<NoticePage>;
  download: (url: string, partialPath: string, signal: AbortSignal) => Promise<Uint8Array>;
};
const expired = new Set(['AUTH_EXPIRED', 'PERMISSION_DENIED', 'CONFIG_MISSING', 'TUSHARE_DISABLED']);
function fail(code: string): never { throw createCodeError(code, 'Announcement update unavailable.'); }
const invalidOriginal = new Set(['FILING_PDF_INVALID', 'FILING_PDF_ENCRYPTED', 'FILING_PDF_TOO_LARGE', 'PARSE_FAILURE']);
function codeOf(error: unknown) {
  if (error instanceof Error && invalidOriginal.has(error.message)) return error.message;
  const code = (error as {code?: unknown})?.code;
  if (typeof code === 'string' && (expired.has(code) || /^FILING_[A-Z_]+$/.test(code) ||
      ['RATE_LIMITED', 'NETWORK_ERROR', 'TIMEOUT', 'PARSE_FAILURE', 'ABORTED', 'UNSUPPORTED', 'INVALID_INPUT'].includes(code))) return code;
  return 'FILING_IO';
}

const correction = /[（(【]?(?:更正后?|修订(?:版|稿|后)?|更新后)[）)】]?/g;
const canonical = (title: string) => title.replace(correction, '').replace(/\s/g, '');
function previous(item: RecordItem, records: RecordItem[]) {
  const title = canonical(item.title);
  return records.filter(r => r.documentId && r.documentId !== item.documentId && r.state === 'ready' && r.published < item.published &&
    (r.source === item.source && r.id === item.id || title !== item.title.replace(/\s/g, '') && canonical(r.title) === title))
    .sort((a, b) => b.published.localeCompare(a.published))[0]?.documentId;
}

/** One persisted, explicitly confirmed scope per company. The transport is
 * main-process only. No file path, secret or download URL goes over IPC. */
export class AnnouncementSync {
  private readonly disk: JsonFileStore;
  private readonly now: () => number;
  private readonly revoking = new Set<string>();
  private readonly running = new Map<string, { source?: AnnouncementSource; controller: AbortController; done: Promise<AnnouncementStatus> }>();
  private timer?: ReturnType<typeof setInterval>;
  private closed = false;
  private ticking = false;

  constructor(private readonly root: string, private readonly library: FilingStore, private readonly options: Options) {
    this.disk = new JsonFileStore(root);
    this.now = options.now ?? Date.now;
  }

  private async read(stock: string): Promise<Checkpoint> {
    const data = await this.disk.read<unknown>(stock + '.json', { enabled: false, items: [], added: 0, duplicates: 0 });
    const result = checkpoint.safeParse(data);
    if (!result.success) fail('FILING_IO');
    return result.data;
  }

  async trackingIds(symbol: string) {
    const state = await this.read(symbol);
    const grant = state.grant;
    if (!state.enabled || !grant?.allowHostedPdf || this.revoking.has(symbol) ||
        (await this.options.connections())[grant.source] !== 'ready') return new Set<string>();
    return new Set(state.items.flatMap(item => {
      const date = item.annDate ?? item.published.slice(0,10);
      return item.source === grant.source && item.state === 'ready' && item.documentId &&
        date >= grant.from && date <= (grant.through ?? dateAt(this.now())) ? [item.documentId] : [];
    }));
  }

  private save(stock: string, state: Checkpoint) {
    return this.disk.write(stock + '.json', state);
  }

  private async project(stock: string, state: Checkpoint, syncing = false): Promise<AnnouncementStatus> {
    const docs = await this.library.command({ action: 'list', symbol: stock });
    const active = new Set(docs.documents?.map(doc => doc.id));
    const enabledSymbols: string[] = [];
    for (const code of await this.stocks()) {
      if ((await this.read(code).catch(() => undefined))?.enabled) enabledSymbols.push(code);
    }
    const items: AnnouncementItem[] = [];
    const seen = new Set<string>();
    for (const { url: _url, period: _period, annDate: _date, ...item } of state.items) {
      if (item.documentId) {
        if (seen.has(item.documentId)) continue;
        seen.add(item.documentId);
        if (!active.has(item.documentId)) item.state = 'deleted';
      }
      items.push(item);
    }
    return {
      symbol: stock, enabledSymbols, ...state.grant, connections: await this.options.connections(), enabled: state.enabled,
      state: syncing ? 'syncing' : state.error ? 'error' : state.enabled ? 'idle' : 'off',
      lastSuccess: state.lastSuccess, nextRun: state.enabled && state.attempted != null ? state.attempted + interval : undefined,
      error: state.error, added: state.added, duplicates: state.duplicates,
      items: items.sort((a, b) => b.published.localeCompare(a.published)),
    };
  }

  async command(input: unknown): Promise<AnnouncementStatus> {
    try {
      const parsed = command.safeParse(input);
      if (!parsed.success || this.closed) fail('INVALID_INPUT');
      const cmd = parsed.data;
      const stock = cmd.symbol;
      const active = this.running.get(stock);
      if (cmd.action === 'status') return await this.project(stock, await this.read(stock), !!active);
      if (cmd.action === 'revoke') return await this.revoke(stock);
      if (this.revoking.has(stock)) fail('PERMISSION_DENIED');
      if (active) fail('RATE_LIMITED');
      const controller = new AbortController();
      const scope = cmd.action === 'enable'
        ? { source: cmd.source, from: cmd.from, through: cmd.through, allowHostedPdf: cmd.allowHostedPdf } : undefined;
      const done = this.update(stock, controller.signal, scope).finally(() => this.running.delete(stock));
      this.running.set(stock, { controller, done, source: scope?.source });
      return await done;
    } catch (error) { fail(codeOf(error)); }
  }

  private async revoke(stock: string) {
    if (this.revoking.has(stock)) fail('RATE_LIMITED');
    this.revoking.add(stock);
    try {
      const active = this.running.get(stock);
      if (active) {
        active.controller.abort();
        await active.done.catch(() => {});
      }
      const state = await this.read(stock);
      state.enabled = false;
      delete state.error;
      delete state.cursor;
      await this.save(stock, state);
      await this.clearParts(stock);
      return this.project(stock, state);
    } finally { this.revoking.delete(stock); }
  }

  private async clearParts(stock: string) {
    await rm(join(this.root, stock + '.partial'), { recursive: true, force: true });
  }

  private async update(stock: string, signal: AbortSignal, grant?: Grant) {
    const state = await this.read(stock);
    const today = dateAt(this.now());
    if (!grant && !state.enabled) fail('PERMISSION_DENIED');
    const scope = grant ?? state.grant;
    if (!scope || scope.from > (scope.through ?? today) || (scope.through ?? today) > today) fail('INVALID_INPUT');
    if (state.attempted !== undefined && this.now() - state.attempted < 10_000) fail('RATE_LIMITED');
    const connection = (await this.options.connections())[scope.source];
    if (grant) {
      if (connection !== 'ready') fail(connection === 'disabled' ? 'TUSHARE_DISABLED' : 'CONFIG_MISSING');
      if (!await this.options.confirm({ symbol: stock, ...grant })) fail('PERMISSION_DENIED');
      signal.throwIfAborted();
      await this.clearParts(stock);
      state.grant = grant;
      for (const item of state.items) {
        const listed = item.annDate ?? item.published.slice(0, 10);
        if (!item.url || item.documentId) continue;
        const allowed = grant.allowHostedPdf && listed >= grant.from && listed <= (grant.through ?? today);
        item.state = allowed ? 'pending' : 'link_only';
        delete item.error;
      }
      state.enabled = true;
      delete state.watermark;
      delete state.cursor;
      delete state.lastSuccess;
    }
    state.attempted = this.now();
    state.added = state.duplicates = 0;
    delete state.error;
    try {
      signal.throwIfAborted();
      if (connection !== 'ready') fail(connection === 'disabled' ? 'TUSHARE_DISABLED' : 'CONFIG_MISSING');
      const end = scope.through ?? today;
      // Process at most one month and one provider page per run. Revisit
      // the last week after catch-up to admit late arrivals and revisions.
      const next = state.watermark ? shift(state.watermark, shift(state.watermark, 23) < end ? 1 : -7) : scope.from;
      const from = next < scope.from ? scope.from : next;
      const through = shift(from, 30) < end ? shift(from, 30) : end;
      const window = state.cursor ?? { from, through, page: 1 };
      if (window.from < scope.from || window.through > end || window.from > window.through) fail('INVALID_INPUT');
      state.cursor = window;
      await this.save(stock, state);
      signal.throwIfAborted();
      const page = await this.options.discover(scope.source, { symbol: stock, ...window }, signal);
      signal.throwIfAborted();
      for (const row of page.rows) this.record(stock, state, scope.source, row, window);
      await this.save(stock, state);
      let remaining = 12;
      const downloads = scope.allowHostedPdf ? state.items.slice().sort((a, b) =>
        Number(a.state === 'failed') - Number(b.state === 'failed') || a.published.localeCompare(b.published)) : [];
      for (const item of downloads) {
        const listed = item.annDate ?? item.published.slice(0, 10);
        if (item.source !== scope.source || !item.url || item.documentId || listed < scope.from || listed > end) continue;
        if (remaining === 0) break;
        remaining--;
        signal.throwIfAborted();
        try {
          await this.importItem(stock, state, item, signal);
        } catch (error) {
          item.state = 'failed';
          item.error = signal.aborted ? 'ABORTED' : codeOf(error);
          if (!invalidOriginal.has(item.error)) throw error;
        }
        await this.save(stock, state);
      }
      signal.throwIfAborted();
      // The original can arrive on a later page than its correction. Repair
      // only the relationship, never replace either immutable document.
      for (const item of state.items) {
        if (item.documentId && item.state === 'ready') {
          const prior = previous(item, state.items);
          if (prior && prior !== item.documentId) item.previousId = prior;
        }
      }
      if (!downloads.some(item => item.state === 'pending')) {
        if (page.hasMore) state.cursor = { ...window, page: window.page + 1 };
        else {
          state.watermark = window.through;
          delete state.cursor;
        }
        state.lastSuccess = this.now();
      }
    } catch (error) {
      // A shutdown preserves the last durable checkpoint for a future resume.
      if (signal.aborted && this.closed) fail('ABORTED');
      if (signal.aborted || expired.has(codeOf(error))) {
        state.enabled = false;
        await this.clearParts(stock);
      }
      state.error = signal.aborted ? undefined : codeOf(error);
    }
    await this.save(stock, state);
    return this.project(stock, state);
  }

  private record(stock: string, state: Checkpoint, source: AnnouncementSource, row: Notice, window: Omit<NoticeQuery, 'symbol'>) {
    const { id, title, published, period, annDate } = row;
    const listed = annDate ?? published.slice(0, 10);
    validateMetadata({ symbol: stock, published, period });
    if (!id || id.length > 128 || !title.trim() || title.length > 512 ||
        listed < window.from || listed > window.through) fail('PARSE_FAILURE');
    const url = normalizeOriginalURL(row.url);
    const sameId = state.items.filter(item => item.source === source && item.id === id);
    // A missing URL has a title-based id. Tushare may add the numeric PDF id later.
    const sameListing = (item: RecordItem) => item.source === source && item.title === title &&
      (item.annDate ?? item.published.slice(0, 10)) === listed;
    if (url) {
      state.items = state.items.filter(item => item.state !== 'unsupported' || !(item.id === id || sameListing(item)));
    } else if (state.items.some(item => item.url && sameListing(item))) return;
    const known = sameId.find(item => !url || item.url === url);
    if (known) {
      if (known.documentId || !state.grant?.allowHostedPdf) state.duplicates++;
      return;
    }
    const alias = url && state.items.find(item => item.url === url && item.documentId);
    if (alias) { state.duplicates++; return; }
    state.items.push({ source, id, title, published, annDate, period, url, state: !url ? 'unsupported' : state.grant?.allowHostedPdf ? 'pending' : 'link_only' });
  }

  private async importItem(stock: string, state: Checkpoint, item: RecordItem, signal: AbortSignal) {
    const url = normalizeOriginalURL(item.url);
    if (!url) fail('UNSUPPORTED');
    const dir = join(this.root, stock + '.partial');
    await mkdir(dir, { recursive: true, mode: 0o700 });
    if (!(await lstat(dir)).isDirectory()) fail('FILING_IO');
    const path = join(dir, createHash('sha256').update(url).digest('hex') + '.part');
    const bytes = await this.options.download(url, path, signal);
    signal.throwIfAborted();
    const previousId = previous(item, state.items);
    const result = await this.library.ingest(bytes, {
      symbol: stock, published: item.published, period: item.period, source: item.source,
      announcementId: item.id, name: item.title + '.pdf', previousId,
    }, signal);
    item.documentId = result.document.id;
    item.previousId = result.document.previousId;
    item.state = 'ready';
    delete item.error;
    if (result.duplicate) state.duplicates++;
    else state.added++;
    await Promise.all([path, path + '.meta'].map(file => rm(file, { force: true })));
  }

  private async stocks() {
    const files = await readdir(this.root).catch((error: NodeJS.ErrnoException) => {
      if (error.code === 'ENOENT') return [];
      throw error;
    });
    return files.filter(file => /^\d{6}\.(SH|SZ)\.json$/.test(file)).map(file => file.slice(0, -5));
  }

  async revokeSource(source: AnnouncementSource) {
    for (const active of this.running.values()) active.controller.abort();
    const stocks = new Set([...this.running.keys(), ...await this.stocks()]);
    const results = await Promise.allSettled([...stocks].map(async stock => {
      const state = await this.read(stock);
      if (state.grant?.source === source || this.running.get(stock)?.source === source) await this.revoke(stock);
    }));
    if (results.some(result => result.status === 'rejected')) fail('FILING_IO');
  }

  async tick() {
    if (this.closed || this.ticking) return;
    this.ticking = true;
    try {
      for (const stock of await this.stocks()) {
        if (this.closed || this.running.has(stock)) continue;
        try {
          const state = await this.read(stock);
          if (state.enabled && this.now() >= (state.attempted ?? 0) + interval) {
            await this.command({ action: 'refresh', symbol: stock });
          }
        } catch { /* Isolate unreadable per-company state. */ }
      }
    } finally { this.ticking = false; }
  }

  start() {
    if (this.timer || this.closed) return;
    const tick = () => { void this.tick().catch(() => {}); };
    this.timer = setInterval(tick, 60_000);
    tick();
  }

  dispose() {
    this.closed = true;
    clearInterval(this.timer);
    for (const { controller } of this.running.values()) controller.abort();
  }
}
