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
      symbol: Type.String({ description: 'Stock symbol, e.g. AAPL.US', examples: ['AAPL.US'] }),
    }),
    async execute(input, ctx) {
      const symbol = normalizeSymbol(input.symbol);
      const index = await fetchers.getCalcIndex(symbol);
      return {
        data: index,
        provenance: { provider: 'longbridge', fetchedAt: (ctx?.now ?? Date.now)(), stale: false },
        summary: formatCalcIndex(index),
      };
    },
  });
}

function formatMetric(
  value: number | undefined,
  options: { minDigits: number; maxDigits: number; suffix?: string }
): string | undefined {
  if (value === undefined || !Number.isFinite(value)) return undefined;
  const factor = 10 ** options.maxDigits;
  const normalized = Math.round(value * factor) === 0 ? 0 : value;
  const formatted = normalized.toLocaleString('en-US', {
    minimumFractionDigits: options.minDigits,
    maximumFractionDigits: options.maxDigits,
  });
  return options.suffix ? `${formatted}${options.suffix}` : formatted;
}

function formatCalcIndex(index: CalcIndex) {
  const lines = [
    'Valuation',
    '-----------------',
    `Symbol: ${index.symbol}`,
  ];
  const entries: Array<[string, number | undefined, { minDigits: number; maxDigits: number; suffix?: string }]> = [
    ['PE', index.pe, { minDigits: 2, maxDigits: 2 }],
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
