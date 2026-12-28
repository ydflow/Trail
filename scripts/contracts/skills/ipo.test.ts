import { expect, it } from 'bun:test';
import { invocationError } from './cli.ts';
import { ipoScope, ipoReport, ipoEvidence, normalizedScore, type Source } from './ipo.ts';

const date = '2026-06-30';
const company = { symbol: '90001.HK', board: 'GEM' } as const;
const base: Source = {
  field: '发行价', value: '12.00', excerpt: '最终发行价为 12.00 港元。',
  period: '招股期', published: '2026-06-20', fetched: '2026-06-26 13:02',
  section: '发售价', source: { via: 'CLI', name: 'ipo detail 90001.HK' },
};
const web: Source = {
  ...base, field: '基石比例', value: '20%', excerpt: '基石比例约为 20%。', section: '基石安排',
  source: { via: 'WebSearch', url: 'https://fixture.invalid/notice', title: '模拟招股章程',
    publisher: '模拟披露平台', unavailableFrom: ['CLI', 'MCP'] },
};
const multiple: Source = { ...base, field: '超购倍数', value: '15', excerpt: '超购 15 倍', section: '配售结果',
  source: { via: 'MCP', name: 'readIpo' } };
const enough = ipoEvidence([base, web, multiple]);

it('routes offer, calendar and recent listings to valid commands, declining ineligible markets and day 31', () => {
  const listing = (listed: string) => ipoScope(date, { ...company, listed });
  for (const symbol of ['600519.SH', '000001.SZ', 'TSLA.US', 'D05.SG', 'IPO.HK']) {
    expect(ipoScope(date, { ...company, symbol })).toMatchObject({ reason: 'market', mode: 'decline', queries: [] });
  }
  for (const board of ['introduction', 'SPAC'] as const) {
    expect(ipoScope(date, { ...company, board })).toMatchObject({ reason: 'board', mode: 'decline', queries: [] });
  }
  expect(listing('2026-05-30')).toMatchObject({ reason: 'age', alternative: 'stock-research', queries: [] });
  expect(listing('2026-05-31').mode).toBe('recent');
  expect(listing(date).mode).toBe('recent');
  expect(listing('2026-07-01').mode).toBe('offer');
  expect(() => listing('2026-06-31')).toThrow();
  const modes = [ipoScope(date), ipoScope(date, company), listing(date)];
  expect(modes.map(m => m.queries.length)).toEqual([3, 6, 8]);
  for (const { queries } of modes) {
    for (const query of queries) expect(invocationError('longbridge ' + query + ' --format json'), query).toBeUndefined();
  }
});

it('uses the latest publication per field, discloses conflicting rows and withholds unresolved ties', () => {
  for (const field of ['发行价', '招股期间', '上市日期']) {
    const old = { ...base, field, fetched: '2026-06-30 00:00' };
    const updated = { ...base, field, published: '2026-06-21', value: '10', excerpt: 'updated 10' };
    const data = ipoEvidence([updated, old]);
    expect(data.values.get(field)).toBe('10');
    expect(data.conflicts).toEqual([field]);
    expect(data.appendix.filter(r => r.includes('[冲突]'))).toHaveLength(2);
    expect(ipoEvidence([old, { ...updated, published: old.published }]).values.has(field)).toBe(false);
  }
  expect(enough.appendix).toHaveLength(3);
  expect(enough.appendix.join('\n')).toContain('基石比例 | 20% | WebSearch · 模拟披露平台 · 模拟招股章程 · https://fixture.invalid/notice');
  expect(enough.appendix.join('\n')).toContain('超购倍数 | 15 | MCP readIpo | 配售结果 | 2026-06-20 | 2026-06-26 13:02 | 招股期');
});

