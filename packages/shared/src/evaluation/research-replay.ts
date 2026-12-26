import { createHash, randomUUID } from 'node:crypto';
import type {
  EvaluationCase, EvaluationScore, FinanceCapability, ResearchReplay, ResearchReplayRun,
  ResearchRunSummary, StrategyId,
} from '@finagent/core';
import {
  CapabilityExecutor, createFullRegistry, type CapabilityFetchers, type RunOptions,
} from '../capabilities/index.ts';
import { planForStrategy } from '../research/planner.ts';
import { ResearchRunner } from '../research/runner.ts';
import { LocalResearchSynthesizer } from '../research/synthesizer-local.ts';
import { EvaluatorRegistry } from './evaluator.ts';
import { registerDeterministicEvaluators } from './evaluators/index.ts';
import { DEFAULT_EVALUATION_SETTINGS } from './settings.ts';

const symbol = '600519.SH';
const asOf = Date.parse('2026-11-02T15:00:00+08:00');
const question = '估值、财务报表、分红和盈利预期分别有哪些证据？';
const budget = Object.freeze({ toolCalls: 10, modelCalls: 1 });
const now = () => asOf;
const timestamp = asOf / 1000;

// Synthetic inputs only. Never inherit default fetchers, user settings or a provider fallback.
// The extra inputs cover the legacy plan so losing strategyId can still yield a completed report.
const sample = {
  profile: { symbol, name: '贵州茅台', exchange: 'SSE', currency: 'CNY', lotSize: 100 },
  valuation: { symbol, pe: 22, pb: 6, timestamp },
  financials: {
    symbol, report: '3q',
    statements: { IS: { indicators: [{
      title: '利润表', currency: 'CNY', accounts: [{
        field: 'Revenue', name: '营业收入', values: [{
          fpEnd: Date.UTC(2026, 8, 30) / 1000, announcedAt: timestamp - 86400,
          period: '2026 Q3', year: 2026, value: 32_000_000_000,
        }],
      }],
    }] } },
  },
  dividends: [{ id: 'sample-dividend', counterId: symbol, description: '每股派息 10 元', exDate: timestamp - 864000 }],
  earnings: [{ startDate: Date.UTC(2026, 0, 1) / 1000, endDate: Date.UTC(2026, 11, 31) / 1000, epsMean: 60 }],
  quote: { symbol, timestamp, lastPrice: 1320, change: 0, changePercent: 0, volume: 1200,
    high: 1330, low: 1310, open: 1320, prevClose: 1320 },
  kline: [{ symbol, timestamp, high: 1330, low: 1310, open: 1320, close: 1320, volume: 1200 }],
  ratings: { symbol, recommend: 'hold' },
  news: [],
  positions: [],
  flow: { symbol, timestamp, capitalIn: { large: 5, medium: 3, small: 1 }, capitalOut: { large: 3, medium: 2, small: 4 } },
};
const snapshotId = 'sha256:' + createHash('sha256').update(JSON.stringify(sample)).digest('hex');

async function unsupported(): Promise<never> {
  throw new Error('Capability unavailable in the frozen research sample.');
}

const fetchers: CapabilityFetchers = {
  getStaticInfo: async () => structuredClone(sample.profile),
  getCalcIndex: async () => structuredClone(sample.valuation),
  getFinancialReport: async () => structuredClone(sample.financials),
  getDividends: async () => structuredClone(sample.dividends),
  getEpsForecasts: async () => structuredClone(sample.earnings),
  getQuote: async () => structuredClone(sample.quote),
  getKline: async () => structuredClone(sample.kline),
  getInstitutionRating: async () => structuredClone(sample.ratings),
  getNews: async () => structuredClone(sample.news),
  getAccountPositions: async () => structuredClone(sample.positions),
  getCapitalFlow: async () => structuredClone(sample.flow),
  getIntraday: unsupported, getMarketStatus: unsupported, getPortfolio: unsupported,
  getDepth: unsupported, getTrades: unsupported, getMarketTemperature: unsupported,
  getCalendarEvents: unsupported, getAssets: unsupported, getCashFlow: unsupported,
};

// Capture at the executor boundary, independently of the plan and the report.
class ReplayExecutor extends CapabilityExecutor {
  private attempts = 0;

  constructor(private readonly arm: ResearchReplayRun) {
    super({ now });
  }

  override async run(cap: FinanceCapability, input: unknown, options?: RunOptions) {
    if (++this.attempts > budget.toolCalls) throw new Error('Replay tool budget exhausted.');
    const outcome = await super.run(cap, input, options);
    const { record, result } = outcome;
    // The evaluation clock is fixed, so scope executor ids to the owning run.
    record.id = this.arm.runId + '/' + record.id;
    if (result) {
      // The manifests default to the live provider label for raw fetchers.
      result.provenance = { ...result.provenance, provider: 'replay-fixture', providerId: 'replay-fixture' };
      record.provenance = result.provenance;
    }
    this.arm.calls.push({
      id: record.id, capabilityId: cap.id, toolName: cap.toolName, args: input as Record<string, unknown>,
      startedAt: record.startedAt, completedAt: record.finishedAt,
      status: record.status === 'success' ? 'success' : 'error',
      ...(record.error ? { error: { code: 'REPLAY_FETCH_FAILED', message: record.error } } : {}),
      result: structuredClone(result),
    });
    return outcome;
  }
}

function sameIds(actual: string[], expected: string[]): boolean {
  return actual.length === expected.length && new Set(actual).size === expected.length &&
    expected.every(id => actual.includes(id));
}

