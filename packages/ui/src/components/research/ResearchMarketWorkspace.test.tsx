import { afterAll, beforeAll, expect, it } from 'bun:test';
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { Provider } from 'jotai';
import type { ResearchReport, ResearchRunStatus } from '@finagent/core';
import { FinagentClientProvider, fallbackClient } from '../../client';
import { installHappyDom } from '../../test/setupHappyDom';
import { TestI18n } from '../../test/testI18n';

let restore: () => void;
let ResearchMarketWorkspace: typeof import('./ResearchMarketWorkspace')['ResearchMarketWorkspace'];
beforeAll(async () => {
  restore = installHappyDom().restore;
  ({ ResearchMarketWorkspace } = await import('./ResearchMarketWorkspace'));
});
afterAll(() => restore());

it('uses the listing currency when company data is unavailable', async () => {
  const container = document.createElement('div');
  const root = createRoot(container);
  try {
    for (const [symbol, expected] of [['600519.SH', 'CNY'], ['300750.SZ', 'CNY'], ['AAPL.US', 'USD'], ['0700.HK', 'HKD']] as const) {
      await act(async () => root.render(<TestI18n><Provider><FinagentClientProvider client={fallbackClient}>
        <ResearchMarketWorkspace symbol={symbol} report={null} activeRun={null} loading={false} onStart={() => {}} />
      </FinagentClientProvider></Provider></TestI18n>));
      expect(container.querySelector('.trail-research-asset-overline')?.textContent).toContain(expected);
    }
  } finally { await act(async () => root.unmount()); }
});

it('shows the current phase until a report is ready, then only reports evidence-backed values', async () => {
  const report: ResearchReport = {
    id: 'report', symbol: 'AAPL.US', generatedAt: 1, summary: '', stance: 'bearish',
    confidence: 0.71, bullCase: [], bearCase: [], catalysts: [], risks: ['Demand'],
    capabilityRuns: [], runStatus: 'completed', sections: [{
      key: 'news', title: 'News', verdict: 'neutral', summary: '',
      evidence: Array.from({ length: 7 }, (_, index) => ({
        claim: 'Claim ' + index, capabilityId: 'research.news', runId: 'run-' + index, fetchedAt: 1,
      })),
    }],
  };
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  const render = async (activeRun: ResearchRunStatus | null) => {
    await act(async () => root.render(<TestI18n><Provider><FinagentClientProvider client={fallbackClient}>
      <ResearchMarketWorkspace symbol={report.symbol} report={report} activeRun={activeRun} loading={false} onStart={() => {}} />
    </FinagentClientProvider></Provider></TestI18n>));
  };
  try {
    await render('fetching');
    const field = () => container.querySelector('.trail-research-decision-status [data-testid="agent-ambient-field"]');
    expect(field()?.getAttribute('data-motion-state')).toBe('tool');
    expect(field()?.querySelectorAll('.trail-motion-ambient__particle')).toHaveLength(28);
    expect(field()?.getAttribute('aria-hidden')).toBe('true');
    expect(container.querySelector('[role="status"]')?.textContent).toBe('Collecting data');
    expect(container.querySelector('#research-evidence')).toBeNull();
    expect(container.textContent).not.toContain('71%');
    await render('synthesizing');
    expect(field()?.getAttribute('data-motion-state')).toBe('synthesizing');
    expect(container.querySelector('[role="status"]')?.textContent).toBe('Writing the report');
    await render(null);
    expect(container.querySelector('[data-testid="agent-ambient-field"]')).toBeNull();
    expect(container.textContent).toContain('71%');
    expect(container.textContent).toContain('Demand');
    expect(container.querySelector('.trail-research-source-count strong')?.textContent).toBe('7');
    expect(container.querySelectorAll('.trail-research-evidence-table-row')).toHaveLength(5);
    expect(container.querySelector('#research-evidence')?.textContent).not.toContain('Confidence');
    expect(container.querySelector('a.trail-research-next-action-button')?.getAttribute('href')).toBe('#research-signals');
    expect(container.textContent).not.toContain('Price target');
    expect(container.textContent).not.toContain('Indicators');
  } finally {
    await act(async () => root.unmount());
    container.remove();
  }
});
