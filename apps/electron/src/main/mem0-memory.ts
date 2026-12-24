import { createHash } from 'node:crypto';

export interface Mem0MemoryOptions {
  baseUrl?: string;
  apiKey?: string;
  profileId: string;
  fetch?: (url: URL, init: RequestInit) => Promise<Response>;
}

export interface Mem0Note {
  id: string;
  text: string;
}

function loopbackOrigin(baseUrl?: string): string | undefined {
  if (!baseUrl) return undefined;
  try {
    const url = new URL(baseUrl);
    const local = url.hostname === 'localhost' || url.hostname === '[::1]' || /^127(?:\.\d{1,3}){3}$/.test(url.hostname);
    if (!local || !['http:', 'https:'].includes(url.protocol)) return undefined;
    if (url.username || url.password || url.pathname !== '/' || url.search || url.hash) return undefined;
    return url.origin;
  } catch {
    return undefined;
  }
}

function partition(profileId: string, symbol: string): string {
  const normalized = typeof symbol === 'string' ? symbol.trim().toUpperCase() : '';
  if (!/^[A-Z0-9][A-Z0-9.^:_-]{0,63}$/.test(normalized)) throw new Error('A valid research symbol is required.');
  const digest = createHash('sha256').update(JSON.stringify([profileId, normalized])).digest('hex');
  return `trail-v1-${digest}`;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function validId(value: unknown): value is string {
  return typeof value === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(value);
}

function results(value: unknown): unknown[] {
  if (!isRecord(value) || !Array.isArray(value.results)) throw new Error('Invalid Mem0 response.');
  return value.results;
}

function readNotes(value: unknown, userId: string, limit: number): Mem0Note[] {
  return results(value).slice(0, limit).map((row) => {
    if (!isRecord(row) || row.user_id !== userId || !validId(row.id) ||
        typeof row.memory !== 'string' || !row.memory.trim() || row.memory.length > 2000) {
      throw new Error('Invalid scoped Mem0 response.');
    }
    return { id: row.id, text: row.memory };
  });
}

async function readJson(response: Response, maxBytes: number): Promise<unknown> {
  if (!response.body) throw new Error('Empty response.');
  const reader = response.body.getReader();
  let size = 0;
  const chunks: Uint8Array[] = [];
  try {
    if (Number(response.headers.get('content-length')) > maxBytes) throw new Error('Response too large.');
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maxBytes) throw new Error('Response too large.');
      chunks.push(value);
    }
  } catch (error) {
    await reader.cancel().catch(() => {});
    throw error;
  } finally {
    reader.releaseLock();
  }
  return JSON.parse(Buffer.concat(chunks, size).toString('utf8'));
}

/** Adapter for the self-hosted Mem0 FastAPI server (server/main.py), using explicit notes only. */
export function createMem0Memory(options: Mem0MemoryOptions) {
  const origin = loopbackOrigin(options.baseUrl);
  const enabled = Boolean(origin && options.profileId?.trim());
  const fetchRequest = options.fetch ?? globalThis.fetch;

  async function request(path: string, method: 'GET' | 'POST' | 'DELETE', body?: unknown, maxBytes = 128 * 1024): Promise<unknown> {
    if (!enabled || !origin) throw new Error('Local Mem0 memory is disabled.');
    const headers: Record<string, string> = { Accept: 'application/json' };
    if (options.apiKey) headers['X-API-Key'] = options.apiKey;
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    try {
      const response = await fetchRequest(new URL(path, origin), {
        method,
        headers,
        body: body === undefined ? undefined : JSON.stringify(body),
        redirect: 'error',
        signal: AbortSignal.timeout(path === '/search' ? 1800 : 8000),
      });
      if (!response.ok) {
        await response.body?.cancel();
        throw new Error();
      }
      return await readJson(response, maxBytes);
    } catch {
      // Upstream and transport errors may include note text, queries, or credentials.
      throw new Error('Local Mem0 request failed.');
    }
  }

  return {
    enabled,
    async remember(symbol: string, text: string): Promise<void> {
      const userId = partition(options.profileId, symbol);
      const note = typeof text === 'string' ? text.trim() : '';
      if (!note || note.length > 2000) throw new Error('A note must contain 1–2000 characters.');
      const saved = results(await request('/memories', 'POST', {
        messages: [{ role: 'user', content: note }],
        user_id: userId,
        infer: false,
      }));
      if (saved.length !== 1 || !isRecord(saved[0]) || !validId(saved[0].id) ||
          saved[0].event !== 'ADD' || saved[0].memory !== note) {
        throw new Error('Mem0 did not confirm the requested note.');
      }
    },
    async list(symbol: string): Promise<Mem0Note[]> {
      const userId = partition(options.profileId, symbol);
      const query = new URLSearchParams({ user_id: userId, top_k: '1000' });
      // This OSS endpoint caps top_k at 1000 and has no pagination. Deletion uses GET by ID below.
      return readNotes(await request(`/memories?${query}`, 'GET', undefined, 16 * 1024 * 1024), userId, 1000);
    },
    async search(symbol: string, query: string): Promise<Mem0Note[]> {
      const userId = partition(options.profileId, symbol);
      const text = typeof query === 'string' ? Array.from(query.trim()).slice(0, 1000).join('') : '';
      if (!text) throw new Error('A memory search query is required.');
      return readNotes(await request('/search', 'POST', {
        query: text, filters: { user_id: userId }, top_k: 3,
      }), userId, 3);
    },
    async forget(symbol: string, id: string): Promise<void> {
      const userId = partition(options.profileId, symbol);
      if (!validId(id)) throw new Error('Invalid memory ID.');
      const path = `/memories/${id}`;
      // DELETE by ID has no upstream scope parameter. Verify the stored owner before issuing it.
      const current = await request(path, 'GET');
      if (!isRecord(current) || current.id !== id || current.user_id !== userId) {
        throw new Error('Note was not found in this research scope.');
      }
      const deleted = await request(path, 'DELETE');
      if (!isRecord(deleted) || typeof deleted.message !== 'string') throw new Error('Invalid Mem0 deletion response.');
    },
  };
}
