import { afterAll, beforeAll, describe, expect, it } from 'bun:test';
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import type { EvaluationResultRecord, EvaluationRun } from '@finagent/core';
import {
  fallbackClient,
  FinagentClientProvider,
  type EvaluationChannel,
  type EvaluationExperimentDetail,
  type FinagentClient,
} from '../../client';
import { I18nProvider } from '../../i18n/I18nProvider';
import { installHappyDom } from '../../test/setupHappyDom';
import { CaseDetail } from './CaseDetail';
import { EvaluationCenter } from './EvaluationCenter';
import { EvaluationSettingsTab } from '../settings/EvaluationSettingsTab';
import { TooltipProvider } from '../ui/tooltip';

let restoreDom: (() => void) | undefined;

beforeAll(() => {
  restoreDom = installHappyDom().restore;
});

afterAll(() => {
  restoreDom?.();
});

async function render(element: React.ReactElement) {
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  await act(async () => {
    root.render(
      <FinagentClientProvider client={fallbackClient}>
        <I18nProvider>{element}</I18nProvider>
      </FinagentClientProvider>
    );
  });
  return { container, root };
}

describe('EvaluationCenter', () => {
  it('renders the shell with tab navigation when the channel is unwired', async () => {
    const { container, root } = await render(<EvaluationCenter />);
    expect(container.textContent).toContain('Evaluation Center');
    for (const label of ['Overview', 'Experiments', 'Model Comparison', 'Failure Modes']) {
      expect(container.textContent).toContain(label);
    }
    // The fallback client answers CLIENT_UNAVAILABLE → the error banner shows.
    await act(async () => {});
    expect(container.textContent).toContain('is unavailable in this environment');
    root.unmount();
  });

  it('switches internal tabs on click', async () => {
    const { container, root } = await render(<EvaluationCenter />);
    await act(async () => {});
    const buttons = Array.from(container.querySelectorAll('button'));
    const modelTab = buttons.find((button) => button.textContent === 'Model Comparison');
    expect(modelTab).toBeDefined();
    await act(async () => {
      modelTab?.click();
    });
    // With the unwired fallback channel the error banner remains in view,
    // but the tab switch must not crash.
    expect(container.textContent).toContain('is unavailable in this environment');
    root.unmount();
  });
});

