import { afterAll, describe, expect, it } from 'bun:test';
import type { EvaluationScore, ResearchReport, ToolCallRecord } from '@finagent/core';
import { NoopEvaluationBackend } from '../backend.ts';
import { TraceCorrelationService } from '../correlation.ts';
import { EvaluationStore } from '../store.ts';
import { JsonFileStore } from '../../storage/json-file-store.ts';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { LangfuseClient } from './client.ts';
import {
  LangfuseEvaluationBackend,
  buildAgentTraceBatch,
  buildResearchTraceBatch,
  isLangfuseTracingEnabled,
  langfuseTags,
  parseLangfuseCredential,
  resolveLangfuseBackend,
  scoresFromEvaluation,
  scoresFromResearchReport,
  scoresFromAgentRun,
  serializeLangfuseCredential,
} from './index.ts';

interface CapturedRequest {
  method: string;
  path: string;
  body: unknown;
}

async function startMock(options?: { failIngest?: boolean; failHealth?: boolean; hang?: boolean }) {
  const captured: CapturedRequest[] = [];
  const traces: Array<{ id: string; sessionId?: string; metadata?: Record<string, unknown>; timestamp: string }> = [];
  const server = Bun.serve({
    port: 0,
    fetch: async (request) => {
      const url = new URL(request.url);
      const bodyText = request.method === 'GET' ? '' : await request.text();
      const body = bodyText ? JSON.parse(bodyText) : undefined;
      captured.push({ method: request.method, path: url.pathname, body });
      if (options?.hang) {
        await new Promise(() => undefined);
      }
      if (url.pathname === '/api/public/projects') {
        if (options?.failHealth) return new Response('nope', { status: 503 });
        return Response.json({ data: [{ id: 'proj' }] });
      }
      if (url.pathname === '/api/public/ingestion') {
        if (options?.failIngest) return new Response('ingest failed', { status: 500 });
        const batch = (body as { batch?: Array<{ type: string; body: Record<string, unknown> }> }).batch ?? [];
        for (const event of batch) {
          if (event.type === 'trace-create' && typeof event.body.id === 'string') {
            traces.push({
              id: event.body.id,
              sessionId: typeof event.body.sessionId === 'string' ? event.body.sessionId : undefined,
              metadata: (event.body.metadata as Record<string, unknown> | undefined) ?? {},
              timestamp: typeof event.body.timestamp === 'string' ? event.body.timestamp : new Date().toISOString(),
            });
          }
        }
        return Response.json({ successes: batch.map((event) => ({ id: event.body.id })), errors: [] });
      }
      if (url.pathname === '/api/public/traces') {
        return Response.json({ data: traces });
      }
      return new Response('not found', { status: 404 });
    },
  });
  return {
    captured,
    traces,
    host: `http://127.0.0.1:${server.port}`,
    stop: () => server.stop(true),
  };
}

function agentSnapshot() {
  return {
    trailRunId: 'run-agent-1',
    sessionId: 'session-1',
    startedAt: 1_700_000_000_000,
    completedAt: 1_700_000_001_500,
    input: 'What is AAPL last price?',
    output: 'AAPL last is 200.',
    toolCalls: [
      {
        id: 'tc-1',
        toolName: 'get_quote',
        args: { symbol: 'AAPL.US' },
        startedAt: 1_700_000_000_200,
        completedAt: 1_700_000_000_400,
        status: 'success' as const,
        result: { lastPrice: 200 },
      },
      {
        id: 'tc-2',
        toolName: 'get_news',
        args: { symbol: 'AAPL.US' },
        startedAt: 1_700_000_000_500,
        completedAt: 1_700_000_000_800,
        status: 'success' as const,
        result: [{ title: 'Earnings' }],
      },
    ],
    model: 'local/deterministic',
    provider: 'local',
    usage: { input: 12, output: 40, total: 52 },
    metadata: {
      trailRunId: 'run-agent-1',
      trailSessionId: 'session-1',
      runKind: 'evaluation' as const,
      goldCaseId: 'gold-quote-1',
      datasetId: 'deep-research-gold',
      datasetVersion: 'v1',
      model: 'local/deterministic',
      agentVersion: '0.4.0-beta.2',
    },
  };
}

