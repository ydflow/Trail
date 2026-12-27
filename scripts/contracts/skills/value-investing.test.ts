import { it, expect } from 'bun:test';
import { scoreSkillCase } from '../../eval/skill-cases.ts';
import { batches, evidence, graham, grahamScreen, moat, moatScreen, report, type Moat, type Graham }
  from '../../../skills/longbridge-value-investing/scripts/value.ts';
import { reconcile, type Financials } from '../../../skills/longbridge-value-investing/scripts/reconcile.ts';

const accounts: Financials = {
  income: 100, dividends: 20, otherRetained: 2, retainedChange: 82, nonCash: 30, workingCapitalIncrease: 30,
  operating: 100, capex: 20, displayedFcf: 80, cash: 120, cashBefore: 20, cashMovement: 100,
  receivables: 80, inventory: 80, otherCA: 40, currentAssets: 320, shortDebt: 20, longDebt: 40,
  otherLiabilities: 40, liabilities: 100, price: 5.2, shares: 20, cap: 104, equity: 400, priorEquity: 600,
  assets: 500, roe: .2,
};
const base: Graham = {
  symbol: '600519.SH', sector: 'industrial', listed: 8, accounts, pe: 8, pb: 1.2, yieldPct: 4, noLossYears: 6,
  horizon: 'rerating', warning: { quarterlyNcav: [], insiderSelling: false, persistentNegativeOcf: false,
    lowPmi: false, arOutpacesSales: false },
  reports: {},
};
const grade = { stars: 5, evidence: 'fixture appendix' } as const;
const year = { income: 15, averageEquity: 100, operating: 20, capex: 19, grossProfit: 30, revenue: 100 };
const strong: Moat = { symbol: base.symbol, sector: 'industrial', listed: 10, accounts, reports: {},
  width: 'wide', financialsClean: true, priceTier: 'fair', grades: {
    moat: grade, allocation: grade, stability: grade, price: grade, runway: grade,
  }, health: grade, history: Array.from({ length: 10 }, () => year) };

// Freeze the mock vendor input before mutating the reported numbers.
function snapshot<T extends Graham | Moat>(input: T): T {
  const fields: Record<string, number> = {};
  function collect(value: object, part: string) {
    for (const [key, v] of Object.entries(value)) {
      if (typeof v === 'number') fields[part + key] = v;
      else if (v && typeof v === 'object') collect(v, part + key + '.');
    }
  }
  collect(input, '');
  const reports = Object.fromEntries(['BS', 'CF', 'IS', 'quote'].map(endpoint =>
    [endpoint, { origin: { endpoint }, fields: endpoint === 'BS' ? fields : {}, fetched: '2026-04-30T08:00:00Z', period: 'FY25' }]));
  return { ...input, reports };
}
const sample = (changes: Partial<Graham> = {}) => snapshot<Graham>({ ...base, ...changes });
const company = (changes: Partial<Moat> = {}) => snapshot<Moat>({ ...strong, ...changes });

it('replays the seven blind Graham rows including the trap override, suspension and exact PB boundary', () => {
  const alpha = graham(sample());
  if (!('ncav' in alpha)) throw new Error('missing alpha');
  const zeta = sample();
  delete zeta.reports.CF;
  const eta = sample({ warning: { ...base.warning, quarterlyNcav: [160, 150, 140, 130],
    persistentNegativeOcf: true, insiderSelling: true } });
  const results = grahamScreen([sample(), sample({ sector: 'bank' }), sample({ accounts: { ...accounts, cap: 100, price: 5.25 } }),
    sample({ suspended: true }), sample({ pb: 1.5 }), zeta, eta]);
  const [normal, bank, gap, suspended, hard, missing, trap] = results.checked;
  expect(normal!.status).toBe('NORMAL');
  expect(scoreSkillCase('longbridge-value-investing', {
    alphaHaircutNcav: alpha.ncav, alphaMarketRatio: alpha.marketRatio, betaStatus: bank!.status, gammaStatus: gap!.status,
    deltaStatus: suspended!.status, epsilonStatus: hard!.status, zetaStatus: missing!.status, etaStatus: trap!.status,
  }).errors).toEqual({});
  expect(results).toMatchObject({ total: 7, passed: 2, clean: 1, excluded: 1 });
  expect(trap).toMatchObject({ warnings: 3, trap: true, horizon: 'trap' });
  expect(graham(eta, false, true).status).toBe('HARD_FAIL');
  expect(suspended).toMatchObject({ snapshot: 5.2, displayName: '⏸ Suspended 600519.SH' });
  expect(gap!.appendix!.reconciliation!.failures[0]).toMatchObject({ name: 'capitalization', gap: 5, fraction: .05 });
  expect(missing!.appendix!.missing).toContain('CF');
  for (const sector of ['bank', 'broker', 'REIT', 'insurance', 'financial', 'shell'] as const) {
    expect(graham(sample({ sector })).status).toBe('NOT_APPLICABLE');
  }
  expect(graham(sample({ accounts: { ...accounts, equity: -1 } })).status).toBe('NOT_APPLICABLE');
});