function audit(run: ResearchReplayRun, summary: ResearchRunSummary) {
  const { report, requested, effective, calls, reasons } = run;
  const expected = requested.capabilityIds;
  if (summary.id !== run.runId || summary.symbol !== symbol || summary.status !== 'completed' ||
      report?.id !== summary.reportId || report?.symbol !== symbol || report.runStatus !== 'completed') {
    reasons.push('incomplete_or_mismatched_report');
  }
  if (effective.strategyId !== requested.strategyId || report?.strategyId !== requested.strategyId) {
    reasons.push('strategy_not_applied');
  }
  if (!sameIds(effective.capabilityIds, expected)) reasons.push('plan_mismatch');
  if (!sameIds(calls.map(call => call.capabilityId), expected) ||
      calls.some(call => call.status !== 'success' || call.args.symbol !== symbol)) {
    reasons.push('call_mismatch');
  }
  if (effective.modelCalls !== 1) reasons.push('synthesis_count_mismatch');
  if (!report) return;
  const records = report.capabilityRuns;
  if (!sameIds(records.map(record => record.capabilityId), expected) ||
      records.some(record => record.status !== 'success' || record.provider !== 'replay-fixture' ||
        !calls.some(call => call.id === record.runId && call.capabilityId === record.capabilityId))) {
    reasons.push('report_calls_mismatch');
  }
  if (!sameIds(report.sections.map(section => section.key), expected) ||
      report.sections.some(({ key, evidence }) => evidence.length !== 1 || evidence[0].capabilityId !== key ||
        !calls.some(call => call.id === evidence[0].runId && call.capabilityId === key))) {
    reasons.push('citation_mismatch');
  }
}

async function score(id: string, run: ResearchReplayRun, latencyMs: number) {
  // Both arms are scored on the same four requested dimensions, not on their own plans.
  const item: EvaluationCase = {
    id: 'research-evidence', name: question, input: { prompt: question }, locale: 'zh-CN',
    category: 'strategy', difficulty: 'regression', source: 'provider-fixture', tags: ['research'],
    expected: {
      requiredCapabilities: ['company.valuation', 'company.financials', 'company.dividends', 'company.earnings'],
      optionalCapabilities: ['company.profile'], maxToolCalls: budget.toolCalls, mustHaveEvidence: true,
    },
  };
  const registry = new EvaluatorRegistry();
  registerDeterministicEvaluators(registry);
  const evaluated = await registry.evaluateAll({
    case: item, dataset: { id: snapshotId, version: '1.0.0', name: item.name, createdAt: asOf, cases: [item] },
    run: {
      id: run.runId, experimentId: id, caseId: item.id, datasetId: snapshotId,
      startedAt: asOf, status: 'completed', latencyMs, answer: run.report?.summary, toolCalls: run.calls, failureModes: [],
    },
    settings: DEFAULT_EVALUATION_SETTINGS, toolCalls: run.calls, now,
  }, { includeJudges: false });
  if (evaluated.failures.length || recall(evaluated.scores) == null) run.reasons.push('evaluation_failed');
  else run.scores = evaluated.scores;
}

function recall(scores: EvaluationScore[]) {
  return scores.find(score => score.metric === 'tool_recall')?.score;
}

async function replayArm(id: string, strategyId: StrategyId): Promise<ResearchReplayRun> {
  const registry = createFullRegistry(fetchers);
  const capabilityIds = planForStrategy(strategyId, registry).map(step => step.capabilityId);
  const run: ResearchReplayRun = {
    runId: id + '-' + strategyId, requested: { strategyId, capabilityIds },
    effective: { capabilityIds: [], modelCalls: 0 }, calls: [], scores: [], valid: false, reasons: [],
  };
  const local = new LocalResearchSynthesizer();
  const runner = new ResearchRunner({
    registry, now, executor: new ReplayExecutor(run),
    synthesizer: {
      async synthesize(input, signal) {
        if (++run.effective.modelCalls > budget.modelCalls) throw new Error('Replay synthesis budget exhausted.');
        if (input.question !== question || input.symbol !== symbol) run.reasons.push('input_mismatch');
        return local.synthesize(input, signal);
      },
    },
  });
  try {
    const start = performance.now();
    const { summary, report } = await runner.run({ runId: run.runId, symbol, strategyId, question, locale: 'zh-CN' });
    const latencyMs = performance.now() - start;
    run.report = report;
    run.effective.strategyId = summary.strategyId;
    run.effective.capabilityIds = summary.plannedCapabilities;
    audit(run, summary);
    if (!run.reasons.length) await score(id, run, latencyMs);
    run.valid = run.reasons.length === 0;
  } catch {
    run.reasons.push('execution_failed');
  }
  return run;
}

export async function runResearchReplay(): Promise<ResearchReplay> {
  const id = 'replay-' + randomUUID();
  const runs = [await replayArm(id, 'value'), await replayArm(id, 'growth')];
  const valid = runs.every(run => run.valid);
  const ordered = valid ? [...runs].sort((a, b) => recall(b.scores)! - recall(a.scores)!) : [];
  const ranking = ordered.map(run => run.runId);
  const rankByRunId = Object.fromEntries(ordered.map(run => [
    run.runId, 1 + ordered.findIndex(other => recall(other.scores) === recall(run.scores)),
  ]));
  return { id, symbol, question, snapshotId, asOf, model: 'local-research-v1', budget, runs, valid, ranking, rankByRunId };
}
