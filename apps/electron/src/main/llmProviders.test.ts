import { describe, expect, it } from 'bun:test';
import { isLlmProvider, providerStatuses } from './llmProviders.ts';

describe('Pi provider status', () => {
  const unknown = { code: 'PI_UNKNOWN_PROVIDER', message: 'Unknown provider' };

  it('keeps the selected provider editable before the first key and after removal', () => {
    expect(providerStatuses([], [], 'deepseek')).toMatchObject([
      { provider: 'deepseek', status: 'missing_credential', modelCount: 0 },
    ]);
    expect(providerStatuses([], [], 'unknown')).toEqual([]);
  });

  it('reports an unregistered default instead of requesting a runtime credential', () => {
    expect(providerStatuses([], [], 'removed', unknown)).toMatchObject([
      { provider: 'removed', status: 'unavailable' },
    ]);
    expect(providerStatuses([], [{ provider: 'proxy', configured: false, custom: true }], 'proxy', unknown))
      .toMatchObject([{ provider: 'proxy', status: 'missing_credential' }]);
  });

  it('does not misdiagnose an unrelated exit as a missing key', () => {
    const error = { code: 'PI_RUNTIME_EXITED', message: 'Pi runtime exited with code 1.' };
    expect(providerStatuses([], [], 'deepseek', error)).toMatchObject([
      { provider: 'runtime', status: 'runtime_error', message: error.message },
    ]);
  });

  it('counts registered models and distinguishes saved keys for unavailable providers', () => {
    const models = [{ provider: 'one', id: 'a' }, { provider: 'one', id: 'b' }];
    const saved = ['one', 'two'].map(provider => ({ provider, configured: true }));
    expect(providerStatuses(models, saved, 'one')).toMatchObject([
      { provider: 'one', status: 'connected', modelCount: 2 },
      { provider: 'two', status: 'unavailable', modelCount: 0 },
    ]);
  });

  it('respects Pi-managed credentials without treating setup-only presets as authenticated', () => {
    expect(providerStatuses([
      { provider: 'external', id: 'external', api: 'openai-completions' },
      { provider: 'DeepSeek', id: 'setup', api: 'trail-local-setup-DeepSeek' },
    ], [])).toMatchObject([
      { provider: 'external', status: 'connected' },
      { provider: 'DeepSeek', status: 'missing_credential' },
    ]);
  });

  it('keeps other services and internal storage keys out of the LLM list', () => {
    expect(['runtime', 'financial:massive', 'langsmith', 'langfuse', 'custom:example', 'example'].filter(isLlmProvider))
      .toEqual(['example']);
  });
});
