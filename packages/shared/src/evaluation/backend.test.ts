import { describe, it, expect } from 'bun:test';
import { LangSmithEvaluationBackend, resolveBackend } from './backend.ts';

describe('LangSmithEvaluationBackend endpoint handling', () => {
  it('prepends https:// when endpoint omits a URL scheme instead of throwing TypeError', async () => {
    const requested: string[] = [];
    const backend = new LangSmithEvaluationBackend({
      apiKey: 'ls-test',
      project: 'demo',
      endpoint: 'smith.langchain.com/',
      fetchImpl: (async (url: string | URL | Request) => {
        requested.push(String(url));
        return new Response(JSON.stringify({ projects: [{ org_id: 'org-1' }] }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      }) as unknown as typeof fetch,
    });

    const status = await backend.status();
    expect(status.available).toBe(true);
    expect(status.endpoint).toBe('https://smith.langchain.com');
    expect(requested[0]).toBe('https://smith.langchain.com/projects?limit=1');
    expect(backend.traceUrl('trace-1')).toBe('https://smith.langchain.com/o/org-1/projects/p/demo/r/trace-1?peek=1');
  });

  it('uses the exact API hostname and preserves the origin of a self-hosted endpoint', async () => {
    for (const [endpoint, origin] of [
      ['https://api.smith.langchain.com///', 'https://smith.langchain.com'],
      ['https://traces.example.org/api.smith.langchain.com///', 'https://traces.example.org'],
    ]) {
      const backend = new LangSmithEvaluationBackend({
        apiKey: 'test', project: 'demo', endpoint,
        fetchImpl: async () => Response.json({ projects: [{ org_id: 'org' }] }),
      });
      expect((await backend.status()).endpoint).toBe(endpoint.slice(0, -3));
      expect(backend.traceUrl('trace')).toBe(origin + '/o/org/projects/p/demo/r/trace?peek=1');
    }
  });

  it('falls back to DEFAULT_LANGSMITH_API for whitespace-only endpoints', async () => {
    const backend = new LangSmithEvaluationBackend({
      apiKey: 'ls-test',
      project: 'demo',
      endpoint: '   ',
      fetchImpl: (async () =>
        new Response(JSON.stringify({ projects: [{ org_id: 'org-1' }] }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        })) as unknown as typeof fetch,
    });

    const status = await backend.status();
    expect(status.available).toBe(true);
    expect(status.endpoint).toBe('https://api.smith.langchain.com');
    expect(backend.traceUrl('trace-2')).toBe('https://smith.langchain.com/o/org-1/projects/p/demo/r/trace-2?peek=1');
  });

  it('degrades malformed URLs to unavailable status instead of throwing during construction', async () => {
    const backend = new LangSmithEvaluationBackend({
      apiKey: 'ls-test',
      project: 'demo',
      endpoint: 'not a valid host/path',
    });

    const status = await backend.status();
    expect(status.available).toBe(false);
    expect(status.kind).toBe('langsmith');
    expect(status.message).toBeTruthy();
    expect(backend.traceUrl('trace-3')).toBeUndefined();
  });

  it('preserves valid endpoints with subpaths and resolves safely via resolveBackend', () => {
    const withSubpath = new LangSmithEvaluationBackend({
      apiKey: 'ls-test',
      project: 'demo',
      endpoint: 'https://langsmith.internal.example/api/v1/',
    });
    expect(withSubpath).toBeInstanceOf(LangSmithEvaluationBackend);

    const resolved = resolveBackend(
      { tracingEnabled: true, langsmithProject: 'demo', langsmithEndpoint: 'smith.langchain.com' },
      'ls-test',
    );
    expect(resolved.kind).toBe('langsmith');
  });
});
