import { expect, test, afterEach } from 'bun:test';
import { mkdtemp, writeFile, rm, readdir, truncate } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { FilingParseResult } from '@finagent/core';
import { FilingStore } from './index';

const dirs: string[] = [];
afterEach(async () => {
  for (const path of dirs.splice(0)) await rm(path, { recursive: true, force: true });
});

const bounds = { x: .1, y: 0, width: .2, height: .3 };
const fixture = async (): Promise<FilingParseResult> => ({
  pages: [{ page: 1, width: 100, height: 100, status: 'text' }], warnings: [],
  segments: [{ id: 'p1', text: '原文', page: 1, kind: 'paragraph', paragraph: 1, bounds }],
});
const symbol = '600519.SH';
const meta = { symbol, period: '2026-03-31', published: '2026-04-25' };

async function setup() {
  const dir = await mkdtemp(join(tmpdir(), 'filings-'));
  dirs.push(dir);
  const root = join(dir, 'library');
  let parses = 0;
  const store = new FilingStore(root, async () => { parses++; return fixture(); });
  const path = join(dir, '季报.pdf');
  async function ingest(content: string, published = meta.published) {
    await writeFile(path, content);
    const [choice] = await store.authorize([path]);
    expect(JSON.stringify(choice)).not.toContain(dir);
    const input = { action: 'import', ...meta, published, ticket: choice.ticket };
    const { job } = await store.command(input);
    await expect(store.command(input)).rejects.toMatchObject({ code: 'FILING_EXPIRED' });
    await store.idle();
    const { jobs } = await store.command({ action: 'list', symbol });
    return jobs!.find(item => item.id === job!.id)!;
  }
  return { root, path, store, ingest, parses: () => parses };
}

test('authorizes at most twelve PDFs per batch and accepts exactly 32 MiB', async () => {
  const { store, path, parses } = await setup();
  await writeFile(path, '');
  await truncate(path, 32 * 1024 * 1024);
  const batch = Array<string>(12).fill(path);
  const tickets = await store.authorize(batch);
  expect(new Set(tickets.map(t => t.ticket)).size).toBe(12);
  await expect(store.authorize([...batch, path])).rejects.toMatchObject({ code: 'FILING_LIMIT' });
  await truncate(path, 32 * 1024 * 1024 + 1);
  await expect(store.authorize([path])).rejects.toMatchObject({ code: 'FILING_PDF_TOO_LARGE' });
  expect(parses()).toBe(0);
});

test('versions pin the original, corrections append, deletion invalidates even after reimport', async () => {
  const { store, root, ingest, parses } = await setup();
  const { documentId } = await ingest('first');
  expect(documentId).toBeTruthy();
  expect((await ingest('first')).state).toBe('duplicate');
  expect(parses()).toBe(1);
  await ingest('next');
  const lookup = { action: 'open', symbol, documentId, segmentId: 'p1', includeBytes: true };
  const current = new FilingStore(root, fixture);
  expect(Buffer.from((await current.command(lookup)).bytes!).toString()).toBe('first');
  expect((await current.command({ action: 'list', symbol })).documents).toContainEqual(expect.objectContaining({ previousId: documentId }));
  const correction = { action: 'correct', symbol, documentId, text: '校对', page: 1, printedPage: 2, bounds };
  expect((await current.command(correction)).segments).toHaveLength(2);
  expect((await current.command(lookup)).segments![0].text).toBe('原文');
  await expect(current.command({ ...correction, bounds: { ...bounds, x: .9 } })).rejects.toThrow();
  await current.command({ action: 'delete', symbol, documentId });
  expect(await readdir(root)).not.toContain(documentId!);
  expect((await ingest('first')).documentId).not.toBe(documentId);
  await expect(current.command(lookup)).rejects.toMatchObject({ code: 'FILING_NOT_FOUND' });
});

test('no raw paths, invalid dates, swapped files, future evidence, or cross-symbol access', async () => {
  const { store, path, root, ingest } = await setup();
  const { documentId } = await ingest('a');
  const [choice] = await store.authorize([path]);
  const input = { action: 'import', ...meta, ticket: choice.ticket };
  await expect(store.command({ ...input, path })).rejects.toThrow();
  await expect(store.command({ ...input, published: '2026-04-31' })).rejects.toThrow();
  await writeFile(path, 'replaced');
  await store.command(input);
  await store.idle();
  expect((await store.command({ action: 'list', symbol })).jobs!.some(j => j.state === 'failed')).toBeTrue();
  const open = { action: 'open', symbol, documentId };
  await expect(store.command({ ...open, documentId: '../' })).rejects.toThrow();
  await expect(store.command({ ...open, symbol: '000001.SZ' })).rejects.toThrow();
  await expect(store.command({ ...open, cutoffMs: Date.parse('2026-04-25T13:00+08:00') })).rejects.toThrow();
  const assertRef = (segmentId: string, cutoffMs?: number) => store.assertReferences({
    request: { symbol, allowedSources: ['company'], filingRefs: [{ documentId, segmentId }] }, cutoffMs,
  } as Parameters<typeof store.assertReferences>[0]);
  await assertRef('p1');
  await expect(assertRef('unknown')).rejects.toThrow();
  await expect(assertRef('p1', Date.parse('2026-04-25T15:00+08:00'))).rejects.toThrow();
  expect((await store.command({ ...open, cutoffMs: Date.parse('2026-04-26T00:00+08:00') })).page).toBe(1);
  await writeFile(join(root, documentId!, 'raw.pdf'), 'b');
  await expect(store.command(open)).rejects.toThrow();
});

