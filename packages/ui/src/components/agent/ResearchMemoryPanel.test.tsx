import { afterAll, afterEach, beforeAll, beforeEach, expect, it, mock } from 'bun:test';
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { Simulate } from 'react-dom/test-utils';
import type { FinagentClient } from '../../client';
import { installHappyDom } from '../../test/setupHappyDom';
import { I18nextProvider, makeTestI18n } from '../../test/i18nTest';
import { ResearchMemoryPanel } from './ResearchMemoryPanel';

type Memory = NonNullable<FinagentClient['memory']>;
const i18n = makeTestI18n('en-US');
let root: Root;
let container: HTMLDivElement;
let restoreDom: () => void;
beforeAll(() => { restoreDom = installHappyDom().restore; });
afterAll(() => restoreDom());
beforeEach(() => {
  container = document.createElement('div');
  root = createRoot(container);
});
afterEach(() => act(() => root.unmount()));

async function render(memory: Memory, symbol: string) {
  await act(async () => {
    root.render(<I18nextProvider i18n={i18n}><ResearchMemoryPanel key={symbol} symbol={symbol} memory={memory} /></I18nextProvider>);
  });
}

async function clickButton(selector: string) {
  const button = container.querySelector<HTMLButtonElement>(selector);
  expect(button).not.toBeNull();
  await act(async () => { button!.click(); });
}

function makeMemory() {
  let notes: { id: string; text: string }[] = [];
  return {
    status: mock(async () => ({ enabled: true })),
    list: mock(async (_symbol: string) => notes),
    remember: mock(async (_symbol: string, text: string) => { notes = [{ id: 'n1', text }]; }),
    forget: mock(async (_symbol: string, id: string) => { notes = notes.filter((note) => note.id !== id); }),
  };
}

it('only saves after a deliberate action and deletes the selected security’s note', async () => {
  const memory = makeMemory();
  await render(memory, 'NVDA.US');
  await clickButton('[aria-expanded]');
  const input = container.querySelector('textarea')!;
  await act(async () => {
    input.value = '  Compare GAAP margins  ';
    Simulate.change(input);
  });
  expect(memory.remember).not.toHaveBeenCalled();
  await clickButton('section button');
  expect(memory.remember).toHaveBeenCalledWith('NVDA.US', 'Compare GAAP margins');
  expect(container.querySelector('li')?.textContent).toBe('Compare GAAP margins');
  await clickButton('li button');
  expect(memory.forget).toHaveBeenCalledWith('NVDA.US', 'n1');
  expect(container.querySelector('li')).toBeNull();
});

it('discards late results from a previously selected security', async () => {
  const memory = makeMemory();
  let finishFirst!: (notes: Awaited<ReturnType<Memory['list']>>) => void;
  memory.list.mockImplementationOnce(() => new Promise((resolve) => { finishFirst = resolve; }));
  await render(memory, 'NVDA.US');
  await clickButton('[aria-expanded]');
  await render(memory, 'AAPL.US');
  await clickButton('[aria-expanded]');
  await act(async () => { finishFirst([{ id: 'n1', text: 'Only for NVDA' }]); });
  expect(container.querySelector('section')?.textContent).toContain('AAPL.US');
  expect(container.textContent).not.toContain('Only for NVDA');
});

it('sends only one write when Save is activated twice before a pending request settles', async () => {
  const memory = makeMemory();
  let finish!: () => void;
  memory.remember.mockImplementation(() => new Promise((resolve) => { finish = resolve; }));
  await render(memory, 'NVDA.US');
  await clickButton('[aria-expanded]');
  const input = container.querySelector('textarea')!;
  await act(async () => {
    input.value = 'Track cash flow';
    Simulate.change(input);
  });
  const save = container.querySelector<HTMLButtonElement>('section button')!;
  await act(async () => {
    save.click();
    save.click();
  });
  expect(memory.remember).toHaveBeenCalledTimes(1);
  await act(async () => { finish(); });
});

it('offers a setup hint while disabled and a retry when the local service fails', async () => {
  const memory = makeMemory();
  memory.status.mockResolvedValueOnce({ enabled: false });
  await render(memory, 'NVDA.US');
  await clickButton('[aria-expanded]');
  expect(container.textContent).toContain('TRAIL_MEM0_URL');
  expect(memory.list).not.toHaveBeenCalled();
  expect(container.querySelector('textarea')).toBeNull();
  await clickButton('[aria-expanded]');
  memory.list.mockRejectedValueOnce(new Error('connection failed'));
  await clickButton('[aria-expanded]');
  expect(container.querySelector('[role="alert"]')).not.toBeNull();
  await clickButton('[role="alert"] button');
  expect(container.querySelector('textarea')).not.toBeNull();
});
