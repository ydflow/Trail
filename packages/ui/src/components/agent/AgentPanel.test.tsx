import { afterAll, afterEach, beforeAll, beforeEach, expect, it, mock } from 'bun:test';
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { Simulate } from 'react-dom/test-utils';
import { createStore, Provider } from 'jotai';
import type { ApiResult } from '@finagent/core';
import { activeSessionIdAtom, messagesAtomFamily, sessionDraftAtomFamily, sessionInteractionLockedAtom } from '../../atoms/sessionAtoms';
import { applyAgentEventAtom, lastRunSummaryAtom, runViewAtom, type RunView } from '../../atoms/runAtoms';
import { desktopEnabledAtom, detachResearchAtom, navSectionAtom, researchDetailAtom, selectDesktopSymbolAtom, settingsTabAtom } from '../../atoms/workspaceAtoms';
import { researchReportAtom } from '../../atoms/researchAtoms';
import { fallbackClient, FinagentClientProvider, type FinagentClient } from '../../client';
import { installHappyDom } from '../../test/setupHappyDom';
import { TestI18n } from '../../test/testI18n';
import { TooltipProvider } from '../ui/tooltip';
import { AgentPanel } from './AgentPanel';

const run: RunView = { sessionId: 'session', runId: 'run', answer: 'First line', toolCalls: [] };
let store: ReturnType<typeof createStore>;
let container: HTMLDivElement;
let root: Root;
let restoreDom: () => void;
beforeAll(() => { restoreDom = installHappyDom().restore; });
afterAll(() => restoreDom());
beforeEach(() => {
  store = createStore();
  store.set(activeSessionIdAtom, run.sessionId);
  store.set(sessionInteractionLockedAtom, true);
  store.set(runViewAtom, run);
  container = document.createElement('div');
  root = createRoot(container);
});
afterEach(() => act(() => root.unmount()));

async function render(kernel = fallbackClient.kernel) {
  await act(async () => root.render(
    <Provider store={store}><TestI18n><FinagentClientProvider client={{ ...fallbackClient, kernel }}>
      <TooltipProvider><AgentPanel /></TooltipProvider>
    </FinagentClientProvider></TestI18n></Provider>
  ));
}

for (const code of ['PI_UNKNOWN_PROVIDER', 'PI_LLM_ENV_MISSING']) {
  it(`opens LLM settings for ${code} without a generic startup error`, async () => {
    await render();
    await act(async () => store.set(applyAgentEventAtom, {
      id: 'failed', sessionId: run.sessionId, runId: run.runId, sequence: 1, timestamp: 1, type: 'run_failed',
      payload: { error: { code, message: 'Check provider settings' } },
    }));
    const banner = container.querySelector('[data-testid="runtime-infra-banner"]')!;
    expect(banner.textContent).not.toContain('Pi runtime failed to start.');
    const settings = Array.from(banner.querySelectorAll('button')).find(b => b.textContent === 'Open model settings')!;
    await act(async () => settings.click());
    expect(store.get(navSectionAtom)).toBe('settings');
    expect(store.get(settingsTabAtom)).toBe('llm');
  });
}

it('holds the reader’s position during streamed growth and resumes following at the bottom', async () => {
  const callbacks = new Map<Element, () => void>();
  const original = Object.getOwnPropertyDescriptor(globalThis, 'ResizeObserver');
  class TestResizeObserver {
    constructor(private callback: () => void) {}
    observe(element: Element) { callbacks.set(element, this.callback); }
    disconnect() { for (const [target, cb] of callbacks) if (cb === this.callback) callbacks.delete(target); }
  }
  Object.defineProperty(globalThis, 'ResizeObserver', { configurable: true, value: TestResizeObserver });
  try {
    await render();
    const body = container.querySelector<HTMLElement>('.trail-agent-body')!;
    const content = container.querySelector('.trail-agent-body-content')!;
    const resize = callbacks.get(content)!;
    let height = 1200;
    let top = 0;
    Object.defineProperties(body, {
      clientHeight: { get: () => 200 },
      scrollHeight: { get: () => height },
      scrollTop: { get: () => top, set: (next) => { top = Math.min(next, height - 200); } },
    });
    const scrollTo = async (position: number) => {
      await act(async () => { body.scrollTop = position; Simulate.scroll(body); });
    };
    const grow = async () => {
      height += 100;
      await act(async () => {
        store.set(runViewAtom, (current) => ({ ...current!, answer: current!.answer + '\nMore text' }));
        resize();
      });
    };
    await grow();
    expect(body.scrollTop).toBe(height - 200);
    await scrollTo(240);
    await grow();
    expect(body.scrollTop).toBe(240);
    const latest = Array.from(container.querySelectorAll('button')).find((button) => button.textContent === 'Jump to latest');
    expect(latest).toBeDefined();
    await act(async () => latest!.click());
    await grow();
    expect(body.scrollTop).toBe(height - 200);
    expect(container.contains(latest!)).toBe(false);
    await scrollTo(100);
    await scrollTo(height - 200);
    await grow();
    expect(body.scrollTop).toBe(height - 200);
  } finally {
    if (original) Object.defineProperty(globalThis, 'ResizeObserver', original);
    else Reflect.deleteProperty(globalThis, 'ResizeObserver');
  }
});

