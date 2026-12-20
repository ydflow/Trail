import { describe, expect, it } from 'bun:test';
import type { LlmModel } from '@finagent/core';
import { createStore } from 'jotai';
import type { FinagentClient } from '../client';
import { acceptsCredential, groupModelsByProvider, llmModelsAtom, llmStateAtom, refreshLlmSettingsAtom } from './llmAtoms';

const models: LlmModel[] = [
  { id: 'claude-a', provider: 'anthropic', name: 'Claude A' },
  { id: 'gpt-a', provider: 'openai', name: 'GPT A' },
  { id: 'claude-b', provider: 'anthropic', name: 'Claude B' },
  { id: 'gemini-a', provider: 'google', name: 'Gemini A' },
];

describe('LLM settings', () => {
  it('keeps setup editable but never offers to save a key for a runtime error', () => {
    expect(acceptsCredential({ provider: 'runtime', status: 'runtime_error' })).toBe(false);
    expect(acceptsCredential({ provider: 'runtime', status: 'missing_credential' })).toBe(false);
    expect(acceptsCredential({ provider: 'removed', status: 'unavailable' })).toBe(false);
    expect(acceptsCredential({ provider: 'deepseek', status: 'missing_credential' })).toBe(true);
  });

  it('clears stale selections when the active provider disappears after restart', async () => {
    const store = createStore();
    store.set(llmModelsAtom, models);
    store.set(llmStateAtom, { ...store.get(llmStateAtom), model: models[0], availableThinkingLevels: ['high'] });
    const failure = async () => ({ ok: false, error: { code: 'PI_UNKNOWN_PROVIDER', message: 'removed' } });
    const empty = async () => ({ ok: true, data: [] });
    await store.set(refreshLlmSettingsAtom, {
      llm: { getState: failure, listModels: failure, getProviders: empty, listCredentials: empty },
    } as unknown as FinagentClient);
    expect(store.get(llmStateAtom).model).toBeUndefined();
    expect(store.get(llmStateAtom).availableThinkingLevels).toEqual([]);
    expect(store.get(llmModelsAtom)).toEqual([]);
  });
});

describe('groupModelsByProvider', () => {
  it('groups models by provider preserving order', () => {
    const groups = groupModelsByProvider(models);
    expect(groups.map((group) => group.provider)).toEqual(['anthropic', 'openai', 'google']);
    expect(groups[0]?.models.map((model) => model.id)).toEqual(['claude-a', 'claude-b']);
    expect(groups[1]?.models).toHaveLength(1);
  });

  it('returns empty groups for an empty registry', () => {
    expect(groupModelsByProvider([])).toEqual([]);
  });
});
