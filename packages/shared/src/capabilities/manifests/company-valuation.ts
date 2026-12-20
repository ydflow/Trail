import { Type } from '@sinclair/typebox';
import type { CalcIndex } from '@finagent/core';
import type { FinanceCapability } from '@finagent/core';
import { defineCapability } from '../define.ts';
import { normalizeSymbol } from '../validate.ts';
import type { CapabilityFetchers } from '../fetchers.ts';
import { defaultCapabilityFetchers } from '../fetchers.ts';

export function createCompanyValuationCapability(
  fetchers: CapabilityFetchers = defaultCapabilityFetchers
): FinanceCapability<{ symbol: string }, CalcIndex> {
  return defineCapability<{ symbol: string }, CalcIndex>({
    id: 'company.valuation',
    name: 'Valuation',
    toolName: 'get_valuation',
    category: 'company',
    riskLevel: 'read',
    auth: 'public',
    description:
      'Get calculated valuation indexes for a symbol: PE, PB, dividend yield, market value, turnover and YTD change. Use this to assess whether a stock looks cheap or expensive relative to fundamentals.',
    inputSchema: Type.Object({
      symbol: Type.String({ description: 'Stock symbol, e.g. 600519.SH', examples: ['600519.SH'] }),
    }),
    async execute(input, ctx, reportProvider) {
      const symbol = normalizeSymbol(input.symbol);
      const fetched = await fetchers.getCalcIndexResult?.(symbol, ctx?.signal);
      if (fetched) reportProvider?.(fetched.provenance);
      const index = fetched?.data ?? await fetchers.getCalcIndex(symbol);
      return {
        data: index,
        provenance: { provider: 'longbridge', fetchedAt: (ctx?.now ?? Date.now)(), stale: false },
        summary: formatCalcIndex(index),
      };
    },
  });
}

type MetricFormat = { minDigits: number; maxDigits: number; suffix?: string; useGrouping?: boolean };

function formatMetric(value: number | undefined, options: MetricFormat): string | undefined {
  if (value === undefined || !Number.isFinite(value)) return undefined;
  const formatter = new Intl.NumberFormat('en-US', {
    minimumFractionDigits: options.minDigits,
    maximumFractionDigits: options.maxDigits,
    useGrouping: options.useGrouping,
  });
  const rounded = formatter.format(value);
  const formatted = value <= 0 && rounded === formatter.format(-0) ? formatter.format(0) : rounded;
  return options.suffix ? `${formatted}${options.suffix}` : formatted;
}

export function formatCalcIndex(index: CalcIndex) {
  const lines = [
    'Valuation',
    '-----------------',
    `Symbol: ${index.symbol}`,
  ];
  const entries: Array<[string, number | undefined, MetricFormat]> = [
    // 研究报告对比从摘要中读取 PE，数值中需要保留连续的数字。
    ['PE', index.pe, { minDigits: 2, maxDigits: 2, useGrouping: false }],
    ['PB', index.pb, { minDigits: 2, maxDigits: 2 }],
    ['Dividend yield', index.dpsRate, { minDigits: 2, maxDigits: 2, suffix: '%' }],
    ['Market value', index.totalMarketValue, { minDigits: 0, maxDigits: 2 }],
    ['Turnover', index.turnoverRate, { minDigits: 2, maxDigits: 2, suffix: '%' }],
    ['YTD change', index.ytdChangeRate, { minDigits: 2, maxDigits: 2, suffix: '%' }],
    ['Volume ratio', index.volumeRatio, { minDigits: 2, maxDigits: 2 }],
    ['Amplitude', index.amplitude, { minDigits: 2, maxDigits: 2, suffix: '%' }],
  ];
  for (const [label, value, options] of entries) {
    const formatted = formatMetric(value, options);
    if (formatted !== undefined) lines.push(`${label}: ${formatted}`);
  }
  return lines.join('\n');
}
