import { expect, it } from 'bun:test';
import { innovationBrief, innovationDraftIssues, type Innovation } from './innovation.ts';

const source = { publisher: 'Fixture', report: 'Annual', year: 2025,
  fetched: '2026-01-31', period: 'FY25', url: 'https://fixture.invalid/2025' };
const base = { tam: 10_000, source, share: .15, margin: .2, multiple: 20 };
const search = {
  toolName: 'web_search', startedAt: 100, completedAt: 200, status: 'success' as const,
  result: { results: [{ url: source.url }] },
};
const x: Innovation = {
  searches: {
    tam: { ...search, id: 'market', args: { query: 'robotics market size' } },
    learning: { ...search, id: 'curve', args: { query: 'robotics learning rate' } },
  },
  sector: 'candidate', platform: 'robotics', annualCommercialUsd: 10e6,
  commercialPath18m: false, listedYears: 3, scaleYears: 3, pivot: false, spacMonths: 12,
  reports: { income: source, balance: source, cash: source, quote: source, segments: source },
  accounts: { income: 100, dividends: 20, otherRetained: -2, retainedChange: 78, nonCash: 30,
    workingCapitalIncrease: 30, operating: 100, cash: 200, cashBefore: 100, cashMovement: 100,
    revenue: 1000, segments: [{ revenue: 200, innovation: true }, { revenue: 800, innovation: false }],
    innovationRatio: .2, research: 50, researchRatio: .05,
    receivables: 50, inventory: 50, otherCA: 100, currentAssets: 400,
    shortDebt: 50, longDebt: 20, otherLiabilities: 30, liabilities: 100, price: 10, shares: 100, cap: 1000 },
  learning: { rate: .1, source },
  assumptions: { bear: { ...base, share: .1, multiple: 10 }, base, bull: { ...base, share: .3 } },
  assessment: { vision: 'strong', platform: 'medium', revenue: 'weak', research: 'strong',
    quantified: true, suitable: true, alternative: 'operating margins' },
  outlook: { dilution: source, yearFiveShares: 125, consensus: source, highGrowth: .1,
    runway: source, runwayMonths: 23, capacity: source, milestones: source,
    datedMilestone: '2027-04-01', pipeline: source, readiness: source },
};

it('keeps sector, platform, pre-commercial and suitability rejections separate without prices', () => {
  for (const [input, reason] of [
    [{ sector: 'traditional' }, 'A'], [{ sector: 'disrupted' }, 'B'], [{ sector: 'mature' }, 'D'],
    [{ platform: undefined }, 'platform'], [{ annualCommercialUsd: 0, commercialPath18m: true }, 'C'],
    [{ annualCommercialUsd: 9_999_999 }, 'C'], [{ assessment: { ...x.assessment, quantified: false } }, 'suitability'],
    [{ assessment: { ...x.assessment, suitable: false } }, 'suitability'],
    [{ accounts: { ...x.accounts, innovationRatio: .19, segments: [{ revenue: 190, innovation: true },
      { revenue: 810, innovation: false }] } }, 'suitability'],
  ] as const) {
    const result = innovationBrief({ ...x, ...input } as Innovation);
    expect(result).toMatchObject({ status: 'reject', reason, alternative: expect.any(String) });
    expect(result.disclaimer).toContain('No affiliation');
    expect(result).not.toHaveProperty('values');
  }
});

it('stops before scoring for each of twelve independent failures, keeps sources and shows signed gaps', () => {
  const cases: Record<string, Partial<Innovation['accounts']>> = {
    retained: { retainedChange: 81.01 }, operating: { workingCapitalIncrease: 35.01 },
    cash: { cashMovement: 98.99 }, segments: { segments: [x.accounts.segments[0]!, { innovation: false, revenue: 821 }] },
    innovation: { innovationRatio: .2001 }, research: { research: 50.01 }, assets: { otherCA: 91 },
    liabilities: { longDebt: 23 }, capitalization: { price: 9.79 },
  };
  const invalid = { ...source, url: 'file:///bad' };
  const data: Record<string, Partial<Innovation>> = {
    period: { reports: { ...x.reports, cash: { ...source, period: 'FY24' } } },
    tam: { assumptions: { ...x.assumptions, bull: { ...base, source: invalid } } },
    learning: { learning: { rate: .6, source: { ...source, year: 2099 } } },
  };
  for (const [name, accounts] of Object.entries(cases)) data[name] = { accounts: { ...x.accounts, ...accounts } };
  for (const [name, change] of Object.entries(data)) {
    const result = innovationBrief({ ...x, assessment: { ...x.assessment, suitable: false }, ...change });
    expect(result.status, name).toBe('halt');
    if (result.status !== 'halt') throw new Error(name);
    expect(result.appendix.reports.income).toEqual(source);
    expect(result.appendix.failures.map(f => f.name)).toEqual([name]);
    if (name === 'cash') expect(result.appendix.failures[0]!.gap).toBeCloseTo(-1.01);
    expect(result.disclaimer).toContain('No affiliation');
    expect(result).not.toHaveProperty('values');
    expect(result).not.toHaveProperty('assessment');
  }
  const boundary = { ...x.accounts, retainedChange: 81, workingCapitalIncrease: 35, cashMovement: 101,
    otherCA: 92, longDebt: 22, price: 9.8 };
  expect(innovationBrief({ ...x, ...data.period, lag: 'Cash FY24', accounts: boundary }).status).toBe('modeled');
});

