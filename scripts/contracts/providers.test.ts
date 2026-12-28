import { expect, it } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { providerMatrix } from './providers.ts';

it('derives listed coverage from adapters, separating mainland stocks, US data and accounts', () => {
  const matrix = providerMatrix();
  for (const id of ['market.intraday', 'market.depth', 'market.trades', 'market.sentiment', 'market.status',
    'company.dividends', 'company.earnings', 'company.ratings', 'research.news', 'research.events']) {
    expect(matrix[id], id).toEqual({ longbridge: 'US, HK, CN, SG' });
  }
  for (const id of ['market.capitalFlow', 'company.valuation', 'company.financials']) {
    expect(matrix[id], id).toEqual({ longbridge: 'US, HK, CN, SG', tushare: 'CN' });
  }
  for (const id of ['market.quote', 'market.kline', 'company.profile']) {
    expect(matrix[id], id).toEqual({ longbridge: 'US, HK, CN, SG', massive: 'US', tushare: 'CN' });
  }
  for (const id of ['portfolio.summary', 'portfolio.positions', 'portfolio.assets', 'portfolio.cashFlow']) {
    expect(matrix[id], id).toEqual({ 'longbridge-broker': 'account' });
  }
});

it('anchors package evidence in a versioned build record and process evidence in an executable CLI check', () => {
  const read = (name: string) => readFileSync(join(import.meta.dir, '../..', name), 'utf8');
  const guide = read('docs/provider-coverage-matrix.md');
  const cli = /\[独立进程评测\]\(\.\.\/(scripts\/[\w./-]+)\)/.exec(guide);
  expect(cli).not.toBeNull();
  expect(read(cli![1])).toContain('Bun.spawn(');
  const records = Array.from(guide.matchAll(/\(releases\/(v[\w.\-]+-windows\.md)\)/g), m => m[1]);
  expect(records.length).toBeGreaterThan(0);
  for (const record of records) {
    const text = read('docs/releases/' + record);
    const version = record.replace(/-windows\.md$/, '');
    expect(text).toContain('Windows x64');
    expect(text).toMatch(/\b[0-9a-f]{40}\b/);
    expect(text).toContain('node scripts/package-windows.cjs');
    expect(text).toContain('BUILDINFO.json');
    expect(text).toContain('releases/download/' + version);
    expect(text).toMatch(/\/SHA256SUMS\.txt\)/);
  }
  expect(guide).toContain('待补打包级复验');
});
