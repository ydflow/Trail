import { afterAll, beforeAll, describe, expect, it } from 'bun:test';
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import type { ApiResult } from '@finagent/core';
import type { SupportedLocale } from '@finagent/i18n';
import { fallbackClient, FinagentClientProvider, type FinagentClient } from '../../client';
import type { DiagnosticsBundle, DiagnosticsExportResult } from '../../client/diagnostics';
import { installHappyDom } from '../../test/setupHappyDom';
import { withI18n } from '../../test/i18n';
import { DiagnosticsTab } from './DiagnosticsTab';

let restoreDom: () => void;
beforeAll(() => { restoreDom = installHappyDom().restore; });
afterAll(() => restoreDom());

type ExportResponse = ApiResult<DiagnosticsExportResult>;

const FILE_PATH = '/Users/demo/Documents/trail-diagnostics-1.json';
const SAVED: ExportResponse = { ok: true, data: { canceled: false, filePath: FILE_PATH } };
const CANCELED: ExportResponse = { ok: true, data: { canceled: true } };
const DENIED: ExportResponse = {
  ok: false,
  error: { code: 'EACCES', message: `EACCES: permission denied, open '${FILE_PATH}'\n    at writeSupportBundle (export.ts:30:9)` },
};

const BUNDLE: DiagnosticsBundle = {
  collectedAt: '2026-01-01T00:00:00.000Z',
  app: { version: '0.0.0-test', platform: { os: 'darwin', arch: 'arm64', electron: null } },
  runtime: { agent: { providerId: null, state: null } },
  providers: {
    llm: { id: null, model: null },
    financial: [],
    broker: { connected: false, accountCount: 0 },
    longbridgeCliVersion: null,
  },
  skills: { loaded: 0 },
  capabilities: { available: [] },
  resources: { dev: true, root: '/repo' },
  pi: {
    status: 'idle', command: null, cwd: null, extensions: [], providersConfigured: [], model: null,
    lastExitCode: null, lastExitSignal: null, stderrTail: null, observabilityDegraded: null,
  },
  errors: [],
  redaction: { policy: 'test', applied: false },
};

function diagnosticsWith(exportBundle: () => Promise<ExportResponse>): FinagentClient['diagnostics'] {
  return {
    collect: async () => ({ ok: true, data: BUNDLE }),
    export: exportBundle,
    restartRuntime: async () => ({ ok: true, data: undefined }),
  };
}

const COPY = {
  'zh-CN': { idle: '导出诊断', busy: '正在导出…', saved: '诊断文件已保存。', failed: '导出失败，请重试或换一个位置保存。' },
  'en-US': { idle: 'Export Diagnostics', busy: 'Exporting…', saved: 'Diagnostics file saved.', failed: 'Export failed. Try again or save to another location.' },
} as const;

async function mountExport(diagnostics: FinagentClient['diagnostics'], locale: SupportedLocale = 'zh-CN') {
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  await act(async () => root.render(withI18n(
    <FinagentClientProvider client={{ ...fallbackClient, diagnostics }}><DiagnosticsTab /></FinagentClientProvider>,
    locale
  )));
  const button = () => Array.from(container.querySelectorAll('button'))
    .find(item => [COPY[locale].idle, COPY[locale].busy].includes(item.textContent as never))!;
  return {
    container,
    button,
    click: () => act(async () => button().click()),
    saved: () => container.querySelector('[role="status"]')?.textContent,
    failed: () => container.querySelector('[role="alert"]')?.textContent,
    close: async () => { await act(async () => root.unmount()); container.remove(); },
  };
}

describe('DiagnosticsTab export', () => {
  for (const locale of ['zh-CN', 'en-US'] as const) {
    it(`tells saved, canceled and failed exports apart and recovers on retry in ${locale}`, async () => {
      const copy = COPY[locale];
      let respond!: (response: ExportResponse) => void;
      const view = await mountExport(diagnosticsWith(() => new Promise(resolve => { respond = resolve; })), locale);
      const exportWith = async (response: ExportResponse) => {
        await view.click();
        expect(view.button().textContent).toBe(copy.busy);
        expect(view.button().disabled).toBe(true);
        expect(view.saved()).toBeUndefined();
        expect(view.failed()).toBeUndefined();
        await act(async () => respond(response));
        expect(view.button().textContent).toBe(copy.idle);
        expect(view.button().disabled).toBe(false);
      };
      try {
        const before = view.container.textContent;
        await exportWith(SAVED);
        expect(view.saved()).toBe(copy.saved);
        expect(view.failed()).toBeUndefined();

        await exportWith(CANCELED);
        expect(view.container.textContent).toBe(before);

        await exportWith(DENIED);
        expect(view.failed()).toBe(copy.failed);
        expect(view.saved()).toBeUndefined();
        expect(view.container.textContent).not.toContain('EACCES');
        expect(view.container.textContent).not.toContain(FILE_PATH);
        expect(view.container.textContent).not.toContain('writeSupportBundle');

        await exportWith(SAVED);
        expect(view.saved()).toBe(copy.saved);
        expect(view.failed()).toBeUndefined();
      } finally { await view.close(); }
    });
  }

  const unavailable: [string, FinagentClient['diagnostics']][] = [
    ['the channel is missing', undefined],
    ['the export method is missing', { ...diagnosticsWith(async () => SAVED), export: undefined } as never],
    ['the request is rejected', diagnosticsWith(async () => { throw new Error(`write ${FILE_PATH}`); })],
  ];
  for (const [name, diagnostics] of unavailable) {
    it(`reports a failed export when ${name}`, async () => {
      const view = await mountExport(diagnostics);
      try {
        await view.click();
        expect(view.failed()).toBe(COPY['zh-CN'].failed);
        expect(view.saved()).toBeUndefined();
        expect(view.container.textContent).not.toContain(FILE_PATH);
        expect(view.button().textContent).toBe(COPY['zh-CN'].idle);
        expect(view.button().disabled).toBe(false);
      } finally { await view.close(); }
    });
  }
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