it('retries a failed stop and preserves the next question until explicitly sent', async () => {
  let finishStop!: (result: ApiResult<void>) => void;
  const cancelRun = mock<FinagentClient['kernel']['cancelRun']>(
    () => new Promise((resolve) => { finishStop = resolve; })
  );
  const startRun = mock<FinagentClient['kernel']['startRun']>(async (sessionId, input) => ({
    ok: true, data: { id: 'next', sessionId, status: 'running', input, startedAt: 2 },
  }));
  await render({ ...fallbackClient.kernel, cancelRun, startRun });
  const input = container.querySelector<HTMLTextAreaElement>('[data-testid="agent-input"]')!;
  const stop = container.querySelector<HTMLButtonElement>('button[aria-label="Stop"]')!;
  expect(input.disabled).toBe(false);
  await act(async () => { input.value = 'Next question'; Simulate.change(input); });
  await act(async () => Simulate.keyDown(input, { key: 'Enter' }));
  expect(startRun).not.toHaveBeenCalled();
  expect(store.get(sessionDraftAtomFamily(run.sessionId))).toBe('Next question');
  await act(async () => stop.click());
  expect(stop.disabled).toBe(true);
  expect(cancelRun).toHaveBeenCalledWith(run.sessionId, run.runId);
  await act(async () => finishStop({ ok: false, error: { code: 'OFFLINE', message: 'Offline' } }));
  expect(container.querySelector('[role="alert"]')?.textContent).toContain('Try stopping it again');
  expect(stop.disabled).toBe(false);
  await act(async () => stop.click());
  expect(cancelRun).toHaveBeenCalledTimes(2);
  await act(async () => finishStop({ ok: true, data: undefined }));
  expect(container.querySelector('[role="alert"]')).toBeNull();
  expect(stop.disabled).toBe(true);
  await act(async () => {
    store.set(applyAgentEventAtom, {
      id: 'cancelled', sessionId: run.sessionId, runId: run.runId, sequence: 1, timestamp: 1,
      type: 'run_failed', payload: { error: { code: 'CANCELLED', message: 'Cancelled' } },
    });
  });
  expect(input.value).toBe('Next question');
  expect(startRun).not.toHaveBeenCalled();
  const send = container.querySelector<HTMLButtonElement>('button[aria-label="Send message"]')!;
  expect(send.disabled).toBe(false);
  await act(async () => send.click());
  expect(startRun).toHaveBeenCalledTimes(1);
  expect(startRun.mock.calls[0]?.slice(0, 2)).toEqual([run.sessionId, 'Next question']);
});

