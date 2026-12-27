import { validateSymbol } from '../../../packages/longbridge-tools/src/validator.ts';
import { parseQuoteResponse, parseStaticInfoResponse, parseCalcIndexResponse } from '../../../packages/longbridge-tools/src/parser.ts';
import { premiumPct } from '../../../skills/longbridge-intel/scripts/intel.ts';
import { ratio } from '../../../skills/series.ts';

export function crossListing(adrUsd: number, underlying: number, fxPerUsd: number, sharesPerAdr: number) {
  const usd = ratio(underlying * sharesPerAdr, fxPerUsd);
  return underlying > 0 && sharesPerAdr > 0 && usd !== undefined ? premiumPct(adrUsd, usd) : undefined;
}

export function carry(lendingRate: number, fundingRate: number, annualVol?: number) {
  const differential = lendingRate - fundingRate;
  if (!Number.isFinite(differential)) throw new RangeError('Invalid rates');
  return { differential, simplified: annualVol === undefined ? undefined : ratio(differential, annualVol) };
}

const zone = { US: 'America/New_York', HK: 'Asia/Hong_Kong', CN: 'Asia/Shanghai', SG: 'Asia/Singapore' };
type Market = keyof typeof zone;
type Session = { market: Market; type: 'auction' | 'intraday' | 'pre' | 'post' | 'overnight';
  begin_time: string; end_time: string; half?: boolean };

export function sessionAt(market: Market, instant: Date,
  calendar: { trading_days: string[]; half_trading_days: string[] }, sessions: Session[]) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: zone[market], year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(instant);
  const part = (name: string) => parts.find(p => p.type === name)!.value;
  const day = [part('year'), part('month'), part('day')].join('-');
  const local = part('hour') + ':' + part('minute');
  const half = calendar.half_trading_days.includes(day);
  if (!half && !calendar.trading_days.includes(day)) return 'CLOSED';
  const candidates = sessions.filter(r => r.market === market && !!r.half === half
    && (r.type === 'intraday' || r.type === 'auction'));
  if (!candidates.length || candidates.some(r => r.end_time <= r.begin_time ||
    [r.begin_time, r.end_time].some(t => !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(t)))) return;
  const active = candidates.filter(r => r.begin_time <= local && local < r.end_time);
  if (active.some(r => r.type === 'auction')) return 'CALL_AUCTION';
  return active.length ? 'CONTINUOUS' : 'CLOSED';
}

export function temperatureBand(score: number) {
  if (!Number.isFinite(score) || score < 0 || score > 100) return;
  return score < 30 ? '偏空' : score < 50 ? '中性偏空' : score < 70 ? '中性偏多' : '偏多';
}

export function temperatureHistory(value: unknown) {
  if (!Array.isArray(value)) throw new RangeError('Expected history');
  return value.map(row => {
    if (!row || typeof row !== 'object' || typeof row.temperature !== 'number'
      || !temperatureBand(row.temperature)) throw new RangeError('Invalid historical point');
    return row.temperature as number;
  });
}

export function quoteGroups(symbols: readonly string[], quote: unknown[], profiles: unknown[], indices: unknown[]) {
  const requested = new Set(symbols);
  if (symbols.some(s => !validateSymbol(s)) || requested.size !== symbols.length) throw new Error('Invalid symbol list');
  function group<T extends { symbol: string }>(rows: unknown[], parse: (raw: string) => T) {
    const bySymbol = new Map<string, T>();
    for (const row of rows) {
      const item = parse(JSON.stringify(row));
      if (!requested.has(item.symbol) || bySymbol.has(item.symbol)) throw new Error('Unexpected symbol');
      bySymbol.set(item.symbol, item);
    }
    return bySymbol;
  }
  const quotes = group(quote, parseQuoteResponse);
  const info = group(profiles, parseStaticInfoResponse);
  const values = group(indices, parseCalcIndexResponse);
  return symbols.map(symbol => ({
    symbol, quote: quotes.get(symbol), static: info.get(symbol), calc_index: values.get(symbol),
  }));
}
