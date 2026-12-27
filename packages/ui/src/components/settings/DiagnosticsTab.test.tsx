import { afterAll, beforeAll, describe, expect, it } from 'bun:test';
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import type { ApiResult } from '@finagent/core';
import { fallbackClient, FinagentClientProvider, type FinagentClient } from '../../client';
import type { DiagnosticsBundle } from '../../client/diagnostics';
import { withI18n } from '../../test/i18n';
import { installHappyDom } from '../../test/setupHappyDom';
import { DiagnosticsTab } from './DiagnosticsTab';

let restoreDom: (() => void) | undefined;
beforeAll(() => {
  restoreDom = installHappyDom().restore;
});
afterAll(() => {
  restoreDom?.();
});

const copy = {
  'zh-CN': {
    refresh: '刷新',
    restart: '重启运行时',
    restarting: '重启中…',
    failed: '重启运行时失败，请稍后重试。',
    unsupported: '当前环境不支持重启运行时。',
    notAvailable: '诊断当前不可用——诊断通道尚未接入。',
  },
  'en-US': {
    refresh: 'Refresh',
    restart: 'Restart Runtime',
    restarting: 'Restarting…',
    failed: 'Could not restart the runtime. Try again later.',
    unsupported: 'Restarting the runtime is not supported in this environment.',
    notAvailable: 'Diagnostics are not available yet — the diagnostics channel is not wired.',
  },
} as const;

const failure: ApiResult<never> = { ok: false, error: { code: 'INTERNAL_ERROR', message: 'spawn failed' } };
const success: ApiResult<void> = { ok: true, data: undefined };

function snapshot(model: string): DiagnosticsBundle {
  return {
    collectedAt: '2026-12-27T00:00:00.000Z',
    app: { version: '1.0.0', platform: { os: 'linux', arch: 'x64', electron: null } },
    runtime: { agent: { providerId: 'pi-runtime', state: 'pi-runtime' } },
    providers: {
      llm: { id: null, model: null },
      financial: [],
      broker: { connected: false, accountCount: 0 },
      longbridgeCliVersion: null,
    },
    skills: { loaded: 0 },
    capabilities: { available: [] },
    resources: { dev: true, root: '/tmp/trail' },
    pi: {
      status: 'running',
      command: 'pi',
      cwd: null,
      extensions: [],
      providersConfigured: [],
      model,
      lastExitCode: null,
      lastExitSignal: null,
      stderrTail: null,
      observabilityDegraded: false,
    },
    errors: [],
    redaction: { policy: 'default', applied: true },
  };
}

const settle = (action: () => void) => act(async () => {
  action();
  await new Promise((resolve) => setTimeout(resolve, 0));
});

async function mount(
  restartRuntime: (() => Promise<ApiResult<void>>) | undefined,
  locale: keyof typeof copy = 'zh-CN',
  collect?: (read: number) => ApiResult<DiagnosticsBundle>
) {
  const text = copy[locale];
  let reads = 0;
  const client = {
    ...fallbackClient,
    diagnostics: {
      collect: async () => {
        reads += 1;
        return collect?.(reads) ?? { ok: true, data: snapshot(`snapshot-${reads}`) };
      },
      export: async () => ({ ok: true, data: { canceled: true } }),
      restartRuntime,
    },
  } as FinagentClient;
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  await settle(() => root.render(withI18n(
    <FinagentClientProvider client={client}><DiagnosticsTab /></FinagentClientProvider>,
    locale
  )));
  const button = (label: string) =>
    Array.from(container.querySelectorAll('button')).find((item) => item.textContent === label);
  return {
    text,
    container,
    button,
    reads: () => reads,
    alerts: () => Array.from(container.querySelectorAll('[role="alert"]')).map((item) => item.textContent),
    click: (label: string) => settle(() => button(label)?.click()),
    unmount: async () => {
      await act(async () => root.unmount());
      container.remove();
    },
  };
}

