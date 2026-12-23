import { describe, expect, it } from 'bun:test';
import { PiEventAdapter } from './pi-event-adapter.ts';

function adapter(): PiEventAdapter {
  return new PiEventAdapter({ sessionId: 's1', runId: 'r1', now: () => 1 });
}

describe('PiEventAdapter provider usage', () => {
  it('carries provider-reported usage into the completed message', () => {
    const events = adapter().consume({
      type: 'agent_end',
      messages: [
        { role: 'user', content: 'hi' },
        {
          role: 'assistant',
          content: 'ok',
          usage: { input: 1200, output: 300, cacheRead: 800, cacheWrite: 0, cost: 0.05, totalTokens: 2300 },
        },
      ],
    });

    const completed = events.find((event) => event.type === 'message_completed');
    expect(completed?.payload).toMatchObject({
      usage: { inputTokens: 1200, outputTokens: 300, costUsd: 0.05 },
    });
  });

  it('reads a nested Pi cost breakdown into costUsd without dropping the total', () => {
    const events = adapter().consume({
      type: 'agent_end',
      messages: [
        { role: 'user', content: 'hi' },
        {
          role: 'assistant',
          content: 'ok',
          usage: {
            input: 1200, output: 300, cacheRead: 0, cacheWrite: 0, totalTokens: 1500,
            cost: { input: 0.02, output: 0.03, cacheRead: 0, cacheWrite: 0, total: 0.05 },
          },
        },
      ],
    });

    const completed = events.find((event) => event.type === 'message_completed');
    expect(completed?.payload).toMatchObject({
      usage: { inputTokens: 1200, outputTokens: 300, cacheReadTokens: 0, cacheWriteTokens: 0, costUsd: 0.05 },
    });
  });

  it('reports a nested breakdown total of 0 as costUsd 0', () => {
    const events = adapter().consume({
      type: 'agent_end',
      messages: [
        {
          role: 'assistant',
          content: 'ok',
          usage: { input: 1200, output: 300, cacheRead: 0, cacheWrite: 0, cost: { input: 0, output: 0, total: 0 } },
        },
      ],
    });

    const completed = events.find((event) => event.type === 'message_completed');
    expect(completed?.payload).toMatchObject({ usage: { inputTokens: 1200, outputTokens: 300, costUsd: 0 } });
  });

  it('omits costUsd when the breakdown has no total instead of summing its parts', () => {
    const events = adapter().consume({
      type: 'agent_end',
      messages: [
        {
          role: 'assistant',
          content: 'ok',
          usage: {
            input: 1200, output: 300, cacheRead: 800, cacheWrite: 0,
            cost: { input: 0.02, output: 0.03, cacheRead: 0, cacheWrite: 0 },
          },
        },
      ],
    });

    expect(events.map((event) => event.type)).toEqual(['message_started', 'message_completed', 'run_completed']);
    const completed = events.find((event) => event.type === 'message_completed');
    expect(completed?.payload).toMatchObject({
      usage: { inputTokens: 1200, outputTokens: 300, cacheReadTokens: 800, cacheWriteTokens: 0 },
    });
    expect(completed?.payload).not.toHaveProperty('usage.costUsd');
  });

  it.each([NaN, Infinity, 'abc', {}, -0.05])('omits costUsd when the breakdown total is %p', (total) => {
    const events = adapter().consume({
      type: 'agent_end',
      usage: { input: 10, output: 4, cacheRead: 800, cacheWrite: 0, cost: { input: 0.02, output: 0.03, total } },
    });

    expect(events.map((event) => event.type)).toEqual(['message_completed', 'run_completed']);
    const completed = events.find((event) => event.type === 'message_completed');
    expect(completed?.payload).toMatchObject({
      usage: { inputTokens: 10, outputTokens: 4, cacheReadTokens: 800, cacheWriteTokens: 0 },
    });
    expect(completed?.payload).not.toHaveProperty('usage.costUsd');
  });

  it('reads usage from the event itself when the runtime reports it there', () => {
    const events = adapter().consume({
      type: 'agent_end',
      usage: { inputTokens: 10, outputTokens: 4, costUsd: 0.001 },
    });

    const completed = events.find((event) => event.type === 'message_completed');
    expect(completed?.payload).toMatchObject({
      usage: { inputTokens: 10, outputTokens: 4, costUsd: 0.001 },
    });
  });

  it('omits usage when the provider reports none', () => {
    const events = adapter().consume({
      type: 'agent_end',
      messages: [{ role: 'assistant', content: 'ok' }],
    });

    const completed = events.find((event) => event.type === 'message_completed');
    expect(completed).toBeDefined();
    expect(completed?.payload).not.toHaveProperty('usage');
  });
});
