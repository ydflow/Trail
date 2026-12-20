import { expect, test } from 'bun:test';
import type { ResearchReport, ResearchRunStep, ResearchRunSummary } from '@finagent/core';
import { filteredSteps, peakConcurrency, projectTrace, publicLog } from './runLog';

const steps: ResearchRunStep[] = [
  { id: 'one', branch: 'market', capabilityId: 'market.quote', round: 1, startedAt: 1000, finishedAt: 1040,
    status: 'unavailable', error: 'AS_OF_FUTURE' },
  { id: 'two', branch: 'company', capabilityId: 'company.profile', round: 1, startedAt: 1010, finishedAt: 1030, status: 'success' },
  { id: 'three', branch: 'market', capabilityId: 'market.quote', round: 2, startedAt: 1040, finishedAt: 1120, status: 'success' },
];
const summary: ResearchRunSummary = {
  id: 'run-1', symbol: '600519.SH', startedAt: 1000, status: 'partial', steps,
  events: [{ type: 'started', at: 1000 }, { type: 'recovery', at: 1040 }, { type: 'step', at: 1120, stepId: 'three' }],
  plannedCapabilities: [], completedCapabilities: [], failedCapabilities: [],
  limits: { toolCalls: 3, modelCalls: 1 }, usage: { toolCalls: 3, modelCalls: 1, wallClockMs: 95 },
};

test('interleaved steps and repeated tools retain separate round, time and budget', () => {
  const data = projectTrace(summary, 1200);
  expect(peakConcurrency(data.steps, 1200)).toBe(2);
  expect(filteredSteps(data.steps, 'blocked', false).map(s => s.id)).toEqual(['one']);
  expect(filteredSteps(data.steps, 'success', true).map(s => s.id)).toEqual(['three']);
  expect(filteredSteps(data.steps, 'all', false)).toHaveLength(3);
  const record = publicLog(data);
  expect(record.steps.map(s => s.id)).toEqual([1, 2, 3]);
  expect(record.steps[2]).toMatchObject({ startedMs: 40, durationMs: 80, round: 2 });
  expect(record.usage.wallClockMs).toBe(95);
  expect(record.events.at(-1)?.stepId).toBe(3);
});

test('export reconstructs safe fields even for corrupted input and never includes adapter or account text', () => {
  const marker = 'private_test_marker';
  const unsafe = {
    ...summary, id: marker, symbol: marker, error: marker, supplements: [marker],
    events: [{ type: marker, at: 1070, stepId: marker, code: marker }],
    usage: { ...summary.usage!, note: marker }, limits: { ...summary.limits, secret: marker },
    steps: [{ ...steps[0], branch: marker, id: marker, capabilityId: marker, error: marker, runId: marker, status: marker }],
  } as unknown as ResearchRunSummary;
  const record = publicLog(projectTrace(unsafe, 1200));
  expect(JSON.stringify(record)).not.toContain(marker);
  expect(record.steps[0]?.capabilityId).toBe('other');
  expect(record.events[0]?.type).toBe('other');
});

test('missing legacy times stay unknown and do not become synthetic steps on a timeline', () => {
  const report = { generatedAt: 1800, runStatus: 'completed', capabilityRuns: [
    { runId: 'old', capabilityId: 'market.quote', status: 'success' },
  ] } as ResearchReport;
  const data = projectTrace(report, 2300);
  expect(data.legacy).toBe(true);
  expect(data.steps[0]?.runId).toBe('old');
  expect(publicLog(data).steps[0]?.durationMs).toBeUndefined();
  expect(publicLog(data).usage.wallClockMs).toBeUndefined();
});

test('an interruption records time to detection separately and never invents call duration', () => {
  const trace = projectTrace({ ...summary, status: 'interrupted', steps: [
    { ...steps[0], finishedAt: undefined, status: 'running' },
    { ...steps[1], status: 'unknown' },
  ] }, 2000);
  const log = publicLog(trace);
  expect(log.steps[0]?.status).toBe('unknown');
  expect(log.steps[1]?.durationMs).toBeUndefined();
  expect(log.steps[1]?.uncertainAfterMs).toBe(20);
  expect(peakConcurrency(trace.steps, trace.end)).toBe(1);
});
