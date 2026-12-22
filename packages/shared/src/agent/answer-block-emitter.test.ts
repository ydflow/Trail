import { describe, expect, it } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseAnswerBlock } from '@finagent/core';
import { parsePortfolioResponse } from '@finagent/longbridge-tools';
import type { Kline, PortfolioSnapshot, Quote } from '@finagent/core';
import {
  appendBlocksToAnswer,
  buildPortfolioTableBlock,
  buildQuoteAnswerBlocks,
  buildRiskComparisonBlock,
  currencyForSymbol,
  dailyVolatility,
  renderBlockFence,
} from './answer-block-emitter.ts';

const quote: Quote = {
  symbol: 'AAPL.US',
  lastPrice: 123.45,
  change: 1.2,
  changePercent: 0.98,
  volume: 81234,
  timestamp: Date.parse('2026-01-15T00:00:00.000Z'),
  high: 124,
  low: 121,
  open: 122,
  prevClose: 122.25,
};

function klineSeries(): Kline[] {
  return Array.from({ length: 5 }, (_, index) => ({
    symbol: 'AAPL.US',
    timestamp: Date.parse(`2026-01-${10 + index}T00:00:00.000Z`),
    open: 100 + index,
    high: 101 + index,
    low: 99 + index,
    close: 100.5 + index,
    volume: 1000 + index,
  }));
}

describe('buildQuoteAnswerBlocks', () => {
  it('emits a KPI grid and a chart that both pass schema validation', () => {
    const blocks = buildQuoteAnswerBlocks(quote, klineSeries(), ['get_quote-1', 'get_kline-1']);
    expect(blocks).toHaveLength(2);
    expect(blocks[0].type).toBe('metric_grid');
    expect(blocks[1].type).toBe('time_series_chart');
    for (const block of blocks) {
      const result = parseAnswerBlock(JSON.stringify(block));
      expect(result.ok).toBe(true);
    }
  });

  it('omits asOf when the quote time is unknown', () => {
    const blocks = buildQuoteAnswerBlocks({ ...quote, timestamp: 0 }, [], ['get_quote-1']);
    const grid = blocks[0];
    if (grid.type !== 'metric_grid') throw new Error('expected a metric grid');

    expect(grid.metrics[0].asOf).toBeUndefined();
    expect('asOf' in grid.metrics[0]).toBe(false);
    expect(parseAnswerBlock(JSON.stringify(grid)).ok).toBe(true);
  });

  it('keeps valid second and millisecond quote times', () => {
    for (const timestamp of [1_710_000_000, 1_710_000_000_000]) {
      const blocks = buildQuoteAnswerBlocks({ ...quote, timestamp }, [], ['get_quote-1']);
      const grid = blocks[0];
      if (grid.type !== 'metric_grid') throw new Error('expected a metric grid');
      expect(grid.metrics[0].asOf).toBe('2024-03-09T16:00:00.000Z');
    }
  });

  it('omits the chart when no usable series exists, keeping the KPI grid', () => {
    const blocks = buildQuoteAnswerBlocks(quote, [], ['get_quote-1']);
    expect(blocks).toHaveLength(1);
    expect(blocks[0].type).toBe('metric_grid');
  });

  it('stamps a given source slug onto every block', () => {
    const blocks = buildQuoteAnswerBlocks(quote, klineSeries(), ['get_quote-1'], 'demo');
    for (const block of blocks) {
      if (block.type === 'metric_grid' || block.type === 'time_series_chart') {
        expect(block.source).toBe('demo');
      }
      expect(parseAnswerBlock(JSON.stringify(block)).ok).toBe(true);
    }
  });

  it('derives display currency from the symbol suffix', () => {
    expect(currencyForSymbol('0700.HK')).toBe('HKD');
    expect(currencyForSymbol('600519.SH')).toBe('CNY');
    expect(currencyForSymbol('AAPL.US')).toBe('USD');
  });

  it('sorts chart points ascending even when the source series is not', () => {
    const reversed = [...klineSeries()].reverse();
    const blocks = buildQuoteAnswerBlocks(quote, reversed, ['get_quote-1']);
    const chart = blocks.find((block) => block.type === 'time_series_chart');
    expect(chart?.type).toBe('time_series_chart');
    if (chart?.type === 'time_series_chart') {
      const times = chart.points.map((point) => point.t);
      expect([...times].sort()).toEqual(times);
    }
  });

  it('renders epoch-SECOND kline timestamps as real dates, not 1970', () => {
    // Repo convention: Kline.timestamp is epoch seconds (longbridge normalizer).
    // 2026-01-10T00:00:00Z → 1768003200.
    const seconds: Kline[] = Array.from({ length: 5 }, (_, index) => ({
      symbol: 'AAPL.US',
      timestamp: 1_768_003_200 + index * 86_400,
      open: 100 + index,
      high: 101 + index,
      low: 99 + index,
      close: 100.5 + index,
      volume: 1000 + index,
    }));
    const blocks = buildQuoteAnswerBlocks(quote, seconds, ['get_quote-1']);
    const chart = blocks.find((block) => block.type === 'time_series_chart');
    expect(chart?.type).toBe('time_series_chart');
    if (chart?.type === 'time_series_chart') {
      expect(chart.asOf).toBe('2026-01-14T00:00:00.000Z');
      expect(chart.points[0].t).toBe('2026-01-10T00:00:00.000Z');
      expect(chart.points[4].t).toBe('2026-01-14T00:00:00.000Z');
    }
  });
});

