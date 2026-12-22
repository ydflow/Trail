import { afterAll, beforeAll, expect, it } from 'bun:test';
import { createSyncI18n } from '@finagent/i18n';
import type { EvaluationExperiment } from '@finagent/core';
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { I18nextProvider } from 'react-i18next';
import { fallbackClient, FinagentClientProvider } from '../../client';
import { installHappyDom } from '../../test/setupHappyDom';
import { EvaluationCenter } from './EvaluationCenter';
import { formatDate } from './format';

const experiment: EvaluationExperiment = {
  id: 'experiment-date-test',
  name: 'Date formatting fixture',
  datasetId: 'fixture-data',
  datasetVersion: '1',
  status: 'completed',
  mode: 'fixture',
  config: { mode: 'fixture' },
  metadata: { timestamp: 1700000000000 },
  startedAt: 1700000000000,
  completedAt: 1700086400000,
  runIds: [],
  resultIds: [],
};

const client = {
  ...fallbackClient,
  evaluation: {
    ...fallbackClient.evaluation!,
    listExperiments: async () => ({ ok: true as const, data: [experiment] }),
    listBaselines: async () => ({ ok: true as const, data: [] }),
    getExperiment: async () => ({ ok: true as const, data: { experiment, runs: [], results: [] } }),
  },
};

let restore: () => void;
beforeAll(() => { restore = installHappyDom().restore; });
afterAll(() => { restore(); });

for (const view of ['list', 'detail'] as const) {
  it(`formats experiment ${view} dates with the active app language`, async () => {
    const i18n = createSyncI18n({ locale: 'en-US' });
    const container = document.createElement('div');
    document.body.append(container);
    const root = createRoot(container);
    async function click(key: string) {
      const button = Array.from(container.querySelectorAll('button'))
        .find((element) => element.textContent?.trim() === i18n.t(key));
      expect(button).toBeDefined();
      await act(async () => { button?.click(); });
    }

    try {
      await act(async () => {
        root.render(
          <FinagentClientProvider client={client}>
            <I18nextProvider i18n={i18n}><EvaluationCenter /></I18nextProvider>
          </FinagentClientProvider>
        );
      });
      await click('evaluation.experiments');
      if (view === 'detail') await click('evaluation.viewSummary');
      for (const locale of ['en-US', 'zh-CN', 'en-US'] as const) {
        await act(async () => { await i18n.changeLanguage(locale); });
        const expectedStart = formatDate(experiment.startedAt, locale);
        if (view === 'list') {
          const dateCell = container.querySelector('[data-testid="experiments-table"] tbody td:nth-child(5)');
          expect(dateCell?.textContent).toBe(expectedStart);
        } else {
          const detail = container.querySelector('[data-testid="experiment-detail"]');
          expect(detail?.querySelector('header p')?.textContent).toContain(expectedStart);
          // The start date appears in both the header and the metadata.
          expect(detail?.textContent?.split(expectedStart).length).toBe(3);
          expect(detail?.textContent).toContain(formatDate(experiment.completedAt, locale));
        }
      }
    } finally {
      await act(async () => { root.unmount(); });
      container.remove();
    }
  });
}