it('checks six Graham filters, default and adjusted NCAV per share and the two-of-five override', () => {
  for (const [cap, tier] of [[129, 'ideal'], [130, 'acceptable'], [195, 'outside']] as const) {
    expect(graham(sample({ accounts: { ...accounts, price: cap / 20, cap } }))).toMatchObject({ tier });
  }
  for (const changes of [{ pe: 10 }, { pe: -1 }, { pb: 1.5 }, { yieldPct: 3 }, { noLossYears: 4 },
    { accounts: { ...accounts, price: 9.75, cap: 195 } }]) expect(graham(sample(changes)).status).toBe('HARD_FAIL');
  const debt = graham(sample({ accounts: { ...accounts, liabilities: 160, assets: 560, price: 2, cap: 40 } }));
  expect(debt).toMatchObject({ filters: { coverage: false } });
  expect(graham(sample({ pe: 9.99, pb: 1.49, yieldPct: 3.001, noLossYears: 5 }))).toMatchObject({ status: 'NORMAL' });
  const alt = graham(sample({ haircut: { receivables: .5, inventory: .5, other: .25 } }), true);
  expect(alt).toMatchObject({ band: { current: 5.2, adjusted: 5.5, standard: 6.5, reference: 5.5 * .67 } });
  const reasons = [{ quarterlyNcav: [160, 150, 140, 130] }, { insiderSelling: true }, { persistentNegativeOcf: true },
    { lowPmi: true }, { arOutpacesSales: true }];
  for (let i = 0; i < reasons.length; i++) {
    expect(graham(sample({ warning: { ...base.warning, ...reasons[i] } }))).toMatchObject({ trap: false, status: 'FLAGGED' });
    for (const other of reasons.slice(i + 1)) {
      expect(graham(sample({ warning: { ...base.warning, ...reasons[i], ...other } }))).toMatchObject({ trap: true });
    }
  }
});

it('separates single-company accounting tolerances, blocking any failure before scoring and retaining the appendix', () => {
  const cases: [string, keyof Financials, number, number][] = [
    ['retained', 'retainedChange', 85, 85.01], ['operating', 'workingCapitalIncrease', 35, 35.01],
    ['cash', 'cashMovement', 101, 101.01], ['assets', 'otherCA', 46.4, 46.41],
    ['liabilities', 'longDebt', 42, 42.01], ['capitalization', 'price', 5.304, 5.305],
    ['roe', 'roe', .21, .21001], ['fcf', 'displayedFcf', 80, 80.000001],
  ];
  for (const [key, field, edge, failure] of cases) {
    const limit = reconcile({ ...accounts, [field]: edge }, 'moat');
    expect(limit.failures, key).toEqual([]);
    expect(limit.residuals.length, key).toBe(edge === accounts[field] ? 0 : 1);
    const data = { ...accounts, [field]: failure };
    const result = moat(company({ accounts: data }), { single: true });
    expect(result.status, key).toBe('RECONCILE');
    expect(result).not.toHaveProperty('ratings');
    expect(result.appendix!.reconciliation!.failures.map(r => r.name)).toEqual([key]);
    expect(result.appendix!.sources).toHaveLength(4);
    const analysis = graham(sample({ accounts: data }), true);
    if (!['roe', 'fcf'].includes(key)) {
      expect(analysis.status, key).toBe('RECONCILE');
      expect(analysis).not.toHaveProperty('staticScore');
    }
  }
  expect(evidence(sample(), 'graham')).not.toHaveProperty('reconciliation');
  expect(evidence(company(), 'moat').reconciliation?.failures).toEqual([]);
  const residual = evidence(sample({ accounts: { ...accounts, otherCA: 41 } }), 'graham');
  expect(residual.residuals).toMatchObject([{ name: 'assets', gap: 1 }]);
  expect(residual).not.toHaveProperty('reconciliation');
});

