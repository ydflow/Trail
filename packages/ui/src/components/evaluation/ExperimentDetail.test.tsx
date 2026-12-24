import { afterAll, beforeAll, describe, expect, it } from 'bun:test';
import React, { act, useState } from 'react';
import { createRoot } from 'react-dom/client';
import {
  fallbackClient,
  FinagentClientProvider,
  type EvaluationChannel,
  type EvaluationExperimentDetail,
  type FinagentClient,
} from '../../client';
import { I18nProvider } from '../../i18n/I18nProvider';
import { installHappyDom } from '../../test/setupHappyDom';
import { ExperimentDetail } from './ExperimentDetail';

let restoreDom: (() => void) | undefined;

beforeAll(() => {
  restoreDom = installHappyDom().restore;
});

afterAll(() => {
  restoreDom?.();
});

function detailFixture(): EvaluationExperimentDetail {
  return {
    experiment: {
      id: 'exp-1',
      name: 'Experiment exp-1',
      datasetId: 'trail-agent-v1',
      datasetVersion: '1.0.0',
      status: 'completed',
      mode: 'fixture',
      config: { mode: 'fixture', model: 'claude-sonnet-4-5', provider: 'anthropic' },
      metadata: { gitSha: 'abc123def456', timestamp: 1_700_000_000_000 },
      startedAt: 1_700_000_000_000,
      completedAt: 1_700_000_010_000,
      runIds: [],
      resultIds: [],
    },
    runs: [],
    results: [],
  };
}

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

/**
 * Mirrors EvaluationCenter's loadDetail: caches the loaded detail in state and
 * hands the result back to ExperimentDetail, exactly like the real host.
 */
function Host({ client }: { client: FinagentClient }) {
  const [detail, setDetail] = useState<EvaluationExperimentDetail | null>(null);
  const loadDetail = async (id: string): Promise<EvaluationExperimentDetail | null> => {
    const result = await client.evaluation?.getExperiment(id);
    if (result?.ok) {
      const data = result.data ?? null;
      setDetail(data);
      return data;
    }
    return null;
  };
  return (
    <ExperimentDetail
      experimentId="exp-1"
      detail={detail}
      onLoadDetail={() => loadDetail('exp-1')}
      onBack={() => {}}
      onOpenCase={() => {}}
    />
  );
}

describe('ExperimentDetail', () => {
  it('shows the loading state while the request is in flight', async () => {
    let resolveLoad!: (value: EvaluationExperimentDetail | null) => void;
    const pending = new Promise<EvaluationExperimentDetail | null>((resolve) => {
      resolveLoad = resolve;
    });
    const { container, root } = await render(
      <FinagentClientProvider client={fallbackClient}>
        <I18nProvider>
          <ExperimentDetail
            experimentId="exp-1"
            detail={null}
            onLoadDetail={() => pending}
            onBack={() => {}}
            onOpenCase={() => {}}
          />
        </I18nProvider>
      </FinagentClientProvider>
    );
    expect(container.textContent).toContain('Loading experiment…');
    await act(async () => {
      resolveLoad(null);
    });
    expect(container.textContent).not.toContain('Loading experiment…');
    root.unmount();
  });

  it('ends loading and shows a localized error when the detail request fails', async () => {
    const client: FinagentClient = {
      ...fallbackClient,
      evaluation: {
        ...fallbackClient.evaluation,
        getExperiment: async () => ({
          ok: false,
          error: { code: 'READ_FAILED', message: 'fixture read failed' },
        }),
      } as EvaluationChannel,
    };
    const { container, root } = await render(
      <FinagentClientProvider client={client}>
        <I18nProvider>
          <Host client={client} />
        </I18nProvider>
      </FinagentClientProvider>
    );
    await act(async () => {});
    expect(container.textContent).toContain('Experiment exp-1 could not be loaded.');
    expect(container.textContent).not.toContain('Loading experiment…');
    const back = Array.from(container.querySelectorAll('button')).find((button) =>
      button.textContent?.includes('Back')
    );
    expect(back).toBeDefined();
    root.unmount();
  });

  it('shows the experiment summary after a successful load', async () => {
    const client: FinagentClient = {
      ...fallbackClient,
      evaluation: {
        ...fallbackClient.evaluation,
        getExperiment: async () => ({ ok: true, data: detailFixture() }),
      } as EvaluationChannel,
    };
    const { container, root } = await render(
      <FinagentClientProvider client={client}>
        <I18nProvider>
          <Host client={client} />
        </I18nProvider>
      </FinagentClientProvider>
    );
    await act(async () => {});
    expect(container.textContent).toContain('Experiment exp-1');
    expect(container.textContent).not.toContain('could not be loaded');
    expect(container.textContent).not.toContain('Loading experiment…');
    root.unmount();
  });
});
