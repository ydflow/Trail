import { afterAll, beforeAll, expect, it } from 'bun:test';
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { Provider, useAtomValue } from 'jotai';
import { I18nextProvider } from 'react-i18next';
import { createSyncI18n, i18nCurrentLocale, i18nSetCurrentLocale } from '@finagent/i18n';
import type { CheckCommand, CheckedClaim, ReportChecks, ResearchReport } from '@finagent/core';
import { researchDetailAtom } from '../../atoms/workspaceAtoms';
import { FinagentClientProvider, fallbackClient } from '../../client';
import { installHappyDom } from '../../test/setupHappyDom';
import { TestI18n } from '../../test/testI18n';

let dom: ReturnType<typeof installHappyDom>;
let documentViews: typeof import('./ResearchDocument');
beforeAll(async () => {
  dom = installHappyDom();
  documentViews = await import('./ResearchDocument');
});
afterAll(() => dom.restore());

const symbol = '600519.SH';
const fetchedAt = Date.parse('2025-03-07T08:20:00Z');
const marketTime = Date.parse('2025-03-06T07:00:00Z');
const provider = 'tushare';
const capabilities = ['market.quote', 'company.valuation', 'market.kline', 'company.financials', 'market.capitalFlow'];
const report: ResearchReport = {
  id: 'saved', symbol, generatedAt: fetchedAt, summary: 'Archived report', stance: 'neutral',
  confidence: 0, bullCase: [], bearCase: [], catalysts: [], risks: [], runStatus: 'completed',
  verification: { version: 1, body: 'body', runId: 'parent', blocked: true, sources: [] },
  sections: capabilities.map(key => ({
    key, title: key, verdict: 'neutral', summary: 'Draft',
    evidence: [{ capabilityId: key, claim: 'Draft', runId: key, fetchedAt }],
  })),
  materials: capabilities.map(runId => ({ runId, digest: 'version-' + runId })),
  capabilityRuns: capabilities.map(runId => ({
    runId, capabilityId: runId, status: 'success', provider, fetchedAt, marketTime,
  })),
};
const checks: ReportChecks = {
  reportId: report.id, blocked: true,
  claims: [
    { id: 'lastPrice0', section: 0, field: 'lastPrice', status: 'supported', semantic: 'supported', cited: true,
      sources: [{ provider, symbol, fetchedAt, runId: 'market.quote', version: 'version-market.quote', basis: 'spot',
        field: 'lastPrice', period: new Date(marketTime).toISOString(), value: '12.34', unit: '元' }] },
    { id: 'pe', section: 1, field: 'pe', status: 'contradicted', semantic: 'contradicted', cited: true, draft: '99',
      sources: [{ provider, symbol, fetchedAt, runId: 'company.valuation', version: 'version-company.valuation',
        basis: 'ratio', field: 'pe', period: new Date(fetchedAt).toISOString(), value: '15.67', unit: '倍' }] },
  ],
};

function fact(section: number, field: string, value: string, unit: string, period: string, id = field): CheckedClaim {
  const runId = capabilities[section];
  return { id, section, field, status: 'supported', semantic: 'supported', cited: true, draft: value, expected: value, unit,
    sources: [{ provider, symbol, fetchedAt, runId, version: 'version-' + runId,
      basis: field === 'statements' || field === 'pe' ? 'ratio' : 'spot', field, period, value, unit }] };
}

