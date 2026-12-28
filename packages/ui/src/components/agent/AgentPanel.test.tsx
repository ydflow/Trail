import { afterAll, afterEach, beforeAll, beforeEach, expect, it, mock } from 'bun:test';
import React, { act } from 'react';
import { I18nextProvider } from 'react-i18next';
import { createSyncI18n } from '@finagent/i18n';
import { createRoot, type Root } from 'react-dom/client';
import { Simulate } from 'react-dom/test-utils';
import { createStore, Provider } from 'jotai';
import type { ApiResult } from '@finagent/core';
import { activeSessionIdAtom, followUpsAtomFamily, messagesAtomFamily, sessionDraftAtomFamily, sessionInteractionLockedAtom, sessionsAtom } from '../../atoms/sessionAtoms';
import { applyAgentEventAtom, lastRunSummaryAtom, runViewAtom, type RunView } from '../../atoms/runAtoms';
import { agentPanelExpandedAtom, desktopEnabledAtom, activeSymbolAtom, detachResearchAtom, navSectionAtom, researchDetailAtom, selectDesktopSymbolAtom, settingsTabAtom } from '../../atoms/workspaceAtoms';
import { researchReportAtom } from '../../atoms/researchAtoms';
import { fallbackClient, FinagentClientProvider, type FinagentClient } from '../../client';
import { installHappyDom } from '../../test/setupHappyDom';
import { TestI18n } from '../../test/testI18n';
import { TooltipProvider } from '../ui/tooltip';
import { focusContextAtom } from '../../atoms/assistantAtoms';
import { FollowUpDispatch, FollowUps } from './FollowUps';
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
      <TooltipProvider><AgentPanel /><FollowUpDispatch /></TooltipProvider>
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

