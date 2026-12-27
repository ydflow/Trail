import { describe, expect, it } from 'bun:test';
import { createServer } from 'node:http';
import { once } from 'node:events';
import type { AddressInfo } from 'node:net';
import { createMem0Memory } from './mem0-memory';

const baseUrl = 'http://127.0.0.1:8888';
const profileId = 'synthetic-profile';

describe('self-hosted Mem0 explicit notes', () => {
  it('sends the OSS request shapes, scopes operations, and confirms deletion', async () => {
    const entries = new Map<string, { id: string; memory: string; user_id: string }>();
    let sequence = 0;
    const methods: string[] = [];
    const calls: Array<{ key?: string; url: URL; body: Record<string, any> }> = [];
    const server = createServer(async (req, res) => {
      const url = new URL(req.url!, baseUrl);
      const chunks = [];
      for await (const chunk of req) chunks.push(chunk);
      const body = JSON.parse(Buffer.concat(chunks).toString() || '{}');
      calls.push({ key: req.headers['x-api-key'] as string, url, body });
      methods.push(req.method!);
      let reply: unknown;
      if (url.pathname === '/memories' && req.method === 'POST') {
        const row = { id: `note-${++sequence}`, memory: body.messages[0].content, user_id: body.user_id };
        entries.set(row.id, row);
        reply = { results: [{ id: row.id, memory: row.memory, event: 'ADD' }] };
      } else if (url.pathname === '/search' || url.pathname === '/memories') {
        const owner = url.searchParams.get('user_id') ?? body.filters?.user_id;
        reply = { results: [...entries.values()].filter((row) => row.user_id === owner) };
      } else {
        const id = url.pathname.split('/').pop()!;
        reply = req.method === 'GET' ? entries.get(id) ?? null : { message: 'Memory deleted successfully' };
        if (req.method === 'DELETE') entries.delete(id);
      }
      res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(reply));
    });
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    try {
      const options = { baseUrl: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, apiKey: 'fixture-key', profileId };
      const memory = createMem0Memory(options);
      const other = createMem0Memory({ ...options, profileId: 'fixture-b' });
      expect(memory.enabled).toBe(true);
      await memory.remember('DEMO', '  Red circle  ');
      await memory.remember('OTHER', 'Blue square');
      await other.remember('DEMO', 'Green triangle');
      const scope = calls[0].body.user_id;
      expect(calls[0].body).toEqual({ messages: [{ role: 'user', content: 'Red circle' }], user_id: scope, infer: false });
      expect(new Set(calls.map((call) => call.body.user_id)).size).toBe(3);
      expect(scope).not.toContain(profileId);
      expect(await createMem0Memory(options).list(' demo ')).toEqual([{ id: 'note-1', text: 'Red circle' }]);
      expect(calls[3].url.searchParams.get('user_id')).toBe(scope);
      expect(await memory.search('demo', 'x'.repeat(1100))).toEqual([{ id: 'note-1', text: 'Red circle' }]);
      expect(calls[4].body).toEqual({ query: 'x'.repeat(1000), filters: { user_id: scope }, top_k: 3 });
      await expect(memory.forget('DEMO', 'note-2')).rejects.toThrow('not found');
      await expect(memory.forget('DEMO', 'note-3')).rejects.toThrow('not found');
      await expect(memory.forget('DEMO', 'missing')).rejects.toThrow('not found');
      expect(methods).not.toContain('DELETE');
      await memory.forget('DEMO', 'note-1');
      expect(methods.slice(-2)).toEqual(['GET', 'DELETE']);
      expect(await memory.list('DEMO')).toEqual([]);
      expect(entries.size).toBe(2);
      expect(calls.every((call) => call.key === 'fixture-key')).toBe(true);
    } finally {
      server.closeAllConnections();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });

  it('keeps unconfigured and non-loopback endpoints offline', async () => {
    let called = false;
    const fetch = async () => { called = true; throw new Error(); };
    for (const url of [undefined, 'https://memory.example', 'file:///test', 'http://localhost.example',
      'http://user@localhost', 'http://localhost/nested', 'http://localhost/?q=x']) {
      const memory = createMem0Memory({ profileId, baseUrl: url, fetch });
      expect(memory.enabled).toBe(false);
      await expect(memory.list('DEMO')).rejects.toThrow('disabled');
    }
    expect(createMem0Memory({ baseUrl, profileId: '' }).enabled).toBe(false);
    expect(createMem0Memory({ baseUrl: 'http://[::1]:8888', profileId }).enabled).toBe(true);
    expect(called).toBe(false);
  });

  it('accepts secure loopback origins and caps the list at 1000 even for oversized pages', async () => {
    const memory = createMem0Memory({ profileId, baseUrl: 'https://127.0.0.1:8888', fetch: async (url) => {
      expect(url.origin).toBe('https://127.0.0.1:8888');
      expect(url.searchParams.get('top_k')).toBe('1000');
      const results = Array.from({ length: 1001 }, (_, id) => ({
        user_id: url.searchParams.get('user_id'), id: String(id), memory: '界'.repeat(id ? 1 : 2000),
      }));
      return Response.json({ results });
    } });
    const notes = await memory.list('600519.SH');
    expect(notes).toHaveLength(1000);
    expect(notes[0].text).toHaveLength(2000);
    expect(notes.at(-1)?.id).toBe('999');
  });

  it('rejects invalid notes and IDs before contacting the server', async () => {
    let called = false;
    const memory = createMem0Memory({ baseUrl, profileId, fetch: async () => { called = true; throw new Error(); } });
    await expect(memory.remember('DEMO', '   ')).rejects.toThrow('1–2000');
    await expect(memory.remember('DEMO', 'a'.repeat(2001))).rejects.toThrow('1–2000');
    await expect(memory.list('')).rejects.toThrow('symbol');
    await expect(memory.forget('DEMO', '../memories')).rejects.toThrow('ID');
    expect(called).toBe(false);
  });

  it('truncates search queries to 1000 code points without splitting surrogate pairs', async () => {
    const queries: string[] = [];
    const memory = createMem0Memory({ baseUrl, profileId, fetch: async (_url, init) => {
      queries.push(JSON.parse(String(init.body)).query);
      return Response.json({ results: [] });
    } });
    const exact = 'a'.repeat(999) + '🔎';
    await memory.search('DEMO', exact);
    await memory.search('DEMO', `${exact}b`);
    await memory.search('DEMO', '𠮷'.repeat(1001));
    await memory.search('DEMO', '研'.repeat(1001));
    expect(queries).toEqual([exact, exact, '𠮷'.repeat(1000), '研'.repeat(1000)]);
    await expect(memory.search('DEMO', ' \n\u3000 ')).rejects.toThrow('search query is required');
    expect(queries).toHaveLength(4);
  });

  it('refuses absent/foreign owners and unconfirmed writes', async () => {
    const memory = createMem0Memory({ baseUrl, profileId, fetch: async () => Response.json({
      results: [{ id: 'note-1', memory: 'Synthetic example', user_id: 'wrong' }],
    }) });
    await expect(memory.list('DEMO')).rejects.toThrow('scoped');
    await expect(memory.search('DEMO', 'circle')).rejects.toThrow('scoped');
    await expect(memory.remember('DEMO', 'Synthetic example')).rejects.toThrow('confirm');
  });

  it('bounds recalled notes and configures a deadline while keeping remote errors private', async () => {
    const memory = createMem0Memory({ baseUrl, profileId, fetch: async (_url, init) => {
      expect(init.redirect).toBe('error');
      expect(init.signal).toBeInstanceOf(AbortSignal);
      const body = JSON.parse(String(init.body));
      const results = Array.from({ length: 6 }, (_, index) => ({
        id: `fixture-${index}`, memory: 'Blue square', user_id: body.filters.user_id,
      }));
      return Response.json({ results });
    } });
    expect(await memory.search('DEMO', 'square')).toHaveLength(3);
    const failing = createMem0Memory({ baseUrl, profileId, fetch: async () => {
      throw new Error('synthetic-sensitive-detail');
    } });
    await expect(failing.list('DEMO')).rejects.toThrow(/^Local Mem0 request failed\.$/);
  });

  it('cancels an oversized streamed response even without a Content-Length header', async () => {
    let cancelled = false;
    const memory = createMem0Memory({ baseUrl, profileId, fetch: async () => new Response(new ReadableStream({
      pull(controller) { controller.enqueue(new Uint8Array(70 * 1024)); },
      cancel() { cancelled = true; },
    })) });
    await expect(memory.search('DEMO', 'circle')).rejects.toThrow('Local Mem0 request failed.');
    expect(cancelled).toBe(true);
  });
});
