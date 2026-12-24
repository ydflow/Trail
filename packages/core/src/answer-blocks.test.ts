import { describe, expect, it } from 'bun:test';
import {
  ANSWER_BLOCK_FENCE_LANG,
  ANSWER_BLOCK_SCHEMA_VERSION,
  parseAnswerBlock,
  validateAnswerBlock,
} from './answer-blocks.ts';

const metricGrid = {
  version: ANSWER_BLOCK_SCHEMA_VERSION,
  type: 'metric_grid',
  title: 'AAPL.US key metrics',
  evidenceIds: ['get_quote-1'],
  metrics: [
    {
      label: 'Last',
      value: 123.45,
      unit: 'price',
      currency: 'USD',
      asOf: '2026-01-15T00:00:00.000Z',
      change: 1.2,
      changePercent: 0.98,
      evidenceIds: ['get_quote-1'],
    },
    { label: 'Volume', value: 81234, unit: 'count' },
  ],
};

const dataTable = {
  version: ANSWER_BLOCK_SCHEMA_VERSION,
  type: 'data_table',
  columns: [
    { key: 'symbol', label: 'Symbol' },
    { key: 'value', label: 'Value', unit: 'price', currency: 'HKD' },
    { key: 'note', label: 'Note' },
  ],
  rows: [
    { symbol: '0700.HK', value: 320.4, note: '' },
    { symbol: 'AAPL.US', value: 123.45, note: null },
  ],
};

const timeSeries = {
  version: ANSWER_BLOCK_SCHEMA_VERSION,
  type: 'time_series_chart',
  unit: 'price',
  currency: 'USD',
  asOf: '2026-01-30T00:00:00.000Z',
  points: [
    { t: '2026-01-02T00:00:00.000Z', v: 100 },
    { t: '2026-01-03T00:00:00.000Z', v: 101.5 },
    { t: '2026-01-06T00:00:00.000Z', v: 99.8 },
  ],
};

const comparisonTable = {
  version: ANSWER_BLOCK_SCHEMA_VERSION,
  type: 'comparison_table',
  columns: [
    { id: 'AAPL.US', label: 'AAPL.US' },
    { id: 'MSFT.US', label: 'MSFT.US' },
  ],
  rows: [
    { label: 'Weight', unit: 'ratio', values: [0.42, 0.31] },
    { label: 'Day change', unit: 'percent', values: [1.2, null] },
  ],
};

