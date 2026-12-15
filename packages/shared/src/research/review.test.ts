import { test, expect, afterEach } from 'bun:test';
import { mkdtemp, rm, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { ResearchReport, ReviewChoice } from '@finagent/core';
import { JsonFileStore } from '../storage/json-file-store.ts';
import { ReviewService } from './review.ts';

const dirs: string[] = [];
afterEach(async () => { for (const path of dirs.splice(0)) await rm(path, { recursive: true }); });
const symbol = '600519.SH';
function report(id: string, generatedAt: number, stock = symbol) {
  return { id, symbol: stock, generatedAt, strategyId: 'value', plan: { strategyVersion: 'v' + generatedAt },
    sections: ['cash','terms','stable'].map(key => ({ key, title: key,
      summary: key === 'stable' ? 'same' : key + '-' + id, evidence: [] })) } as unknown as ResearchReport;
}
async function setup() {
  const path = await mkdtemp(join(tmpdir(), 'trail-judgments-'));
  dirs.push(path);
  const reports = [report('b', 2), report('a', 1), report('other', 1, '300750.SZ')];
  const store = new JsonFileStore(path);
  const service = () => new ReviewService(store, {
    listReportVersions: async stock => reports.filter(r => !stock || stock === r.symbol),
    getReport: async id => reports.find(r => r.id === id),
    checkReport: async () => { throw Error('Unexpected verification'); },
  });
  const read = async (id = 'b') => (await service().command({ action: 'read', reportId: id })).pair!;
  const command = (input: unknown) => service().command(input);
  const index = async () => (await command({ action: 'index' })).index!;
  return { command, read, index, reports, path };
}
const one: ReviewChoice = { key: 'section:cash:1', choice: 'accept', reason: '核对原件' };
const two: ReviewChoice = { key: 'section:terms:1', choice: 'later' };
const base = { reportId: 'b', previousId: 'a' };

test('draft is isolated and durable, explicit partial commit leaves only the deferred task', async () => {
  const { command, read, index, path } = await setup();
  const before = await read();
  expect(before.pending).toBe(2);
  await command({ ...base, action: 'draft', revision: before.revision, choices: [one, two] });
  const draft = await read();
  expect(draft.history).toHaveLength(0);
  expect(draft.draft).toEqual([one, two]);
  expect((await read('other')).draft).toEqual([]);
  await command({ ...base, action: 'commit', revision: draft.revision, choices: draft.draft });
  const after = await read();
  expect(after.draft).toEqual([two]);
  expect(after.history[0]).toMatchObject({ ...base, ...one, version: 1, method: 'v2', sourceId: 'b' });
  expect((await index())[0]?.pending).toBe(1);
  expect(await readFile(join(path, 'reviews.json'), 'utf8')).not.toContain('cash-b');
  const edited = { ...two, choice: 'edit', text: '手工修订', reason: '已核实旧表' };
  await command({ ...base, action: 'commit', revision: after.revision, choices: [edited] });
  expect((await read()).history[1]).toMatchObject(edited);
  expect((await read()).pending).toBe(0);
  expect((await read('a')).current.rows[0]?.text).toBe('cash-a');
});

test('a third version invalidates the stale form, keeping the exact old pair and prior decision', async () => {
  const { command, read, reports } = await setup();
  const input = { ...base, action: 'commit', revision: (await read()).revision, choices: [one] };
  reports.unshift(report('c', 3));
  await expect(command(input)).rejects.toThrow();
  expect((await read()).previous?.reportId).toBe('a');
  input.revision = (await read()).revision;
  const results = await Promise.allSettled([command(input), command(input)]);
  expect(results.filter(r => r.status === 'fulfilled')).toHaveLength(1);
  await expect(command({ ...input, revision: (await read()).revision })).rejects.toThrow();
  const current = await read('c');
  expect(current.pending).toBe(2);
  await command({ action: 'commit', reportId: 'c', previousId: 'b', revision: current.revision,
    choices: [{ ...one, choice: 'keep' }] });
  expect((await read('c')).history[1]).toMatchObject({ version: 2, sourceId: 'b', method: 'v3' });
  expect((await read()).current.rows[0]?.text).toBe('cash-b');
});

test('rejects invalid versions, keys, cross-stock, empty, duplicate or unconfirmed writes and allows draft cancellation', async () => {
  const { command, read, index } = await setup();
  const form = { ...base, action: 'commit', revision: (await read()).revision, choices: [one] };
  for (const input of [{ previousId: 'other' }, { reportId: 'gone' }, { previousId: 'b' },
    { path: 'file' }, { choices: [] }, { choices: [two] }, { choices: [one, one] },
    { choices: [{ ...one, choice: 'edit', reason: '' }] }, { choices: [{ ...one, key: 'section:stable:1' }] }])
    await expect(command({ ...form, ...input })).rejects.toThrow();
  await command({ ...form, action: 'draft' });
  await command({ ...form, action: 'draft', revision: (await read()).revision, choices: [] });
  expect((await read()).draft).toHaveLength(0);
  expect((await read()).pending).toBe(2);
  await command({ action: 'group', symbol, group: '跟踪' });
  expect((await index()).map(i => i.group)).toEqual(['跟踪','跟踪','']);
});

test('newer confirmed decisions close superseded items without changing older reports', async () => {
  const { read, command, reports, index } = await setup();
  reports.unshift(report('c', 3));
  await command({ action: 'commit', reportId: 'c', previousId: 'b', revision: (await read('c')).revision, choices: [one] });
  const old = await read();
  expect(old.superseded).toEqual([one.key]);
  expect(old.pending).toBe(1);
  expect((await index())[1]?.pending).toBe(1);
  await expect(command({ action: 'commit', ...base, choices: [one], revision: old.revision })).rejects.toThrow();
});
