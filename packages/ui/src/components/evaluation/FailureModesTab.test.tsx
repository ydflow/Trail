import { afterAll, beforeAll, describe, expect, it } from 'bun:test';
import React, { act } from 'react';
import type { EvaluationExperiment } from '@finagent/core';
import type { EvaluationExperimentDetail } from '../../client';
import { installHappyDom } from '../../test/setupHappyDom';
import { withI18n } from '../../test/i18n';
import { FailureModesTab } from './FailureModesTab';

let restoreDom: (() => void) | undefined;

beforeAll(() => {
  restoreDom = installHappyDom().restore;
});

afterAll(() => {
  restoreDom?.();
});

const EXPERIMENT: EvaluationExperiment = {
  id: 'exp-1',
  name: 'Mixed Cases',
  datasetId: 'ds-1',
  datasetVersion: '1',
  status: 'completed',
  mode: 'fixture',
  config: { mode: 'fixture' },
  metadata: { timestamp: 1 },
  startedAt: 1,
  runIds: ['r1', 'r2', 'r3'],
  resultIds: [],
};

const DETAIL: EvaluationExperimentDetail = {
  experiment: EXPERIMENT,
  runs: [
    { id: 'r1', experimentId: 'exp-1', caseId: 'case-alpha-1', datasetId: 'ds-1', status: 'completed', startedAt: 1, toolCalls: [], failureModes: ['wrong_tool', 'no_evidence'] },
    { id: 'r2', experimentId: 'exp-1', caseId: 'case-beta-1', datasetId: 'ds-1', status: 'completed', startedAt: 1, toolCalls: [], failureModes: ['wrong_tool'] },
    { id: 'r3', experimentId: 'exp-1', caseId: 'case-beta-2', datasetId: 'ds-1', status: 'completed', startedAt: 1, toolCalls: [], failureModes: ['missing_tool'] },
  ],
  results: [],
};

describe('FailureModesTab', () => {
  it('updates page total and per-mode counts when filtering by case ID', async () => {
    const container = document.createElement('div');
    document.body.appendChild(container);
    const { createRoot } = await import('react-dom/client');
    const root = createRoot(container);
    await act(async () => {
      root.render(
        withI18n(
          <FailureModesTab
            experiments={[EXPERIMENT]}
            details={{ [EXPERIMENT.id]: DETAIL }}
            onLoadDetail={async () => DETAIL}
            onOpenCase={() => {}}
          />
        )
      );
    });

    expect(container.textContent).toContain('3 mode(s) · 4 failure(s)');
    const badgesBefore = Array.from(container.querySelectorAll('span.rounded-full')).map((el) => el.textContent);
    expect(badgesBefore).toEqual(['2', '1', '1']);

    const input = container.querySelector('input') as HTMLInputElement;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(input, 'alpha');
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });

    expect(container.textContent).toContain('2 mode(s) · 2 failure(s)');
    const badgesAfter = Array.from(container.querySelectorAll('span.rounded-full')).map((el) => el.textContent);
    expect(badgesAfter).toEqual(['1', '1']);
    expect(container.textContent).toContain('case-alpha-1');
    expect(container.textContent).not.toContain('case-beta-1');
    expect(container.textContent).not.toContain('case-beta-2');

    await act(async () => root.unmount());
    container.remove();
  });
});
