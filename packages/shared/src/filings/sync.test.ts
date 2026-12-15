import { afterEach, expect, test } from 'bun:test';
import { mkdtemp, rm, writeFile, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { FilingStore } from './index';
import { AnnouncementSync } from './sync';
import type { Notice, NoticeQuery } from './sources';

const symbol = '600519.SH';
const enable = { action: 'enable', source: 'tushare', symbol, from: '2026-10-01', consent: true, allowHostedPdf: true };
const refresh = { action: 'refresh', symbol };
const dirs: string[] = [];
afterEach(async () => {
  for (const dir of dirs.splice(0)) await rm(dir, { recursive: true, force: true });
});

function notice(id: string, published: string, title = '公司2026年第三季度报告'): Notice {
  return { id, published, title, url: 'https://static.cninfo.com.cn/finalpage/' + published.slice(0, 10) + '/' + id + '.PDF' };
}

async function setup() {
  let now = Date.parse('2026-10-31T12:00+08:00');
  const dir = await mkdtemp(join(tmpdir(), 'trail-notices-'));
  dirs.push(dir);
  const store = new FilingStore(join(dir, 'filings'), async () => ({
    pages: [{ page: 1, width: 20, height: 10, status: 'needs_review' }], segments: [], warnings: [],
  }));
  const calls: NoticeQuery[] = [];
  const files: string[] = [];
  const options = {
    now: () => now,
    connections: async () => ({ tushare: 'ready' } as const),
    discover: async (_source: string, input: NoticeQuery, _signal: AbortSignal) => {
      calls.push(input);
      return { rows: [notice('1225000001', '2026-10-30')], hasMore: false };
    },
    download: async (url: string, _path: string, _signal: AbortSignal): Promise<Uint8Array> => {
      files.push(url);
      return Buffer.from(url);
    },
    confirm: async () => true,
  };
  const create = () => new AnnouncementSync(join(dir, 'announcements'), store, options);
  return { dir, store, calls, files, options, create, advance: (ms = 10_000) => { now += ms; } };
}

test('per-symbol consent, overlapping window, late corrections, duplicate content, re-open and deletion tombstones', async () => {
  const { store, calls, files, options, create, advance } = await setup();
  const sync = create();
  await expect(sync.command(refresh)).rejects.toThrow();
  await expect(sync.command({ ...enable, consent: false })).rejects.toThrow();
  await expect(sync.command({ ...enable, source: 'unavailable' })).rejects.toThrow();
  expect(calls).toHaveLength(0);
  const first = await sync.command(enable);
  expect(first.added).toBe(1);
  await expect(sync.command(refresh)).rejects.toMatchObject({ code: 'RATE_LIMITED' });
  advance();
  const again = await create().command(refresh);
  expect(again.duplicates).toBe(1);
  expect(again.added).toBe(0);
  expect(files).toHaveLength(1);
  expect(calls[1].from).toBe('2026-10-24');
  const orig = first.items[0];
  const correction = notice('1225000002', '2026-10-31T10:00:00', '公司2026年第三季度报告（修订版）');
  const late = notice('1225000003', '2026-10-26', '晚到公告');
  const repost = notice('1225000004', '2026-10-31', '同源转载');
  const previous = options.download;
  options.discover = async () => ({ rows: [repost, correction, late], hasMore: false });
  options.download = async (url, path, signal) => previous(url === repost.url ? files[0] : url, path, signal);
  advance();
  const result = await sync.command(refresh);
  expect(result.added).toBe(2);
  expect(result.items).toHaveLength(3);
  expect(result.duplicates).toBe(1);
  expect(result.items.find(i => i.id === correction.id)?.previousId).toBe(orig.documentId);
  const list = await store.command({ action: 'list', symbol });
  expect(list.documents).toHaveLength(3);
  await store.command({ action: 'delete', symbol, documentId: orig.documentId });
  advance();
  const after = await sync.command(refresh);
  expect(after.items.find(i => i.id === orig.id)?.state).toBe('deleted');
  expect((await store.command({ action: 'list', symbol })).documents).toHaveLength(2);
});

test('a failed download resumes on restart without advancing the failed page', async () => {
  const { options, create, advance, calls } = await setup();
  let attempt = 0;
  options.download = async (_, path) => {
    if (!attempt++) {
      await writeFile(path, 'half');
      throw Object.assign(new Error('sensitive provider output'), { code: 'NETWORK_ERROR' });
    }
    expect(await readFile(path, 'utf8')).toBe('half');
    return Buffer.from('complete');
  };
  const failure = await create().command(enable);
  expect(failure.error).toBe('NETWORK_ERROR');
  expect(JSON.stringify(failure)).not.toContain('sensitive');
  expect(failure.lastSuccess).toBeUndefined();
  advance();
  expect((await create().command(refresh)).added).toBe(1);
  expect(calls[0]).toEqual(calls[1]);
});

test('background polling requires consent, respects deadlines and stops on expired credentials', async () => {
  const { options, create, advance, calls } = await setup();
  const sync = create();
  await sync.tick();
  expect(calls).toHaveLength(0);
  await sync.command(enable);
  await sync.tick();
  expect(calls).toHaveLength(1);
  advance(6 * 3600_000);
  options.discover = async () => { throw Object.assign(new Error(), { code: 'AUTH_EXPIRED' }); };
  await sync.tick();
  const expired = await sync.command({ action: 'status', symbol });
  expect(expired.error).toBe('AUTH_EXPIRED');
  expect(expired.enabled).toBeFalse();
  await expect(sync.command(refresh)).rejects.toThrow();
});

test('revocation interrupts a download and never imports the pending PDF', async () => {
  const { options, create, store } = await setup();
  let started!: () => void;
  const wait = new Promise<void>(resolve => { started = resolve; });
  options.download = (_, __, signal) => new Promise((_, reject) => {
    signal.addEventListener('abort', reject);
    started();
  });
  const sync = create();
  const pending = sync.command(enable);
  await wait;
  const off = await sync.command({ action: 'revoke', symbol });
  expect(off.enabled).toBeFalse();
  expect((await pending).enabled).toBeFalse();
  expect((await store.command({ action: 'list', symbol })).documents).toHaveLength(0);
});

test('unknown exchanges, invalid grants and native refusal never trigger discovery', async () => {
  const { options, calls, create } = await setup();
  const sync = create();
  await expect(sync.command({ ...enable, symbol: '600519.SZ' })).rejects.toThrow();
  await expect(sync.command({ ...enable, through: '2026-09-30' })).rejects.toThrow();
  await expect(sync.command({ ...enable, from: '2026-10-32' })).rejects.toThrow();
  await expect(sync.command({ ...enable, url: 'https://example.com' })).rejects.toThrow();
  options.confirm = async () => false;
  await expect(sync.command(enable)).rejects.toThrow();
  expect(calls).toHaveLength(0);
});

test('paged backlog respects the 12-file budget, persists progress and overlaps the previous day', async () => {
  const { options, create, files, calls, advance } = await setup();
  const records = Array.from({ length: 13 }, (_, i) => notice(String(1225000120 + i), '2026-10-27'));
  options.discover = async (_, input) => {
    calls.push(input);
    return { rows: input.page === 1 ? records : [], hasMore: input.page === 1 };
  };
  const a = await create().command(enable);
  expect(a.added).toBe(12);
  expect(a.items.filter(i => i.state === 'pending')).toHaveLength(1);
  advance();
  expect((await create().command(refresh)).added).toBe(1);
  advance();
  await create().command(refresh);
  expect(calls.map(q => q.page)).toEqual([1, 1, 2]);
  expect(files).toHaveLength(13);
  advance(86400_000);
  await create().command(refresh);
  expect(calls.at(-1)).toMatchObject({ from: '2026-10-24', through: '2026-11-01', page: 1 });
});

test('a revised publication can arrive before its original and unsupported entries can gain a valid URL', async () => {
  const { options, create, advance } = await setup();
  const corrected = notice('1225000012', '2026-10-30', '公司2026年第三季度报告（更正后）');
  const earlier = notice('1225000011', '2026-10-29');
  options.discover = async () => ({ rows: [corrected, { ...earlier, url: undefined }], hasMore: false });
  const first = await create().command(enable);
  expect(first.items.some(i => i.state === 'unsupported')).toBeTrue();
  options.discover = async () => ({ rows: [corrected, earlier], hasMore: false });
  advance();
  const next = await create().command(refresh);
  expect(next.items).toHaveLength(2);
  expect(next.items[0].previousId).toBe(next.items[1].documentId);
});

test('replacing the connection revokes even the scheduled refresh after restart', async () => {
  const { create, calls, advance } = await setup();
  const sync = create();
  await sync.command(enable);
  await sync.revokeSource('tushare');
  advance(86_400_000);
  const next = create();
  await next.tick();
  expect(calls).toHaveLength(1);
  expect((await next.command({ action: 'status', symbol })).enabledSymbols).toEqual([]);
});

test('catalog consent never fetches a PDF, including on restart, until separate approval', async () => {
  const { create, files, advance, calls } = await setup();
  const catalog = { ...enable, allowHostedPdf: false };
  await expect(create().command({ ...enable, allowHostedPdf: undefined })).rejects.toMatchObject({ code: 'INVALID_INPUT' });
  const initial = await create().command(catalog);
  expect(initial.items[0].state).toBe('link_only');
  expect(initial.added).toBe(0);
  expect(initial.allowHostedPdf).toBeFalse();
  expect(JSON.stringify(initial)).not.toContain('https:');
  advance();
  const repeated = await create().command(refresh);
  expect(repeated.items).toHaveLength(1);
  expect(repeated.duplicates).toBe(1);
  advance(6 * 3600_000);
  await create().tick();
  expect(calls).toHaveLength(3);
  expect(files).toHaveLength(0);
  advance();
  const full = await create().command(enable);
  expect(full.added).toBe(1);
  expect(full.items).toHaveLength(1);
  expect(full.items[0].state).toBe('ready');
  expect(files).toHaveLength(1);
});

test('switching to a catalog prevents retry of a prior failed transfer', async () => {
  const { create, options, advance, files } = await setup();
  const download = options.download;
  options.download = async () => { throw Object.assign(new Error(), { code: 'TIMEOUT' }); };
  expect((await create().command(enable)).error).toBe('TIMEOUT');
  options.download = download;
  advance();
  await create().command({ ...enable, allowHostedPdf: false });
  advance();
  const catalog = await create().command(refresh);
  expect(catalog.items[0]).toMatchObject({ state: 'link_only' });
  expect(catalog.items[0].error).toBeUndefined();
  expect(files).toHaveLength(0);
});

test('unreadable state on another stock cannot leave working authorizations active', async () => {
  const { dir, create, advance, calls } = await setup();
  const sync = create();
  await sync.command(enable);
  const path = join(dir, 'announcements', '000001.SZ.json');
  await writeFile(path, '{');
  await expect(sync.revokeSource('tushare')).rejects.toMatchObject({ code: 'FILING_IO' });
  expect(await readFile(path, 'utf8')).toBe('{');
  advance(86_400_000);
  await create().tick();
  expect(calls).toHaveLength(1);
  expect((await create().command({ action: 'status', symbol })).enabled).toBeFalse();
});

test('a malformed original does not block later disclosures or the next window', async () => {
  const { create, options, advance, calls } = await setup();
  const bad = notice('1225000001', '2026-10-29');
  const good = notice('1225000002', '2026-10-30');
  options.discover = async (_, input) => {
    calls.push(input);
    return { rows: [bad, good], hasMore: false };
  };
  options.download = async url => {
    if (url === bad.url) throw new Error('FILING_PDF_INVALID');
    return Buffer.from(url);
  };
  const first = await create().command(enable);
  expect(first.added).toBe(1);
  expect(first.items[1]).toMatchObject({ state: 'failed', error: 'FILING_PDF_INVALID' });
  expect(first.items[0].state).toBe('ready');
  advance();
  options.download = async url => Buffer.from(url);
  expect((await create().command(refresh)).added).toBe(1);
  expect(calls[1].from).toBe('2026-10-24');
});

test('closing the app keeps the approved scope, current page and partial file', async () => {
  const { create, options, advance, calls } = await setup();
  let started!: () => void;
  const wait = new Promise<void>(resolve => { started = resolve; });
  options.download = async (_, path, signal) => {
    await writeFile(path, 'partial');
    return new Promise((_, reject) => {
      signal.addEventListener('abort', reject);
      started();
    });
  };
  const sync = create();
  const pending = sync.command(enable);
  await wait;
  sync.dispose();
  await expect(pending).rejects.toMatchObject({ code: 'ABORTED' });
  advance();
  options.download = async (_, path) => {
    expect(await readFile(path, 'utf8')).toBe('partial');
    return Buffer.from('complete');
  };
  expect((await create().command(refresh)).added).toBe(1);
  expect(calls[0]).toEqual(calls[1]);
});

test('missing URL gains a numeric id and a late intermediate revision repairs the chain', async () => {
  const { create, options, advance } = await setup();
  const first = notice('1225000101', '2026-10-26');
  const middle = notice('1225000102', '2026-10-27', first.title + '（更正后）');
  const last = notice('1225000103', '2026-10-28', first.title + '（修订版）');
  const absent = { ...middle, url: undefined, id: 'ts-missing' };
  options.discover = async () => ({ rows: [first, absent, last], hasMore: false });
  const initial = await create().command(enable);
  expect(initial.items[0].previousId).toBe(initial.items[2].documentId);
  advance();
  options.discover = async () => ({ rows: [middle, absent], hasMore: false });
  const next = await create().command(refresh);
  expect(next.items).toHaveLength(3);
  expect(next.items[0].previousId).toBe(next.items[1].documentId);
  expect(next.items[1].previousId).toBe(next.items[2].documentId);
});

test('tracking only receives originals within a current, enabled grant', async () => {
  const { store, create, advance } = await setup();
  const sync = create();
  const data = await sync.command(enable);
  const ids = await sync.trackingIds(symbol);
  expect([...ids]).toEqual([data.items[0]!.documentId!]);
  expect(await store.trackingSources(symbol, Date.parse('2026-10-30T13:00Z'), ids)).toHaveLength(0);
  expect(await store.trackingSources(symbol, Date.parse('2026-10-31T13:00Z'), ids)).toHaveLength(1);
  advance();
  await sync.command({ ...enable, allowHostedPdf: false });
  expect((await sync.trackingIds(symbol)).size).toBe(0);
  await sync.command({ action: 'revoke', symbol });
  expect((await sync.trackingIds(symbol)).size).toBe(0);
});
