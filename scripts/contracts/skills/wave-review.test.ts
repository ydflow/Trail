import { expect, it } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { exampleCommands, invocationError, root } from './cli.ts';
import { waveEligibility, waveReport, type Review } from './wave-review.ts';

const data: Review = { symbol: '600519.SH', name: '合成样本', locale: 'zh-CN', dailyBars: 300,
  news: Array.from({ length: 6 }, (_, i) => ({ epoch: i + 1, status: 'clear' })),
  counts: ['impulse_early', 'impulse_early'], structure: '已确认的摆动点。', diagram: ' /\\\n/  \\',
  fibonacci: [['extension', 1.618]], momentum: '均线走平。', context: { 市场: '已复核', 行业: null },
  summary: '收盘后复核。', caveat: '600519.SH 的样本没有覆盖分红除权。' };

it('requires real JSON examples for two wave horizons, five news items and three proxy windows', () => {
  const read = (name: string) => exampleCommands(readFileSync(join(root, 'longbridge-technical/references/' + name + '.md'), 'utf8'));
  const lines = read('elliott-wave');
  for (const line of lines) {
    expect(invocationError(line), line).toBeUndefined();
    expect(line).toEndWith('--format json');
  }
  expect(lines).toContain('longbridge news <SYMBOL> --count 5 --format json');
  for (const [s, period, count] of [['<SYMBOL>', 'day', 300], ['<SYMBOL>', 'week', 100], ['2800.HK', 'day', 60],
    ['SPY.US', 'day', 60], ['<SECTOR_ETF>', 'day', 30]] as const) {
    expect(lines).toContain('longbridge kline ' + s + ' --period ' + period + ' --count ' + count + ' --format json');
  }
  for (const name of ['harmonic', 'elliott']) {
    expect(read(name)).toContain('longbridge kline <SYMBOL> --period day --count 200 --format json');
  }
});

it('checks 249 and 250 observations, mainland ST names and the newest five confirmed risk flags', () => {
  expect(waveEligibility({ ...data, dailyBars: 249 })).toBe('invalid history');
  expect(waveEligibility({ ...data, dailyBars: 250 })).toBeUndefined();
  for (const name of ['ST样本', '*ST样本', 'S*ST样本']) expect(waveEligibility({ ...data, name })).toBe('special treatment');
  expect(waveEligibility({ ...data, name: 'ST sample', symbol: 'ST.US' })).toBeUndefined();
  expect(waveEligibility({ ...data, news: [] })).toBe('verify status');
  for (const status of ['suspended', 'resumed', 'confirmed-fraud', 'delisted'] as const) {
    const flagged = (index: number) => data.news.map((entry, i) => i === index ? { ...entry, status } : entry);
    expect(waveReport({ ...data, news: flagged(1) })).toEqual({ reason: 'event risk' });
    expect(waveEligibility({ ...data, news: flagged(0) })).toBeUndefined();
  }
});

it('includes the diagram only with a real agreement and suppresses both diagram and ratios on conflicting counts', () => {
  const report = waveReport(data);
  expect(report.agreed).toBe(true);
  expect(report.text).toContain(data.diagram!);
  expect(report.text).toContain('1.618');
  for (const counts of [['unconfirmed', 'unconfirmed'], ['impulse_late', 'top_zone']] as Review['counts'][]) {
    const result = waveReport({ ...data, counts });
    expect(result.stage).toBe('unconfirmed');
    expect(result.text).toContain('结构待确认');
    expect(result.text).not.toContain(data.structure);
    expect(result.text).not.toContain(data.diagram!);
    expect(result.text).not.toContain('1.618');
  }
  expect(() => waveReport({ ...data, diagram: '' })).toThrow();
});

it('localizes the four headings, keeps available table cells and ends with a disclaimer after a specific caveat', () => {
  for (const [locale, gap, tail] of [
    ['zh-CN', '数据不可用', '不构成投资建议。'], ['zh-TW', '資料不可用', '不構成投資建議。'],
    ['en', 'Data unavailable', 'Not investment advice.'],
  ] as const) {
    const text = waveReport({ ...data, locale }).text!;
    expect(text.match(/^## /gm)).toHaveLength(4);
    expect(text).toContain('| 行业 | ' + gap + ' |');
    expect(text).toContain('| 市场 | 已复核 |');
    expect(text).toContain(data.caveat);
    expect(text).toEndWith(tail);
  }
  for (const edit of [{ summary: '- x\n- y' }, { momentum: '1. a' }, { caveat: 'Generic warning' }]) {
    expect(() => waveReport({ ...data, ...edit })).toThrow();
  }
});
