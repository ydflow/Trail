import { afterEach, beforeEach, expect, mock, test } from 'bun:test';
import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { DecisionConfig } from '@finagent/core';

let secure = true;
mock.module('electron', () => ({
  net: {},
  safeStorage: {
    isEncryptionAvailable: () => secure, getSelectedStorageBackend: () => 'test',
    encryptString: (s: string) => Buffer.from(s), decryptString: (b: Buffer) => b.toString(),
  },
}));
const { DecisionModels } = await import('./decisionModels.ts');
const config: DecisionConfig = { provider: 'custom', protocol: 'systemone', endpoint: 'https://example.com/v1/systemone', model: 'test' };
let root: string;
beforeEach(async () => {
  secure = true;
  root = await mkdtemp(join(tmpdir(), 'decision-settings-'));
});
afterEach(async () => { await rm(root, { recursive: true, force: true }); });

test('saved secrets never reach the picker, follow a changed endpoint, or authorize stale requests', async () => {
  const key = 'sample-credential';
  const service = new DecisionModels(root, async () => { throw Error('No connections expected'); });
  const saved = await service.command({ action: 'save', config, key });
  expect(saved.preferred).toBe('custom');
  expect(JSON.stringify(saved)).not.toContain(key);
  expect(await readFile(join(root, 'decision-models.json'), 'utf8')).not.toContain(key);
  const route = saved.routes[0];
  const reopened = new DecisionModels(root);
  expect(await reopened.scorer(route)).toBeFunction();
  expect(await reopened.scorer({ ...route, origin: 'https://other.example' })).toBeNull();
  expect(await reopened.scorer({ ...route, model: 'other' })).toBeNull();
  for (const endpoint of ['https://other.example/v1/systemone', 'https://example.com/new']) {
    await expect(service.command({ action: 'save', config: { ...config, endpoint } })).rejects.toThrow();
  }
  const updated = await service.command({ action: 'save', config: { ...config, model: 'next' } });
  expect(await reopened.scorer(route)).toBeNull();
  expect(updated.routes[0].revision).not.toBe(route.revision);
  expect((await service.command({ action: 'remove', provider: 'custom' })).preferred).toBe('keyword');
  expect(await reopened.scorer(updated.routes[0])).toBeNull();
});

test('cloud storage fails closed and errors do not echo vendor content', async () => {
  const service = new DecisionModels(root, async () => { throw new Error('sample-credential'); });
  const key = 'sample-credential';
  await expect(service.command({ action: 'test', config, key })).rejects.toThrow('Check the decision model');
  secure = false;
  await expect(service.command({ action: 'save', config, key })).rejects.toThrow();
  expect((await service.command({ action: 'status' })).secure).toBeFalse();
  expect(await readdir(root)).toEqual([]);
});

test('invalid model download retries the pinned mirror and never publishes a partial installation', async () => {
  const urls: string[] = [];
  const service = new DecisionModels(root, async (url, init) => {
    urls.push(url);
    expect(init.credentials).toBe('omit');
    expect(init.headers).toBeUndefined();
    return new Response('not a tokenizer');
  });
  expect((await service.command({ action: 'status' })).preferred).toBe('keyword');
  expect(urls).toEqual([]);
  const failed = await service.command({ action: 'install' });
  expect(failed.local).toBe('failed');
  expect(failed.preferred).toBe('keyword');
  expect(urls.map(url => new URL(url).host)).toEqual(['huggingface.co', 'hf-mirror.com']);
  expect(await readdir(join(root, 'models'))).toEqual([]);
});

test('install is cancellable and single-flight', async () => {
  let started!: () => void;
  const ready = new Promise<void>(resolve => { started = resolve; });
  const service = new DecisionModels(root, async (_, init) => new Promise<Response>((_, reject) => {
    init.signal!.addEventListener('abort', () => reject(new Error('aborted')));
    started();
  }));
  const install = service.command({ action: 'install' });
  await ready;
  await expect(service.command({ action: 'install' })).rejects.toThrow();
  await service.command({ action: 'cancel' });
  expect((await install).preferred).toBe('keyword');
  expect(await readdir(join(root, 'models'))).toEqual([]);
});