it('enforces three percent screening checks separately from single-company checks', () => {
  const a = { ...accounts, price: 5, cap: 100 };
  for (const [field, edge, outside] of [['equity', 415, 415.1], ['otherCA', 49.6, 49.61], ['price', 5.15, 5.151]] as const) {
    for (const [value, status] of [[edge, 'NORMAL'], [outside, 'RECONCILE']] as const) {
      const changed = { ...a, [field]: value };
      expect(graham(sample({ accounts: changed })).status, field).toBe(status);
      expect(moat(company({ accounts: changed })).status, field).toBe(status);
    }
  }
});

it('refuses unknown figures, missing source fields, invalid web attributions and misaligned statements', () => {
  const row = sample();
  row.reports.CF!.period = 'FY24';
  expect(graham(row, true).status).toBe('RECONCILE');
  expect(graham({ ...row, lag: 'CF is FY24' }, true).status).toBe('NORMAL');
  const cited = sample();
  delete cited.reports.BS!.fields.pe;
  expect(graham(cited).appendix!.missing).toContain('pe');
  const web = { period: 'FY25', fetched: '2026-03-06', fields: { pe: 8 },
    origin: { publisher: 'Test', url: 'https://fixture.invalid/pe', published: '2026-02-01' } };
  expect(graham({ ...cited, additional: [web] }).status).toBe('NORMAL');
  for (const change of [{ url: 'file:///private' }, { publisher: '' }, { published: '2029-01-01' }]) {
    const result = graham({ ...cited, additional: [{ ...web, origin: { ...web.origin, ...change } }] });
    expect(result.status).toBe('INCOMPLETE');
  }
  for (const changes of [{ fetched: '' }, { period: '' }, { fields: { pe: 7.99 } }]) {
    expect(graham({ ...cited, additional: [{ ...web, ...changes }] }).status).toBe('INCOMPLETE');
  }
});

it('runs 300 distinct symbols in waves of at most 20 and isolates a failed row', async () => {
  const symbols = Array.from({ length: 300 }, (_, i) => (600000 + i) + '.SH');
  let running = 0, peak = 0;
  const result = await batches(symbols, async symbol => {
    peak = Math.max(peak, ++running);
    await Bun.sleep(1);
    --running;
    if (symbol === symbols[140]) throw new Error('no cash flow');
    return symbol;
  });
  expect(peak).toBe(20);
  expect(result.missing).toEqual([symbols[140]!]);
  expect(result.rows).toEqual(symbols.filter(s => s !== symbols[140]));
  await expect(batches([...symbols, '700.HK'], async s => s)).rejects.toThrow();
  await expect(batches([symbols[1]!, symbols[1]!], async s => s)).rejects.toThrow();
});

