import { afterAll, beforeAll, expect, it } from 'bun:test';
import React, { act } from 'react';
import { Provider, createStore } from 'jotai';
import type { ResearchRunCommand, ResearchRunSummary } from '@finagent/core';
import { installHappyDom } from '../../test/setupHappyDom';
import { TestI18n } from '../../test/testI18n';
import { FinagentClientProvider, fallbackClient } from '../../client';
import { desktopEnabledAtom, focusedRunIdAtom, selectDesktopSymbolAtom } from '../../atoms/workspaceAtoms';
import { researchRunsAtom } from '../../atoms/researchAtoms';
import { mergeRun } from './useRunFeed';

let restore: () => void;
beforeAll(() => { restore = installHappyDom().restore; });
afterAll(() => restore());

const initial: ResearchRunSummary = {
  id: 'original', symbol: '600519.SH', status: 'fetching', startedAt: 5, revision: 4,
  plannedCapabilities: ['company.profile', 'company.valuation'],
  completedCapabilities: ['company.profile'], failedCapabilities: [],
  limits: { toolCalls: 2, modelCalls: 1 }, usage: { toolCalls: 2, modelCalls: 0, wallClockMs: 3500 },
  steps: [
    { id: 'one', round: 1, branch: 'company', startedAt: 10, finishedAt: 12, capabilityId: 'company.profile', status: 'success', runId: 'ref' },
    { id: 'two', round: 1, branch: 'company', startedAt: 11, capabilityId: 'company.valuation', status: 'running' },
  ],
};

it('does not rewind a saved pause or permission request when stale progress arrives', () => {
  const paused: ResearchRunSummary = { ...initial, status: 'paused', revision: 5 };
  expect(mergeRun([paused], initial)[0]).toBe(paused);
  expect(mergeRun([paused], { ...initial, revision: undefined })[0]).toBe(paused);
  const waiting: ResearchRunSummary = { ...paused, revision: 6, status: 'waiting_approval', approval: { kind: 'uncertain' } };
  expect(mergeRun([waiting], paused)[0]).toBe(waiting);
  expect(mergeRun([paused], waiting)[0]).toBe(waiting);
});

it('counts live calls since dispatch and excludes queue, pause and approval time', async () => {
  const { activeElapsed } = await import('./useActiveTime');
  const live = { ...initial, events: [{ type: 'dispatch', at: 4000 }] };
  expect(activeElapsed(live, 6000)).toBe(5500);
  expect(activeElapsed(live, 3000)).toBe(3500);
  expect(activeElapsed({ ...live, status: 'synthesizing', events: [{ type: 'synthesis', at: 7000 }] }, 8000)).toBe(4500);
  expect(activeElapsed({ ...live, events: [{ type: 'recovery', at: 4100 }] }, 6000)).toBe(3500);
  for (const status of ['queued', 'paused', 'waiting_approval', 'interrupted', 'cancelled'] as const) {
    expect(activeElapsed({ ...live, status }, 8000)).toBe(3500);
  }
});

it('separates retained and legacy evidence from active calls and never shows a dead worker as running', async () => {
  const { progressRows, canSupplement } = await import('./RunProgress');
  const legacy = { ...initial, steps: undefined, revision: undefined };
  expect(canSupplement(legacy)).toBe(false);
  expect(progressRows(legacy)).toEqual([
    { capabilityId: 'company.profile', status: 'success' },
    { capabilityId: 'company.valuation', status: 'pending' },
  ]);
  const retry = { ...initial, steps: [initial.steps![1]] };
  const retained = progressRows(retry).find(row => row.capabilityId === 'company.profile');
  expect(retained?.status).toBe('success');
  expect(retained?.step).toBeUndefined();
  expect(progressRows({ ...initial, status: 'interrupted' })[1].status).toBe('unknown');
  expect(progressRows({ ...initial, status: 'cancelled' })[1].status).toBe('cancelled');
  expect(initial.steps![1].status).toBe('running');
});

it('pauses the selected task, counts repeated tool steps separately and blocks resume during approval', async () => {
  const { createRoot } = await import('react-dom/client');
  const { ResearchPanel } = await import('./ResearchPanel');
  const calls: unknown[] = [];
  const paused: ResearchRunSummary = {
    ...initial, status: 'paused', revision: 6, recoverable: true, steps: [
      initial.steps![0], { ...initial.steps![1], status: 'unavailable', finishedAt: 20 },
      { ...initial.steps![1], id: 'three', round: 2, branch: 'follow-up', status: 'unknown', startedAt: 31 },
    ],
  };
  const waiting: ResearchRunSummary = {
    ...paused, status: 'waiting_approval', revision: 7, approval: { kind: 'budget', extraToolCalls: 1, stepIds: ['three'] },
  };
  const research = {
    ...fallbackClient.research!,
    listRuns: async () => ({ ok: true as const, data: [initial] }),
    cancel: async (input: { runId: string }) => {
      calls.push(input);
      return { ok: true as const, data: undefined };
    },
    control: async (id: string, command: ResearchRunCommand) => {
      calls.push([id, command]);
      return { ok: true as const, data: paused };
    },
    onProgress: () => () => {},
  };
  const bridge = window as unknown as { electronAPI?: unknown };
  bridge.electronAPI = { research };
  const store = createStore();
  store.set(desktopEnabledAtom, true);
  store.set(selectDesktopSymbolAtom, initial.symbol, 'research');
  store.set(focusedRunIdAtom, initial.id);
  const node = document.createElement('div');
  const root = createRoot(node);
  const byId = (id: string) => node.querySelector<HTMLButtonElement>('[data-testid="' + id + '"]');
  try {
    await act(async () => root.render(<TestI18n><Provider store={store}>
      <FinagentClientProvider client={{ ...fallbackClient, research }}><ResearchPanel /></FinagentClientProvider>
    </Provider></TestI18n>));
    expect(byId('run-pause')).toBeTruthy();
    expect(byId('run-budget')?.textContent).toContain('2 / 2');
    await act(async () => byId('run-pause')!.click());
    expect(calls).toEqual([[initial.id, { action: 'pause' }]]);
    expect(byId('run-resume')).toBeTruthy();
    expect(node.querySelectorAll('[data-step-id]')).toHaveLength(3);
    expect(node.querySelectorAll('[data-capability-id="company.valuation"]')).toHaveLength(2);
    expect(byId('research-progress')?.dataset.status).toBe('paused');
    await act(async () => store.set(researchRunsAtom, [waiting]));
    expect(byId('run-approval')?.dataset.kind).toBe('budget');
    expect(byId('run-resume')).toBeNull();
    expect(byId('run-add')).toBeNull();
    await act(async () => byId('run-decline')!.click());
    expect(calls[1]).toEqual([initial.id, { action: 'decline' }]);
    expect(store.get(researchRunsAtom)[0]).toBe(waiting);
    const uncertain: ResearchRunSummary = { ...waiting, revision: 8, approval: { kind: 'uncertain', model: true } };
    await act(async () => store.set(researchRunsAtom, [uncertain]));
    expect(byId('run-approve')?.disabled).toBe(true);
    expect(byId('run-decline')?.disabled).toBe(false);
    expect(byId('cancel-research')?.disabled).toBe(false);
    await act(async () => byId('cancel-research')!.click());
    expect(calls.slice(2)).toEqual([{ runId: initial.id }]);
  } finally {
    await act(async () => root.unmount());
    delete bridge.electronAPI;
  }
});
