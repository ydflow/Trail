import { afterAll, beforeAll, expect, it } from 'bun:test';
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { createStore, Provider, useAtomValue } from 'jotai';
import { I18nextProvider } from 'react-i18next';
import { createSyncI18n, formatDateTime, i18nCurrentLocale, i18nSetCurrentLocale } from '@finagent/i18n';
import type { CheckCommand, CheckedClaim, ReportChecks, ResearchReport } from '@finagent/core';
import { researchDetailAtom } from '../../atoms/workspaceAtoms';
import { desktopPageAtom } from '../../atoms';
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

function statement(field: string, basis: 'ytd' | 'balance', period: string, published: string,
  yuan: string, amount: string): CheckedClaim {
  const check = fact(3, field, yuan, '元', period);
  return { ...check, draft: amount, expected: amount, unit: '亿元',
    sources: [{ ...check.sources[0], basis, published, currency: 'CNY' }] };
}

const statements = [
  statement('NetOperateCashFlow', 'ytd', '2024-09-30', '2024-10-27', '-1234567890.12', '-12.35'),
  statement('TotalLiability', 'balance', '2024-12-31', '2025-02-27', '0', '0.00'),
];

for (const locale of ['zh-CN', 'en-US'] as const) it(`keeps archived trading dates, financial periods and statement counts distinct in ${locale}`, async () => {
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
    ...statements,
  ] };
  const client = { ...fallbackClient, research: { ...fallbackClient.research!,
    checkReport: async () => ({ ok: true as const, data }) } };
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  const row = (id: string) => container.querySelector<HTMLButtonElement>(`[data-testid="check-row"][data-id="${id}"]`)!;
  const { RunSlots } = await import('./RunProgress');
  const dock = document.createElement('aside');
  document.body.appendChild(dock);
  const mount = (aside: HTMLElement | null) => act(async () => root.render(
    <I18nextProvider i18n={i18n}><Provider><FinagentClientProvider client={client}><RunSlots.Provider value={{ aside }}>
      <documentViews.ResearchDocument report={report} picker={null} comparison={null} save={null}
        onConfigure={() => {}} onRevision={() => {}} />
    </RunSlots.Provider></FinagentClientProvider></Provider></I18nextProvider>));
  try {
    await mount(null);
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
    for (const item of statements) {
      await mount(null);
      const source = item.sources[0];
      const metric = i18n.t('security.tushare.metrics.' + item.field);
      expect(row(item.id).textContent).toContain(metric);
      expect(row(item.id).textContent).toContain(source.period);
      expect(row(item.id).textContent).toContain(i18n.t('checks.' + source.basis));
      expect(row(item.id).textContent).toContain(item.draft + ' 亿元');
      await act(async () => { row(item.id).focus(); row(item.id).click(); });
      // Desktop gets the sidebar ref one render after selecting the claim.
      if (locale === 'zh-CN') await mount(dock);
      const host = locale === 'zh-CN' ? dock : container;
      const drawer = host.querySelector<HTMLElement>('[data-testid="check-aside"]')!;
      expect(document.activeElement === drawer).toBe(true);
      const original = host.querySelector('.tv-original')?.textContent;
      expect(original).toContain(metric);
      expect(original?.replaceAll(',', '')).toContain(source.value + ' 元');
      expect(original).toContain(source.period);
      expect(original).toContain(i18n.t('security.tushare.disclosed') + ' ' + source.published);
      expect(original).not.toContain(item.draft + ' 亿元');
      const question = drawer.querySelector<HTMLInputElement>('[data-testid="check-question"]')!;
      await act(async () => {
        question.focus();
        question.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      });
      expect(host.querySelector('[data-testid="check-aside"]')).toBeNull();
      expect(document.activeElement === row(item.id)).toBe(true);
    }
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
    await act(async () => citations[3].click());
    const archived = dates().slice(1);
    expect(archived).toHaveLength(2);
    for (const [index, item] of statements.entries()) {
      const source = item.sources[0];
      expect(archived[index]).toContain(i18n.t('security.tushare.metrics.' + item.field));
      expect(archived[index]).toContain(source.period);
      expect(archived[index]).toContain(i18n.t('checks.' + source.basis));
      expect(archived[index]).toContain(i18n.t('security.tushare.disclosed') + ' ' + source.published);
      expect(archived[index].replaceAll(',', '')).toContain(source.value + ' 元');
      expect(archived[index]).not.toContain('2025-03-06');
      expect(archived[index]).not.toContain(statements[1 - index].sources[0].period);
    }
  } finally {
    await act(async () => root.unmount());
    dock.remove();
    container.remove();
    i18nSetCurrentLocale(previous);
  }
});

function Dock({ current }: { current: ResearchReport }) {
  const focus = useAtomValue(researchDetailAtom);
  return focus?.evidenceIndex == null ? null :
    <documentViews.EvidencePanel report={current} index={focus.evidenceIndex} />;
}