describe('buildPortfolioTableBlock', () => {
  it('builds a validated holdings table from a snapshot', () => {
    const snapshot: PortfolioSnapshot = {
      accounts: [],
      holdings: [
        { symbol: 'AAPL.US', name: 'Apple', quantity: 10, marketValueBase: 1234.5, unrealizedPnLPercent: 2.5 },
        { symbol: '0700.HK', name: 'Tencent', quantity: 100, marketValueBase: 500, unrealizedPnLPercent: -1.2 },
      ],
      totalAssets: 1734.5,
      fetchedAt: Date.now(),
    };
    const block = buildPortfolioTableBlock(snapshot, ['get_portfolio-1']);
    expect(block?.type).toBe('data_table');
    if (block?.type === 'data_table') {
      expect(block.rows).toHaveLength(2);
      expect(parseAnswerBlock(JSON.stringify(block)).ok).toBe(true);
    }
  });

  describe('base-currency value', () => {
    const sample = readFileSync(
      join(import.meta.dir, '../../../longbridge-tools/src/testing/fixtures/portfolio.sample.json'),
      'utf8'
    );
    const rowsOf = (snapshot: PortfolioSnapshot) => {
      const block = buildPortfolioTableBlock(snapshot, ['get_portfolio-1']);
      if (block?.type !== 'data_table') throw new Error('expected data_table');
      return { block, rows: block.rows as Array<Record<string, unknown>> };
    };

    it('keeps 4,850 USD and 9.7% for the sample when the converted value is present', () => {
      const { block, rows } = rowsOf(parsePortfolioResponse(sample));
      expect(block.columns.find((c) => c.key === 'value')?.currency).toBe('USD');
      const tencent = rows.find((r) => r.symbol === '0700.HK');
      expect(tencent?.value).toBe(4850);
      expect(tencent?.weight).toBeCloseTo(0.097, 6);
    });

    it('shows value and weight as missing for an HK holding without a converted value', () => {
      const raw = JSON.parse(sample);
      delete raw.holdings[0].market_value_usd;
      const { rows } = rowsOf(parsePortfolioResponse(JSON.stringify(raw)));
      const tencent = rows.find((r) => r.symbol === '0700.HK');
      expect(tencent).toMatchObject({ symbol: '0700.HK', qty: 100, value: null, weight: null });
      expect(tencent?.pnlPct).not.toBeNull();
      const apple = rows.find((r) => r.symbol === 'AAPL.US');
      expect(apple?.value).toBe(2000);
    });

    it('uses the local market value directly when the holding currency equals the base currency', () => {
      const raw = JSON.parse(sample);
      delete raw.holdings[1].market_value_usd;
      const { rows } = rowsOf(parsePortfolioResponse(JSON.stringify(raw)));
      const apple = rows.find((r) => r.symbol === 'AAPL.US');
      expect(apple?.value).toBe(2000);
      expect(apple?.weight).toBeCloseTo(0.04, 6);
    });

    it('does not assume a base currency when the snapshot has none', () => {
      const raw = JSON.parse(sample);
      delete raw.overview.currency;
      delete raw.holdings[1].market_value_usd;
      const { rows } = rowsOf(parsePortfolioResponse(JSON.stringify(raw)));
      expect(rows.find((row) => row.symbol === 'AAPL.US')).toMatchObject({ value: null, weight: null });
    });

    it('treats a holding with an unknown currency and no converted value as missing', () => {
      const snapshot: PortfolioSnapshot = {
        accounts: [],
        holdings: [{ symbol: 'X.US', name: 'X', quantity: 1, marketValue: 100 }],
        baseCurrency: 'USD',
        totalAssets: 1000,
        fetchedAt: Date.now(),
      };
      expect(rowsOf(snapshot).rows[0]).toMatchObject({ value: null, weight: null });
    });
  });

  it('returns null for an empty portfolio instead of an empty block', () => {
    const snapshot: PortfolioSnapshot = { accounts: [], holdings: [], fetchedAt: Date.now() };
    expect(buildPortfolioTableBlock(snapshot, ['get_portfolio-1'])).toBeNull();
  });
});

describe('buildRiskComparisonBlock', () => {
  it('builds a validated comparison for multiple positions', () => {
    const block = buildRiskComparisonBlock(
      [
        { symbol: 'AAPL.US', weight: 0.6, volatility: 0.02, dayChangePercent: 1.2 },
        { symbol: '0700.HK', weight: 0.4, volatility: 0.03, dayChangePercent: -0.4 },
      ],
      ['get_portfolio-1']
    );
    expect(block?.type).toBe('comparison_table');
    if (block) expect(parseAnswerBlock(JSON.stringify(block)).ok).toBe(true);
  });

  it('returns null when there is nothing to compare', () => {
    expect(
      buildRiskComparisonBlock([{ symbol: 'AAPL.US', weight: 1, volatility: null, dayChangePercent: null }], ['x'])
    ).toBeNull();
  });
});

describe('dailyVolatility / appendBlocksToAnswer', () => {
  it('computes a finite volatility for a usable series and null otherwise', () => {
    expect(dailyVolatility(klineSeries())).toBeGreaterThan(0);
    expect(dailyVolatility([])).toBeNull();
  });

  it('computes the same volatility when bars arrive out of order', () => {
    const ordered = klineSeries();
    const unordered = [ordered[3], ordered[0], ordered[4], ordered[1], ordered[2]];

    expect(dailyVolatility(unordered)).toBeCloseTo(dailyVolatility(ordered)!);
  });

  it('appends fences after the answer text with a blank line', () => {
    const blocks = buildQuoteAnswerBlocks(quote, klineSeries(), ['get_quote-1']);
    const answer = appendBlocksToAnswer('Summary text.', blocks);
    expect(answer.startsWith('Summary text.\n\n```trail-block\n')).toBe(true);
    expect(answer.endsWith('```')).toBe(true);
  });

  it('returns the answer untouched when there are no blocks', () => {
    expect(appendBlocksToAnswer('Summary text.', [])).toBe('Summary text.');
  });
});
