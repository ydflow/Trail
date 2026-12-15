import { createHash } from 'node:crypto';
import { lstat, open, type FileHandle } from 'node:fs/promises';
import { isAbsolute } from 'node:path';
import { z } from 'zod';
import { createCodeError } from '../agent/errors.ts';
import type { TushareService } from '../providers/tushare/service.ts';

export interface NoticeQuery { symbol: string; from: string; through: string; page: number }
export interface Notice { id: string; title: string; published: string; annDate?: string; url?: string; period?: string }
export interface NoticePage { rows: Notice[]; hasMore: boolean }

const day = z.string().date();
const malformed = () => createCodeError('PARSE_FAILURE', 'Invalid announcement response.');
const cancelled = () => createCodeError('ABORTED', 'Announcement request cancelled.');
const sha256 = (value: string | Uint8Array) => createHash('sha256').update(value).digest('hex');

/** Only the original, direct static PDF address from anns_d. No path or provider fallback. */
export function normalizeOriginalURL(value: unknown): string | undefined {
  if (typeof value !== 'string') return;
  const match = /^https?:\/\/static\.cninfo\.com\.cn\/finalpage\/(\d{4}-\d{2}-\d{2})\/\d{1,32}\.[Pp][Dd][Ff]$/.exec(value);
  if (!match || !day.safeParse(match[1]).success) return;
  return value.replace(/^http:/, 'https:');
}

function reportPeriod(title: string, published: string) {
  const report = /((?:19|20)\d\d)年(第一季度|一季度|第1季度|半年度|半年|中期|第三季度|三季度|第3季度|年度)?报(?:告)?(?:摘要)?(?:[（(][^()（）]*[)）])?$/.exec(title.replace(/\s/g, ''));
  if (!report) return;
  const kind = report[2] ?? '年度';
  const end = report[1] + (/一|1/.test(kind) ? '-03-31' : /三|3/.test(kind) ? '-09-30' : /半|中/.test(kind) ? '-06-30' : '-12-31');
  if (end <= published) return end;
}

function normalizeTitle(value: unknown) {
  if (typeof value !== 'string' || !value.trim() || value.length > 512 || /\p{Cc}/u.test(value)) throw malformed();
  return value.trim();
}

