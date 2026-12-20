import {
  DEFAULT_INSTRUMENT_CATALOG, InstrumentResolver, isMainlandStockSymbol,
  type CapabilityProvenance, type FinancialReport, type FinancialReportIndicator, type SupportedLocale,
} from '@finagent/core';
import { i18nCurrentLocale } from '@finagent/i18n';
import type { RunOutcome } from '../capabilities/executor.ts';
import { formatMarketPrice } from '../capabilities/format-price.ts';
import { isRecord } from '../guards.ts';

const catalog = new InstrumentResolver(DEFAULT_INSTRUMENT_CATALOG);
const DAY = 86_400_000;

function listingId(symbol: string) {
  if (isMainlandStockSymbol(symbol)) return (symbol.endsWith('.SH') ? 'XSHG:' : 'XSHE:') + symbol.slice(0, 6);
  const entry = catalog.resolve(symbol, { providerId: 'longbridge' });
  return entry.status === 'resolved' ? entry.instrument.instrumentId : undefined;
}

function seconds(value: unknown): number {
  // Numeric dates such as 20261102 are not usable as epoch seconds.
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 100_000_000 && value < 10_000_000_000
    ? value * 1000 : NaN;
}

function marketTime(row: Record<string, unknown>): number {
  return row.timestampUnverified ? NaN : seconds(row.timestamp);
}

// Build a fresh projection. Rankings, ratios, prior-year comparisons and indicator
// period lists can each depend on restatements that arrived after the cutoff.
function financials(report: FinancialReport, dateOnly: boolean, admit: (time: number) => boolean) {
  const statements: FinancialReport['statements'] = {};
  for (const kind of ['IS', 'BS', 'CF'] as const) {
    const indicators: FinancialReportIndicator[] = [];
    const groups = report.statements?.[kind]?.indicators;
    if (!Array.isArray(groups)) continue;
    for (const group of groups) {
      if (!Array.isArray(group?.accounts)) continue;
      const accounts = [];
      for (const account of group.accounts) {
        if (!Array.isArray(account?.values)) continue;
        const values = [];
        for (const value of account.values) {
          const disclosed = seconds(value?.announcedAt);
          // Tushare encodes a calendar date as UTC midnight, not the release
          // instant. Wait until the date has fully elapsed in Shanghai.
          const time = dateOnly ? disclosed + 16 * 3600_000 : disclosed;
          const periodEnd = seconds(value?.fpEnd);
          const valid = Number.isFinite(value?.value) && periodEnd <= time && (!dateOnly || disclosed % DAY === 0);
          if (!admit(valid ? time : NaN)) continue;
          const { announcedAt, fpEnd, period, year } = value;
          values.push({ announcedAt, fpEnd, period, year, value: value.value });
        }
        if (values.length) accounts.push({ field: account.field, name: account.name, values });
      }
      if (accounts.length) indicators.push({ title: group.title, currency: group.currency, accounts });
    }
    if (indicators.length) statements[kind] = { indicators };
  }
  return { symbol: report.symbol, report: report.report, statements };
}

