import { afterAll, beforeAll, describe, expect, it } from 'bun:test';
import React, { act } from 'react';
import { Provider, createStore } from 'jotai';
import type { ApiResult, MethodCommand, MethodVersion } from '@finagent/core';
import type { SupportedLocale } from '@finagent/i18n';
import { fallbackClient, FinagentClientProvider, type FinagentClient } from '../../client';
import { installHappyDom } from '../../test/setupHappyDom';
import { withI18n } from '../../test/i18n';

let restoreDom: (() => void) | undefined;

beforeAll(() => {
  restoreDom = installHappyDom().restore;
});

afterAll(() => {
  restoreDom?.();
});

async function flushAsync(rounds = 4): Promise<void> {
  for (let i = 0; i < rounds; i += 1) {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
  }
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((r) => {
    resolve = r;
  });
  return { promise, resolve };
}

function methodClient(methods: (cmd: MethodCommand) => Promise<ApiResult<MethodVersion[]>>): FinagentClient {
  return {
    ...fallbackClient,
    research: { ...fallbackClient.research!, methods },
  };
}

async function render(client: FinagentClient, locale?: SupportedLocale) {
  const { createRoot } = await import('react-dom/client');
  const { MethodLibrary } = await import('./MethodLibrary');
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  const store = createStore();
  await act(async () => {
    root.render(
      withI18n(
        <Provider store={store}>
          <FinagentClientProvider client={client}>
            <MethodLibrary aside={null} toolbar={null} />
          </FinagentClientProvider>
        </Provider>,
        locale,
      ),
    );
  });
  await flushAsync();
  const cleanup = async () => {
    await act(async () => root.unmount());
    container.remove();
  };
  return { container, cleanup };
}

function find(container: HTMLElement, testId: string): HTMLElement | null {
  return container.querySelector<HTMLElement>(`[data-testid="${testId}"]`);
}

async function click(container: HTMLElement, testId: string): Promise<void> {
  const element = find(container, testId);
  expect(element).not.toBeNull();
  await act(async () => {
    element!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
  });
}

async function clickCancel(container: HTMLElement): Promise<void> {
  const button = Array.from(container.querySelectorAll('button')).find((item) => item.textContent === 'Cancel');
  expect(button).toBeDefined();
  await act(async () => {
    button!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
  });
}

async function pick(container: HTMLElement, field: string, value: string): Promise<void> {
  const select = container.querySelector<HTMLSelectElement>(`[data-testid="method-${field}"]`);
  expect(select).not.toBeNull();
  await act(async () => {
    select!.value = value;
    select!.dispatchEvent(new Event('change', { bubbles: true }));
  });
}

function selectedValue(container: HTMLElement, field: string): string {
  return container.querySelector<HTMLSelectElement>(`[data-testid="method-${field}"]`)?.value ?? '';
}

const savedMethod: MethodVersion = {
  id: 'method_1',
  family: 'manual',
  version: 1,
  createdAt: 1_784_000_000_000,
  recipe: { trigger: 'demand', target: 'revenue', skip: 'numeric', counter: 'timing' },
  state: 'draft',
};

async function typeQuestion(container: HTMLElement, value: string): Promise<void> {
  const field = find(container, 'method-question') as HTMLTextAreaElement;
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(field, value);
    field.dispatchEvent(new Event('input', { bubbles: true }));
  });
}

function previewState(container: HTMLElement) {
  const field = find(container, 'method-question') as HTMLTextAreaElement;
  const helpId = field.getAttribute('aria-describedby');
  return {
    question: field.value,
    help: helpId && document.getElementById(helpId)?.textContent,
    match: find(container, 'method-match')?.dataset.match,
  };
}

function saveInputs(commands: MethodCommand[]) {
  return commands.filter(
    (cmd): cmd is Extract<MethodCommand, { action: 'save' }> => cmd.action === 'save',
  );
}

