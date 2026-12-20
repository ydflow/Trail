import { afterEach, expect, test } from 'bun:test';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { TushareService } from '../providers/tushare/service';
import { discoverTushare, downloadOriginal, normalizeOriginalURL } from './sources';

const input = { symbol: '600519.SH', from: '2026-04-01', through: '2026-04-30', page: 1 };
const signal = new AbortController().signal;
const url = 'https://static.cninfo.com.cn/finalpage/2026-04-25/1234567890.PDF';
const source = (rows: Record<string, unknown>[]) => ({ announcements: async () => rows }) as unknown as TushareService;
const row = { ts_code: input.symbol, ann_date: '20260425', title: '2026年第一季度报告', rec_time: '2026-04-24 20:33:10', url };

test('Tushare retains the true publication clock and treats midnight as date-only', async () => {
  const result = await discoverTushare(source([row, { ...row, url: 'https://other.invalid/file.pdf', rec_time: '2026-04-25 00:00:00' }]), input, signal);
  expect(result.hasMore).toBeFalse();
  expect(result.rows[0]).toMatchObject({ title: row.title, annDate: '2026-04-25', published: '2026-04-24T20:33:10', period: '2026-03-31', url });
  expect(result.rows[1].published).toBe('2026-04-25');
  expect(result.rows[1].url).toBeUndefined();
  expect(result.rows[0].id).not.toBe(result.rows[1].id);
});

test('no silent truncation, invalid dates or mixed issuers', async () => {
  for (const rows of [Array(2000).fill(row), [{ ...row, ann_date: '20260431' }], [{ ...row, ts_code: '000001.SZ' }]]) {
    await expect(discoverTushare(source(rows), input, signal)).rejects.toMatchObject({ code: 'PARSE_FAILURE' });
  }
});

const originalFetch = globalThis.fetch;
const dirs: string[] = [];
afterEach(async () => {
  globalThis.fetch = originalFetch;
  for (const dir of dirs.splice(0)) await rm(dir, { recursive: true, force: true });
});
async function privateFile() {
  const dir = await mkdtemp(join(tmpdir(), 'trail-notices-transfer-'));
  dirs.push(dir);
  return join(dir, 'notice.part');
}
function intercept(reply: (url: string, init: RequestInit) => Response) {
  const requests: RequestInit[] = [];
  globalThis.fetch = (async (url: unknown, init: RequestInit = {}) => {
    requests.push(init);
    return reply(String(url), init);
  }) as typeof fetch;
  return requests;
}

const pdf = Buffer.from('%PDF-1.7\nannouncement\n%%EOF');
const start = pdf.subarray(0, 12);
const headers = { 'content-type': 'application/pdf', etag: '"one"', 'content-length': String(pdf.length) };

async function interrupt(path: string) {
  let partial = false;
  intercept(() => new Response(new ReadableStream({
    pull(controller) {
      if (partial) controller.error(new Error('offline, do not echo'));
      else { partial = true; controller.enqueue(start); }
    },
  }), { headers }));
  await expect(downloadOriginal(url, path, signal)).rejects.toMatchObject({ code: 'NETWORK_ERROR' });
  expect(await readFile(path)).toEqual(start);
}

test('restarts with a verified partial file and a validator, never sending an API credential', async () => {
  const path = await privateFile();
  await interrupt(path);
  const requests = intercept((address, init) => {
    expect(address).toBe(url);
    expect(init).toMatchObject({ method: 'GET', redirect: 'manual', credentials: 'omit' });
    const sent = new Headers(init.headers);
    expect(sent.get('Range')).toBe('bytes=' + start.length + '-');
    expect(sent.get('If-Range')).toBe(headers.etag);
    expect(sent.has('Authorization') || sent.has('Cookie')).toBeFalse();
    return new Response(pdf.subarray(start.length), { status: 206, headers: {
      ...headers, 'content-length': String(pdf.length - start.length),
      'content-range': 'bytes ' + start.length + '-' + (pdf.length - 1) + '/' + pdf.length,
    } });
  });
  expect(Buffer.from(await downloadOriginal(url, path, signal))).toEqual(pdf);
  expect(await readFile(path)).toEqual(pdf);
  expect(requests).toHaveLength(1);
});

