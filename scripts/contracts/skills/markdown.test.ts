import { expect, it } from 'bun:test';
import { locales, readPage } from '../../../skills/longbridge/scripts/markdown.ts';

function sample(path: string, locale: string) {
  const stock = path.startsWith('quote/');
  const url = (lang: string) => 'https://longbridge.com/' + lang + '/' + path;
  return [
    '---', 'title: "Fixture"', 'type: "' + (stock ? 'Symbol' : 'News') + '"', 'locale: "' + locale + '"',
    'url: "' + url(locale) + '"', stock ? 'symbol: "TSLA.US"' : 'description: "News example"',
    'datetime: "2024-02-29T14:21:42.100Z"', 'locales:',
    ...[...locales].reverse().map(lang => '  - [' + lang + '](' + url(lang) + ')'), '---', '# Fixture',
  ].join('\n');
}

it('reads the three public formats in English and both Chinese locales, ignoring link order', () => {
  for (const path of ['news.md', 'news/123.md', 'quote/TSLA.US.md']) {
    for (const locale of ['zh-CN', 'en', 'zh-HK']) {
      const row = readPage(sample(path, locale).replaceAll('\n', '\r\n'));
      expect(row).toMatchObject({ title: 'Fixture', locale, datetime: '2024-02-29T14:21:42.100Z' });
      if (path.includes('news')) expect(row).toMatchObject({ type: 'News', description: 'News example' });
      else expect(row).toMatchObject({ type: 'Symbol', symbol: 'TSLA.US' });
      expect(row.translations).toEqual({
        en: 'https://longbridge.com/en/' + path, 'zh-CN': 'https://longbridge.com/zh-CN/' + path,
        'zh-HK': 'https://longbridge.com/zh-HK/' + path,
      });
    }
  }
});

it('rejects malformed metadata, impossible dates and mismatched instruments without following untrusted links', () => {
  const news = sample('news/123.md', 'en');
  for (const bad of [news.slice(3), news.replace('"en"', '"fr"'), news.replace('2024-', '2025-'),
    news.replace('Z"', '"'), news.replace('description:', 'unknown:'),
    news.replace('longbridge.com/', 'longbridge.com.evil.invalid/'), news.replace('url:', 'title: 1\nurl:'),
    sample('quote/TSLA.US.md', 'en').replace('symbol: "TSLA.US"', 'symbol: "OTHER.US"')]) {
    expect(() => readPage(bad)).toThrow();
  }
  const other = news.replace('/zh-CN/news/123', '/zh-CN/news/124')
    .replace('https://longbridge.com/zh-HK', 'https://invalid.example/zh-HK');
  expect(readPage(other).translations).toEqual({ en: 'https://longbridge.com/en/news/123.md' });
});

function readMetrics(input: string) {
  const row = readPage(input);
  if (row.type !== 'Symbol') throw new Error('expected symbol');
  return row.metrics;
}

it('reads five metric labels when present, preserving units and treating conflicting rows as unknown', () => {
  for (const labels of [
    ['Revenue YoY', 'Net Profit YoY', 'Market Cap', 'ROE', 'Gross Margin'],
    ['营业收入同比', '净利润同比', '市值', '净资产收益率（ROE）', '毛利率'],
    ['營業收入同比', '凈利潤同比', '市值', '凈資產收益率（ROE）', '毛利率'],
  ]) {
    const metrics = labels.map((label, i) => '| ' + label + ' | ' + ['-2%', '0%', '12 B', '8%', '59%'][i] + ' | |');
    const page = sample('quote/TSLA.US.md', 'en');
    expect(readMetrics(page)).toEqual({});
    const table = [page, ...metrics].join('\n');
    expect(readMetrics(table)).toEqual({ revenueYoY: '-2%', netProfitYoY: '0%', marketCap: '12 B',
      roe: '8%', grossMargin: '59%' });
    expect(readMetrics(table + '\n| ROE | 10% |').roe).toBeNull();
  }
});