for (const locale of ['zh-CN', 'en-US'] as const) it(`keeps the date of each archived close and omits the ratio label for statement counts in ${locale}`, async () => {
  dom.window.happyDOM.setViewport({ width: 900, height: 960 });
  const previous = i18nCurrentLocale();
  const i18n = createSyncI18n({ locale });
  const trade = new Date(marketTime).toISOString();
  const read = new Date(fetchedAt).toISOString();
  const data = { reportId: report.id, blocked: false, claims: [
    fact(2, 'close', '11.00', '元', '2025-02-10T07:00:00.000Z', 'close0'),
    fact(2, 'close', '12.34', '元', trade, 'close1'),
    fact(3, 'statements', '3', '类', read),
    fact(1, 'pe', '15.67', '倍', read),
    fact(4, 'netAmount', '12000', '元', trade),
    fact(0, 'volume', '51000', '股', trade),
    fact(0, 'change', '-0.15', '元', 'invalid'),
  ] };
  const client = { ...fallbackClient, research: { ...fallbackClient.research!,
    checkReport: async () => ({ ok: true as const, data }) } };
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  const row = (id: string) => container.querySelector<HTMLButtonElement>(`[data-testid="check-row"][data-id="${id}"]`)!;
  try {
    await act(async () => root.render(<I18nextProvider i18n={i18n}><Provider><FinagentClientProvider client={client}>
      <documentViews.ResearchDocument report={report} picker={null} comparison={null} save={null}
        onConfigure={() => {}} onRevision={() => {}} />
    </FinagentClientProvider></Provider></I18nextProvider>));
    expect(row('close0').textContent).toContain(i18n.t('checks.close') + ' · 2025-02-10');
    expect(row('close1').textContent).toContain(i18n.t('checks.close') + ' · 2025-03-06');
    expect(row('volume').textContent).toContain('2025-03-06');
    expect(row('netAmount').textContent).toContain('2025-03-06');
    expect(row('change').textContent).toContain(i18n.t('research.noTime'));
    expect(row('statements').textContent).not.toContain(i18n.t('checks.ratio'));
    expect(row('pe').textContent).toContain(i18n.t('checks.ratio'));
    await act(async () => row('statements').click());
    expect(container.querySelector('[data-testid="check-aside"]')?.textContent).not.toContain(i18n.t('checks.ratio'));
    await act(async () => row('close0').click());
    expect(container.querySelector('.tv-original')?.textContent).toContain('2025-02-10');
    const citations = container.querySelectorAll<HTMLButtonElement>('[data-testid="report-evidence"] button');
    await act(async () => citations[2].click());
    const dates = () => Array.from(container.querySelectorAll('[data-testid="evidence-snapshot"]'), node => node.textContent);
    expect(dates()[0]).toContain('2025-02-10 15:00');
    expect(dates()[1]).toContain('2025-03-06 15:00');
    await act(async () => citations[4].click());
    expect(dates()[0]).toContain('Tushare Pro · 2025-03-06 15:00');
    expect(dates()[0]).toContain('12000 元');
    await act(async () => citations[0].click());
    expect(dates()[0]).toContain('51000 股');
    expect(dates()[1]).toContain(i18n.t('research.noTime'));
    expect(dates()[1]).not.toContain('2025-03-06');
  } finally {
    await act(async () => root.unmount());
    container.remove();
    i18nSetCurrentLocale(previous);
  }
});

function Dock({ current }: { current: ResearchReport }) {
  const focus = useAtomValue(researchDetailAtom);
  return focus?.evidenceIndex == null ? null :
    <documentViews.EvidencePanel report={current} index={focus.evidenceIndex} />;
}

for (const width of [1536, 900]) it(`reuses the archived check and returns to the same citation at ${width}px`, async () => {
  dom.window.happyDOM.setViewport({ width, height: 960 });
  const docked = width === 1536;
  const calls: CheckCommand[] = [];
  const client = { ...fallbackClient, research: { ...fallbackClient.research!,
    checkReport: async (request: CheckCommand) => {
      calls.push(request);
      return { ok: true as const, data: checks };
    },
  } };
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  const render = async (current: ResearchReport) => act(async () => root.render(
    <TestI18n><Provider><FinagentClientProvider client={client}>
      <documentViews.ResearchDocument report={report} picker={null} comparison={null} save={null}
        onConfigure={() => {}} onRevision={() => {}} />
      {docked && <aside className="td-assistant"><Dock current={current} /></aside>}
    </FinagentClientProvider></Provider></TestI18n>
  ));
  const snapshot = () => container.querySelector('[data-testid="evidence-snapshot"]')?.textContent;
  try {
    await render(report);
    const buttons = container.querySelectorAll<HTMLButtonElement>('[data-testid="report-evidence"] button');
    await act(async () => { buttons[0].focus(); buttons[0].click(); });
    expect(snapshot()).toContain('12.34 元');
    expect(snapshot()).toContain('Tushare Pro · 2025-03-06 15:00');
    expect(snapshot()).toContain('Not real-time');
    const panel = container.querySelector<HTMLElement>('[data-testid="evidence-panel"]')!;
    expect(!!panel.closest('.td-inline-evidence')).toBe(!docked);
    expect(panel.textContent).toContain(new Date(fetchedAt).toLocaleString('en-US'));
    expect(document.activeElement === panel).toBe(true);
    await act(async () => { panel.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); });
    expect(snapshot()).toBeUndefined();
    expect(document.activeElement === buttons[0]).toBe(true);
    await act(async () => buttons[1].click());
    expect(snapshot()).toContain('15.67 倍');
    expect(snapshot()).toContain('Differs from draft');
    expect(snapshot()).toContain('2025-03-06 15:00');
    expect(snapshot()).not.toContain('12.34');
    if (docked) {
      await render({ ...report, id: 'other-version' });
      expect(snapshot()).toBeUndefined();
      await render({ ...report, materials: [{ runId: 'company.valuation', digest: 'different' }] });
      expect(snapshot()).toBeUndefined();
      await render({ ...report, verification: undefined });
      expect(snapshot()).toBeUndefined();
    }
    expect(calls).toEqual([{ action: 'read', reportId: 'saved' }]);
  } finally {
    await act(async () => root.unmount());
    container.remove();
  }
});