describe('MethodLibrary manual method retry', () => {
  it('keeps the recipe after a failed first save and retries the same values', async () => {
    const commands: MethodCommand[] = [];
    const replies: Array<ApiResult<MethodVersion[]>> = [
      { ok: false, error: { code: 'SAVE_FAILED', message: 'storage unavailable' } },
      { ok: true, data: [savedMethod] },
    ];
    const { container, cleanup } = await render(
      methodClient(async (cmd) => {
        commands.push(cmd);
        if (cmd.action === 'list') return { ok: true, data: [] };
        return replies.shift()!;
      }),
    );

    await click(container, 'method-new');
    await pick(container, 'trigger', 'demand');
    await pick(container, 'target', 'revenue');

    await click(container, 'method-save');
    await flushAsync();

    expect(saveInputs(commands)).toHaveLength(1);
    expect(selectedValue(container, 'trigger')).toBe('demand');
    expect(selectedValue(container, 'target')).toBe('revenue');
    expect(selectedValue(container, 'skip')).toBe('numeric');
    expect(selectedValue(container, 'counter')).toBe('timing');
    expect(find(container, 'method-card')).not.toBeNull();
    expect(container.querySelector('[role="alert"]')?.textContent).toContain('Unable to read or save');

    await click(container, 'method-save');
    await flushAsync();

    const saves = saveInputs(commands);
    expect(saves).toHaveLength(2);
    expect(saves[1]).toEqual({
      action: 'save',
      recipe: { trigger: 'demand', target: 'revenue', skip: 'numeric', counter: 'timing' },
    });
    expect(container.querySelector('[role="alert"]')).toBeNull();
    expect(find(container, 'method-save')).toBeNull();
    expect(find(container, 'method-version')?.textContent).toBe('v1');
    expect(find(container, 'method-state')?.textContent).toBe('Draft');
    expect(container.textContent).toContain('Demand');

    await cleanup();
  });

  it('does not submit twice while the first save is still pending', async () => {
    const pending = deferred<ApiResult<MethodVersion[]>>();
    const commands: MethodCommand[] = [];
    const { container, cleanup } = await render(
      methodClient(async (cmd) => {
        commands.push(cmd);
        if (cmd.action === 'list') return { ok: true, data: [] };
        return pending.promise;
      }),
    );

    await click(container, 'method-new');
    await click(container, 'method-save');
    await flushAsync();

    const save = find(container, 'method-save') as HTMLButtonElement;
    expect(save.disabled).toBe(true);
    await click(container, 'method-save');
    expect(saveInputs(commands)).toHaveLength(1);

    await act(async () => {
      pending.resolve({ ok: false, error: { code: 'SAVE_FAILED', message: 'storage unavailable' } });
    });
    await flushAsync();
    expect(find(container, 'method-card')).not.toBeNull();
    expect(selectedValue(container, 'trigger')).toBe('channel');

    await cleanup();
  });

  it('cancels a failed manual save and clears the error', async () => {
    const commands: MethodCommand[] = [];
    const { container, cleanup } = await render(
      methodClient(async (cmd) => {
        commands.push(cmd);
        if (cmd.action === 'list') return { ok: true, data: [] };
        return { ok: false, error: { code: 'SAVE_FAILED', message: 'storage unavailable' } };
      }),
    );

    await click(container, 'method-new');
    await pick(container, 'trigger', 'demand');
    await click(container, 'method-save');
    await flushAsync();
    expect(container.querySelector('[role="alert"]')).not.toBeNull();

    await clickCancel(container);
    await flushAsync();

    expect(container.querySelector('[role="alert"]')).toBeNull();
    expect(find(container, 'method-card')).toBeNull();
    expect(find(container, 'method-new')).not.toBeNull();
    expect((find(container, 'method-new') as HTMLButtonElement).disabled).toBe(false);
    expect(saveInputs(commands)).toHaveLength(1);

    await cleanup();
  });

  it('leaves the existing-version failure path unchanged', async () => {
    const commands: MethodCommand[] = [];
    const { container, cleanup } = await render(
      methodClient(async (cmd) => {
        commands.push(cmd);
        if (cmd.action === 'list') return { ok: true, data: [savedMethod] };
        return { ok: false, error: { code: 'VERSION_CONFLICT', message: 'stale version' } };
      }),
    );

    await click(container, 'method-edit');
    await click(container, 'method-save');
    await flushAsync();

    const saves = saveInputs(commands);
    expect(saves).toHaveLength(1);
    expect(saves[0]).toEqual({ action: 'save', parent: 'method_1', recipe: savedMethod.recipe });
    expect(find(container, 'method-card')).toBeNull();
    expect(container.querySelector('[role="alert"]')?.textContent).toContain('Unable to read or save');

    await cleanup();
  });
});

describe('MethodLibrary question preview', () => {
  const example = '合同负债下降是否说明终端需求走弱？';
  const chineseOnly = 'The preview only matches questions written in Simplified Chinese.';
  const client = (commands: MethodCommand[]) => methodClient(async (cmd) => {
    commands.push(cmd);
    return { ok: true, data: [savedMethod] };
  });

  it('explains the Chinese example in English until the question is edited', async () => {
    const commands: MethodCommand[] = [];
    const { container, cleanup } = await render(client(commands));
    const explained = {
      question: example,
      help: `${chineseOnly} This example asks: “Does a decline in contract liabilities indicate weaker demand?”`,
      match: 'match',
    };
    expect(previewState(container)).toEqual(explained);

    await typeQuestion(container, '经销商库存上升是否说明终端需求走弱？');
    expect(previewState(container)).toEqual({
      question: '经销商库存上升是否说明终端需求走弱？', help: chineseOnly, match: 'match',
    });

    await typeQuestion(container, 'Does a decline in contract liabilities indicate weaker demand?');
    expect(previewState(container)).toMatchObject({ help: chineseOnly, match: 'numeric' });

    await typeQuestion(container, `${example} `);
    expect(previewState(container)).toEqual({ ...explained, question: `${example} ` });
    expect(commands).toEqual([{ action: 'list' }]);

    await cleanup();
  });

  it('shows no explanation in the Chinese view', async () => {
    const { container, cleanup } = await render(client([]), 'zh-CN');
    expect(previewState(container)).toEqual({ question: example, help: null, match: 'match' });
    expect(find(container, 'method-question-help')).toBeNull();
    await cleanup();
  });
});
