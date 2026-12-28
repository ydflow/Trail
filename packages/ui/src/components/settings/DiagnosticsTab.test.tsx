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

async function mount(diagnostics: FinagentClient['diagnostics'], locale: SupportedLocale = 'zh-CN') {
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
      const view = await mount(diagnosticsWith(() => new Promise(resolve => { respond = resolve; })), locale);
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
      const view = await mount(diagnostics);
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