function researchSnapshot() {
  const report = {
    summary: 'NVDA remains well supported by data-center demand.',
    stance: 'bullish' as const,
    confidence: 0.72,
    sections: [
      {
        key: 'market.quote',
        title: 'Quote',
        verdict: 'positive' as const,
        summary: 'Last 120',
        evidence: [{ capabilityId: 'market.quote', runId: 'cap-1', claim: 'last', fetchedAt: 1 }],
      },
      {
        key: 'research.news',
        title: 'News',
        verdict: 'positive' as const,
        summary: 'Datacenter headlines',
        evidence: [{ capabilityId: 'research.news', runId: 'cap-2', claim: 'news', fetchedAt: 1 }],
      },
    ],
    bullCase: ['Demand'],
    bearCase: ['Valuation'],
    risks: ['Competition'],
    capabilityRuns: [
      { runId: 'cap-1', capabilityId: 'market.quote', status: 'success' as const },
      { runId: 'cap-2', capabilityId: 'research.news', status: 'success' as const },
    ],
    runStatus: 'completed' as const,
  } satisfies Pick<
    ResearchReport,
    'summary' | 'stance' | 'confidence' | 'sections' | 'bullCase' | 'bearCase' | 'risks' | 'capabilityRuns' | 'runStatus'
  >;
  return {
    trailRunId: 'research-NVDA_US-1',
    startedAt: 1_700_000_000_000,
    completedAt: 1_700_000_004_000,
    symbol: 'NVDA.US',
    strategyId: 'comprehensive',
    query: 'Deep research NVDA.US',
    capabilities: [
      {
        capabilityId: 'market.quote',
        status: 'success',
        startedAt: 1_700_000_000_100,
        finishedAt: 1_700_000_000_300,
        summary: 'NVDA 120',
        provider: 'longbridge',
      },
      {
        capabilityId: 'research.news',
        status: 'success',
        startedAt: 1_700_000_000_200,
        finishedAt: 1_700_000_000_800,
        summary: '2 headlines',
        provider: 'longbridge',
      },
    ],
    report,
    model: 'local-synthesizer',
    provider: 'local',
    metadata: {
      trailRunId: 'research-NVDA_US-1',
      runKind: 'normal' as const,
      trailVersion: '0.4.0-beta.2',
      symbol: 'NVDA.US',
    },
  };
}

describe('langfuse metadata', () => {
  it('emits filterable tags for evaluation gold cases', () => {
    const tags = langfuseTags({
      trailRunId: 'r1',
      runKind: 'evaluation',
      goldCaseId: 'gold-quote-1',
      datasetId: 'deep-research-gold',
      datasetVersion: 'v1',
      model: 'anthropic/claude-sonnet',
    });
    expect(tags).toContain('trail');
    expect(tags).toContain('run_kind:evaluation');
    expect(tags).toContain('gold_case:gold-quote-1');
    expect(tags).toContain('dataset:deep-research-gold@v1');
    expect(tags).toContain('model:anthropic/claude-sonnet');
  });

  it('parses stored JSON credentials and rejects secrets-in-git mistakes', () => {
    const blob = serializeLangfuseCredential('pk-lf-public', 'sk-lf-secret');
    expect(parseLangfuseCredential(blob)).toEqual({ publicKey: 'pk-lf-public', secretKey: 'sk-lf-secret' });
    expect(parseLangfuseCredential('pk-lf-public|sk-lf-secret')).toEqual({
      publicKey: 'pk-lf-public',
      secretKey: 'sk-lf-secret',
    });
    expect(parseLangfuseCredential('not-a-credential')).toBeUndefined();
  });
});

