import { describe, expect, it } from 'bun:test';
import type { Message, Run, TraceReference } from '@finagent/core';
import type { FinagentClient } from '../client';
import { loadSessionTraceSources, projectSessionTrace } from './traceData';

/**
 * Minimal kernel mock covering only the IPC surface `loadSessionTraceSources`
 * reads. Like the real kernel store, `listRuns` / `getMessages` return the
 * WHOLE session — attributing transcript entries to a single run is the job of
 * the loader/projection, not of the store.
 */
function clientWithSession(
  runs: Run[],
  messages: Message[],
  traceRef?: TraceReference
): FinagentClient {
  return {
    kernel: {
      listRuns: async () => ({ ok: true, data: runs }),
      getMessages: async () => ({ ok: true, data: messages }),
    },
    evaluation: {
      getTraceLink: async () => (traceRef ? { ok: true, data: { traceRef } } : { ok: false }),
    },
  } as unknown as FinagentClient;
}

const sessionId = 'session-1';

// Scenario from ydflow/Trail#472: two consecutive runs in one session, both
// completed, each with one assistant message stamped at its completion time.
//
// | run | start–end (ms) | tool records                     |
// | A   | 1000–2000      | a1, get_quote, 1200–1500         |
// | B   | 3000–4000      | []                               |
const runA: Run = {
  id: 'A',
  sessionId,
  status: 'completed',
  input: 'Quote NVDA',
  startedAt: 1000,
  completedAt: 2000,
  answer: 'NVDA is at 120.',
};

const runB: Run = {
  id: 'B',
  sessionId,
  status: 'completed',
  input: 'Thanks, anything else?',
  startedAt: 3000,
  completedAt: 4000,
  answer: 'That is all for now.',
};

const assistantA: Message = {
  id: 'msg-a',
  role: 'assistant',
  content: 'NVDA is at 120.',
  timestamp: 2000,
  toolCalls: [
    {
      id: 'a1',
      toolName: 'get_quote',
      args: { symbol: 'NVDA.US' },
      startedAt: 1200,
      completedAt: 1500,
      status: 'success',
      result: { lastPrice: 120 },
    },
  ],
};

const assistantB: Message = {
  id: 'msg-b',
  role: 'assistant',
  content: 'That is all for now.',
  timestamp: 4000,
  toolCalls: [],
};

const userA: Message = { id: 'user-a', role: 'user', content: runA.input, timestamp: 1000 };
const userB: Message = { id: 'user-b', role: 'user', content: runB.input, timestamp: 3000 };