// anns_d rec_time is the Shanghai publication time. 00:00:00 is the vendor's
// sentinel for missing precision, so preserve the calendar date in that case.
function publishedTime(date: string, clock: unknown): string {
  if (clock == null || clock === '') return date;
  if (typeof clock !== 'string') throw malformed();
  const m = /^(?:(\d{4}-\d{2}-\d{2})[ T])?((?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d)(?:\.0+)?$/.exec(clock);
  if (!m || (m[1] && !day.safeParse(m[1]).success)) throw malformed();
  return m[2] === '00:00:00' ? date : (m[1] ?? date) + 'T' + m[2];
}

export async function discoverTushare(service: TushareService, input: NoticeQuery, signal: AbortSignal): Promise<NoticePage> {
  const entries = await service.announcements(input, signal);
  if (signal.aborted) throw cancelled();
  // No page parameter exists for anns_d. A saturated response must not advance the cursor.
  if (entries.length >= 2000) throw malformed();
  const rows = entries.map(item => {
    if (item.ts_code !== input.symbol || typeof item.ann_date !== 'string' || !/^\d{8}$/.test(item.ann_date)) throw malformed();
    const date = item.ann_date.replace(/^(\d{4})(\d\d)(\d\d)$/, '$1-$2-$3');
    if (!day.safeParse(date).success || date < input.from || date > input.through) throw malformed();
    const title = normalizeTitle(item.title);
    const published = publishedTime(date, item.rec_time);
    const url = normalizeOriginalURL(item.url);
    const id = url ? url.slice(url.lastIndexOf('/') + 1, -4) : 'ts-' + sha256(JSON.stringify([input.symbol, date, title]));
    const period = reportPeriod(title, published);
    return { id, title, published, ...(published.slice(0, 10) !== date && { annDate: date }),
      ...(url && { url }), ...(period && { period }) };
  });
  return { rows, hasMore: false };
}

const tooLarge = () => createCodeError('FILING_PDF_TOO_LARGE', 'Original exceeds the PDF size limit.');
const denied = () => createCodeError('PERMISSION_DENIED', 'Access to this announcement is not allowed.');
const ioFailure = () => createCodeError('FILING_IO', 'Cannot access the local transfer.');
const maxBytes = 32 * 1024 * 1024;

function offline(signal: AbortSignal, timeout: AbortSignal) {
  return signal.aborted ? cancelled() : timeout.aborted
    ? createCodeError('TIMEOUT', 'Announcement request timed out.')
    : createCodeError('NETWORK_ERROR', 'Announcement service unavailable.');
}
async function checkResponse(response: Response, signal: AbortSignal, timeout: AbortSignal) {
  if (response.ok && response.body && !response.redirected && !signal.aborted && !timeout.aborted) return;
  await response.body?.cancel().catch(() => {});
  if (signal.aborted || timeout.aborted) throw offline(signal, timeout);
  if (response.status === 401) throw createCodeError('AUTH_EXPIRED', 'Check the announcement connection.');
  if (response.status === 429) throw createCodeError('RATE_LIMITED', 'Announcement request limit reached.');
  if (response.redirected || response.status >= 300 && response.status < 400 || response.status === 403) throw denied();
  throw offline(signal, timeout);
}

function responseReader(response: Response, signal: AbortSignal) {
  const stream = response.body!.getReader();
  const cancel = () => stream.cancel().catch(() => {});
  signal.addEventListener('abort', cancel, { once: true });
  if (signal.aborted) void cancel();
  return {
    read: () => stream.read(),
    close: () => {
      signal.removeEventListener('abort', cancel);
      return cancel();
    },
  };
}

async function local<T>(operation: Promise<T>) {
  return operation.catch(() => { throw ioFailure(); });
}
async function privateFile(path: string) {
  const stat = await lstat(path).catch((error: NodeJS.ErrnoException) => {
    if (error.code !== 'ENOENT') throw ioFailure();
  });
  if (!stat) return local(open(path, 'wx+', 0o600));
  if (!stat.isFile() || stat.nlink !== 1) throw ioFailure();
  const file = await local(open(path, 'r+'));
  const current = await file.stat().catch(() => null);
  if (!current || !current.isFile() || current.ino !== stat.ino || current.dev !== stat.dev || current.nlink !== 1) {
    await file.close().catch(() => {});
    throw ioFailure();
  }
  return file;
}

function validator(value: string | null) {
  if (value && (/^"[\x21\x23-\x7e]{1,160}"$/.test(value) ||
      (value.endsWith(' GMT') && new Date(value).toUTCString() === value))) return value;
}
const partSchema = z.object({
  origin: z.string(), tag: z.string(), total: z.number().int().max(maxBytes).positive().optional(),
  count: z.number().int().positive().max(maxBytes), hash: z.string(),
});
async function checkpoint(file: FileHandle, sidecar: FileHandle, origin: string) {
  const metaSize = (await local(sidecar.stat())).size;
  if (!metaSize || metaSize > 1024) return;
  const text = await local(sidecar.readFile('utf8'));
  let raw: unknown;
  try { raw = JSON.parse(text); } catch { return; }
  const state = partSchema.safeParse(raw);
  if (!state.success) return;
  const { tag, total, count, hash } = state.data;
  if (state.data.origin !== origin || !validator(tag) || (total && count >= total)) return;
  const size = (await local(file.stat())).size;
  if (size < count || size > maxBytes) return;
  const bytes = Buffer.alloc(count);
  if ((await local(file.read(bytes, 0, count, 0))).bytesRead === count && sha256(bytes) === hash) {
    return { tag, total, bytes };
  }
}

function transferInfo(response: Response, saved: Awaited<ReturnType<typeof checkpoint>>) {
  const headers = response.headers;
  const encoding = headers.get('content-encoding');
  const rawLength = headers.get('content-length');
  if ((encoding && encoding !== 'identity') || (rawLength !== null && !/^\d+$/.test(rawLength))) throw malformed();
  const length = rawLength !== null ? Number(rawLength) : undefined;
  if (length && length > maxBytes) throw tooLarge();
  const tag = validator(headers.get('etag')) ?? validator(headers.get('last-modified'));
  if (response.status === 200 && !headers.has('content-range')) return { offset: 0, total: length, tag };
  const match = /^bytes (\d+)-(\d+)\/(\d+)$/.exec(headers.get('content-range') ?? '');
  if (!saved || response.status !== 206 || !match || tag !== saved.tag) throw malformed();
  const total = Number(match[3]), offset = saved.bytes.length;
  if (total > maxBytes) throw tooLarge();
  if (offset !== Number(match[1]) || total !== Number(match[2]) + 1 || total <= offset ||
      (saved.total && total !== saved.total) || (length != null && length !== total - offset)) throw malformed();
  return { offset, total, tag: saved.tag };
}

/** The synchronizer owns both private files and removes them after successful
 * ingestion or revocation. A changed validator must never join two revisions. */
export async function downloadOriginal(url: string, partialPath: string, signal: AbortSignal): Promise<Uint8Array> {
  const address = normalizeOriginalURL(url);
  if (!address || !isAbsolute(partialPath) || !partialPath.endsWith('.part') || /^[\\/]{2}/.test(partialPath)) throw denied();
  if (signal.aborted) throw cancelled();
  const origin = sha256(address);
  const timeout = AbortSignal.timeout(45_000);
  const active = AbortSignal.any([signal, timeout]);
  const fail = () => { throw offline(signal, timeout); };
  const file = await privateFile(partialPath);
  let meta: FileHandle | undefined;
  let reader: ReturnType<typeof responseReader> | undefined;
  try {
    meta = await privateFile(partialPath + '.meta');
    const saved = await checkpoint(file, meta, origin);
    const headers: Record<string, string> = { Accept: 'application/pdf', 'Accept-Encoding': 'identity' };
    if (saved) {
      headers.Range = 'bytes=' + saved.bytes.length + '-';
      headers['If-Range'] = saved.tag;
    }
    if (active.aborted) fail();
    const response = await fetch(address, {
      method: 'GET', credentials: 'omit', redirect: 'manual', headers, signal: active,
    }).catch(fail);
    if (response.status === 416 || response.status === 412) await local(meta.truncate(0));
    await checkResponse(response, signal, timeout);
    reader = responseReader(response, active);
    await local(meta.truncate(0));
    const { offset, total, tag } = transferInfo(response, saved);
    await local(file.truncate(offset));
    const digest = createHash('sha256');
    if (saved && offset) digest.update(saved.bytes);
    let count = offset, last = offset;
    const snapshot = async () => {
      if (!tag || !count || count === total) return;
      const state = JSON.stringify({ origin, tag, total, count, hash: digest.copy().digest('hex') });
      await local(meta!.truncate(0));
      await local(meta!.write(state, 0, 'utf8'));
      last = count;
    };
    try {
      while (true) {
        const chunk = await reader.read().catch(fail);
        if (active.aborted) fail();
        if (chunk.done) break;
        const data = chunk.value;
        if (count + data.byteLength > maxBytes) throw tooLarge();
        if (total != null && count + data.byteLength > total) throw malformed();
        const { bytesWritten } = await local(file.write(data, 0, data.byteLength, count));
        if (bytesWritten !== data.byteLength) throw ioFailure();
        digest.update(data);
        count += bytesWritten;
        if (count - last >= 1024 * 1024) await snapshot();
      }
      if (total != null && count !== total) fail();
    } catch (error) {
      await snapshot();
      throw error;
    }
    const bytes = await local(file.readFile());
    if (active.aborted) fail();
    if (bytes.length !== count || sha256(bytes) !== digest.digest('hex') ||
        !/%PDF-\d\.\d/.test(bytes.subarray(0, 1024).toString('latin1'))) throw malformed();
    return bytes;
  } finally {
    await reader?.close();
    await meta?.close().catch(() => {});
    await file.close().catch(() => {});
  }
}