describe('langfuse exporter', () => {
  it('builds a multi-span agent trace, not a single LLM generation', () => {
    const batch = buildAgentTraceBatch(agentSnapshot());
    const types = batch.events.map((event) => `${event.type}:${String(event.body.name ?? '')}`);
    expect(types.some((entry) => entry.startsWith('trace-create:trail.agent_run'))).toBe(true);
    expect(types).toContain('span-create:tool.get_quote');
    expect(types).toContain('span-create:tool.get_news');
    expect(types).toContain('generation-create:agent.generation');
    const trace = batch.events.find((event) => event.type === 'trace-create');
    expect((trace?.body.tags as string[]) ?? []).toContain('gold_case:gold-quote-1');
    expect(trace?.body.input).toBe('What is AAPL last price?');
    expect(trace?.body.output).toBe('AAPL last is 200.');
  });

  it('builds a deep-research trace with retrieval spans plus synthesis and report', () => {
    const batch = buildResearchTraceBatch(researchSnapshot());
    const names = batch.events.map((event) => String(event.body.name ?? ''));
    expect(names).toContain('trail.deep_research');
    expect(names).toContain('research.input');
    expect(names).toContain('retrieval.market.quote');
    expect(names).toContain('retrieval.research.news');
    expect(names).toContain('research.synthesis');
    expect(names).toContain('research.report');
  });

  it('omits payloads at minimal privacy', () => {
    const batch = buildAgentTraceBatch(agentSnapshot(), 'minimal');
    for (const event of batch.events) {
      expect(event.body.input).toBeUndefined();
      expect(event.body.output).toBeUndefined();
    }
  });
});

describe('langfuse scores', () => {
  it('writes groundedness and citation coverage from a research report', () => {
    const scores = scoresFromResearchReport(researchSnapshot().report, undefined, 4000);
    const names = scores.map((score) => score.name);
    expect(names).toContain('groundedness');
    expect(names).toContain('citation_coverage');
    expect(names).toContain('tool_retrieval_success');
    expect(names).toContain('task_completion');
    expect(names).toContain('latency_ms');
    expect(scores.find((score) => score.name === 'citation_coverage')?.value).toBe(1);
  });

  it('maps evaluation scores including groundedness', () => {
    const input: EvaluationScore[] = [
      { metric: 'groundedness', metricVersion: '1.0.0', score: 0.8, reason: 'claims cited' },
      { metric: 'task_completion', metricVersion: '1.0.0', score: 1 },
    ];
    const mapped = scoresFromEvaluation(input);
    expect(mapped.some((score) => score.name === 'groundedness' && score.value === 0.8)).toBe(true);
    expect(mapped.some((score) => score.name === 'task_completion')).toBe(true);
  });

  it('uses successful calls, not tool selection scores, for evaluation retrieval success', () => {
    const scores: EvaluationScore[] = [
      { metric: 'tool_recall', metricVersion: '1.0.0', score: 1 },
      { metric: 'tool_precision', metricVersion: '1.0.0', score: 0 },
    ];
    const failed: ToolCallRecord = {
      id: 'quote', toolName: 'get_quote', args: { symbol: 'AAPL.US' }, startedAt: 1, status: 'error',
    };
    const succeeded: ToolCallRecord = {
      id: 'market', toolName: 'get_market_status', args: {}, startedAt: 2, status: 'success',
    };
    const retrieval = (calls?: ToolCallRecord[]) =>
      scoresFromEvaluation(scores, calls).filter((score) => score.name === 'tool_retrieval_success');

    expect(retrieval([failed, succeeded])).toEqual([
      { name: 'tool_retrieval_success', value: 0.5, comment: '1/2 tools succeeded' },
    ]);
    expect(retrieval([succeeded])[0]?.value).toBe(1);
    expect(retrieval([failed])[0]?.value).toBe(0);
    expect(retrieval([])[0]?.value).toBe(0);
    expect(retrieval()).toEqual([]);
  });

  it('writes tool success and completion scores for agent runs', () => {
    const scores = scoresFromAgentRun({
      completed: true,
      toolCalls: agentSnapshot().toolCalls,
      latencyMs: 1500,
    });
    expect(scores.some((score) => score.name === 'task_completion' && score.value === 1)).toBe(true);
    expect(scores.some((score) => score.name === 'tool_retrieval_success' && score.value === 1)).toBe(true);
    expect(scores.some((score) => score.name === 'latency_ms' && score.value === 1500)).toBe(true);
  });
});

