import { expect, it } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { scoreSkillCase } from '../../eval/skill-cases.ts';
import { calendarDay } from '../../../skills/longbridge-research/scripts/date.ts';
import { root } from './cli.ts';
import { digestIssues, newsBucket, type NewsDigest, webFallback } from '../../../skills/longbridge-content/scripts/content.ts';

const day = 86_400_000;
const now = Date.parse('2025-12-15T12:00:00+08:00');

it('replays the five headlines and checks the exact seven-day boundary against the existing answer key', () => {
  const titles = ['季度营收同比增长8%', '监管机构启动调查', '签署渠道合作协议', '董事会批准回购', '券商上调目标价'];
  const news = Object.fromEntries(titles.map((title, i) => ['news' + (i + 1), newsBucket(title)]));
  const filing = readFileSync(join(root, 'longbridge-content/references/filing.md'), 'utf8');
  const types = /Only (.+?) provide a Markdown body/.exec(filing)?.[1]?.split(' and ');
  expect(types).toEqual(['HTML', 'TXT']);
  const result = scoreSkillCase('longbridge-content', {
    ...news, webEligible: webFallback(now, [now - 7 * day]) !== 'current',
    filingDetailSupported: types!.includes('PDF'), positivePct: 21 / (21 + 6 + 3) * 100,
  });
  expect(result.errors).toEqual({});
  expect(newsBucket('Secondary offering')).toBe('other');
  expect(newsBucket('Earnings & revenue')).toBe('catalyst');
  expect(newsBucket('SEC fine')).toBe('regulatory');
  expect(newsBucket('Analyst upgrade')).toBe('opinion');
  expect(newsBucket('Partnership launch')).toBe('strategic');
  expect(newsBucket('Stock split')).toBe('financial');
  expect(newsBucket('SEC investigation of earnings')).toBeUndefined();
});

it('distinguishes an empty feed, an old feed and a missing event from invalid timestamps', () => {
  expect(webFallback(now, [])).toBe('empty');
  expect(webFallback(now, [now - 7 * day - 1])).toBe('stale');
  expect(webFallback(now, [now - 12 * day, now - day])).toBe('current');
  expect(webFallback(now, [now], true)).toBe('breaking');
  for (const date of [NaN, now + 1]) expect(webFallback(now, [date])).toBe('check-dates');
});

it('audits digest source, nonempty groups, counts, Unicode length and final disclaimer', () => {
  const valid: NewsDigest = {
    source: 'longbridge', groups: { catalyst: ['营收增长8%'] }, dates: [now],
    summary: '数'.repeat(99) + '📈', disclaimer: '仅供参考，不构成投资建议。',
  };
  expect(digestIssues(valid, now)).toEqual([]);
  expect(digestIssues({ ...valid, dates: [now, now], groups: { opinion: [] },
    summary: valid.summary + '字', disclaimer: '继续阅读' }, now)).toEqual(['empty group', 'count', 'summary', 'disclaimer']);
  const web = { ...valid, source: 'web', webReason: 'empty' } as const;
  expect(digestIssues(web, now)).toEqual(['attribution']);
  expect(digestIssues({ ...web, dates: [], disclaimer: 'For reference only. Not investment advice.' }, now)).toEqual([]);
  expect(digestIssues({ ...web, dates: [now - 8 * day], webReason: 'stale' }, now)).toEqual([]);
});

const hkex = ['www.hkex.com.hk'];
const regulators: Record<string, string[]> = {
  'Mainland trading': ['www.sse.com.cn', 'www.szse.cn', 'www.bse.cn'],
  'Listing status': ['www.sse.com.cn'],
  'Hong Kong trading': hkex,
  Clearing: hkex,
  'Short sales': hkex,
  'Listing tests': hkex,
  Disclosure: ['www.sfc.hk'],
  US: ['www.sec.gov', 'www.finra.org'],
  'Digital assets': ['www.irs.gov'],
};

function ruleSources(doc: string) {
  const sources: Record<string, string[]> = {};
  for (const line of doc.split('\n')) {
    const row = line.trim();
    const [, key, evidence] = row.split('|').map(cell => cell.trim());
    const scoped = row.startsWith('|') && key && Object.hasOwn(regulators, key);
    if (/[±≥≤]|\d\s*[%％]|\bT\s*\+\s*\d|\d+\s*(?:(?:trading|business) )?(?:days?|years?|minutes?|交易日|天)/i.test(row)) {
      const date = /\bEffective: (\d{4}-\d{2}-\d{2})(?=\s|\||$)/.exec(row)?.[1];
      if (!scoped || !date || calendarDay(date) === undefined) throw new Error('Undated numeric rule');
    }
    if (!row.startsWith('|') || !key || key === 'Scope' || /^-+$/.test(key)) continue;
    if (Object.hasOwn(sources, key)) throw new Error('Duplicate scope: ' + key);
    const urls = Array.from(row.matchAll(/\]\(([^)]+)\)/g), m => new URL(m[1]!));
    if (!scoped || !evidence?.includes('](') || !urls.length || urls.some(url =>
      url.protocol !== 'https:' || url.username || url.password || url.port || !regulators[key]!.includes(url.hostname)
    )) throw new Error('Missing source for ' + key);
    sources[key] = [...new Set(urls.map(url => url.hostname))];
  }
  return sources;
}

it('checks regulator links by market and rejects undated trading limits', () => {
  const doc = readFileSync(join(root, 'longbridge-content/references/regulatory-kb.md'), 'utf8');
  expect(ruleSources(doc)).toEqual(regulators);
  expect(() => ruleSources(doc + '\nAll ETFs settle T+0.')).toThrow('Undated');
  expect(() => ruleSources('| Clearing | [source](http://example.org) |')).toThrow('Missing source');
});

it('binds each numeric limit to its own calendar date and regulator row', () => {
  const row = '| Clearing | [source](https://www.hkex.com.hk/settlement) | T+2 |';
  expect(() => ruleSources(row + '\nEffective: 2026-04-10')).toThrow('Undated');
  expect(() => ruleSources(row + ' Effective: 2026-02-30')).toThrow('Undated');
  expect(() => ruleSources(row.replace('T+2', '5 trading days'))).toThrow('Undated');
  expect(() => ruleSources('涨幅限制 10％')).toThrow('Undated');
  expect(ruleSources(row + ' Effective: 2026-04-10')).toEqual({ Clearing: ['www.hkex.com.hk'] });
});

it('rejects untrusted or shadowed sources in the regulator table', () => {
  const row = '| Clearing | [source](https://www.hkex.com.hk/settlement) | Cash |';
  expect(() => ruleSources(row.replace('hkex.com.hk', 'hkex.com.hk.invalid'))).toThrow('Missing source');
  expect(() => ruleSources(row.replace('https://', 'https://user@'))).toThrow('Missing source');
  expect(() => ruleSources(row.replace(' | Cash', ' [other](http://example.org) | Cash'))).toThrow('Missing source');
  expect(() => ruleSources(row + '\n' + row)).toThrow('Duplicate');
});