test('rejects mismatched ranges and never appends to altered bytes or a fresh response', async () => {
  const path = await privateFile();
  await interrupt(path);
  intercept(() => new Response(pdf, { status: 206, headers: { ...headers, 'content-range': 'bytes 0-26/27' } }));
  await expect(downloadOriginal(url, path, signal)).rejects.toMatchObject({ code: 'PARSE_FAILURE' });
  await interrupt(path);
  intercept(() => new Response(pdf.subarray(start.length), { status: 206, headers: {
    'content-range': 'bytes ' + start.length + '-' + (pdf.length - 1) + '/' + pdf.length,
    etag: 'W/"one"',
  } }));
  await expect(downloadOriginal(url, path, signal)).rejects.toMatchObject({ code: 'PARSE_FAILURE' });
  await interrupt(path);
  await writeFile(path, Buffer.alloc(start.length, 65));
  const requests = intercept(() => new Response(pdf, { headers }));
  expect(Buffer.from(await downloadOriginal(url, path, signal))).toEqual(pdf);
  expect(new Headers(requests[0].headers).has('Range')).toBeFalse();
  await interrupt(path);
  intercept(() => new Response(pdf, { headers: { ...headers, etag: '"two"' } }));
  expect(Buffer.from(await downloadOriginal(url, path, signal))).toEqual(pdf);
});

test('revocation cancels a stalled body after the HTTP headers have arrived', async () => {
  const path = await privateFile();
  const controller = new AbortController();
  let stopped = false;
  intercept(() => new Response(new ReadableStream({
    pull() { setTimeout(() => controller.abort(), 5); },
    cancel() { stopped = true; },
  })));
  await expect(downloadOriginal(url, path, controller.signal)).rejects.toMatchObject({ code: 'ABORTED' });
  expect(stopped).toBeTrue();
}, 1500);

test('original requests reject untrusted destinations, redirects, oversize, incomplete and non-PDF data', async () => {
  const path = await privateFile();
  const calls = intercept(() => new Response('', { status: 302, headers: { location: url } }));
  await expect(downloadOriginal('https://invalid.invalid/123.pdf', path, signal)).rejects.toMatchObject({ code: 'PERMISSION_DENIED' });
  await expect(downloadOriginal(url, path, AbortSignal.abort())).rejects.toMatchObject({ code: 'ABORTED' });
  expect(calls).toHaveLength(0);
  await expect(downloadOriginal(url, path, signal)).rejects.toMatchObject({ code: 'PERMISSION_DENIED' });
  expect(calls).toHaveLength(1);
  intercept(() => new Response('', { headers: { 'content-length': String(32 * 1024 * 1024 + 1) } }));
  await expect(downloadOriginal(url, path, signal)).rejects.toMatchObject({ code: 'FILING_PDF_TOO_LARGE' });
  intercept(() => new Response(start, { headers }));
  await expect(downloadOriginal(url, path, signal)).rejects.toMatchObject({ code: 'NETWORK_ERROR' });
  intercept(() => new Response('not a PDF'));
  await expect(downloadOriginal(url, path, signal)).rejects.toMatchObject({ code: 'PARSE_FAILURE' });
});

test('only direct static PDF links returned by Tushare are eligible for transfer', async () => {
  expect(normalizeOriginalURL(url.replace('https:', 'http:'))).toBe(url);
  const invalid = [
    '/finalpage/2026-04-25/1234567890.PDF', url.replace('static', 'other'),
    'https://www.cninfo.com.cn/new/disclosure/detail?annex=' + encodeURIComponent(url),
    url + '?key=secret', url + '#frag', url.replace('1234567890', '..'),
    url.replace('static', 'static.invalid'), url.replace('2026-04-25', '2026-02-30'), url.replace('static', 'user@static'),
  ];
  const result = await discoverTushare(source(invalid.map(value => ({ ...row, url: value }))), input, signal);
  expect(result.rows).toHaveLength(invalid.length);
  for (const item of result.rows) expect(item.url).toBeUndefined();
});
