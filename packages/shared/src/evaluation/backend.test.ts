import { describe, expect, it } from 'bun:test';
import { LangSmithEvaluationBackend, resolveBackend } from './backend.ts';

describe('LangSmithEvaluationBackend endpoint normalization (#186)', () => {
  it('normalizes an endpoint without URL scheme instead of throwing TypeError', () => {
    const backend = new LangSmithEvaluationBackend({
      apiKey: 'test-key',
      project: 'demo',
      endpoint: 'smith.langchain.com',
    });
    expect(backend.kind).toBe('langsmith');
    expect(backend.traceUrl('run-1')).toBe('https://smith.langchain.com/r/run-1');
  });

  it('resolveBackend handles scheme-less and whitespace-only endpoints without throwing', () => {
    const bare = resolveBackend(
      { tracingEnabled: true, langsmithProject: 'demo', langsmithEndpoint: 'smith.langchain.com' },
      'test-key',
    );
    expect(bare.kind).toBe('langsmith');

    const blank = resolveBackend(
      { tracingEnabled: true, langsmithProject: 'demo', langsmithEndpoint: '   ' },
      'test-key',
    );
    expect(blank.kind).toBe('langsmith');
  });

  it('preserves valid endpoints including subpaths', () => {
    const backend = new LangSmithEvaluationBackend({
      apiKey: 'test-key',
      project: 'demo',
      endpoint: 'https://eu.api.smith.langchain.com/v1/',
    });
    expect(backend.traceUrl('run-2')).toBe('https://smith.langchain.com/r/run-2');

    const custom = new LangSmithEvaluationBackend({
      apiKey: 'test-key',
      project: 'demo',
      endpoint: 'http://localhost:1984/api/',
    });
    expect(custom.traceUrl('run-3')).toBe('http://localhost:1984/r/run-3');
  });
});
