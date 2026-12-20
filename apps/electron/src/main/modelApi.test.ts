import { expect, test } from 'bun:test';
import { once } from 'node:events';
import { createServer, type IncomingHttpHeaders } from 'node:http';
import type { AddressInfo } from 'node:net';
import { modelApis } from '@finagent/core';
import { checkRemoteModel, detectBase, inferApi, listRemoteModels, modelTransport, readCompletion,
  validateConfig, validateDraft } from './modelApi.ts';
import { researchModel } from './researchAccess.ts';

const apiKey = 'synthetic-local-only';
const input = { name: 'lab', displayName: 'Lab', baseUrl: 'https://relay.example/v1', api: 'auto', apiKey,
  models: [{ id: 'm', name: 'Local' }] };
type Frame = { path: string; method: string; headers: IncomingHttpHeaders; body: Record<string, unknown> };

async function local(reply: (frame: Frame) => unknown, run: (base: string, calls: Frame[]) => Promise<void>) {
  const calls: Frame[] = [];
  const server = createServer(async (req, res) => {
    let raw = '';
    for await (const part of req) raw += part;
    const frame = { path: req.url!, method: req.method!, headers: req.headers, body: JSON.parse(raw || '{}') };
    calls.push(frame);
    const result = reply(frame);
    if (typeof result === 'number') return res.writeHead(result, { location: '/redirected' }).end(apiKey);
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify(result));
  }).listen(0, '127.0.0.1');
  await once(server, 'listening');
  try {
    await run('http://127.0.0.1:' + (server.address() as AddressInfo).port, calls);
  } finally {
    server.closeAllConnections();
    server.close();
  }
}

test('normalizes transport URLs without dropping a gateway prefix', () => {
  expect(inferApi('https://api.openai.com/v1')).toBe('openai-responses');
  expect(inferApi('https://generativelanguage.googleapis.com/v1beta/openai')).toBe('openai-completions');
  expect(inferApi('https://relay.example/v1/chat/completions')).toBe('openai-completions');
  expect(inferApi('https://relay.example/v1/messages')).toBe('anthropic-messages');
  expect(inferApi('https://generativelanguage.googleapis.com/v1beta')).toBe('google-generative-ai');
  for (const [suffix, api, expected] of [
    ['/v1/chat/completions/', 'openai-completions', '/v1'],
    ['/team/v1/responses', 'openai-responses', '/team/v1'],
    ['/team/v1/messages', 'anthropic-messages', '/team'],
    ['/team/v1beta/models/gem:generateContent', 'google-generative-ai', '/team/v1beta'],
  ] as const) {
    expect(detectBase('https://relay.example' + suffix, api)).toBe('https://relay.example' + expected);
  }
  const config = validateConfig({ ...input, endpoints: { 'anthropic-messages': 'https://relay.example/claude/v1' } });
  expect(modelTransport(config, { ...input.models[0], api: 'anthropic-messages' })).toEqual({
    api: 'anthropic-messages', baseUrl: 'https://relay.example/claude',
  });
});

test('does not pass stored credentials to another origin or accept unsafe overrides', () => {
  expect(validateDraft({ ...input, apiKey: undefined }, input).apiKey).toBe(apiKey);
  expect(() => validateDraft({ ...input, apiKey: undefined, baseUrl: 'https://other.example' }, input))
    .toThrow(expect.objectContaining({ code: 'REENTER_KEY' }));
  expect(validateDraft({ ...input, baseUrl: 'https://other.example' }, { ...input, headers: { 'x-private': apiKey } }).headers)
    .toEqual({});
  for (const baseUrl of ['http://other.example', 'https://x:y@relay.example', 'https://relay.example?key=secret',
    'file:///config', 'https://relay.example/#token']) expect(() => validateDraft({ ...input, baseUrl })).toThrow();
  expect(() => validateDraft({ ...input, endpoints: { 'openai-responses': 'https://other.example' } })).toThrow();
  for (const [name, value] of [['Host', 'other'], ['X-API-Key', 'abc'], ['X-Test', 'a\nb'], ['X-Test', '!example']]) {
    expect(() => validateDraft({ ...input, headers: { [name]: value } })).toThrow();
  }
  for (const models of [[], [...input.models, ...input.models], [{ id: '../m', name: 'X' }],
    [{ id: 'm', name: 'X', maxTokens: 5, contextWindow: 4 }]]) {
    expect(() => validateConfig({ ...input, models })).toThrow();
  }
});

test('Anthropic catalog uses an authenticated paginated GET and merges repeated IDs', async () => {
  await local(({ path }) => path === '/v1/models'
    ? { data: [{ id: 'one', display_name: 'One' }], has_more: true, last_id: 'one' }
    : { data: [{ id: 'one' }, { id: 'two' }], has_more: false }, async (baseUrl, calls) => {
    const draft = validateDraft({ ...input, baseUrl: baseUrl + '/v1/messages' });
    const result = await listRemoteModels(draft, true, AbortSignal.timeout(2000));
    expect(result.models?.map(m => m.name)).toEqual(['One', 'two']);
    expect(calls.map(c => c.path)).toEqual(['/v1/models', '/v1/models?after_id=one']);
    for (const { method, headers } of calls) {
      expect(method).toBe('GET');
      expect(headers['x-api-key']).toBe(apiKey);
      expect(headers['anthropic-version']).toBe('2023-06-01');
    }
  });
});