describe('CaseDetail', () => {
  const runFixture = (id: string, answer: string, overrides: Partial<EvaluationRun> = {}): EvaluationRun => ({
    id,
    experimentId: 'exp-1',
    caseId: 'repeat',
    datasetId: 'trail-agent-v1',
    status: 'completed',
    startedAt: 1_700_000_000_000,
    completedAt: 1_700_000_001_000,
    answer,
    toolCalls: [],
    failureModes: [],
    ...overrides,
  });

  const resultFixture = (
    runId: string,
    verdict: EvaluationResultRecord['verdict'],
    score: number,
    failureModes: EvaluationResultRecord['failureModes'] = []
  ): EvaluationResultRecord => ({
    id: `result-${runId}`,
    runId,
    experimentId: 'exp-1',
    caseId: 'repeat',
    scores: [{ metric: 'tool_precision', metricVersion: '1.0.0', score, reason: `reason-${runId}` }],
    failureModes,
    verdict,
  });

  const runA = runFixture('A', 'answer-A');
  const runB = runFixture('B', 'answer-B');
  const failA = resultFixture('A', 'fail', 0.25, ['wrong_tool']);
  const passB = resultFixture('B', 'pass', 1);

  async function renderCase(runs: EvaluationRun[], results: EvaluationResultRecord[]) {
    const detail: EvaluationExperimentDetail = {
      experiment: {
        id: 'exp-1',
        name: 'Experiment exp-1',
        datasetId: 'trail-agent-v1',
        datasetVersion: '1.0.0',
        status: 'completed',
        mode: 'fixture',
        config: { mode: 'fixture' },
        metadata: { timestamp: 1_700_000_000_000 },
        startedAt: 1_700_000_000_000,
        runIds: runs.map((run) => run.id),
        resultIds: results.map((result) => result.id),
      },
      runs,
      results,
    };
    const traceLookups: string[] = [];
    const client: FinagentClient = {
      ...fallbackClient,
      evaluation: {
        ...fallbackClient.evaluation,
        getTraceLink: async ({ runId }) => {
          traceLookups.push(runId);
          return { ok: true, data: undefined };
        },
      } as EvaluationChannel,
    };
    const { container, root } = await render(
      <FinagentClientProvider client={client}>
        <CaseDetail
          caseRef={{ experimentId: 'exp-1', caseId: 'repeat' }}
          detail={detail}
          onLoadDetail={() => {}}
          onBack={() => {}}
        />
      </FinagentClientProvider>
    );
    return {
      header: container.querySelector('header')?.textContent ?? '',
      text: container.textContent ?? '',
      viewTrace: container.querySelector<HTMLButtonElement>('[data-testid="case-view-trace"]'),
      traceLookups,
      unmount: () => act(async () => root.unmount()),
    };
  }

  for (const [order, results] of [
    ['A, B', [failA, passB]],
    ['B, A', [passB, failA]],
  ] as const) {
    it(`shows the selected run with its own verdict when results are ordered ${order}`, async () => {
      const view = await renderCase([runA, runB], [...results]);
      expect(view.text).toContain('answer-B');
      expect(view.header).toContain('Pass');
      expect(view.header).not.toContain('Fail');
      expect(view.text).toContain('100%');
      expect(view.text).toContain('reason-B');
      expect(view.text).not.toContain('reason-A');
      expect(view.text).not.toContain('Wrong tool');
      expect(view.viewTrace).toBeNull();
      await view.unmount();
    });
  }

  it('does not borrow the verdict of another run while the selected run has none', async () => {
    const view = await renderCase([runA, runB], [failA]);
    expect(view.text).toContain('answer-B');
    expect(view.header).toContain('completed');
    expect(view.header).not.toContain('Fail');
    expect(view.text).not.toContain('reason-A');
    expect(view.text).not.toContain('Wrong tool');
    expect(view.viewTrace).toBeNull();
    await view.unmount();
  });

  it('keeps showing a verdict whose run record is missing', async () => {
    const view = await renderCase([], [failA]);
    expect(view.header).toContain('Fail');
    expect(view.header).toContain('no run');
    expect(view.text).toContain('reason-A');
    expect(view.text).toContain('Wrong tool');
    expect(view.viewTrace).toBeNull();
    await view.unmount();
  });

  for (const verdict of ['fail', 'partial'] as const) {
    it(`opens the trace of a failed selected run with its own ${verdict} verdict`, async () => {
      const failedB = runFixture('B', 'answer-B', {
        status: 'failed',
        failureModes: ['runtime_error'],
        error: { code: 'RUN_FAILED', message: 'error-B' },
      });
      const other = verdict === 'fail' ? resultFixture('A', 'pass', 1) : failA;
      const view = await renderCase([runA, failedB], [other, resultFixture('B', verdict, 0.5, ['runtime_error'])]);
      expect(view.header).toContain(verdict === 'fail' ? 'Fail' : 'Partial');
      expect(view.header).toContain('failed');
      expect(view.text).toContain('Runtime error');
      expect(view.text).toContain('reason-B');
      expect(view.text).not.toContain('reason-A');
      await act(async () => view.viewTrace?.click());
      expect(view.traceLookups).toEqual(['B']);
      const findings = document.querySelector('[data-testid="trace-evaluation-findings"]')?.textContent;
      expect(findings).toContain(`: ${verdict}`);
      expect(findings).toContain('runtime_error');
      const overview = document.querySelector('[data-testid="trace-overview"]')?.textContent;
      expect(overview).toContain('answer-B');
      expect(overview).toContain('error-B');
      await view.unmount();
    });
  }

  it('truncates long tool args without splitting emoji surrogate pairs', async () => {
    const emojiQuery = `${'a'.repeat(46)}📊后面还有内容用来超过六十个字符的长度限制abcdefghij`;
    const asciiQuery = 'b'.repeat(60);
    const exactArgs = { q: 'c'.repeat(52) };
    expect(JSON.stringify(exactArgs).length).toBe(60);
    const toolCall = (id: string, args: Record<string, unknown>) => ({
      id,
      toolName: `tool_${id}`,
      args,
      status: 'success' as const,
      startedAt: 1_700_000_000_000,
      completedAt: 1_700_000_000_010,
    });
    const run = runFixture('A', 'answer-A', {
      toolCalls: [
        toolCall('emoji', { query: emojiQuery }),
        toolCall('ascii', { query: asciiQuery }),
        toolCall('exact', exactArgs),
        toolCall('empty', {}),
      ],
    });
    const { container, root } = await render(
      <FinagentClientProvider client={fallbackClient}>
        <CaseDetail
          caseRef={{ experimentId: 'exp-1', caseId: 'repeat' }}
          detail={{
            experiment: {
              id: 'exp-1',
              name: 'Experiment exp-1',
              datasetId: 'trail-agent-v1',
              datasetVersion: '1.0.0',
              status: 'completed',
              mode: 'fixture',
              config: { mode: 'fixture' },
              metadata: { timestamp: 1_700_000_000_000 },
              startedAt: 1_700_000_000_000,
              runIds: [run.id],
              resultIds: [],
            },
            runs: [run],
            results: [],
          }}
          onLoadDetail={() => {}}
          onBack={() => {}}
        />
      </FinagentClientProvider>
    );
    const rows = Array.from(container.querySelectorAll('[data-testid="tool-timeline"] tbody tr'));
    const cells = rows.map((row) => row.querySelectorAll('td')[2]?.textContent ?? '');
    const loneSurrogate = /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/;

    expect(cells).toEqual([
      `${JSON.stringify({ query: emojiQuery }).slice(0, 56)}…`,
      `${JSON.stringify({ query: asciiQuery }).slice(0, 57)}…`,
      JSON.stringify(exactArgs),
      '{}',
    ]);
    expect(loneSurrogate.test(cells[0])).toBe(false);
    expect(cells[0]).not.toContain('📊');
    await act(async () => root.unmount());
  });
});

