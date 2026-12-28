import { afterAll, beforeAll, expect, it } from 'bun:test';
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { Simulate } from 'react-dom/test-utils';
import { installHappyDom } from '../../test/setupHappyDom';
import { withI18n } from '../../test/i18n';
import { fallbackClient, FinagentClientProvider } from '../../client';

let restore: () => void;
let ModelEditor: typeof import('./ModelEditor')['ModelEditor'];
beforeAll(async () => {
  restore = installHappyDom().restore;
  ({ ModelEditor } = await import('./ModelEditor'));
});
afterAll(() => restore());

it('confirms billable probes, stops the queue and guards the unsaved provider draft', async () => {
  const node = document.createElement('div');
  document.body.append(node);
  const root = createRoot(node);
  const calls: string[] = [];
  let closed = 0;
  let release!: () => void;
  const pending = new Promise<void>(resolve => { release = resolve; });
  const initial = {
    name: 'test', displayName: 'Fixture', baseUrl: 'http://127.0.0.1:8999', api: 'openai-completions' as const,
    models: ['alpha', 'beta', 'gamma'].map(id => ({ id, name: id })),
  };
  const client: typeof fallbackClient = {
    ...fallbackClient, llm: {
      ...fallbackClient.llm,
      checkProvider: async ({ action, modelId }) => {
        calls.push(action + '/' + modelId);
        if (action === 'test') await pending;
        return { ok: true, data: { api: initial.api, baseUrl: initial.baseUrl, tests: [] } };
      },
    },
  };
  const click = async (text: string) => {
    const button = Array.from(node.querySelectorAll('button')).find(b => b.textContent === text);
    expect(button, text).toBeDefined();
    await act(async () => button!.click());
  };
  try {
    await act(async () => root.render(withI18n(<FinagentClientProvider client={client}>
      <ModelEditor initial={initial} hasKey close={() => closed++} saved={() => {}} />
    </FinagentClientProvider>, 'en-US')));
    await click('Detect');
    expect(calls).toEqual([]);
    await click('Run tests');
    expect(calls).toEqual(['detect/alpha']);
    await click('Test selected');
    expect(calls).toHaveLength(1);
    await click('Run tests');
    expect(calls).toEqual(['detect/alpha', 'test/alpha']);
    await click('Stop remaining tests');
    await act(async () => release());
    expect(calls).toEqual(['detect/alpha', 'test/alpha']);
    await click('Test selected');
    await click('Run tests');
    expect(calls.slice(2)).toEqual(['test/alpha', 'test/beta', 'test/gamma']);
    const input = node.querySelector<HTMLInputElement>('#ms-name')!;
    await act(async () => { input.value = 'Unsaved'; Simulate.change(input); });
    await act(async () => node.querySelector<HTMLButtonElement>('[aria-label="Close dialog"]')!.click());
    expect(closed).toBe(0);
    await click('Keep editing');
    expect(input.value).toBe('Unsaved');
    await act(async () => node.querySelector<HTMLButtonElement>('[aria-label="Close dialog"]')!.click());
    await click('Discard changes');
    expect(closed).toBe(1);
  } finally {
    release();
    await act(async () => root.unmount());
    node.remove();
  }
});
