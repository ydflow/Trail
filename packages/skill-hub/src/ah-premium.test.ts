import { expect, it } from 'bun:test';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

it('keeps the offline A/H examples, windows and terminal results consistent', async () => {
  const text = await readFile(join(import.meta.dir,
    '../../../skills/longbridge-market-data/references/ah-premium.md'), 'utf8');
  const block = /```json\s+([\s\S]*?)\s*```/.exec(text);
  if (!block) throw new Error('Missing A/H query examples');
  const spec = JSON.parse(block[1]);
  expect(spec.examples).toMatchObject({
    '601398.SH': '1398.HK', '601939.SH': '939.HK', '601318.SH': '2318.HK',
    '600036.SH': '3968.HK', '601628.SH': '2628.HK',
  });
  expect(spec.history).toMatchObject({
    year: { period: 'day', count: 250 },
    month: { period: 'day', count: 22 },
    '12 weeks': { period: 'week', count: 12 },
    default: { period: 'day', count: 100 },
  });
  expect(spec.today).toEqual({ mode: 'intraday', period: '', count: 0 });
  expect(spec.emptyResult).toEqual({ mode: 'no_data', remainingRequests: 0 });
  expect(spec.invalidSymbol).toEqual({ mode: 'reject', remainingRequests: 0 });
  expect(spec.ratio).toBe('H_in_CNY / A_in_CNY - 1');
  expect(spec.source['zh-CN']).toBe('数据来源:长桥证券');
});