describe('EvaluationSettingsTab', () => {
  it('degrades to the unwired notice when the channel is unavailable', async () => {
    const { container, root } = await render(<EvaluationSettingsTab />);
    await act(async () => {});
    expect(container.textContent).toContain('Evaluation settings aren\u0027t available yet');
    root.unmount();
  });

  it('renders the Langfuse connection card when evaluation settings load', async () => {
    const client: FinagentClient = {
      ...fallbackClient,
      evaluation: {
        ...fallbackClient.evaluation,
        getSettings: async () => ({
          ok: true,
          data: {
            settings: {
              tracingEnabled: false,
              langsmithProject: 'trail-agent',
              langsmithEndpoint: '',
              langfuseTracingEnabled: true,
              langfuseHost: 'https://cloud.langfuse.com',
              langfuseConfigured: true,
              privacyLevel: 'standard',
              onlineEvaluationEnabled: false,
              apiKeyConfigured: false,
              updatedAt: 1,
            },
            connection: { connected: false, configured: false },
            langfuse: { connected: true, configured: true, endpoint: 'https://cloud.langfuse.com' },
          },
        }),
      } as EvaluationChannel,
    };
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);
    await act(async () => {
      root.render(
        <FinagentClientProvider client={client}>
          <I18nProvider>
            <TooltipProvider>
              <EvaluationSettingsTab />
            </TooltipProvider>
          </I18nProvider>
        </FinagentClientProvider>
      );
    });
    await act(async () => {});
    expect(container.textContent).toContain('Langfuse Connection');
    expect(container.textContent).toContain('Langfuse tracing');
    expect(container.querySelector('[data-testid="langfuse-settings"]')).not.toBeNull();
    root.unmount();
  });

  it('renders the Langfuse empty state when keys are not configured', async () => {
    const client: FinagentClient = {
      ...fallbackClient,
      evaluation: {
        ...fallbackClient.evaluation,
        getSettings: async () => ({
          ok: true,
          data: {
            settings: {
              tracingEnabled: false,
              langsmithProject: 'trail-agent',
              langsmithEndpoint: '',
              langfuseTracingEnabled: false,
              langfuseHost: '',
              langfuseConfigured: false,
              privacyLevel: 'standard',
              onlineEvaluationEnabled: false,
              apiKeyConfigured: false,
              updatedAt: 1,
            },
            connection: { connected: false, configured: false },
            langfuse: { connected: false, configured: false },
          },
        }),
      } as EvaluationChannel,
    };
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);
    await act(async () => {
      root.render(
        <FinagentClientProvider client={client}>
          <I18nProvider>
            <TooltipProvider>
              <EvaluationSettingsTab />
            </TooltipProvider>
          </I18nProvider>
        </FinagentClientProvider>
      );
    });
    await act(async () => {});
    expect(container.textContent).toContain('Langfuse Connection');
    expect(container.textContent).toContain('Add Langfuse public and secret keys');
    root.unmount();
  });

  it('lets keyboard and screen-reader users reach the privacy level hint', async () => {
    const client: FinagentClient = {
      ...fallbackClient,
      evaluation: {
        ...fallbackClient.evaluation,
        getSettings: async () => ({
          ok: true,
          data: {
            settings: {
              tracingEnabled: false,
              langsmithProject: 'trail-agent',
              langsmithEndpoint: '',
              langfuseTracingEnabled: false,
              langfuseHost: '',
              langfuseConfigured: false,
              privacyLevel: 'standard',
              onlineEvaluationEnabled: false,
              apiKeyConfigured: false,
              updatedAt: 1,
            },
            connection: { connected: false, configured: false },
            langfuse: { connected: false, configured: false },
          },
        }),
      } as EvaluationChannel,
    };
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);
    await act(async () => {
      root.render(
        <FinagentClientProvider client={client}>
          <I18nProvider>
            <TooltipProvider>
              <EvaluationSettingsTab />
            </TooltipProvider>
          </I18nProvider>
        </FinagentClientProvider>
      );
    });
    await act(async () => {});
    // The hint's trigger is the control that wraps the Info icon, not the Select next to it.
    const trigger = container.querySelector('svg.lucide-info')?.closest('button, [tabindex], a');
    expect(trigger).not.toBeNull();
    expect(trigger?.tagName).toBe('BUTTON');
    expect(trigger?.getAttribute('aria-label')?.trim()).toBeTruthy();
    root.unmount();
  });
});