test('Gemini pagination, capabilities and token metadata survive a refresh', async () => {
  await local(({ path }) => path === '/v1beta/models'
    ? { models: [{ name: 'models/embed', supportedGenerationMethods: ['embedContent'] }], nextPageToken: 'next' }
    : { models: [{ name: 'models/gem', displayName: 'Gem', supportedGenerationMethods: ['generateContent'],
      inputTokenLimit: 50000, outputTokenLimit: 8000 }] }, async (base, calls) => {
    const draft = validateDraft({ ...input, baseUrl: base + '/v1beta' });
    const result = await listRemoteModels(draft, true, AbortSignal.timeout(2000));
    expect(calls.map(c => c.path)).toEqual(['/v1beta/models', '/v1beta/models?pageToken=next']);
    expect(calls.every(c => c.headers['x-goog-api-key'] === apiKey && !c.headers.authorization)).toBe(true);
    expect(result.models).toMatchObject([{ id: 'gem', name: 'Gem', contextWindow: 50000, maxTokens: 8000, kind: 'chat' },
      { id: 'embed', kind: 'embedding' }]);
  });
});

test('only retry missing routes, never follow redirects, return errors without key echoes', async () => {
  for (const [result, code] of [[401, 'MODEL_HTTP_401'], [429, 'MODEL_HTTP_429'], [307, 'MODEL_NETWORK'],
    [{ data: [{ id: 'model', name: apiKey }] }, 'MODEL_BAD_RESPONSE'], [{ data: [{ id: 'private-tenant' }] }, 'MODEL_BAD_RESPONSE']] as const) {
    await local(() => result, async (baseUrl, calls) => {
      const draft = validateDraft({ ...input, baseUrl, headers: { 'X-Tenant': 'private-tenant' } });
      await expect(listRemoteModels(draft, true, AbortSignal.timeout(2000))).rejects.toMatchObject({ code });
      expect(calls.length).toBe(1);
    });
  }
  await local(({ path }) => path === '/api/v1/models' ? ['a', 'a', 'b'] : 404, async (base, calls) => {
    const draft = validateDraft({ ...input, baseUrl: base + '/api' });
    const result = await listRemoteModels(draft, true, AbortSignal.timeout(2000));
    expect(calls.every(c => c.method === 'GET' && c.headers.authorization === 'Bearer ' + apiKey)).toBe(true);
    expect(result.baseUrl).toBe(base + '/api/v1');
    expect(result.models?.map(m => m.id)).toEqual(['a', 'b']);
  });
});

test('finds a relay catalog beside /v1 without dropping its completion version', async () => {
  await local(({ path }) => path === '/gateway/models' ? { data: ['local'] } : 404, async (base, calls) => {
    const baseUrl = base + '/gateway/v1';
    const result = await listRemoteModels(validateDraft({ ...input, baseUrl }), true, AbortSignal.timeout(2000));
    expect(calls.map(c => c.path)).toEqual(['/gateway/v1/models', '/gateway/models']);
    expect(result.baseUrl).toBe(baseUrl);
  });
});

test('confirmed probes and scoped research roles use all four wire formats, without tools or hidden reasoning', async () => {
  const text = '{"focus":"market.quote","assessment":"supports"}';
  await local(({ path }) => {
    if (path === '/v1/chat/completions') return { choices: [{ message: { content: text } }] };
    if (path === '/v1/responses') return { status: 'completed', output: [{ type: 'message', content: [{ type: 'output_text', text }] }] };
    if (path === '/v1/messages') return { content: [{ type: 'thinking', text: 'hidden' }, { type: 'text', text }] };
    if (path === '/v1beta/models/m:generateContent') return {
      candidates: [{ content: { parts: [{ thought: true, text: 'hidden' }, { text }] }, finishReason: 'STOP' }],
    };
    return 404;
  }, async (base, calls) => {
    const draft = validateDraft({ ...input, baseUrl: base + '/v1', headers: { 'X-Group': 'group-a' } });
    const result = await checkRemoteModel(draft, 'm', true, AbortSignal.timeout(3000));
    expect(result.tests?.map(r => r.ok)).toEqual([true, true, true, true]);
    expect(calls.every(f => JSON.stringify(f.body).includes('Reply only OK.'))).toBe(true);
    expect(JSON.stringify(result)).not.toContain(apiKey);
    for (const api of modelApis) {
      const model = { provider: draft.name, api, id: 'm', baseUrl: detectBase(base + '/v1', api) };
      const adapter = researchModel(model, apiKey, draft.headers)!;
      expect(await adapter.run('report', adapter.identity, 'public facts')).toBe(text);
      const latest = calls.at(-1)!;
      expect(JSON.stringify(latest.body)).toContain('public facts');
      expect(JSON.stringify(latest.body)).toContain('Read-only research role report');
      expect(latest.body).not.toHaveProperty('tools');
      expect(latest.headers['x-group']).toBe('group-a');
      expect(latest.headers[api === 'anthropic-messages' ? 'x-api-key' :
        api === 'google-generative-ai' ? 'x-goog-api-key' : 'authorization']).toContain(apiKey);
      const changed = researchModel(model, apiKey, { 'x-group': 'group-b' })!;
      await expect(changed.run('report', adapter.identity, 'private')).rejects.toMatchObject({ code: 'RESEARCH_PLAN_CHANGED' });
    }
    expect(calls).toHaveLength(8);
  });
});

test('truncated completions never enter research', async () => {
  for (const [api, data] of [
    ['openai-responses', { status: 'incomplete', output_text: 'partial' }],
    ['google-generative-ai', { candidates: [{ finishReason: 'MAX_TOKENS', content: { parts: [{ text: 'partial' }] } }] }],
    ['anthropic-messages', { stop_reason: 'max_tokens', content: [{ type: 'text', text: 'partial' }] }],
  ] as const) {
    await expect(readCompletion(api, Response.json(data))).rejects.toMatchObject({ code: 'MODEL_BAD_RESPONSE' });
  }
});