it('refuses incomplete dates, untraceable excerpts, invalid URLs and unconfirmed WebSearch fallbacks', () => {
  if (web.source.via !== 'WebSearch') throw new Error('Invalid fixture');
  for (const edit of [{ url: '' }, { url: 'javascript:alert(1)' }, { url: 'https://a:b@fixture.invalid' },
    { publisher: '' }, { title: '' }, { unavailableFrom: ['CLI'] as const }, { unavailableFrom: ['MCP'] as const }]) {
    const source = { ...web.source, ...edit, unavailableFrom: [...(edit.unavailableFrom ?? web.source.unavailableFrom)] };
    expect(ipoEvidence([{ ...web, source }]).appendix).toContain('基石比例 [unavailable]');
  }
  for (const edit of [{ fetched: '2026-02-30 00:00' }, { fetched: '2026-06-21 24:00' },
    { published: '2026-06-30' }, { period: '' }, { section: '' }, { excerpt: '120%' }, { value: '2' }]) {
    expect(ipoEvidence([{ ...web, ...edit }]).values.size).toBe(0);
  }
  expect(ipoReport('offer', '发行价 12.00', enough).issues).toEqual([]);
  expect(ipoReport('offer', '基石比例 15', enough).issues).toContain('untraced number');
  expect(ipoReport('offer', '发行价 12.01', enough).issues).toContain('untraced number');
});

it('gates missing evidence before rating and normalizes supplied four-card weights without inventing thresholds', () => {
  const cards = [10, 5, 0, 5].map((score, i) => ({ score, weightPct: [40, 30, 20, 30][i]! }));
  expect(normalizedScore(cards, enough)).toBeCloseTo(700 / 120);
  expect(normalizedScore(cards.slice(1), enough)).toBeUndefined();
  expect(normalizedScore(cards.map(c => ({ ...c, weightPct: 25 })), enough)).toBeUndefined();
  expect(normalizedScore(cards.map(c => ({ ...c, score: 11 })), enough)).toBeUndefined();
  for (let mask = 0; mask < 8; mask++) {
    const sources = [base, web, multiple].filter((_, i) => mask & (1 << i));
    const data = ipoEvidence(sources);
    expect(data.insufficient).toBe(sources.length < 2);
    if (data.insufficient) {
      expect(normalizedScore(cards, data)).toBeUndefined();
      expect(ipoReport('offer', '评估风险。', data).text).toContain('数据不足，无法评级');
      expect(ipoReport('offer', '评级：中性观望', data).issues).toContain('unsupported rating');
    }
  }
  expect(ipoEvidence([base], ['超购倍数']).appendix).toContain('超购倍数 [未披露 — 等待公告]');
});

it('checks forecast language and leverage prompts separately from historical observations', () => {
  for (const text of ['预计首日 +20%', '首日预计上涨１０％']) {
    expect(ipoReport('offer', text, enough).issues).toContain('first-day forecast');
  }
  expect(ipoReport('recent', '首日表现已披露。', enough).issues).toEqual([]);
  expect(ipoReport('recent', '建议追入。', enough).issues).toContain('instruction');
  expect(ipoReport('offer', '默认使用孖展。', enough).issues).toContain('instruction');
  for (const [body, asksLotsOrMargin] of [['暂无申购手数参考', true], ['孖展方案', false]] as const) {
    expect(ipoReport('offer', body, enough, { asksLotsOrMargin }).text.split('\n')[1]).toContain('杠杆风险');
  }
});

it('applies body limits by mode with an appendix and disclaimer even on declines or gaps', () => {
  for (const [mode, limit, data] of [
    ['offer', 400, enough], ['offer', 2000, enough], ['offer', 800, ipoEvidence([])],
    ['calendar', 800, enough], ['recent', 800, enough], ['decline', 800, ipoEvidence([])],
  ] as const) {
    const report = (n: number) => ipoReport(mode, '文'.repeat(n), data, { quick: limit === 400 });
    expect(report(limit).issues).toEqual([]);
    expect(report(limit + 1).issues).toContain('length');
    const sections = report(limit).text.split('\n数据来源明细\n');
    expect(sections).toHaveLength(2);
    expect(sections[1]!.split('\n').slice(0, -1)).toEqual(data.appendix);
    expect(sections[1]).toEndWith('不构成投资建议。');
  }
});