describe('DiagnosticsTab runtime restart', () => {
  for (const locale of ['zh-CN', 'en-US'] as const) {
    it(`keeps the failure visible after the snapshot refresh and clears it once a retry succeeds (${locale})`, async () => {
      const results: ApiResult<void>[] = [failure, success];
      const view = await mount(async () => results.shift()!, locale);
      try {
        expect(view.reads()).toBe(1);
        expect(view.alerts()).toEqual([]);

        await view.click(view.text.restart);
        expect(view.alerts()).toEqual([view.text.failed]);
        expect(view.reads()).toBe(2);
        expect(view.container.textContent).toContain('snapshot-2');
        expect(view.button(view.text.restart)?.disabled).toBe(false);

        await view.click(view.text.refresh);
        expect(view.reads()).toBe(3);
        expect(view.alerts()).toEqual([view.text.failed]);

        await view.click(view.text.restart);
        expect(results).toEqual([]);
        expect(view.alerts()).toEqual([]);
        expect(view.reads()).toBe(4);
        expect(view.container.textContent).toContain('snapshot-4');
        expect(view.button(view.text.restart)?.disabled).toBe(false);
      } finally {
        await view.unmount();
      }
    });
  }

  it('shows the retry hint and keeps the button usable when the request throws', async () => {
    let calls = 0;
    const view = await mount(async () => {
      calls += 1;
      if (calls === 1) throw new Error('IPC closed');
      return success;
    });
    try {
      await view.click(view.text.restart);
      expect(view.alerts()).toEqual([view.text.failed]);
      expect(view.reads()).toBe(2);
      expect(view.button(view.text.restart)?.disabled).toBe(false);

      await view.click(view.text.restart);
      expect(calls).toBe(2);
      expect(view.alerts()).toEqual([]);
      expect(view.reads()).toBe(3);
    } finally {
      await view.unmount();
    }
  });

  it('shows the restart failure next to a failed snapshot refresh', async () => {
    const view = await mount(async () => failure, 'zh-CN', (read) =>
      read === 1 ? { ok: true, data: snapshot('snapshot-1') } : failure
    );
    try {
      await view.click(view.text.restart);
      expect(view.reads()).toBe(2);
      expect(view.container.textContent).toContain(view.text.notAvailable);
      expect(view.alerts()).toEqual([view.text.failed]);
    } finally {
      await view.unmount();
    }
  });

  it('sends one request while a restart is pending', async () => {
    let calls = 0;
    let finish: (result: ApiResult<void>) => void = () => undefined;
    const view = await mount(() => {
      calls += 1;
      return new Promise((resolve) => { finish = resolve; });
    });
    try {
      await view.click(view.text.restart);
      expect(view.button(view.text.restarting)?.disabled).toBe(true);
      await view.click(view.text.restarting);
      expect(calls).toBe(1);
      expect(view.reads()).toBe(1);

      await settle(() => finish(success));
      expect(view.reads()).toBe(2);
      expect(view.alerts()).toEqual([]);
      expect(view.button(view.text.restart)?.disabled).toBe(false);
    } finally {
      await view.unmount();
    }
  });

  for (const locale of ['zh-CN', 'en-US'] as const) {
    it(`says restarting is unsupported when the channel is missing (${locale})`, async () => {
      const view = await mount(undefined, locale);
      try {
        await view.click(view.text.restart);
        expect(view.alerts()).toEqual([view.text.unsupported]);
        expect(view.button(view.text.restart)?.disabled).toBe(false);
      } finally {
        await view.unmount();
      }
    });
  }

  it('says restarting is unsupported when the main process reports it', async () => {
    const view = await mount(async () => ({
      ok: false,
      error: { code: 'RUNTIME_RESTART_UNSUPPORTED', message: 'Only the Pi runtime can be restarted.' },
    }));
    try {
      await view.click(view.text.restart);
      expect(view.alerts()).toEqual([view.text.unsupported]);
    } finally {
      await view.unmount();
    }
  });
});