it('ranks only sourced scores, separates the five sort keys and reports dividend yield and horizon', () => {
  const points = { ncav: 20, pe: 10, pb: 10, dividend: 10, debt: 10, stability: 20, adjustment: -5 };
  const a = sample({ symbol: '600001.SH', points, pe: 7 });
  const b = sample({ symbol: '600002.SH', points: { ...points, ncav: 10, adjustment: 10 }, yieldPct: 6,
    accounts: { ...accounts, price: 4, cap: 80 } });
  const noScore = sample({ symbol: '600003.SH' });
  const rows = [a, b, noScore, sample({ suspended: true, points, symbol: '600004.SH' })];
  const screen = grahamScreen(rows);
  expect(screen.ranked.map(r => r.symbol)).toEqual([b.symbol, a.symbol]);
  expect(screen.averageYieldPct).toBe(5);
  expect(screen.unranked).toEqual([noScore.symbol]);
  expect(screen.ranked[0]).toMatchObject({ horizon: '1–3y', yieldPct: 6 });
  for (const [key, first] of [['staticScore', a], ['marketRatio', b], ['pe', a], ['yieldPct', b]] as const) {
    expect(grahamScreen(rows, key).ranked[0]!.symbol).toBe(first.symbol);
  }
  const large = Array.from({ length: 21 }, (_, i) => ({ ...a, symbol: String(600000 + i) + '.SH' }));
  expect(grahamScreen(large).ranked).toHaveLength(10);
  expect(grahamScreen(large, 'pe', 20).ranked).toHaveLength(20);
  expect(() => grahamScreen(large, 'pe', 21)).toThrow();
  expect(() => graham(sample({ points: { ...points, ncav: 50 } }))).toThrow();
  const ipo = sample({ points, listed: 1, noLossYears: 1 });
  expect(graham(ipo, true)).toMatchObject({ historyLimited: true, staticScore: 64 });
  expect(graham(sample({ points, availableYears: 3 }), true)).toMatchObject({ historyLimited: true, staticScore: 72 });
  expect(graham(ipo)).toMatchObject({ historyLimited: true, status: 'HARD_FAIL' });
  expect(graham(sample({ points, listed: 1 }))).toMatchObject({ historyLimited: true, staticScore: 70 });
});

it('enforces the five moat filters and sector alternatives before accepting an evidence-based score', () => {
  const weak = { income: 14.99, averageEquity: 100, grossProfit: 20, revenue: 100, operating: 10, capex: 9 };
  const weakHistory = Array(10).fill(weak);
  const normal = moat(company({ history: weakHistory }));
  expect(normal).toMatchObject({ status: 'HARD_FAIL', filters: { profitability: false, margin: false } });
  expect(normal).not.toHaveProperty('score');
  for (const sector of ['utility', 'heavy'] as const) {
    expect(moat(company({ history: weakHistory, sector }))).toMatchObject({ status: 'NORMAL', metrics: { minMargin: .2 } });
  }
  const debt = { ...accounts, equity: 100, assets: 200 };
  const history = [...strong.history.slice(0, -3), { ...year, operating: 19 }, year, year];
  expect(moat(company({ accounts: debt, history }))).toMatchObject({
    filters: { cash: false, leverage: true, margin: true, profitability: true, years: true },
  });
  const weaker = company({ history: weakHistory, accounts: { ...debt, assets: 199, equity: 99 } });
  expect(moat(weaker).status).toBe('HARD_FAIL');
  expect(moat(weaker, { relaxed: true }).status).toBe('NORMAL');
  expect(moat(company({ history: weakHistory.slice(0, 4) })).status).toBe('INCOMPLETE');
  for (const sector of ['broker', 'bank', 'insurance'] as const) {
    const special = { roa: .01, nimStable: true, nplAcceptable: true, capitalAdequate: true, positiveProxy: true };
    expect(moat(company({ sector })).status).toBe('INCOMPLETE');
    expect(moat(company({ sector, special, history: weakHistory }))).toMatchObject({
      status: 'NORMAL', substitution: 'ROA/NIM/NPL/CAR', filters: { profitability: true, cash: true, margin: true },
    });
    expect(moat(company({ sector, special: { ...special, roa: .00999, capitalAdequate: false } })).status).toBe('HARD_FAIL');
  }
  for (const sector of ['shell', 'airline', 'preRevenue'] as const) {
    expect(moat(company({ sector })).status).toBe('NOT_APPLICABLE');
  }
  expect(moat(company({ risk: true })).status).toBe('NOT_APPLICABLE');
  expect(moat(company({ risk: true }), { includeLimited: true })).toMatchObject({ historyLimited: true });
  expect(moat(company({ listed: 4 })).status).toBe('NOT_APPLICABLE');
  expect(moat(company({ listed: 5 }))).toMatchObject({ score: 90, historyLimited: true });
  expect(moat(company({ listed: 10 }))).toMatchObject({ score: 100, historyLimited: false });
});