it('uses one question heading and keeps the dated scope, version, checks and execution within reach', async () => {
  const { VersionPicker } = await import('./ReportVersions');
  const plan: NonNullable<ResearchReport['plan']> = {
    version: 1, id: 'local', strategyVersion: 'v1', snapshotId: 'snapshot', capabilityIds: ['market.quote'],
    model: { provider: 'local', model: 'local-research-v1', config: 'test' },
    request: {
      version: 1, symbol, question: '收盘价变动意味着需求下降吗？', mode: 'quick', timeZone: 'Asia/Shanghai',
      strategyId: 'comprehensive', model: 'local', allowedSources: ['market'], cutoff: '2025-03-06T15:00',
      permissions: { portfolio: false, personalNotes: false, externalModel: false },
      budget: { toolCalls: 3, modelCalls: 1 },
    },
  };
  const container = document.body.appendChild(document.createElement('div'));
  const root = createRoot(container);
  const store = createStore();
  const previous = { id: 'older', symbol, generatedAt: fetchedAt - 1000 };
  let chosen = '';
  const client = { ...fallbackClient, research: { ...fallbackClient.research!,
    checkReport: async () => ({ ok: true as const, data: checks }),
  } };
  const render = (summary: string, question = plan.request.question) => act(async () => root.render(
    <TestI18n><Provider store={store}><FinagentClientProvider client={client}>
      <documentViews.ResearchDocument report={{ ...report, summary, plan: { ...plan, request: { ...plan.request, question } } }}
        previous={previous} picker={<VersionPicker versions={[report, previous]} id={report.id} onSelect={id => { chosen = id; }} />}
        comparison="Version comparison" save={null} onConfigure={() => {}} onRevision={() => {}} />
    </FinagentClientProvider></Provider></TestI18n>
  ));
  const button = (id: string) => container.querySelector<HTMLButtonElement>(`[data-testid="${id}"]`)!;
  const verdict = () => container.querySelector('.td-verdict')!;
  try {
    const lead = '现有资料不足以判断因果关系。';
    const text = '收盘价为 12.34 元。';
    await render(lead + text);
    const context = container.querySelector('[data-testid="request-context"]')!;
    expect(context.querySelector('h1')?.textContent).toBe(plan.request.question);
    expect(context.textContent!.split(plan.request.question)).toHaveLength(2);
    expect(context.textContent).toContain('2025-03-06 15:00');
    expect(context.textContent).toContain('Asia/Shanghai');
    expect(context.textContent).toContain(symbol);
    expect(verdict().querySelector('h2')?.textContent).toBe(lead);
    expect(verdict().textContent).toBe(lead + text);
    expect(button('export-menu-trigger')).toBeNull();
    expect(button('open-checks').disabled).toBe(false);
    const picker = container.querySelector('select')!;
    await act(async () => { picker.value = previous.id; picker.dispatchEvent(new Event('change', { bubbles: true })); });
    expect(chosen).toBe(previous.id);
    await act(async () => button('open-comparison').click());
    expect(container.textContent).toContain('Version comparison');
    await act(async () => button('report-back').click());
    await render('The close was 12.34. **Confirm the date.**');
    expect(verdict().querySelector('h2')?.textContent).toBe('The close was 12.34.');
    expect(verdict().querySelector('strong')?.textContent).toBe('Confirm the date.');
    await render('**Do not split. Keep this emphasis.**');
    expect(verdict().querySelector('strong')?.textContent).toBe('Do not split. Keep this emphasis.');
    await render('See [Source. Note](https://example.org).');
    expect(verdict().querySelector('a')?.textContent).toBe('Source. Note');
    // Happy DOM does not lay out text. Model the two-line title clipping at narrow widths.
    const title = context.querySelector('h1')!;
    Object.defineProperties(title, { scrollHeight: { value: 170 }, clientHeight: { value: 56 } });
    const long = '核对 2025 年度的收入和现金流。'.repeat(20);
    await render('12.34 亿元。仍需查阅原文。', long);
    expect(verdict().querySelector('h2')?.textContent).toBe('12.34 亿元。');
    expect(title.textContent).toBe(long);
    const toggle = context.querySelector<HTMLButtonElement>('[aria-controls]')!;
    expect(toggle.getAttribute('aria-controls')).toBe(title.id);
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    await act(async () => toggle.click());
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    await act(async () => toggle.click());
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    await act(async () => button('open-execution').click());
    expect(store.get(desktopPageAtom)).toBe('execution');
  } finally {
    await act(async () => root.unmount());
    container.remove();
  }
});

