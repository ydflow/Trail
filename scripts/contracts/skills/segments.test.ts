import { expect, it } from 'bun:test';
import { scoreSkillCase } from '../../eval/skill-cases.ts';
import { collectAnnual, concentration, rankIndustry, shareBand, type SegmentPeriod } from './segments.ts';

const record = (year: number, total: number, values: Record<string, number>): SegmentPeriod => ({
  year, total, symbol: '600519.SH', unit: 'million', currency: 'CNY', dimension: 'product',
  basis: 'same perimeter', sourceId: 'fixture-' + year, source: 'provided',
  business: Object.entries(values).map(([name, value]) => ({ name, value })),
});
const base = record(2022, 512, { 甲: 512 * 0.52, 其他: 512 * 0.48 });
const before = record(2024, 800, { 乙: 180, 丁: 80, 甲: 400, 戊: 0, 丙: 140 });
const current = record(2025, 1000, { 乙: 200, 丁: 160, 甲: 420, 戊: 120, 丙: 100 });
current.revenue = 1250;
current.yoy = 25;
current.business[3]!.isNew = true;
current.business[2]!.yoy = 5;

it('recomputes all eight manufacturing probes from unsorted product rows, keeping geographic totals separate', () => {
  const view = collectAnnual([current, base, before], true);
  const change = (name: string) => view.changes.find(c => c.name === name)!;
  const { cr1, cr3, hhi, hhiBand } = view.last.mix!;
  expect(scoreSkillCase('longbridge-fundamentals', {
    cr1Pct: cr1, cr3Pct: cr3, hhi, hhiBand,
    alphaShiftPp: change('甲').shiftPp, gammaContributionPct: change('丙').contribution,
    epsilonYoyType: change('戊').type, threeYearCagrPct: view.cagr3! * 100,
  }).errors).toEqual({});
  expect(view.last.mainShare).toBe(80);
  expect(view.computedYoY).toBe(view.last.yoy);
  expect(change('甲').computed).toBeCloseTo(change('甲').reportedYoY!);
  expect(view.changes.reduce((sum, item) => sum + item.contribution!, 0)).toBeCloseTo(100);
  expect(view.cagr5).toBeUndefined();
  expect(view.scaleReady).toBe(false);
  const other = { ...record(2023, 1000, { 境内: 640, 境外: 360 }), dimension: 'region' } as const;
  expect(() => collectAnnual([other, current], true)).toThrow('Incompatible series');
});

it('rejects unsupported sources, duplicate periods, mixed units and changed reporting boundaries', () => {
  expect(() => collectAnnual([])).toThrow('Missing input');
  expect(() => collectAnnual([current])).toThrow('Invalid segment source');
  // @ts-expect-error Web sources may support sector data, never the product split.
  expect(() => collectAnnual([{ ...current, source: 'web' }], true)).toThrow();
  const liveShape: SegmentPeriod = { ...current, source: 'business-segments' };
  expect(collectAnnual([liveShape]).last.year).toBe(2025);
  for (const patch of [{ symbol: 'UNKNOWN' }, { year: 2024 }, { year: NaN }, { sourceId: '' }, { basis: 'restated' },
    { unit: 'thousand' }, { currency: 'USD' }, { total: 800 }, { business: [current.business[0]!, current.business[0]!] },
    { business: [{ name: 'X', value: 1000, percent: 99 }] }]) {
    expect(() => collectAnnual([before, { ...current, ...patch }], true)).toThrow();
  }
});

