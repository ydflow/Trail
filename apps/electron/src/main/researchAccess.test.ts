import { expect, test } from 'bun:test';
import { createServer } from 'node:http';
import { once } from 'node:events';
import type { AddressInfo } from 'node:net';
import { researchModel } from './researchAccess.ts';

test('scoped model accepts only pinned endpoints and never follows redirects or forwards tools', async () => {
  const calls: string[] = [];
  const server = createServer((req, res) => {
    const body: Buffer[] = [];
    req.on('data', chunk => body.push(chunk));
    req.on('end', () => {
      calls.push(Buffer.concat(body).toString());
      if (calls.length === 2) res.writeHead(307, { Location: '/other' });
      res.end(JSON.stringify({ choices: [{ message: { content: 'result' } }] }));
    });
  }).listen(0, '127.0.0.1');
  await once(server, 'listening');
  try {
    const baseUrl = 'http://127.0.0.1:' + (server.address() as AddressInfo).port + '/v1';
    const model = { provider: 'controlled', id: 'isolated', api: 'openai-completions', baseUrl };
    expect(researchModel({ ...model, baseUrl: 'http://example.org' }, 'unit')).toBeUndefined();
    expect(researchModel({ ...model, api: 'unsupported' }, 'unit')).toBeUndefined();
    expect(researchModel(model, '')).toBeUndefined();
    const adapter = researchModel(model, 'unit')!;
    expect(JSON.stringify(adapter.identity)).not.toContain('unit');
    const changed = researchModel({ ...model, baseUrl: baseUrl + '/other' }, 'unit')!;
    await expect(changed.run('company', adapter.identity, 'hello')).rejects.toThrow();
    expect(await adapter.run('company', adapter.identity, 'hello')).toBe('result');
    const body = JSON.parse(calls[0]!);
    expect(body.tools).toBeUndefined();
    expect(body.messages).toHaveLength(2);
    expect(body.messages[1]).toEqual({ role: 'user', content: 'hello' });
    await expect(adapter.run('market', adapter.identity, 'world')).rejects.toThrow();
    expect(calls).toHaveLength(2);
  } finally {
    server.close();
    server.closeAllConnections();
  }
});
