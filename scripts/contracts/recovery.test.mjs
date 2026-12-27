import { expect, it } from 'bun:test';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { ResearchService } from '../../packages/shared/src/research/service';
import { ResearchReportRepository } from '../../packages/shared/src/research/repository';
import { JsonFileStore } from '../../packages/shared/src/storage/json-file-store';
import { createCapabilityRegistry } from '../../packages/shared/src/capabilities';
import { fakeCap } from '../../packages/shared/src/research/test-helpers';
import { tmpdir } from 'node:os';
import {
  claimRecoveryOutput, relayArticles, readSnapshot, requireLiveProfile, verifyRecovery,
} from '../../apps/electron/e2e/recovery-evidence.mjs';
import { decodeCheckpoint, encodeCheckpoint, validateCheckpoint } from '../../packages/shared/src/research/checkpoint';

const fixture = name => JSON.parse(readFileSync(
  join(import.meta.dir, '../../docs/acceptance/research-recovery', name + '.json'), 'utf8'));

it('revalidates the archived V1 interrupted stream and the exact published partial result', () => {
  const v = fixture('verification');
  const before = validateCheckpoint(fixture('before-checkpoint'), v.beforeRunId);
  const after = validateCheckpoint(fixture('after-checkpoint'), v.afterRunId);
  const report = fixture('final-report');
  expect(verifyRecovery(before, after, report, v.beforeAgentRunId, true)).toHaveLength(1);
  expect(before.version).toBe(1);
  expect(after.events.map(e => e.type)).toEqual([
    'started', 'step', 'synthesis', 'interrupted', 'recovery', 'synthesis', 'published',
  ]);
  expect(after.events.every(e => e.parentRunId === v.beforeRunId && e.runId === v.beforeRunId)).toBe(true);
  expect(after.events.filter(e => e.agentRunId).map(e => e.agentRunId)).toEqual(v.afterAgentRunIds);
  expect(after.retry.synthesisAttempts).toBe(2);
  expect(after.retry.attempts['research.news']).toBe(1);
  expect(report.capabilityRuns.filter(r => r.status === 'unavailable')).toHaveLength(9);
  for (const cp of [before, after]) {
    const raw = encodeCheckpoint(cp);
    const envelope = JSON.parse(raw);
    expect(readSnapshot(envelope, v.beforeRunId)).toEqual(cp);
    expect(decodeCheckpoint(raw, v.beforeRunId)).toEqual(cp);
    expect(() => readSnapshot({ ...envelope, payload: envelope.payload + ' ' }, v.beforeRunId)).toThrow();
  }
  for (const corrupt of [
    (b, a) => { b.outcomes[0].result.provenance.provider = a.outcomes[0].result.provenance.provider = 'fixture'; },
    (b, a) => { b.outcomes[0].result.data = a.outcomes[0].result.data = []; },
    (_, a) => { a.retry.attempts['research.news']++; },
    (_, a) => { a.retry.synthesisAttempts++; },
    (_, a) => { a.report.capabilityRuns[0].status = 'success'; },
    (_, a) => { a.report.sections.push(a.report.sections[0]); },
    (_, a) => { a.report.sections.forEach(s => { s.evidence = []; }); },
  ]) {
    const [b, a] = structuredClone([before, after]);
    corrupt(b, a);
    expect(() => verifyRecovery(b, a, a.report, v.beforeAgentRunId, true)).toThrow();
  }
  expect(() => verifyRecovery(before, after, report, 'unrelated', true)).toThrow();
});

it('refuses unrelated, stale, late or malformed relay responses before starting synthesis', () => {
  const request = { id: 'request', requestedAt: 1000 };
  const response = { requestId: 'request', fetchedAt: 1200, data: [{ url: 'https://longbridge.com/news/123' }] };
  expect(relayArticles(request, response, 20999)).toEqual(response.data);
  expect(() => relayArticles(request, response, 21000)).toThrow();
  for (const change of [
    { requestId: 'other' }, { fetchedAt: 999 }, { fetchedAt: 1300 }, { fetchedAt: '1100' },
    { data: [] }, { data: [{ url: 'https://longbridge.com.invalid/news/123' }] },
  ]) expect(() => relayArticles(request, { ...response, ...change }, 1200)).toThrow();
});

it('refuses a reused output even when started.json is absent, and requires a configured profile directory', () => {
  const dir = mkdtempSync(join(tmpdir(), 'recovery-check-'));
  try {
    const used = join(dir, 'used');
    writeFileSync(used, '');
    expect(() => claimRecoveryOutput(dir)).toThrow('fresh');
    expect(() => requireLiveProfile(used)).toThrow();
    expect(() => requireLiveProfile('.')).toThrow();
    expect(() => requireLiveProfile(dir)).not.toThrow();
    const output = join(dir, 'new');
    claimRecoveryOutput(output);
    expect(() => claimRecoveryOutput(output)).toThrow('fresh');
  } finally { rmSync(dir, { force: true, recursive: true }); }
});

it('recovers the original kill point under current policy without a second paid dispatch', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'recovery-replay-'));
  const before = fixture('before-checkpoint');
  const id = before.summary.id;
  const repo = new ResearchReportRepository(new JsonFileStore(dir));
  try {
    await repo.saveCheckpoint(before);
    const calls = [];
    const trap = operation => async () => { calls.push(operation); throw new Error('Unexpected ' + operation); };
    const svc = new ResearchService({
      registry: createCapabilityRegistry([{ ...fakeCap('research.news'), execute: trap('read') }]),
      repository: repo, synthesizer: { synthesize: trap('model') },
      getIdentity: async () => before.identity,
    });
    expect((await svc.getRun(id)).status).toBe('interrupted');
    const waiting = await svc.resume(id);
    expect(waiting).toMatchObject({ status: 'waiting_approval', approval: { kind: 'uncertain', model: true } });
    await expect(svc.control(id, { action: 'approve' })).rejects.toThrow();
    await svc.control(id, { action: 'decline' });
    for (let i = 0; i < 250 && (await svc.getRun(id)).status !== 'partial'; i++) await Bun.sleep(10);
    expect((await svc.getRun(id)).status).toBe('partial');
    const after = await repo.getCheckpoint(id);
    const reports = await repo.listBySymbol(before.summary.symbol);
    expect(reports).toHaveLength(1);
    expect(verifyRecovery(before, after, reports[0], fixture('verification').beforeAgentRunId)).toHaveLength(1);
    expect(calls).toEqual([]);
  } finally { rmSync(dir, { force: true, recursive: true }); }
});
