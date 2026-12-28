import { describe, expect, it, spyOn } from 'bun:test';
import { ExperimentService } from './experiment-service.ts';
import { ResearchRunner, type ResearchRunRequest } from '../research/runner.ts';
import { RESEARCH_CAPABILITY_PLAN } from '../research/planner.ts';

const value = ['company.profile', 'company.valuation', 'company.financials', 'company.dividends'];
const growth = ['company.valuation', 'company.financials', 'company.earnings'];

describe('ExperimentService research replay', () => {
  it('uses the actual strategy plans, capability manifests, reports, evidence and shared evaluators', async () => {
    const replay = await ExperimentService.runResearchReplay();
    expect(replay.valid).toBe(true);
    expect(replay.symbol).toBe('600519.SH');
    expect(replay.runs).toHaveLength(2);
    expect(replay.ranking).toEqual(replay.runs.map(run => run.runId));
    expect(replay.runs.map(run => replay.rankByRunId?.[run.runId])).toEqual([1, 1]);
    for (const [index, run] of replay.runs.entries()) {
      const ids = index === 0 ? value : growth;
      expect(run.requested.strategyId).toBe(index === 0 ? 'value' : 'growth');
      expect(run.requested.capabilityIds).toEqual(ids);
      expect(run.effective).toMatchObject(run.requested);
      expect(run.effective.modelCalls).toBe(1);
      expect(run.calls.map(call => call.capabilityId).sort()).toEqual([...ids].sort());
      expect(run.calls.length).toBeLessThanOrEqual(replay.budget.toolCalls);
      expect(run.report?.capabilityRuns.map(call => call.capabilityId)).toEqual(ids);
      expect(run.report?.runStatus).toBe('completed');
      expect(run.report?.summary).toContain(replay.question);
      expect(run.report?.strategyId).toBe(run.requested.strategyId);
      for (const call of run.calls) {
        expect(call.args).toEqual({ symbol: replay.symbol });
        expect(call.status).toBe('success');
        expect(call.toolName).toStartWith('get_');
        expect(call.result).toMatchObject({ provenance: { provider: 'replay-fixture', fetchedAt: replay.asOf } });
        const section = run.report?.sections.find(item => item.key === call.capabilityId);
        expect(section?.evidence[0]).toMatchObject({ runId: call.id, capabilityId: call.capabilityId });
      }
      expect(run.scores.find(score => score.metric === 'tool_recall')?.score).toBe(0.75);
      expect(run.scores.find(score => score.metric === 'argument_validity')?.score).toBe(1);
    }
    const repeated = await ExperimentService.runResearchReplay();
    expect(repeated.id).not.toBe(replay.id);
    expect(repeated.snapshotId).toBe(replay.snapshotId);
    const calls = replay.runs.flatMap(run => run.calls);
    expect(new Set(calls.map(call => call.id)).size).toBe(calls.length);
    const valuations = calls.filter(call => call.capabilityId === 'company.valuation');
    expect(valuations[0].result).toEqual(valuations[1].result);
  });

  for (const fault of ['dropped', 'label-only', 'wrong-reference', 'same-count', 'changed-question']) {
    it(`rejects a completed ${fault} experiment without ranking either arm`, async () => {
      const original = ResearchRunner.prototype.run;
      const spy = spyOn(ResearchRunner.prototype, 'run').mockImplementation(async function (
        this: ResearchRunner, request: ResearchRunRequest,
      ) {
        if (request.strategyId !== 'growth') return original.call(this, request);
        const result = await original.call(this, {
          ...request,
          strategyId: fault === 'dropped' ? undefined : fault === 'label-only' ? 'value' : 'growth',
          question: fault === 'changed-question' ? '另一个问题' : request.question,
        });
        if (fault === 'label-only') {
          result.summary.strategyId = 'growth';
          result.report!.strategyId = 'growth';
        }
        if (fault === 'wrong-reference') result.report!.sections[0].evidence[0].runId = 'unrelated';
        if (fault === 'same-count') result.report!.capabilityRuns[0].capabilityId = 'company.profile';
        return result;
      });
      try {
        const replay = await ExperimentService.runResearchReplay();
        const run = replay.runs[1];
        expect(run.report?.runStatus).toBe('completed');
        expect(run.valid).toBe(false);
        expect(run.reasons.length).toBeGreaterThan(0);
        expect(run.scores).toEqual([]);
        expect(replay.valid).toBe(false);
        expect(replay.ranking).toEqual([]);
        expect(replay.rankByRunId).toEqual({});
        if (fault === 'dropped') {
          expect(run.effective.strategyId).toBeUndefined();
          expect(run.calls.map(call => call.capabilityId).sort()).toEqual([...RESEARCH_CAPABILITY_PLAN].sort());
        }
        if (fault === 'label-only') {
          expect(run.calls.map(call => call.capabilityId).sort()).toEqual([...value].sort());
        }
      } finally {
        spy.mockRestore();
      }
    });
  }
});