/** Filter each fresh or cached response before checkpointing, synthesis and evidence generation. */
export function limitToAsOf(
  outcome: RunOutcome, cutoffMs: number, symbol: string, locale: SupportedLocale = i18nCurrentLocale(),
): RunOutcome {
  const { record, result } = outcome;
  if (record.status !== 'success') return outcome;
  const { id, capabilityId, startedAt, finishedAt, durationMs } = record;
  const run = { id, capabilityId, startedAt, finishedAt, durationMs };
  const reject = (error: string): RunOutcome => ({ record: { ...run, status: 'unavailable', error } });
  if (!result || !Number.isSafeInteger(cutoffMs) || cutoffMs <= 0) return reject('AS_OF_UNVERIFIED');
  const { data, provenance } = result;
  const provider = provenance.providerId ?? provenance.provider;
  // Massive may substitute now for an absent quote time and fetches adjusted bars.
  if (provider === 'demo' || provider === 'massive') return reject('AS_OF_UNSUPPORTED');
  if (provenance.stale || record.provenance?.stale) return reject('AS_OF_UNVERIFIED');
  const instrumentId = listingId(symbol);
  const different = (row: { instrumentId?: unknown } | undefined) =>
    row?.instrumentId !== undefined && row.instrumentId !== instrumentId;
  if (different(provenance) || different(record.provenance)) return reject('AS_OF_SYMBOL_MISMATCH');

  let kept = 0;
  let excluded = 0;
  let last = 0;
  let future = false;
  function admit(time: number) {
    if (!Number.isSafeInteger(time) || time <= 0 || time > cutoffMs) {
      excluded++;
      if (time > cutoffMs) future = true;
      return false;
    }
    kept++;
    last = Math.max(last, time);
    return true;
  }

  let visible: unknown;
  let detail = '';
  if (capabilityId === 'market.kline' || capabilityId === 'market.intraday') {
    if (!Array.isArray(data)) return reject('AS_OF_UNVERIFIED');
    const bars = [];
    for (const row of data) {
      if (!isRecord(row) || row.symbol !== symbol || different(row)) return reject('AS_OF_SYMBOL_MISMATCH');
      const time = marketTime(row);
      if (capabilityId === 'market.kline') {
        // Research requests 1d bars. A session start or date marker cannot
        // make that day's close visible early. Other exchanges need a calendar.
        const raw = provider === 'tushare' && row.source === 'tushare' && row.adjustment === undefined;
        if (!isMainlandStockSymbol(symbol) || (!raw && row.adjustment !== 'none')) return reject('AS_OF_UNVERIFIED');
        const closeAt = Math.floor((time + 8 * 3600_000) / DAY) * DAY + 7 * 3600_000;
        if (!admit(Math.max(closeAt, time))) continue;
        const { open, high, low, close, volume } = row;
        if (![open, high, low, close, volume].every(Number.isFinite)) return reject('AS_OF_UNVERIFIED');
        bars.push({ symbol, timestamp: time / 1000, open, high, low, close, volume, adjustment: 'none' });
      } else if (admit(time)) {
        if (!Number.isFinite(row.price) || !Number.isFinite(row.volume)) return reject('AS_OF_UNVERIFIED');
        bars.push({ symbol, timestamp: time / 1000, price: row.price, volume: row.volume });
      }
    }
    visible = bars.sort((a, b) => a.timestamp - b.timestamp);
    const latest = bars.at(-1);
    if (latest) detail = formatMarketPrice(symbol, ('close' in latest ? latest.close : latest.price) as number);
  } else if (capabilityId === 'company.financials') {
    if (!isRecord(data) || data.symbol !== symbol || different(data)) return reject('AS_OF_SYMBOL_MISMATCH');
    visible = financials(data as unknown as FinancialReport, provider === 'tushare' || data.source === 'tushare', admit);
  } else if (capabilityId === 'market.quote' || capabilityId === 'company.valuation') {
    if (!isRecord(data) || data.symbol !== symbol || different(data)) return reject('AS_OF_SYMBOL_MISMATCH');
    const time = marketTime(data);
    if (admit(time)) {
      for (const stamp of [provenance.marketTime, record.provenance?.marketTime]) {
        if (stamp !== undefined && stamp !== time) return reject(stamp > cutoffMs ? 'AS_OF_FUTURE' : 'AS_OF_UNVERIFIED');
      }
      const keys = capabilityId === 'market.quote'
        ? ['lastPrice', 'prevClose', 'open', 'high', 'low', 'change', 'changePercent', 'volume']
        : ['pe', 'peTtm', 'pb', 'psTtm', 'dpsRate', 'totalMarketValue', 'circulatingMarketValue', 'turnoverRate', 'volumeRatio'];
      const fields = Object.fromEntries(keys.filter(key => Number.isFinite(data[key])).map(key => [key, data[key]]));
      if (!Object.keys(fields).length) return reject('AS_OF_UNVERIFIED');
      if (capabilityId === 'market.quote') {
        if (typeof fields.lastPrice !== 'number') return reject('AS_OF_UNVERIFIED');
        detail = formatMarketPrice(symbol, fields.lastPrice);
      } else if (fields.pe !== undefined) detail = 'PE: ' + fields.pe;
      visible = { symbol, timestamp: data.timestamp, ...fields };
    }
  } else {
    // Longbridge news may substitute now for an absent publication time.
    // Event, ex-dividend and forecast dates are not disclosure timestamps.
    return reject('AS_OF_UNSUPPORTED');
  }
  if (!kept) return reject(future ? 'AS_OF_FUTURE' : 'AS_OF_UNKNOWN_TIME');

  const source: CapabilityProvenance = {
    provider, providerId: provenance.providerId, instrumentId: provenance.instrumentId,
    fetchedAt: provenance.fetchedAt, marketTime: last, stale: false, delayed: provenance.delayed,
  };
  const counts = locale === 'zh-CN'
    ? `可用 ${kept} 条 · 剔除 ${excluded} 条`
    : `${kept} available · ${excluded} excluded`;
  const summary = [symbol, counts, new Date(last).toISOString(), detail].filter(Boolean).join(' · ');
  return {
    record: { ...run, status: 'success', provenance: source },
    result: { data: visible, provenance: source, summary },
  };
}