describe('session trace attribution (ydflow/Trail#472)', () => {
  it('does not list the previous run\'s tool calls for a run that used no tools', async () => {
    const client = clientWithSession([runA, runB], [userA, assistantA, userB, assistantB]);

    const sourceB = await loadSessionTraceSources(client, sessionId, 'B');
    expect(sourceB).not.toBeNull();
    const traceB = projectSessionTrace(sourceB!);

    expect(traceB.runId).toBe('B');
    // B used no tools: tools, timeline, sources and completeness borrow nothing from A.
    expect(traceB.tools).toEqual([]);
    expect(traceB.steps.filter((step) => step.kind === 'tool')).toEqual([]);
    expect(traceB.sources).not.toContain('message');
    expect(traceB.completeness).toBe('minimal');

    // A still exposes its own recorded call.
    const sourceA = await loadSessionTraceSources(client, sessionId, 'A');
    expect(sourceA).not.toBeNull();
    const traceA = projectSessionTrace(sourceA!);
    expect(traceA.runId).toBe('A');
    expect(traceA.tools.map((tool) => tool.id)).toEqual(['a1']);
    expect(traceA.tools[0].toolName).toBe('get_quote');
    expect(traceA.steps.some((step) => step.kind === 'tool' && step.tool?.id === 'a1')).toBe(true);
  });

  it('does not borrow earlier tool calls when the run has no assistant message', async () => {
    const runBFailed: Run = {
      ...runB,
      status: 'failed',
      answer: undefined,
      error: { code: 'RUNTIME_CRASHED', message: 'runtime crashed' },
    };
    const client = clientWithSession([runA, runBFailed], [userA, assistantA, userB]);

    const traceB = projectSessionTrace(
      (await loadSessionTraceSources(client, sessionId, 'B'))!
    );

    expect(traceB.runId).toBe('B');
    expect(traceB.tools).toEqual([]);
    expect(traceB.steps.filter((step) => step.kind === 'tool')).toEqual([]);
    expect(traceB.completeness).toBe('minimal');
  });

  it('lists only the run\'s own tool calls when both runs used tools', async () => {
    const assistantBWithCall: Message = {
      ...assistantB,
      content: 'AAPL is at 200.',
      toolCalls: [
        {
          id: 'b1',
          toolName: 'get_quote',
          args: { symbol: 'AAPL.US' },
          startedAt: 3200,
          completedAt: 3500,
          status: 'success',
          result: { lastPrice: 200 },
        },
      ],
    };
    const client = clientWithSession([runA, runB], [userA, assistantA, userB, assistantBWithCall]);

    const traceA = projectSessionTrace((await loadSessionTraceSources(client, sessionId, 'A'))!);
    const traceB = projectSessionTrace((await loadSessionTraceSources(client, sessionId, 'B'))!);

    expect(traceA.tools.map((tool) => tool.id)).toEqual(['a1']);
    expect(traceB.tools.map((tool) => tool.id)).toEqual(['b1']);
    expect(traceB.steps.filter((step) => step.kind === 'tool').map((step) => step.tool?.id)).toEqual(['b1']);
    expect(traceB.completeness).toBe('partial');
  });

  it('keeps the missing state for legacy records that fit no run window', async () => {
    // Legacy transcript: the only tooled assistant message is stamped outside
    // every run window, so no run can reliably own it.
    const legacyAssistant: Message = { ...assistantA, id: 'msg-legacy', timestamp: 9999 };
    const client = clientWithSession([runA, runB], [userA, legacyAssistant, userB, assistantB]);

    for (const runId of ['A', 'B']) {
      const trace = projectSessionTrace((await loadSessionTraceSources(client, sessionId, runId))!);
      expect(trace.runId).toBe(runId);
      expect(trace.tools).toEqual([]);
      expect(trace.sources).not.toContain('message');
      expect(trace.completeness).toBe('minimal');
    }

    const unfinishedRecord: Run = { ...runB, completedAt: undefined };
    const missingEnd = clientWithSession([runA, unfinishedRecord], [userA, assistantA, userB, legacyAssistant]);
    const traceB = projectSessionTrace((await loadSessionTraceSources(missingEnd, sessionId, 'B'))!);
    expect(traceB.tools).toEqual([]);
    expect(traceB.sources).not.toContain('message');
    expect(traceB.completeness).toBe('minimal');

    // A run without a usable start timestamp has no window to attribute by.
    const legacyRun: Run = { ...runB, id: 'L', startedAt: 0 };
    const legacyClient = clientWithSession([runA, legacyRun], [userA, assistantA, userB, assistantB]);
    const traceL = projectSessionTrace((await loadSessionTraceSources(legacyClient, sessionId, 'L'))!);
    expect(traceL.tools).toEqual([]);
    expect(traceL.completeness).toBe('minimal');
  });

  it('drops contested messages when run windows overlap instead of guessing', async () => {
    // A: 1000–2500, B: 2000–4000. A's assistant message (2500) lies in both
    // windows; B's own call (4000) lies only in B's.
    const runAOverlap: Run = { ...runA, completedAt: 2500 };
    const runBOverlap: Run = { ...runB, startedAt: 2000 };
    const assistantAOverlap: Message = { ...assistantA, timestamp: 2500 };
    const userBOverlap: Message = { ...userB, timestamp: 2000 };
    const assistantBOwn: Message = {
      ...assistantB,
      toolCalls: [
        { id: 'b1', toolName: 'get_quote', args: { symbol: 'AAPL.US' }, startedAt: 3200, completedAt: 3500, status: 'success' },
      ],
    };
    const client = clientWithSession(
      [runAOverlap, runBOverlap],
      [userA, assistantAOverlap, userBOverlap, assistantBOwn]
    );

    const traceA = projectSessionTrace((await loadSessionTraceSources(client, sessionId, 'A'))!);
    const traceB = projectSessionTrace((await loadSessionTraceSources(client, sessionId, 'B'))!);

    expect(traceA.tools).toEqual([]);
    expect(traceA.completeness).toBe('minimal');
    expect(traceB.tools.map((tool) => tool.id)).toEqual(['b1']);
  });

  it('keeps the trace link and live tool calls authoritative for a running run', async () => {
    const traceRef: TraceReference = { backend: 'langsmith', traceId: 't-472', threadId: 'pi-472' };
    const runC: Run = { ...runB, id: 'C', status: 'running', startedAt: 5000, completedAt: undefined, answer: undefined };
    const userC: Message = { id: 'user-c', role: 'user', content: runC.input, timestamp: 5000 };
    const client = clientWithSession([runA, runB, runC], [userA, assistantA, userB, assistantB, userC], traceRef);

    const source = await loadSessionTraceSources(client, sessionId, 'C');
    expect(source).not.toBeNull();
    expect(source!.traceRef).toEqual(traceRef);
    expect(source!.messages.map((message) => message.id)).toEqual(['user-c']);

    // Before the first live tool event nothing is borrowed from finished runs.
    const traceIdle = projectSessionTrace(source!);
    expect(traceIdle.status).toBe('running');
    expect(traceIdle.tools).toEqual([]);
    expect(traceIdle.sources).not.toContain('message');
    expect(traceIdle.traceRef).toEqual(traceRef);

    // Live tool calls still take precedence (source 'event'), never as 'success'.
    const traceLive = projectSessionTrace({
      ...source!,
      liveToolCalls: [
        { id: 'live-1', toolName: 'get_quote', args: { symbol: 'NVDA.US' }, startedAt: 5100, status: 'running' },
      ],
    });
    expect(traceLive.tools.map((tool) => tool.id)).toEqual(['live-1']);
    expect(traceLive.tools[0].source).toBe('event');
    expect(traceLive.tools[0].status).toBe('running');
    expect(traceLive.traceRef).toEqual(traceRef);
  });
});