describe('validateAnswerBlock', () => {
  it('accepts all four first-version block types', () => {
    for (const block of [metricGrid, dataTable, timeSeries, comparisonTable]) {
      const result = validateAnswerBlock(block);
      expect(result.ok).toBe(true);
    }
  });

  it('rejects a comparison table whose columns share an id', () => {
    const duplicated = {
      ...comparisonTable,
      columns: [
        { id: 'AAPL.US', label: 'Apple' },
        { id: 'AAPL.US', label: 'Microsoft' },
      ],
    };
    const result = validateAnswerBlock(duplicated);
    expect(result.ok).toBe(false);
    expect(result.reason).toBe('invalid_schema');
  });

  it('accepts the same comparison table once the second column id is unique', () => {
    const fixed = {
      ...comparisonTable,
      columns: [
        { id: 'AAPL.US', label: 'Apple' },
        { id: 'MSFT.US', label: 'Microsoft' },
      ],
    };
    expect(validateAnswerBlock(fixed).ok).toBe(true);
  });

  it('allows two columns with the same display name when their ids differ', () => {
    const sameLabel = {
      ...comparisonTable,
      columns: [
        { id: 'AAPL.US', label: 'Last' },
        { id: 'MSFT.US', label: 'Last' },
      ],
    };
    expect(validateAnswerBlock(sameLabel).ok).toBe(true);
  });

  it('rejects a wrong schema version without throwing', () => {
    const result = validateAnswerBlock({ ...metricGrid, version: 2 });
    expect(result.ok).toBe(false);
    expect(result.reason).toBe('unsupported_version');
  });

  it('rejects chart points that would roll into the next month', () => {
    for (const t of ['2025-02-29', '2026-04-31T00:00:00Z', '2100-02-29T00:30:00+02:00']) {
      const points = [{ t, v: 1 }, { t: '2100-03-02', v: 2 }];
      expect(validateAnswerBlock({ ...timeSeries, points })).toEqual({ ok: false, reason: 'invalid_schema' });
    }
  });

  it('rejects impossible asOf dates on both metrics and charts', () => {
    for (const asOf of ['2026-04-31T00:00:00Z', '2025-02-29T00:30:00+02:00']) {
      const metrics = [{ ...metricGrid.metrics[0], asOf }];
      for (const block of [{ ...metricGrid, metrics }, { ...timeSeries, asOf }]) {
        expect(parseAnswerBlock(JSON.stringify(block))).toEqual({ ok: false, reason: 'invalid_schema' });
      }
    }
  });

  it('checks the written leap day even when the UTC date is different', () => {
    const asOf = '2024-02-29T23:30:00-02:00';
    const metrics = [{ ...metricGrid.metrics[0], asOf }];
    expect(validateAnswerBlock({ ...metricGrid, metrics }).ok).toBe(true);
    const points = [
      { t: '2000-02-29', v: 1 },
      { t: '2024-02-29T00:30:00.000001+02:00', v: 2 },
      { t: '2024-02-28T22:30:00.000002Z', v: 3 },
    ];
    expect(validateAnswerBlock({ ...timeSeries, points, asOf }).ok).toBe(true);
  });

  it('orders time series points by instant across timezone offsets', () => {
    const chart = (first: string, second: string) =>
      validateAnswerBlock({ ...timeSeries, points: [{ t: first, v: 1 }, { t: second, v: 2 }] });

    // 01:00Z then 02:00Z, although the strings sort the other way round.
    expect(chart('2026-03-02T09:00:00+08:00', '2026-03-02T02:00:00Z').ok).toBe(true);
    expect(chart('2026-03-02T02:00:00Z', '2026-03-02T09:00:00+08:00').reason).toBe('invalid_schema');
    // The same instant written two ways is a duplicate, in either order.
    expect(chart('2026-03-02T01:00:00Z', '2026-03-02T09:00:00+08:00').reason).toBe('invalid_schema');
    expect(chart('2026-03-02T09:00:00+08:00', '2026-03-02T01:00:00Z').reason).toBe('invalid_schema');
    // Date-only and single-offset series keep working.
    expect(chart('2026-03-02', '2026-03-03').ok).toBe(true);
    expect(chart('2026-03-02T09:00:00+08:00', '2026-03-02T10:00:00+08:00').ok).toBe(true);
  });

  it('keeps sub-millisecond precision when ordering time series points', () => {
    const chart = (first: string, second: string) =>
      validateAnswerBlock({ ...timeSeries, points: [{ t: first, v: 1 }, { t: second, v: 2 }] });

    // 1 µs apart: Date.parse alone puts both in the same millisecond.
    expect(chart('2026-03-02T01:00:00.000001Z', '2026-03-02T01:00:00.000002Z').ok).toBe(true);
    expect(chart('2026-03-02T01:00:00.000002Z', '2026-03-02T01:00:00.000001Z').reason).toBe('invalid_schema');
    // Same sub-millisecond instant, written with another offset and trailing zeros.
    expect(chart('2026-03-02T01:00:00.000001Z', '2026-03-02T09:00:00.000001000+08:00').reason).toBe('invalid_schema');
  });

  it('rejects unknown block types', () => {
    const result = validateAnswerBlock({ ...metricGrid, type: 'dashboard' });
    expect(result.ok).toBe(false);
    expect(result.reason).toBe('unknown_type');
  });

  it('rejects non-objects and arrays', () => {
    expect(validateAnswerBlock('metric_grid').ok).toBe(false);
    expect(validateAnswerBlock([metricGrid]).ok).toBe(false);
    expect(validateAnswerBlock(null).ok).toBe(false);
  });

  it('requires a currency for price units and rejects bad currency codes', () => {
    const missingCurrency = {
      ...metricGrid,
      metrics: [{ label: 'Last', value: 1, unit: 'price' }],
    };
    expect(validateAnswerBlock(missingCurrency).ok).toBe(false);

    const badCode = {
      ...metricGrid,
      metrics: [{ label: 'Last', value: 1, unit: 'price', currency: 'us$' }],
    };
    expect(validateAnswerBlock(badCode).ok).toBe(false);
  });

  it('rejects non-finite numbers and non-numeric values', () => {
    const nan = {
      ...metricGrid,
      metrics: [{ label: 'Last', value: Number.NaN, unit: 'count' }],
    };
    expect(validateAnswerBlock(nan).ok).toBe(false);

    const string = {
      ...metricGrid,
      metrics: [{ label: 'Last', value: '123', unit: 'count' }],
    };
    expect(validateAnswerBlock(string).ok).toBe(false);
  });

  it('requires strictly ascending chart points', () => {
    const unsorted = {
      ...timeSeries,
      points: [
        { t: '2026-01-03T00:00:00.000Z', v: 100 },
        { t: '2026-01-02T00:00:00.000Z', v: 101 },
      ],
    };
    expect(validateAnswerBlock(unsorted).ok).toBe(false);
  });

  it('rejects oversized rows and metrics', () => {
    const manyMetrics = {
      ...metricGrid,
      metrics: Array.from({ length: 13 }, (_, index) => ({ label: `m${index}`, value: index, unit: 'count' })),
    };
    expect(validateAnswerBlock(manyMetrics).ok).toBe(false);

    const manyRows = {
      ...dataTable,
      rows: Array.from({ length: 51 }, (_, index) => ({ symbol: `S${index}` })),
    };
    expect(validateAnswerBlock(manyRows).ok).toBe(false);
  });

  it('rejects function values smuggled into cells', () => {
    const result = validateAnswerBlock({
      ...dataTable,
      rows: [{ symbol: () => 'eval', value: 1, note: null }],
    });
    expect(result.ok).toBe(false);
  });
});

describe('parseAnswerBlock', () => {
  it('round-trips a serialized block', () => {
    const raw = JSON.stringify(metricGrid);
    const result = parseAnswerBlock(raw);
    expect(result.ok).toBe(true);
    expect(result.block?.type).toBe('metric_grid');
  });

  it('reports invalid JSON instead of throwing', () => {
    const result = parseAnswerBlock('{"version":1,"type":"metric_grid"');
    expect(result.ok).toBe(false);
    expect(result.reason).toBe('invalid_json');
  });

  it('keeps the fence language constant for the renderer contract', () => {
    expect(ANSWER_BLOCK_FENCE_LANG).toBe('trail-block');
  });
});