it('titles an unnamed full-screen session without splitting an emoji at the 60 character cap', async () => {
  const content = '甲'.repeat(59) + '📊分析';
  store.set(desktopEnabledAtom, true);
  store.set(agentPanelExpandedAtom, true);
  store.set(sessionsAtom, [{ id: run.sessionId, title: 'New Session', status: 'idle', createdAt: 1, updatedAt: 1, messageCount: 1 }]);
  store.set(messagesAtomFamily(run.sessionId), [{ id: 'first', role: 'user', content, timestamp: 1 }]);
  await render();
  const title = () => container.querySelector('.trail-agent-title')!;
  expect(title().textContent).toBe('甲'.repeat(59));
  expect(title().getAttribute('title')).toBe('甲'.repeat(59));
  await act(async () => store.set(messagesAtomFamily(run.sessionId), [{ id: 'first', role: 'user', content: 'Ask\n\n' + 'x'.repeat(80), timestamp: 1 }]));
  expect(title().textContent).toBe('Ask ' + 'x'.repeat(56));
  expect(store.get(messagesAtomFamily(run.sessionId))[0]!.content).toBe('Ask\n\n' + 'x'.repeat(80));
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

const queue = followUpsAtomFamily(run.sessionId);
const textbox = () => container.querySelector<HTMLTextAreaElement>('[data-testid="agent-input"]')!;
async function enqueue(text: string) {
  await act(async () => store.set(sessionDraftAtomFamily(run.sessionId), text));
  await act(async () => Simulate.keyDown(textbox(), { key: 'Enter' }));
}
async function focusRunning() {
  store.set(desktopEnabledAtom, true);
  store.set(agentPanelExpandedAtom, true);
  store.set(selectDesktopSymbolAtom, '600519.SH', 'watchlist');
  store.set(lastRunSummaryAtom, {
    sessionId: run.sessionId, runId: run.runId, startedAt: 0, toolCount: 0,
    status: 'running', workspaceContext: store.get(focusContextAtom),
  });
  const start = mock<FinagentClient['kernel']['startRun']>(async (sessionId, input) => ({
    ok: true, data: { id: 'follow', sessionId, status: 'running', input, startedAt: 2 },
  }));
  await render({ ...fallbackClient.kernel, startRun: start,
    getMessages: async id => ({ ok: true, data: store.get(messagesAtomFamily(id)) }),
  });
  return start;
}
async function finish() {
  await act(async () => store.set(applyAgentEventAtom, {
    id: 'done', sessionId: run.sessionId, runId: run.runId, sequence: 4, timestamp: 4,
    type: 'run_completed', payload: { answer: 'Done', toolCalls: [] },
  }));
}

it('keeps streamed prose and its evidence together as the full-screen answer settles', async () => {
  const answer = 'Profit **grew**⟦cite:income⟧.\n\n- Revenue⟦cite:income⟧.';
  const toolCalls = [{ id: 'income', toolName: 'get_financials', args: {}, startedAt: 1, completedAt: 2, status: 'success' as const }];
  store.set(runViewAtom, { ...run, answer, toolCalls });
  await focusRunning();
  const replyShape = () => Array.from(container.querySelectorAll('.trail-answer-body .markdown-content :is(p, li)'), el => el.textContent);
  expect(container.querySelector('[data-testid="run-panel"]')).not.toBeNull();
  const live = replyShape();
  expect(live).toEqual(['Profit grew1.', 'Revenue1.']);
  expect(container.querySelector('[data-testid="assistant-identity"]')).toBeNull();
  expect(container.querySelector('sup[data-citation-id="income"]')).not.toBeNull();
  await act(async () => store.set(applyAgentEventAtom, {
    id: 'done', sessionId: run.sessionId, runId: run.runId, sequence: 4, timestamp: 5000,
    type: 'run_completed', payload: { answer, toolCalls },
  }));
  expect(replyShape()).toEqual(live);
  expect(container.querySelector('[data-testid="run-panel"]')).toBeNull();
  expect(container.querySelector('button[data-citation-id="income"]')).not.toBeNull();
  expect(container.querySelector('[data-testid="assistant-identity"]')).toBeNull();
  expect(container.querySelectorAll('[data-testid="tool-activity-toggle"]')).toHaveLength(1);
  expect(container.querySelector('.trail-answer-sources [data-testid="run-footer-trace"]')).not.toBeNull();
});

it('queues explicit follow-ups, allows editing and withdrawal, advances once and waits for acknowledgement', async () => {
  const start = await focusRunning();
  await enqueue('Check cash flows');
  await enqueue('Second');
  await enqueue('Remove');
  expect(textbox().value).toBe('');
  expect(start).not.toHaveBeenCalled();
  const buttons = (label: string) => container.querySelectorAll<HTMLButtonElement>('[aria-label="' + label + '"]');
  await act(async () => buttons('Remove follow-up')[2].click());
  await act(async () => buttons('Edit follow-up')[0].click());
  await finish();
  await act(async () => { await Bun.sleep(320); });
  expect(start).not.toHaveBeenCalled();
  const edit = container.querySelector<HTMLTextAreaElement>('.focus-queue textarea')!;
  await act(async () => { edit.value = 'Edited'; Simulate.change(edit); });
  await act(async () => Simulate.submit(edit.form!));
  await act(async () => { await Bun.sleep(340); });
  expect(start).toHaveBeenCalledTimes(1);
  expect(start.mock.calls[0]).toEqual([run.sessionId, 'Edited', { activeSymbol: '600519.SH', activeView: 'overview' }]);
  expect(store.get(queue).items.map(item => item.text)).toEqual(['Edited', 'Second']);
  await act(async () => store.set(applyAgentEventAtom, {
    id: 'next', sessionId: run.sessionId, runId: 'follow', sequence: 1, timestamp: 5, type: 'run_started',
    payload: { run: { id: 'follow', sessionId: run.sessionId, status: 'running', input: 'Edited', startedAt: 5 },
      userMessage: { id: 'question', role: 'user', content: 'Edited', timestamp: 5 } },
  }));
  expect(store.get(queue).items.map(item => item.text)).toEqual(['Second']);
  expect(store.get(queue).after).toBe('follow');
  await act(async () => store.set(applyAgentEventAtom, {
    id: 'failed', sessionId: run.sessionId, runId: 'follow', sequence: 2, timestamp: 6, type: 'run_failed',
    payload: { error: { code: 'RUN_CANCELLED', message: 'Cancelled' } },
  }));
  expect(store.get(queue).after).toBeNull();
  expect(container.querySelector('[data-testid="run-footer"]')?.textContent).toContain('Stopped');
  expect(start).toHaveBeenCalledTimes(1);
});

it('pauses a queued send on context changes and does not reinstate it when the original symbol returns', async () => {
  const start = await focusRunning();
  await enqueue('Review risk');
  await act(async () => store.set(activeSymbolAtom, '300750.SZ'));
  expect(store.get(queue).after).toBeNull();
  await act(async () => store.set(activeSymbolAtom, '600519.SH'));
  await finish();
  await act(async () => { await Bun.sleep(320); });
  expect(start).not.toHaveBeenCalled();
  expect(store.get(queue).items[0].text).toBe('Review risk');
});

it('preserves a pending question once, restores its raw draft on rejection and excludes a stale profile selection', async () => {
  store.set(sessionInteractionLockedAtom, false);
  store.set(runViewAtom, null);
  store.set(desktopEnabledAtom, true);
  store.set(selectDesktopSymbolAtom, '300750.SZ', 'profile');
  store.set(agentPanelExpandedAtom, true);
  let reject!: (value: { ok: false; error: { code: string; message: string } }) => void;
  const start = mock<FinagentClient['kernel']['startRun']>(() => new Promise(resolve => { reject = resolve; }));
  await render({ ...fallbackClient.kernel, startRun: start });
  expect(container.querySelector('[data-testid="context-chip"]')).toBeNull();
  const draft = '  Explain this  ';
  await act(async () => store.set(sessionDraftAtomFamily(run.sessionId), draft));
  await act(async () => Simulate.keyDown(textbox(), { key: 'Enter', keyCode: 229 }));
  expect(start).not.toHaveBeenCalled();
  const original = textbox();
  await act(async () => Simulate.keyDown(textbox(), { key: 'Enter' }));
  expect(start.mock.calls[0]).toEqual([run.sessionId, 'Explain this', {}]);
  expect(container.querySelectorAll('.focus-pending')).toHaveLength(1);
  expect(textbox()).toBe(original);
  await act(async () => reject({ ok: false, error: { code: 'OFFLINE', message: 'Offline' } }));
  expect(container.querySelector('.focus-pending')).toBeNull();
  expect(textbox().value).toBe(draft);
  expect(store.get(activeSymbolAtom)).toBe('300750.SZ');
  expect(container.querySelector('[role="alert"]')?.textContent).toContain('Offline');
});

it('keeps an unsent draft when a starter prompt is picked, and fills the empty composer instead', async () => {
  store.set(runViewAtom, null);
  store.set(sessionInteractionLockedAtom, false);
  store.set(navSectionAtom, 'research');
  const draft = '我想继续核对经营现金流';
  await render();
  await act(async () => store.set(sessionDraftAtomFamily(run.sessionId), draft));
  const suggestion = () => container.querySelector<HTMLButtonElement>('[data-testid="agent-suggestions"] button');
  await act(async () => suggestion()?.click());
  expect(store.get(sessionDraftAtomFamily(run.sessionId))).toBe(draft);
  expect(textbox().value).toBe(draft);
  expect(suggestion()).toBeNull();
  await act(async () => store.set(sessionDraftAtomFamily(run.sessionId), ''));
  const prompt = suggestion()!.textContent;
  await act(async () => suggestion()!.click());
  expect(textbox().value).toBe(prompt);
  expect(store.get(sessionDraftAtomFamily(run.sessionId))).toBe(prompt);
});

//regression test
for (const locale of ['en-US', 'zh-CN'] as const) {
  it(`associates follow-up actions with their prompts in ${locale}`, async () => {
    const i18n = createSyncI18n({ locale });
    const context = store.get(focusContextAtom);

    store.set(queue, {
      items: [
        { id: 'first', text: 'Check revenue', context },
        { id: 'second', text: 'Verify the source', context },
      ],
      after: null,
    });

    await act(async () => root.render(
      <Provider store={store}>
        <I18nextProvider i18n={i18n}>
          <FinagentClientProvider client={fallbackClient}>
            <FollowUps sessionId={run.sessionId} running={true} />
          </FinagentClientProvider>
        </I18nextProvider>
      </Provider>
    ));

    const actions = (label: string) =>
      Array.from(container.querySelectorAll<HTMLButtonElement>(
        'button[aria-label]'
      )).filter(button => button.getAttribute('aria-label') === label);

    const description = (button: HTMLButtonElement) => {
      const id = button.getAttribute('aria-describedby');
      expect(id).toBeTruthy();
      return container.querySelector(`[id="${id}"]`)?.textContent;
    };

    const editButtons = () => actions(i18n.t('navigation.focus.edit'));
    const removeButtons = () => actions(i18n.t('navigation.focus.withdraw'));

    const assertPrompts = (prompts: string[]) => {
      expect(editButtons().map(description)).toEqual(prompts);
      expect(removeButtons().map(description)).toEqual(prompts);
    };

    assertPrompts(['Check revenue', 'Verify the source']);

    expect(editButtons()[0].getAttribute('aria-describedby'))
      .not.toBe(editButtons()[1].getAttribute('aria-describedby'));

    await act(async () => removeButtons()[1].click());

    assertPrompts(['Check revenue']);
    expect(store.get(queue).items.map(item => item.text))
      .toEqual(['Check revenue']);

    const undo = Array.from(container.querySelectorAll('button'))
      .find(button => button.textContent === i18n.t('navigation.focus.undo'));

    expect(undo).toBeDefined();

    await act(async () => undo!.click());

    assertPrompts(['Check revenue', 'Verify the source']);
    expect(store.get(queue).items.map(item => item.text))
      .toEqual(['Check revenue', 'Verify the source']);
  });
}