it('weights five distinct grades, preserves separate price and moat verdicts, and caps the top cards', () => {
  for (const [name, weight] of [['moat', 35], ['allocation', 20], ['stability', 20], ['price', 15], ['runway', 10]] as const) {
    const result = moat(company({ grades: { ...strong.grades, [name]: { ...grade, stars: 1 } } }));
    expect(result).toMatchObject({ score: 100 - weight * .8 });
  }
  for (const [stars, period] of [[1, 'outside framework'], [2, 'outside framework'], [3, '1–3y'], [4, '3–5y'], [5, '5y+']] as const) {
    expect(moat(company({ grades: { ...strong.grades, moat: { ...grade, stars } } }))).toMatchObject({ period });
  }
  for (const [priceTier, verdict] of [['ample', 'meets'], ['fair', 'meets'], ['expensive', 'partial'], ['overvalued', 'fail']] as const) {
    expect(moat(company({ priceTier }))).toMatchObject({ quality: 'wide', price: priceTier, verdict });
    expect(moat(company({ width: 'narrow', priceTier }))).toMatchObject({ verdict: 'fail' });
  }
  for (const value of [{ stars: 6 }, { stars: 0 }, { evidence: ' ' }]) {
    const invalid = { ...grade, ...value } as Moat['grades']['moat'];
    expect(moat(company({ grades: { ...strong.grades, moat: invalid } })).status).toBe('INCOMPLETE');
  }
  const names = Array.from({ length: 10 }, (_, i) => company({ symbol: (600000 + i) + '.SH', listed: 5 + i/2 }));
  expect(moatScreen(names).cards.map(r => r.symbol)).toEqual(names.slice(-5).reverse().map(r => r.symbol));
  expect(moatScreen(names, 3).cards).toHaveLength(3);
  expect(() => moatScreen(names, 6)).toThrow();
  expect(moatScreen([company({ accounts: { ...accounts, price: 100 } })]).cards).toEqual([]);
});

it('keeps limited histories, diagnostic sections, waiting cost and exactly one localized disclaimer', () => {
  const limited = moat(company({ listed: 1.5, horizonYears: 2 }), { single: true });
  expect(limited).toMatchObject({ historyLimited: true, horizonWarning: true, allocation: 2.5, stability: 2.5,
    metrics: { roe: Array(10).fill(.15), cash: Array(10).fill(1), margins: Array(10).fill(.3) } });
  expect(limited).not.toHaveProperty('score');
  expect(moat(company({ health: undefined }), { single: true }).status).toBe('INCOMPLETE');
  expect(() => report({ kind: 'moatScreen', rows: [], rationale: ' ', horizon: '3y' }, 'en')).toThrow();
  for (const [language, tail] of [['en', 'Not investment advice.'], ['zh-CN', '不构成投资建议。'], ['zh-TW', '不構成投資建議。']] as const) {
    const r = report({ kind: 'graham', row: sample() }, language);
    expect(r.disclaimer).toEndWith(tail);
    expect(Object.keys(r.body!)).toEqual(['score', 'filters', 'warnings', 'waiting', 'liquidation', 'prices', 'summary', 'appendix']);
    expect(r.body).toMatchObject({ waiting: { period: '1–3y', yieldPct: 4 }, score: null });
    expect(report({ kind: 'moatScreen', rows: [company()], rationale: 'sample', horizon: '3y' }, language).disclaimer).toBe(r.disclaimer);
  }
});

it('runs the shipped offline report entry point and does not promote malformed or untraceable rows', () => {
  const invalid = company();
  invalid.reports.IS!.fetched = '2026-02-30';
  expect(moat(invalid).status).toBe('INCOMPLETE');
  const missing = company();
  Reflect.deleteProperty(missing.accounts, 'inventory');
  expect(moat(missing).status).toBe('INCOMPLETE');
  expect(graham(sample({ symbol: '600519' })).status).toBe('INCOMPLETE');
  const row = sample({ points: { ncav: 20, pe: 10, pb: 10, dividend: 10, debt: 10, stability: 20, adjustment: 2 } });
  const command = Bun.spawnSync([process.execPath, '--no-env-file', 'skills/longbridge-value-investing/scripts/value.ts', '-'], {
    cwd: import.meta.dir + '/../../..', stdin: Buffer.from(JSON.stringify({ data: { kind: 'graham', row }, language: 'zh-CN' })),
  });
  expect(command.exitCode, command.stderr.toString()).toBe(0);
  expect(JSON.parse(command.stdout.toString())).toEqual(report({ kind: 'graham', row }, 'zh-CN'));
});