it('checks both original segment examples, including a negative offset and a zero denominator', () => {
  const shares = concentration([47.2, 29.2, 9.2, 9, 5.4]);
  expect(shares.cr1).toBe(47.2);
  expect(shares.cr3).toBeCloseTo(85.6);
  expect(shares.hhi).toBeCloseTo(3275.28);
  const x = record(2023, 264073, { 手机: 138312, IoT: 97552, 互联网: 29388, 汽车: 0, 其他: -1179 });
  const y = record(2024, 356500, { 手机: 168358, IoT: 104108, 互联网: 32144, 汽车: 32800, 其他: 19090 });
  const view = collectAnnual([x, y], true);
  expect(view.rows[0]!.mix).toBeUndefined();
  expect(view.changes[3]!.contribution).toBeCloseTo(35.49, 2);
  expect(view.changes[3]!.type).toBe('MISSING');
  expect(view.changes[4]!.computed).toBeUndefined();
  const flat = collectAnnual([x, { ...x, year: 2024 }], true);
  expect(flat.changes.every(c => c.contribution === undefined)).toBe(true);
  const down = collectAnnual([y, { ...x, year: 2025 }], true);
  expect(down.changes[3]!.contribution).toBeCloseTo(35.49, 2);
});

it('checks inclusive HHI and CR1 bands, signed percentage points and strict structural stability', () => {
  expect(concentration([40, 30, 30]).cr1Band).toBe('MEDIUM');
  expect(concentration([70, 30]).cr1Band).toBe('MEDIUM');
  expect(concentration([39, 31, 30]).cr1Band).toBe('LOW');
  expect(concentration([80, 20]).cr1Band).toBe('HIGH');
  expect(concentration([25, 25, 25, 25]).hhiBand).toBe('MEDIUM');
  expect(concentration([20, 20, 15, 15, 10, 10, 5, 5]).hhiBand).toBe('MEDIUM');
  expect(concentration(Array(10).fill(10)).hhiBand).toBe('LOW');
  expect(() => concentration([45, 50])).toThrow();
  const history = (a: number) => collectAnnual([
    record(2022, 1000, { X: 605, Y: 395 }), record(2025, 1000, { X: a, Y: 1000 - a }),
  ], true);
  expect(history(472).changes[0]!.shiftPp).toBeCloseTo(-13.3);
  expect(history(556).stable).toBe(true);
  expect(history(555).stable).toBe(false);
});

it('distinguishes added or replaced segments, a five-year base, and consecutive annual history', () => {
  const timeline = [
    record(2020, 500, { A: 500 }), record(2023, 800, { A: 800 }),
    record(2024, 900, { A: 600, B: 300 }), record(2025, 1000, { C: 500, B: 300, D: 200 }),
  ];
  const view = collectAnnual(timeline, true);
  expect(view.cagr5).toBeCloseTo(2 ** 0.2 - 1);
  expect(view.cagr3).toBeUndefined();
  expect(view.replaced).toBe(true);
  expect(view.changes[0]!.type).toBe('MISSING');
  expect(view.scaleReady).toBe(true);
  expect(view.expanding).toBe(true);
});

it('tests size, business share, 30 percent materiality and three-firm industry boundaries', () => {
  expect([9.99, 10, 29.99, 30, 70, 70.01].map(n => shareBand(n).size))
    .toEqual(['tail', 'second', 'second', 'first', 'first', 'leader']);
  expect([59.9, 60, 80, 95, 95.1].map(n => shareBand(n).focus)).toEqual(['review', 'mixed', 'normal', 'normal', 'high']);
  expect([29.99, 30, 60, 60.1].map(n => shareBand(n).industryCR3)).toEqual(['low', 'medium', 'medium', 'high']);
  expect(shareBand(30).material).toBe(true);
  expect(() => shareBand(101)).toThrow();
});

it('orders peers numerically, preserves rank ties and requires an actual industry denominator for shares', () => {
  const companies = [9, 100, 30, 70, 9].map((amount, i) => ({ symbol: '60000' + i + '.SH', amount }));
  const result = rankIndustry(companies, 500);
  expect(result.ranking.map(x => x.amount)).toEqual([100, 70, 30, 9, 9]);
  expect(result.ranking.map(x => x.rank)).toEqual([1, 2, 3, 4, 4]);
  expect(result.ranking.map(x => x.distance)).toEqual(['near', 'middle', 'middle', 'far', 'far']);
  expect(result.ranking[1]!.marketPct).toBeCloseTo(14);
  expect(result.cr3).toBe(40);
  expect(rankIndustry(companies).cr3).toBeUndefined();
  expect(() => rankIndustry(companies, 200)).toThrow();
});
