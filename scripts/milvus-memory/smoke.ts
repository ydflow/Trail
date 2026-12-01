import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createMem0Memory } from '../../apps/electron/src/main/mem0-memory';

// Always use a fresh profile; the cleanup can only touch this smoke run's notes.
const baseUrl = process.env.TRAIL_MEM0_URL ?? 'http://127.0.0.1:18881';
const endpoint = new URL(baseUrl);
assert.ok(['127.0.0.1', 'localhost', '[::1]'].includes(endpoint.hostname), 'Use a loopback test service.');
assert.ok(['http:', 'https:'].includes(endpoint.protocol) && !endpoint.username && !endpoint.password);
const apiKey = process.env.TRAIL_MEM0_API_KEY ??
  (await readFile(join(process.env.LOCALAPPDATA ?? '', 'Trail', 'milvus-memory', 'api-key'), 'utf8')).trim();
const health = await fetch(new URL('/health', endpoint), {
  headers: { 'X-API-Key': apiKey }, redirect: 'error', signal: AbortSignal.timeout(5000),
});
assert.ok(health.ok, 'Start the Trail Milvus service before running the smoke.');
const identity = await health.json();
assert.equal(identity.service, 'trail-milvus-memory');
assert.equal(identity.backend, 'milvus');

const memory = createMem0Memory({ baseUrl, apiKey, profileId: `smoke-${randomUUID()}` });
const symbol = 'SAMPLE.US';
const relevant = '分析这家公司的云业务时，重点比较季度营业利润率。';
try {
  await memory.remember(symbol, relevant);
  await memory.remember(symbol, '参加股东大会当天，需要记录会场的交通安排。');
  const notes = await memory.list(symbol);
  assert.equal(notes.length, 2);
  const matches = await memory.search(symbol, 'How profitable is the cloud segment?');
  assert.equal(matches[0]?.text, relevant);
  assert.deepEqual(await memory.list('OTHER.US'), []);
  await assert.rejects(memory.forget('OTHER.US', notes[0].id));
} finally {
  for (const note of await memory.list(symbol)) await memory.forget(symbol, note.id);
}
assert.deepEqual(await memory.search(symbol, 'How profitable is the cloud segment?'), []);
console.log('Passed: write, list, cross-language retrieval, scope isolation and deletion.');