it('retries the failed question only in its original session, report and evidence selection', async () => {
  const symbol = '600519.SH';
  const { sessionId, runId } = run;
  const question = 'Explain this source';
  const report = {
    id: 'B', symbol, summary: 'Source B', generatedAt: 2, runStatus: 'completed' as const, confidence: .5,
    stance: 'neutral' as const, bullCase: [], bearCase: [], catalysts: [], risks: [], capabilityRuns: [],
    sections: [{ key: 'profile', title: 'Profile', verdict: 'neutral' as const, summary: 'Data', evidence: [
      { runId: 'cap', capabilityId: 'company.profile', claim: 'First', fetchedAt: 1 },
      { runId: 'cap', capabilityId: 'company.profile', claim: 'Second', fetchedAt: 1 },
    ] }],
  };
  const select = (id: string, index: number) => {
    store.set(selectDesktopSymbolAtom, symbol, 'research', id);
    store.set(researchReportAtom, { ...report, id });
    store.set(researchDetailAtom, { reportId: id, evidenceIndex: index });
  };
  store.set(runViewAtom, null);
  store.set(sessionInteractionLockedAtom, false);
  store.set(desktopEnabledAtom, true);
  select('B', 0);
  store.set(sessionDraftAtomFamily(sessionId), question);
  const started = { id: runId, sessionId, status: 'running' as const, input: question, startedAt: 1 };
  const startRun = mock<FinagentClient['kernel']['startRun']>(async (_session, input) => input === question
    ? { ok: true, data: started } : { ok: false, error: { code: 'OFFLINE', message: 'Offline' } });
  await render({ ...fallbackClient.kernel, startRun,
    getMessages: async id => ({ ok: true, data: store.get(messagesAtomFamily(id)) }),
  });
  const send = () => container.querySelector<HTMLButtonElement>('button[aria-label="Send message"]')!.click();
  const retry = () => Array.from(container.querySelectorAll<HTMLButtonElement>('[data-testid="runtime-infra-banner"] button'))
    .find(button => button.textContent === 'Retry');
  await act(async () => send());
  await act(async () => store.set(applyAgentEventAtom, {
    id: 'started', sessionId, runId, sequence: 1, timestamp: 1, type: 'run_started',
    payload: { run: started, userMessage: { id: 'first', role: 'user', content: question, timestamp: 1 } },
  }));
  await act(async () => store.set(applyAgentEventAtom, {
    id: 'failed', sessionId, runId, sequence: 2, timestamp: 2, type: 'run_failed',
    payload: { error: { code: 'PI_RUNTIME_NOT_FOUND', message: 'Unavailable' } },
  }));
  expect(retry()?.disabled).toBe(false);
  await act(async () => select('C', 0));
  await act(async () => retry()!.click());
  expect(startRun).toHaveBeenCalledTimes(1);
  expect(retry()?.disabled).toBe(true);
  await act(async () => store.set(sessionDraftAtomFamily(sessionId), 'New question'));
  await act(async () => send());
  expect(store.get(lastRunSummaryAtom)?.workspaceContext?.research?.reportId).toBe('B');
  expect(retry()?.disabled).toBe(true);
  await act(async () => select('B', 1));
  expect(retry()?.disabled).toBe(true);
  await act(async () => select('B', 0));
  await act(async () => store.set(detachResearchAtom, true));
  expect(retry()?.disabled).toBe(true);
  await act(async () => select('B', 0));
  await act(async () => store.set(activeSessionIdAtom, 'other'));
  expect(Boolean(container.querySelector('[data-testid="runtime-infra-banner"]'))).toBe(false);
  await act(async () => {
    store.set(activeSessionIdAtom, sessionId);
    store.set(messagesAtomFamily(sessionId), messages => [
      ...messages, { id: 'late', role: 'user', content: 'Late transcript', timestamp: 3 },
    ]);
  });
  expect(retry()?.disabled).toBe(false);
  await act(async () => retry()!.click());
  expect(startRun.mock.calls[2]).toEqual([sessionId, question, {
    activeSymbol: symbol, research: { reportId: 'B', evidenceIndex: 0, evidenceRunId: 'cap' },
  }]);
  expect(store.get(sessionDraftAtomFamily(sessionId))).toBe('New question');
});

it('keeps a newer stop request pending when an older cancellation fails late', async () => {
  const replies = new Map<string, (result: ApiResult<void>) => void>();
  const cancelRun: FinagentClient['kernel']['cancelRun'] = (_session, id) =>
    new Promise((resolve) => { replies.set(id, resolve); });
  await render({ ...fallbackClient.kernel, cancelRun });
  const stop = () => container.querySelector<HTMLButtonElement>('button[aria-label="Stop"]')!;
  await act(async () => stop().click());
  await act(async () => store.set(runViewAtom, { ...run, runId: 'next' }));
  await act(async () => stop().click());
  expect(stop().disabled).toBe(true);
  await act(async () => replies.get(run.runId)!({ ok: false, error: { code: 'FINISHED', message: 'Already finished' } }));
  expect(stop().disabled).toBe(true);
  await act(async () => replies.get('next')!({ ok: true, data: undefined }));
});
