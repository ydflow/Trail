import { expect, test } from 'bun:test';
import { createServer, type RequestListener } from 'node:http';
import { once } from 'node:events';
import type { AddressInfo } from 'node:net';
import type { EffectiveResearchPlan } from '@finagent/core';
import { accessDialog, researchModel } from './researchAccess.ts';

test('consent names the destination, original question, distinct files and the maximum paid search calls', () => {
  const decisionRoute = { provider: 'zleap', model: 'Zev-1', origin: 'https://api.zleap.com', revision: 'rev' };
  for (const [decision, probe, calls] of [['single', false, 1], ['multi', false, 3], ['multi', true, 5]] as const) {
    const plan: EffectiveResearchPlan = {
      version: 1, id: 'plan', strategyVersion: 'one', snapshotId: 'snapshot', capabilityIds: [],
      model: { provider: 'local', model: 'local', config: 'test' },
      request: {
        version: 1, symbol: '600519.SH', question: '合同负债下降？', mode: 'quick', timeZone: 'Asia/Shanghai',
        strategyId: 'value', model: 'local', allowedSources: ['company'], options: { decision, probe, decisionRoute },
        filingRefs: ['a', 'b', 'a'].map((documentId, i) => ({ documentId, segmentId: 's' + i })),
        permissions: { portfolio: false, personalNotes: false, externalModel: false },
        budget: { toolCalls: 3, modelCalls: calls + 1 },
      },
    };
    for (const locale of ['zh-CN', 'en-US'] as const) {
      const options = accessDialog(plan, locale);
      expect(options).toMatchObject({ defaultId: 0, cancelId: 0 });
      for (const line of [decisionRoute.origin, 'Zleap · Zev-1', plan.request.symbol, plan.request.question]) {
        expect(options.detail.split('\n')).toContain(line);
      }
      expect(options.detail).toContain(locale === 'zh-CN' ? '2 份原件' : '2 selected files');
      expect(options.detail).toContain(locale === 'zh-CN' ? '最多 ' + calls + ' 次' : 'Up to ' + calls + ' calls');
    }
  }
});

const model = { provider: 'controlled', id: 'isolated', api: 'openai-completions' };
const frame = (delta: object, finish_reason?: string) =>
  'data: ' + JSON.stringify({ choices: [{ index: 0, delta, finish_reason }] }) + '\r\n\r\n';

async function withGateway(handler: RequestListener, run: (baseUrl: string) => Promise<void>) {
  const server = createServer(handler).listen(0, '127.0.0.1');
  await once(server, 'listening');
  try {
    await run('http://127.0.0.1:' + (server.address() as AddressInfo).port + '/v1');
  } finally {
    server.close();
    server.closeAllConnections();
  }
}

test('reserves the short assessment budget for the answer on DeepSeek Flash only', async () => {
  const requests: Array<{ thinking?: unknown; max_tokens: number }> = [];
  await withGateway(async (req, res) => {
    let body = '';
    for await (const chunk of req) body += chunk;
    requests.push(JSON.parse(body));
    res.writeHead(200, { 'Content-Type': 'text/event-stream' });
    res.end(frame({ content: '{}' }, 'stop') + 'data: [DONE]\n\n');
  }, async baseUrl => {
    for (const id of ['deepseek-v4.1-flash-1214', 'other']) {
      const client = researchModel({ ...model, id, baseUrl }, 'synthetic')!;
      expect(await client.run('report', client.identity, 'public values')).toBe('{}');
    }
  });
  expect(requests[0].thinking).toEqual({ type: 'disabled' });
  expect(requests[0].max_tokens).toBe(1024);
  expect(requests[1]).not.toHaveProperty('thinking');
});

test('scoped model accepts only pinned endpoints and never follows redirects or forwards tools', async () => {
  const calls: string[] = [];
  await withGateway(async (req, res) => {
    let body = '';
    for await (const chunk of req) body += chunk;
    calls.push(body);
    if (calls.length === 2) res.writeHead(307, { Location: '/other' });
    res.end(JSON.stringify({ choices: [{ message: { content: 'result' } }] }));
  }, async baseUrl => {
    expect(researchModel({ ...model, baseUrl: 'http://example.org' }, 'unit')).toBeUndefined();
    expect(researchModel({ ...model, baseUrl, api: 'unsupported' }, 'unit')).toBeUndefined();
    expect(researchModel({ ...model, baseUrl }, '')).toBeUndefined();
    const adapter = researchModel({ ...model, baseUrl }, 'unit')!;
    expect(JSON.stringify(adapter.identity)).not.toContain('unit');
    const changed = researchModel({ ...model, baseUrl: baseUrl + '/other' }, 'unit')!;
    await expect(changed.run('company', adapter.identity, 'hello')).rejects.toThrow();
    expect(await adapter.run('company', adapter.identity, 'hello')).toBe('result');
    const body = JSON.parse(calls[0]!);
    expect(body).toMatchObject({ model: 'isolated', stream: true, temperature: 0.7, max_tokens: 1024 });
    expect(body.tools).toBeUndefined();
    expect(body.messages).toHaveLength(2);
    expect(body.messages[0].content).toContain('Return only the requested JSON object');
    expect(body.messages[1]).toEqual({ role: 'user', content: 'hello' });
    await expect(adapter.run('market', adapter.identity, 'world')).rejects.toThrow();
    expect(calls).toHaveLength(2);
  });
});