test('one damaged metadata record cannot disable other filings or block new imports', async () => {
  const { root, store, ingest } = await setup();
  const { documentId } = await ingest('a');
  await writeFile(join(root, documentId!, 'metadata.json'), '{');
  const next = await ingest('b');
  const result = await store.command({ action: 'list', symbol });
  expect(result.unreadableEntries).toBe(1);
  expect(result.documents!.map(d => d.id)).toEqual([next.documentId!]);
  await expect(store.command({ action: 'open', symbol, documentId })).rejects.toThrow();
});

test('queue cancellation aborts parsing and a retry is a new attempt with the same grant', async () => {
  const { root, path } = await setup();
  await writeFile(path, 'pdf');
  let attempt = 0;
  let started!: () => void;
  const running = new Promise<void>(resolve => { started = resolve; });
  const store = new FilingStore(root, async (_, options) => {
    if (++attempt > 1) return fixture();
    started();
    return new Promise((_, reject) => options?.signal?.addEventListener('abort', reject));
  });
  const tickets = await store.authorize([path, path]);
  const jobs = await Promise.all(tickets.map(({ ticket }) => store.command({ action: 'import', ...meta, ticket })));
  await running;
  await Promise.all(jobs.map(({ job }) => store.command({ action: 'cancel', jobId: job!.id })));
  await store.idle();
  expect((await store.command({ action: 'list', symbol })).documents).toHaveLength(0);
  await store.command({ action: 'retry', jobId: jobs[0].job!.id });
  await store.idle();
  expect((await store.command({ action: 'list', symbol })).documents).toHaveLength(1);
  expect(attempt).toBe(2);
});

test('read-only search is bound to one profile and checks every read, including previously seen files', async () => {
  const alice = await setup();
  const bob = await setup();
  const { documentId } = await alice.ingest('paper');
  const request = { symbol, documentIds: [documentId!], query: '原文' };
  expect((await alice.store.search(request)).hits[0]?.ref.segmentId).toBe('p1');
  expect((await bob.store.search(request)).hits).toHaveLength(0);
  expect((await alice.store.search({ ...request, symbol: '300750.SZ' })).hits).toHaveLength(0);
  expect((await alice.store.search({ ...request, cutoffMs: Date.parse('2026-04-25T09:00Z') })).hits).toHaveLength(0);
  for (const patch of [{ documentIds: [] }, { query: '  ' }, { root: alice.root }, { domain: 'notes' },
    { documentIds: ['..'] }, { query: 'a'.repeat(2001) }, { cutoffMs: -1 }]) {
    await expect(alice.store.search({ ...request, ...patch })).rejects.toMatchObject({ code: 'FILING_INVALID' });
  }
  await alice.store.command({ action: 'delete', symbol, documentId });
  expect((await alice.store.search(request)).hits).toHaveLength(0);
});

for (const { published, firstVisible } of [
  { published: '2026-04-25', firstVisible: '2026-04-25T23:59:59.999+08:00' },
  { published: '2026-04-25T13:45:08', firstVisible: '2026-04-25T13:45:08+08:00' },
]) {
  test(`visibility switches at the exact disclosure cutoff for ${published}`, async () => {
    const { store, ingest } = await setup();
    const { documentId } = await ingest(`filing-${published}`, published);
    const boundaryMs = Date.parse(firstVisible);
    const open = { action: 'open', symbol, documentId };
    const assertRef = (cutoffMs: number) =>
      store.assertReferences({
        request: { symbol, allowedSources: ['company'], filingRefs: [{ documentId, segmentId: 'p1' }] },
        cutoffMs,
      } as Parameters<typeof store.assertReferences>[0]);

    const before = boundaryMs - 1;
    expect((await store.command({ action: 'list', symbol, cutoffMs: before })).documents).toEqual([]);
    await expect(store.command({ ...open, cutoffMs: before })).rejects.toMatchObject({ code: 'FILING_NOT_FOUND' });
    await expect(assertRef(before)).rejects.toThrow();

    for (const cutoffMs of [boundaryMs, boundaryMs + 1]) {
      const listed = await store.command({ action: 'list', symbol, cutoffMs });
      expect(listed.documents!.map(doc => doc.id)).toEqual([documentId!]);
      const opened = await store.command({ ...open, cutoffMs });
      expect(opened.page).toBe(1);
      await assertRef(cutoffMs);
    }
  });
}