for (const width of [1536, 900]) it(`reuses the archived check and returns to the same citation at ${width}px`, async () => {
  dom.window.happyDOM.setViewport({ width, height: 960 });
  const docked = width === 1536;
  const calls: CheckCommand[] = [];
  const revenue = statement('OperatingRevenue', 'ytd', '2024-12-31', '2025-02-26', '126000000', '1.26');
  const data = { ...checks, claims: [...checks.claims, revenue] };
  const client = { ...fallbackClient, research: { ...fallbackClient.research!,
    checkReport: async (request: CheckCommand) => {
      calls.push(request);
      return { ok: true as const, data };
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
      await render({ ...report, materials: [{ runId: 'company.valuation', digest: 'different' }] });
      expect(snapshot()).toBeUndefined();
      await render(report);
    }
    await act(async () => buttons[3].click());
    expect(snapshot()).toContain('126,000,000 元');
    expect(snapshot()).toContain('2025-02-26');
    expect(snapshot()).not.toContain('2025-03-06');
    if (docked) {
      await render({ ...report, id: 'other-version' });
      expect(snapshot()).toBeUndefined();
      await render({ ...report, materials: [{ runId: 'company.financials', digest: 'different' }] });
      expect(snapshot()).toBeUndefined();
      await render({ ...report, verification: undefined });
      expect(snapshot()).toBeUndefined();
      await render(report);
    }
    await act(async () => container.querySelector<HTMLButtonElement>('[data-testid="open-checks"]')!.click());
    await act(async () => container.querySelector<HTMLButtonElement>('[data-testid="checks-all"]')!.click());
    await act(async () => container.querySelector<HTMLButtonElement>('[data-id="OperatingRevenue"]')!.click());
    const comparison = container.querySelector('[data-testid="check-comparison"]')?.textContent;
    expect(comparison).toContain('2024-12-31');
    expect(comparison).toContain('1.26 亿元');
    expect(container.querySelector('.tv-original')?.textContent).toContain('126,000,000 元');
    expect(container.querySelector('.tv-original')?.textContent).toContain('2025-02-26');
    expect(calls).toEqual([{ action: 'read', reportId: 'saved' }]);
  } finally {
    await act(async () => root.unmount());
    container.remove();
  }
});

for (const [locale, dated] of [
  ['zh-CN', / · 2026年10月\d+日 \d{2}:\d{2}/],
  ['en-US', / · Oct \d+, 2026, \d{2}:\d{2}\s[AP]M/],
] as const) it(`dates every evidence row of the full report in ${locale}`, async () => {
  const previous = i18nCurrentLocale();
  const i18n = createSyncI18n({ locale });
  const synthetic = { capabilityId: 'company.profile', runId: 'synthetic', claim: '公司资料 / Profile',
    fetchedAt: Date.parse('2026-10-19T10:00:00+08:00') };
  const archived = { capabilityId: 'company.valuation', runId: 'run-company.valuation-1792399347249-2',
    claim: 'Valuation reads neutral.', fetchedAt: 1792399348313, instrumentId: 'XNAS:AAPL',
    summary: 'Valuation\n-----------------\nSymbol: AAPL.US\nPE: 38.88\nPB: 46.62\nDividend yield: 0.31%\nTurnover: 0.41%' };
  const invalid = [NaN, Infinity, 8_640_000_000_000_001].map(fetchedAt => ({ ...synthetic, runId: 'invalid-' + fetchedAt, fetchedAt }));
  const evidence = [synthetic, archived, ...invalid];
  const container = document.body.appendChild(document.createElement('div'));
  const root = createRoot(container);
  try {
    await act(async () => root.render(
      <I18nextProvider i18n={i18n}><Provider><FinagentClientProvider client={fallbackClient}>
        <documentViews.ResearchDocument report={{ ...report, verification: undefined, sections: [{ ...report.sections[0], evidence }] }}
          picker={null} comparison={null} save={null} onConfigure={() => {}} onRevision={() => {}} />
      </FinagentClientProvider></Provider></I18nextProvider>));
    const full = Array.from(container.querySelectorAll<HTMLButtonElement>('.td-doc-tabs button'))
      .find(button => button.textContent === i18n.t('research.fullReport'))!;
    await act(async () => full.click());
    const texts = (part: string) => Array.from(container.querySelectorAll('.trail-pilot-evidence-' + part), node => node.textContent);
    const profile = i18n.t('research.capabilities.companyProfile');
    const [first, second, ...rest] = texts('meta');
    expect(first).toMatch(dated);
    expect(first).toBe(`${profile} · ${formatDateTime(synthetic.fetchedAt, locale)}`);
    expect(second).toMatch(dated);
    expect(second).toContain(` · ${formatDateTime(archived.fetchedAt, locale)} · ${archived.summary}`);
    expect(rest).toEqual(invalid.map(() => `${profile} · —`));
    expect(texts('claim')).toEqual(evidence.map(ref => ref.claim));
  } finally {
    await act(async () => root.unmount());
    container.remove();
    i18nSetCurrentLocale(previous);
  }
});