test('role JSON survives split UTF-8, SSE frames and Markdown without exposing reasoning', async () => {
  const expected = { focus: 'market.quote', assessment: 'supports', label: '行情' };
  const reply = Buffer.from(': keep-alive\r\n\r\n' +
    frame({ role: 'assistant', content: null, reasoning_content: 'private', reasoning: 'private' }) +
    frame({ content: '```json\n' + JSON.stringify(expected).slice(0, 10) }) +
    frame({ content: JSON.stringify(expected).slice(10) + '\n```' }) +
    'data: {"choices":[],"usage":{}}\n\ndata: [DONE]\n\n');
  let request: unknown;
  await withGateway(async (req, res) => {
    request = [req.method, req.url, req.headers.authorization];
    res.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8' });
    let from = 0;
    for (const to of [reply.indexOf('data:') + 2, reply.indexOf('行') + 1, reply.length - 4]) {
      res.write(reply.subarray(from, to));
      from = to;
      await Bun.sleep(3);
    }
    res.end(reply.subarray(from));
  }, async baseUrl => {
    const adapter = researchModel({ ...model, baseUrl: baseUrl + '/' }, 'unit')!;
    const result = await adapter.run('report', adapter.identity, 'question');
    expect(request).toEqual(['POST', '/v1/chat/completions', 'Bearer unit']);
    expect(JSON.parse(result)).toEqual(expected);
  });
});

test('a final stop frame can complete the response without a separate DONE line', async () => {
  const result = '{"focus":"market.quote","assessment":"insufficient"}';
  await withGateway((_, res) => {
    res.writeHead(200, { 'Content-Type': 'text/event-stream' }).end(
      frame({ content: result }) + frame({}, 'stop').trimEnd()
    );
  }, async baseUrl => {
    const adapter = researchModel({ ...model, baseUrl }, 'unit')!;
    expect(await adapter.run('market', adapter.identity, 'question')).toBe(result);
  });
});

test('rejects upstream failures, reasoning-only, malformed, truncated and oversized replies without echoing data', async () => {
  const cases = [
    'data: {"error":{"message":"private"}}\n\n',
    'data: private\n\n',
    frame({ reasoning_content: 'private' }, 'stop'),
    frame({ content: 'private' }),
    frame({ content: 'private' }, 'length'),
    frame({ content: 'x'.repeat(17_000) }, 'stop'),
    ':' + 'x'.repeat(1024 * 1024) + '\n' + frame({ content: 'private' }, 'stop'),
  ];
  let calls = 0;
  await withGateway((_, res) => {
    const body = cases[calls++];
    if (body) res.writeHead(200, { 'Content-Type': 'text/event-stream' }).end(body);
    else if (calls === cases.length + 1) res.writeHead(401).end('private');
    else res.end(JSON.stringify({ choices: [{ message: { content: 'x'.repeat(17_000) } }] }));
  }, async baseUrl => {
    const adapter = researchModel({ ...model, baseUrl }, 'unit')!;
    for (let i = 0; i < cases.length + 2; i++) {
      await expect(adapter.run('market', adapter.identity, 'private')).rejects.toThrow(
        expect.objectContaining({ code: 'RESEARCH_MODEL_UNAVAILABLE', message: 'Research model unavailable.' })
      );
    }
    expect(calls).toBe(cases.length + 2);
  });
});

test('cancellation stops an open SSE response and a pre-cancelled request sends nothing', async () => {
  const controller = new AbortController();
  let calls = 0;
  await withGateway((_, res) => {
    calls++;
    res.writeHead(200, { 'Content-Type': 'text/event-stream' });
    res.write(frame({ content: 'unfinished' }));
    setTimeout(() => controller.abort('private'), 10);
  }, async baseUrl => {
    const adapter = researchModel({ ...model, baseUrl }, 'unit')!;
    for (let i = 0; i < 2; i++) {
      await expect(adapter.run('market', adapter.identity, 'question', controller.signal)).rejects.toThrow(
        expect.objectContaining({ name: 'AbortError', message: 'Research cancelled.' })
      );
    }
    expect(calls).toBe(1);
  });
});

test('Anthropic keeps its non-streaming messages endpoint and response format', async () => {
  let request: unknown;
  await withGateway(async (req, res) => {
    let body = '';
    for await (const chunk of req) body += chunk;
    request = [req.url, req.headers['x-api-key'], JSON.parse(body).stream];
    res.end(JSON.stringify({ content: [{ type: 'text', text: 'answer' }] }));
  }, async baseUrl => {
    const adapter = researchModel({ ...model, baseUrl, api: 'anthropic-messages' }, 'unit')!;
    expect(await adapter.run('report', adapter.identity, 'question')).toBe('answer');
    expect(request).toEqual(['/v1/messages', 'unit', undefined]);
  });
});