describe('langfuse backend', () => {
  const servers: Array<{ stop: () => void }> = [];
  afterAll(() => {
    for (const server of servers) server.stop();
  });

  it('exports a research run and writes scores back to the same trace', async () => {
    const mock = await startMock();
    servers.push(mock);
    const backend = new LangfuseEvaluationBackend({
      publicKey: 'pk-lf-test',
      secretKey: 'sk-lf-test',
      host: mock.host,
    });
    const ref = await backend.exportResearchRun(researchSnapshot());
    expect(ref.backend).toBe('langfuse');
    expect(ref.traceId).toBe('research-NVDA_US-1');
    const scores = scoresFromResearchReport(researchSnapshot().report, undefined, 4000);
    await backend.submitScores(ref.traceId!, scores);
    const ingestCalls = mock.captured.filter((entry) => entry.path === '/api/public/ingestion');
    expect(ingestCalls.length).toBeGreaterThanOrEqual(2);
    const second = ingestCalls[1]?.body as { batch?: Array<{ type: string; body: { name?: string; traceId?: string } }> };
    const scoreNames = (second.batch ?? []).filter((event) => event.type === 'score-create').map((event) => event.body.name);
    expect(scoreNames).toContain('groundedness');
    expect(scoreNames).toContain('citation_coverage');
    expect(second.batch?.every(event => event.body.traceId === ref.traceId)).toBe(true);
    expect(scoreNames).not.toContain('human');
    const matches = await backend.findTraces({ sessionId: undefined, startedAfter: 1_700_000_000_000 - 1000 });
    expect(matches.some((match) => match.traceId === ref.traceId)).toBe(true);
    const health = await backend.status();
    expect(health.available).toBe(true);
    expect(health.kind).toBe('langfuse');
  });

  it('does not throw when Langfuse is down — agent path keeps a diagnostic', async () => {
    const mock = await startMock({ failIngest: true, failHealth: true });
    servers.push(mock);
    const backend = new LangfuseEvaluationBackend({
      publicKey: 'pk-lf-test',
      secretKey: 'sk-lf-test',
      host: mock.host,
    });
    const ref = await backend.exportAgentRun(agentSnapshot());
    expect(ref.backend).toBe('langfuse');
    expect(ref.traceId).toBe('run-agent-1');
    expect(backend.lastErrorDetails).toContain('Langfuse API 500');
    const status = await backend.status();
    expect(status.available).toBe(false);
    await backend.submitScores('run-agent-1', [{ name: 'groundedness', value: 0.5 }]);
    expect(backend.lastErrorDetails).toBeDefined();
  });

  it('resolves to noop when tracing is off or credentials are missing', () => {
    expect(
      resolveLangfuseBackend({
        settings: { langfuseTracingEnabled: false, langfuseHost: '', privacyLevel: 'standard' },
        env: {},
      }).kind
    ).toBe('none');
    expect(
      resolveLangfuseBackend({
        settings: { langfuseTracingEnabled: true, langfuseHost: '', privacyLevel: 'standard' },
        env: {},
      }).kind
    ).toBe('none');
    expect(
      resolveLangfuseBackend({
        settings: { langfuseTracingEnabled: true, langfuseHost: 'http://localhost:9', privacyLevel: 'standard' },
        storedCredential: serializeLangfuseCredential('pk', 'sk'),
        env: {},
      }).kind
    ).toBe('langfuse');
    expect(isLangfuseTracingEnabled({ langfuseTracingEnabled: false }, { LANGFUSE_TRACING: 'true' })).toBe(true);
  });

  it('correlates an ingested Langfuse trace without treating it as LangSmith', async () => {
    const mock = await startMock();
    servers.push(mock);
    const dir = await mkdtemp(join(tmpdir(), 'trail-lf-corr-'));
    try {
      const store = new EvaluationStore(new JsonFileStore(dir));
      const backend = new LangfuseEvaluationBackend({
        publicKey: 'pk',
        secretKey: 'sk',
        host: mock.host,
      });
      await backend.exportAgentRun(agentSnapshot());
      const correlation = new TraceCorrelationService({ backend, store, now: () => 1_700_000_001_500 });
      const ref = await correlation.recordRun({
        trailRunId: 'run-agent-1',
        trailSessionId: 'session-1',
        startedAt: 1_700_000_000_000,
        completedAt: 1_700_000_001_500,
      });
      expect(ref.backend).toBe('langfuse');
      expect(ref.traceId).toBe('run-agent-1');
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it('keeps a Noop backend typed as EvaluationBackend', () => {
    const backend = new NoopEvaluationBackend();
    expect(backend.kind).toBe('none');
  });

  it('builds traceUrl using the actual host for EU, US regional cloud, and self-hosted instances', () => {
    const euClient = new LangfuseClient({ publicKey: 'pk', secretKey: 'sk', host: 'https://cloud.langfuse.com' });
    expect(euClient.traceUrl('abc')).toBe('https://cloud.langfuse.com/trace/abc');

    const usClient = new LangfuseClient({ publicKey: 'pk', secretKey: 'sk', host: 'https://us.cloud.langfuse.com' });
    expect(usClient.traceUrl('abc')).toBe('https://us.cloud.langfuse.com/trace/abc');

    const localClient = new LangfuseClient({ publicKey: 'pk', secretKey: 'sk', host: 'http://localhost:3000/' });
    expect(localClient.traceUrl('abc')).toBe('http://localhost:3000/trace/abc');
  });
});

describe('trace and score contracts', () => {
  const credentials = { publicKey: 'fixture-public', secretKey: 'fixture-secret' };

  it('preserves one root, run metadata and one linked event per call including retries', () => {
    const agent = agentSnapshot();
    agent.toolCalls.push({ ...agent.toolCalls[0], id: 'retry' });
    const research = researchSnapshot();
    research.capabilities.push({ ...research.capabilities[0], status: 'failed' });
    for (const [batch, snapshot] of [
      [buildAgentTraceBatch(agent), agent], [buildResearchTraceBatch(research), research],
    ] as const) {
      const roots = batch.events.filter(e => e.type === 'trace-create');
      expect(roots).toHaveLength(1);
      expect(roots[0].body.id).toBe(snapshot.trailRunId);
      expect(roots[0].body.metadata).toMatchObject(snapshot.metadata);
      const children = batch.events.filter(e => e.type !== 'trace-create');
      expect(children.every(e => e.body.traceId === snapshot.trailRunId)).toBe(true);
      expect(new Set(children.map(e => e.body.id)).size).toBe(children.length);
      const names = children.map(e => e.body.name);
      if ('toolCalls' in snapshot) {
        expect(names.filter(n => String(n).startsWith('tool.'))).toEqual(snapshot.toolCalls.map(t => 'tool.' + t.toolName));
      } else {
        expect(names.filter(n => String(n).startsWith('retrieval.'))).toEqual(snapshot.capabilities.map(c => 'retrieval.' + c.capabilityId));
        expect(roots[0].body.metadata).not.toHaveProperty('goldCaseId');
        expect(children.find(e => e.body.name === 'research.report')?.body.metadata).toMatchObject({
          stance: 'bullish', confidence: 0.72, sections: [{ key: 'market.quote', evidence: 1 }, { key: 'research.news', evidence: 1 }],
        });
      }
    }
  });

  it('attributes usage and failures without leaking provider errors or retrieval summaries', () => {
    const secret = 'sk-' + 'sensitive-fixture-abc';
    const error = { message: 'upstream ' + secret, code: 'NETWORK_ERROR' };
    const agent = { ...agentSnapshot(), error };
    const research = { ...researchSnapshot(), report: undefined, error: error.message,
      capabilities: [{ capabilityId: 'market.quote', status: 'unavailable', error: error.message, summary: error.message }] };
    const failed = buildAgentTraceBatch({ ...agent, model: undefined, usage: undefined });
    expect(failed.events.find(e => e.body.name === 'agent.error')?.body.level).toBe('ERROR');
    const usageOnly = buildAgentTraceBatch({ ...agent, model: undefined });
    expect(usageOnly.events.find(e => e.type === 'generation-create')?.body.usage).toMatchObject({ total: 52 });
    expect(buildAgentTraceBatch({ ...agent, usage: undefined }).events.find(e => e.type === 'generation-create')?.body)
      .toMatchObject({ model: agent.model, level: 'ERROR' });
    for (const privacy of ['standard', 'minimal', 'full'] as const) {
      const events = [...buildAgentTraceBatch(agent, privacy).events, ...buildResearchTraceBatch(research, privacy).events];
      expect(JSON.stringify(events)).not.toContain(secret);
      if (privacy === 'minimal') expect(JSON.stringify(events)).not.toContain('upstream');
    }
    expect(JSON.stringify(failed)).not.toContain(secret);
  });

  it('uses closed unit intervals, finite milliseconds and zero for empty denominators', () => {
    for (const value of [-1, 0, 0.25, 1, 2]) {
      const scores = scoresFromEvaluation((['groundedness', 'evidence_presence', 'task_completion'] as const)
        .map(metric => ({ metric, metricVersion: '1', score: value })), []);
      const bounded = Math.min(1, Math.max(0, value));
      expect(Object.fromEntries(scores.map(s => [s.name, s.value]))).toEqual({
        groundedness: bounded, citation_coverage: bounded, task_completion: bounded, tool_retrieval_success: 0,
      });
    }
    const report = { ...researchSnapshot().report, capabilityRuns: [], sections: [], runStatus: 'partial' as const };
    expect(Object.fromEntries(scoresFromResearchReport(report, undefined, 4050).map(s => [s.name, s.value]))).toEqual({
      groundedness: 0, citation_coverage: 0, task_completion: 0.5, tool_retrieval_success: 0, latency_ms: 4050,
    });
    const latency = (value: number) => scoresFromEvaluation([{ metric: 'latency', metricVersion: '1', score: 1, value }]);
    expect(latency(-50)[0]?.value).toBe(0);
    expect(latency(4050)[0]?.value).toBe(4050);
    for (const invalid of [NaN, Infinity, -Infinity]) {
      expect(latency(invalid)).toEqual([]);
      expect(scoresFromResearchReport(undefined, undefined, invalid)).toEqual([]);
    }
  });

  it('targets the configured trace and never serializes a non-finite human score', async () => {
    const batch: { name: string; value: number; traceId: string; comment?: string }[] = [];
    const backend = new LangfuseEvaluationBackend({ ...credentials, fetchImpl: async (_, init) => {
      const data = JSON.parse(String(init?.body));
      for (const item of data.batch) batch.push(item.body);
      return Response.json({ errors: [] });
    } });
    expect(backend.client.host).toBe('https://cloud.langfuse.com');
    await backend.submitFeedback('one', { score: 0 });
    await backend.submitFeedback('one', { score: NaN });
    await backend.submitScores('two', [{ name: 'task_completion', value: 1 }, { name: 'latency_ms', value: Infinity }]);
    expect(batch.map(e => [e.name, e.traceId, e.value])).toEqual([['human', 'one', 0], ['task_completion', 'two', 1]]);
  });

  it('isolates a timeout, a transport exception and malformed or credential-echoing ingest errors', async () => {
    const timed = new LangfuseClient({ ...credentials, timeoutMs: 10, fetchImpl: async (_, init) =>
      new Promise((_, reject) => init!.signal!.addEventListener('abort', () => reject(new Error('This operation was aborted')))) });
    expect(await timed.ingest(buildAgentTraceBatch(agentSnapshot()).events)).toMatchObject({ ok: false });
    expect(timed.lastErrorDetails).toContain('timed out');
    const token = Buffer.from(credentials.publicKey + ':' + credentials.secretKey).toString('base64');
    const echo = credentials.secretKey + ' Basic ' + token;
    for (const fetchImpl of [
      async () => new Response(echo, { status: 503 }),
      async () => Response.json({ errors: [{ message: echo }] }),
      async () => Response.json({ errors: [null] }),
      async () => { throw new Error(echo); },
    ]) {
      const backend = new LangfuseEvaluationBackend({ ...credentials, fetchImpl });
      const ref = await backend.exportAgentRun(agentSnapshot());
      expect(ref.traceId).toBe('run-agent-1');
      await backend.submitScores(ref.traceId!, [{ name: 'task_completion', value: 1 }]);
      expect(backend.lastErrorDetails).toBeTruthy();
      expect(backend.lastErrorDetails).not.toContain(token);
      expect(backend.lastErrorDetails).not.toContain(credentials.secretKey);
    }
  });
});