it('distinguishes estimates from dated citations and discounts all three scenarios over five years', () => {
  const result = innovationBrief({ ...x, horizonYears: 2.9, learning: null,
    assumptions: { ...x.assumptions, base: { ...base, source: '估算' } } });
  if (result.status !== 'modeled') throw new Error(result.status);
  expect(result.disclaimer).toContain('Independent analysis');
  expect(result.warning).toContain('Five-year');
  expect(result.appendix.learning).toBe('暂无公开权威数据');
  expect(result.appendix.tam).toEqual([source, '估算', source]);
  expect(result.young).toBe(false);
  expect(result.values.map(v => v.terminal)).toEqual([20, 60, 120]);
  expect(result.expectation).toBeCloseTo(65 / 1.15 ** 5);
  expect(result.upside).toBeCloseTo(6.5 / 1.15 ** 5 - 1);
  expect(innovationBrief({ ...x, horizonYears: 3 }).warning).toBeUndefined();
});

it('uses forward shares after pivots or short history and flags high growth and low runway', () => {
  for (const input of [{ listedYears: 2 }, { scaleYears: 2 }, { pivot: true }, { spacMonths: 11 }]) {
    const result = innovationBrief({ ...x, annualCommercialUsd: 500_000, commercialPath18m: true, ...input });
    if (result.status !== 'modeled') throw new Error(result.status);
    expect(result).toMatchObject({ young: true, shares: 125, reviewBullGrowth: true, stressRunway: true,
      assessment: { vision: 'strong' }, appendix: { historyLimited: true } });
    expect(result.expectation).toBeCloseTo(52 / 1.15 ** 5);
  }
  expect(innovationBrief({ ...x, pivot: true, outlook: { ...x.outlook, highGrowth: .3, runwayMonths: 24 } }))
    .toMatchObject({ reviewBullGrowth: false, stressRunway: false });
});

it('lists absent forward evidence, caps strong vision and never substitutes current shares', () => {
  for (const field of ['dilution', 'consensus', 'pipeline', 'capacity', 'milestones', 'readiness', 'runway']) {
    const result = innovationBrief({ ...x, pivot: true, outlook: { ...x.outlook, [field]: undefined } });
    expect(result).toMatchObject({ assessment: { vision: 'medium' }, missing: [field] });
    if (field === 'dilution') {
      expect(result.status).toBe('incomplete');
      expect(result).not.toHaveProperty('values');
    }
  }
  expect(innovationBrief({ ...x, pivot: true, outlook: { ...x.outlook, datedMilestone: undefined } }))
    .toMatchObject({ assessment: { vision: 'medium' } });
});

it('checks distinct risks, dated observations, conditional implications and citation fields in a draft', () => {
  const draft = { risks: ['execution', 'debt', 'demand'].map(kind => ({ kind, detail: 'risk of ' + kind })),
    condition: 'If permits expire', implication: 'timing slips', event: 'hearing', date: '2027-08-05',
    figures: [{ label: 'revenue', source }, { label: 'TAM', source: '估算' as const }] };
  expect(innovationDraftIssues(draft, true)).toEqual([]);
  expect(innovationDraftIssues({ ...draft, date: '', implication: 'buy shares',
    risks: [...draft.risks.slice(1), { kind: 'labor', detail: 'labor shortage' }],
    figures: [{ label: 'revenue', source: '估算' }] }, true))
    .toEqual(['risks', 'conditional', 'observation', 'appendix']);
  expect(innovationDraftIssues({ ...draft, risks: draft.risks.slice(1), figures: [] }, false)).toEqual(['risks', 'appendix']);
});

it('requires successful retrieval records for both market size and learning before modeling', () => {
  for (const field of ['learning', 'tam'] as const) {
    for (const bad of [{ toolName: 'quote' }, { id: '' }, { status: 'error' }, { args: {} }, { result: {} },
      { completedAt: 50 }, { result: { results: [{ url: 'https://unrelated.invalid' }] } }]) {
      const searches = { ...x.searches, [field]: { ...x.searches[field], ...bad } };
      expect(innovationBrief({ ...x, searches }).status).toBe('halt');
    }
  }
  const empty = { ...x.searches.learning, toolName: 'WebSearch', result: { results: [] } };
  expect(innovationBrief({ ...x, learning: null, searches: { ...x.searches, learning: empty } }).status).toBe('modeled');
  expect(innovationBrief({ ...x, learning: null, searches: { ...x.searches,
    learning: { ...empty, status: 'error' } } }).status).toBe('halt');
  expect(JSON.stringify(innovationBrief(x))).not.toContain('robotics learning rate');
});
