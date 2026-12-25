import {
  getProviderSymbol,
  isCanonicalInstrument,
  isMainlandStockSymbol,
  TUSHARE_CAPABILITIES as capabilities,
  type CalcIndex,
  type CapabilityId,
  type CapitalFlow,
  type FinancialDataProvider,
  type FinancialReport,
  type FinancialReportValue,
  type FinancialStatement,
  type Kline,
  type ProviderHealth,
  type ProviderResult,
  type Quote,
  type StaticInfo,
  type TushareMoneyflow,
  type TushareStock,
} from '@finagent/core';
import { createCodeError } from '../../agent/errors.ts';
import { isRecord } from '../../guards.ts';
import { stampProviderResult } from '../instrument.ts';
import { requestTushare } from './transport.ts';

type Row = Record<string, unknown>;
type Query = (api: string, params: Record<string, string | number>, fields: string[]) => Promise<Row[]>;
type Kind = keyof FinancialReport['statements'];

export interface TushareConfig {
  getApiKey: () => Promise<string | undefined>;
  request?: typeof requestTushare;
  lookupStock?: (symbol: string) => Promise<TushareStock | undefined>;
}

const stockFields = ['ts_code', 'name', 'fullname', 'industry', 'area', 'list_date', 'exchange'];
const dailyFields = ['ts_code', 'trade_date', 'open', 'high', 'low', 'close', 'pre_close', 'change', 'pct_chg', 'vol'];
const basicFields = ['ts_code', 'trade_date', 'pe', 'pe_ttm', 'pb', 'ps_ttm', 'dv_ttm', 'total_mv', 'circ_mv', 'turnover_rate', 'volume_ratio'];
const grades = [['sm', 'small'], ['md', 'medium'], ['lg', 'large'], ['elg', 'extraLarge']] as const;
const flowFields = ['ts_code', 'trade_date', 'net_mf_amount', ...grades.flatMap(([key]) => [
  `buy_${key}_amount`, `sell_${key}_amount`,
])];

const safeMessages = {
  AUTH_EXPIRED: 'Check your Tushare Pro credentials',
  PERMISSION_DENIED: 'Tushare Pro access is not granted for this dataset',
  RATE_LIMITED: 'Tushare Pro request limit reached',
  NETWORK_ERROR: 'Could not reach Tushare Pro',
  INVALID_INPUT: 'Invalid Tushare Pro request',
  PARSE_FAILURE: 'Unexpected Tushare Pro data',
  CONFIG_MISSING: 'Configure Tushare Pro first',
  NO_DATA: 'No matching Tushare Pro data',
  TIMEOUT: 'Tushare Pro timed out',
  ABORTED: 'Tushare Pro request cancelled',
  UNSUPPORTED_CAPABILITY: 'This market, capability or period is unavailable from Tushare Pro',
  TUSHARE_STORAGE: 'Tushare Pro local storage unavailable',
  TUSHARE_DISABLED: 'Enable Tushare Pro in Connections',
  PROVIDER_ERROR: 'Tushare Pro query failed',
};

function failure(code: keyof typeof safeMessages) {
  return createCodeError(code, safeMessages[code]);
}

const invalid = () => failure('PARSE_FAILURE');
const empty = () => failure('NO_DATA');
const unsupported = () => failure('UNSUPPORTED_CAPABILITY');

function safeError(error: unknown, signal?: AbortSignal) {
  if (signal?.aborted || (error instanceof Error && error.name === 'AbortError')) {
    return signal?.reason instanceof DOMException && signal.reason.name === 'TimeoutError'
      ? failure('TIMEOUT')
      : failure('ABORTED');
  }
  // Even an expected error code may accompany a message echoing request details.
  const code = error instanceof Error && 'code' in error ? error.code : undefined;
  return typeof code === 'string' && Object.hasOwn(safeMessages, code)
    ? failure(code as keyof typeof safeMessages)
    : failure('PROVIDER_ERROR');
}

function bind(input: unknown) {
  if (!isRecord(input)) throw failure('INVALID_INPUT');
  const instrument = input.instrument;
  let symbol = text(input.symbol)?.toUpperCase();
  let instrumentId = text(input.instrumentId);
  if (instrument !== undefined) {
    if (!isCanonicalInstrument(instrument)) throw failure('INVALID_INPUT');
    if (instrument.market !== 'CN' || instrument.assetType !== 'equity') throw unsupported();
    symbol = (getProviderSymbol(instrument, 'tushare') ?? instrument.symbol).trim().toUpperCase();
    if (/^\d{6}$/.test(symbol)) symbol += symbol.startsWith('6') ? '.SH' : '.SZ';
    instrumentId = instrument.instrumentId;
  }
  if (!symbol) throw failure('INVALID_INPUT');
  if (!isMainlandStockSymbol(symbol)) throw unsupported();
  return { input, symbol, instrumentId };
}

function text(value: unknown) {
  return typeof value === 'string' ? value.trim() || undefined : undefined;
}

function numberOf(value: unknown, scale = 1): number | undefined {
  if (value == null || (typeof value === 'string' && !value.trim())) return undefined;
  if (typeof value !== 'number' && typeof value !== 'string') throw invalid();
  const scaled = Number(value) * scale;
  if (!Number.isFinite(scaled)) throw invalid();
  // Remove binary multiplication noise when translating ten-thousands of yuan to CNY.
  return scale === 10_000 ? Number(scaled.toFixed(2)) : scaled;
}

function required(value: unknown, scale = 1) {
  const n = numberOf(value, scale);
  if (n === undefined) throw invalid();
  return n;
}

// Date-only financial periods stay at UTC midnight. 15:00 in Shanghai is 07:00 UTC.
function dateSeconds(value: unknown): number {
  const date = String(value);
  if (!/^\d{8}$/.test(date)) throw invalid();
  const iso = `${date.slice(0, 4)}-${date.slice(4, 6)}-${date.slice(6)}`;
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms) || new Date(ms).toISOString().slice(0, 10) !== iso) throw invalid();
  return ms / 1000;
}

function tradeRows(rows: Row[]) {
  if (!rows.length) throw empty();
  const dates = new Map<number, Row>();
  for (const row of rows) dates.set(dateSeconds(row.trade_date) + 7 * 3600, row);
  return [...dates].sort(([a], [b]) => a - b);
}

const barFields = ['open', 'high', 'low', 'close', 'vol'];
const quoteFields = [...barFields, 'pre_close', 'change', 'pct_chg'];

function dailyRows(rows: Row[]) {
  if (!rows.length) throw empty();
  const dates = new Map<number, Row[]>();
  for (const row of rows) {
    const timestamp = dateSeconds(row.trade_date) + 7 * 3600;
    const same = dates.get(timestamp);
    if (same) same.push(row);
    else dates.set(timestamp, [row]);
  }
  return [...dates].sort(([a], [b]) => a - b);
}

// Nothing in daily tells which of two rows for one day is right, so differing values are refused
// instead of letting the response order choose. A blank is not a value and never replaces one.
function mergeDaily(rows: Row[], fields: string[]): Row {
  const merged = { ...rows[0] };
  for (const row of rows.slice(1)) for (const field of fields) {
    const value = numberOf(row[field]);
    if (value === undefined) continue;
    const known = numberOf(merged[field]);
    if (known !== undefined && known !== value) throw invalid();
    merged[field] = value;
  }
  return merged;
}

function stock(row: Row): TushareStock {
  const name = text(row.name);
  if (!isMainlandStockSymbol(row.ts_code) || !name) throw invalid();
  return {
    symbol: row.ts_code, name, fullName: text(row.fullname), industry: text(row.industry), area: text(row.area),
    listDate: row.list_date ? new Date(dateSeconds(row.list_date) * 1000).toISOString().slice(0, 10) : undefined,
  };
}

function dailyBar(symbol: string, timestamp: number, row: Row): Kline {
  // daily reports unadjusted prices and regular-session volume in 100-share lots.
  const open = required(row.open);
  const close = required(row.close);
  const high = required(row.high);
  const low = required(row.low);
  const volume = Math.round(required(row.vol, 100));
  if (low <= 0 || low > Math.min(open, close) || high < Math.max(open, close) || volume < 0) throw invalid();
  return { source: 'tushare', symbol, timestamp, open, close, high, low, volume };
}

function quote(symbol: string, rows: Row[]): Quote {
  const [timestamp, sameDay] = dailyRows(rows).at(-1)!;
  const row = mergeDaily(sameDay, quoteFields);
  const { close: lastPrice, ...bar } = dailyBar(symbol, timestamp, row);
  const prevClose = required(row.pre_close);
  if (prevClose <= 0) throw invalid();
  const change = numberOf(row.change) ?? lastPrice - prevClose;
  return { ...bar, prevClose, lastPrice, change, changePercent: numberOf(row.pct_chg) ?? change / prevClose * 100 };
}

function valuation(symbol: string, rows: Row[]): CalcIndex {
  const [timestamp, row] = tradeRows(rows).at(-1)!;
  const metrics = {
    pe: numberOf(row.pe), peTtm: numberOf(row.pe_ttm), pb: numberOf(row.pb), psTtm: numberOf(row.ps_ttm),
    dpsRate: numberOf(row.dv_ttm), totalMarketValue: numberOf(row.total_mv, 10_000),
    circulatingMarketValue: numberOf(row.circ_mv, 10_000), turnoverRate: numberOf(row.turnover_rate),
    volumeRatio: numberOf(row.volume_ratio),
  };
  if (Object.values(metrics).every(value => value === undefined)) throw empty();
  return { source: 'tushare', symbol, timestamp, ...metrics };
}

function capitalFlow({ symbol, source, timestamp, netAmount, grades }: TushareMoneyflow): CapitalFlow {
  const [small, medium, large, extraLarge] = grades;
  const side = (key: 'buy' | 'sell') => ({
    small: small[key], medium: medium[key], large: large[key] + extraLarge[key],
  });
  return { symbol, source, timestamp, netAmount, capitalIn: side('buy'), capitalOut: side('sell') };
}

async function klines(query: Query, symbol: string, input: Row): Promise<Kline[]> {
  const period = input.period ?? '1d';
  if (period !== '1d' && period !== '1w' && period !== '1M' && period !== '1mo') {
    throw unsupported();
  }
  const count = input.count ?? input.limit ?? 100;
  if (typeof count !== 'number' || !Number.isInteger(count) || count < 1 || count > 1000) {
    throw failure('INVALID_INPUT');
  }
  // A month has at most 23 weekdays. Walk back only for histories beyond daily's 6000-row cap.
  let remaining = Math.max(300, count * (period === '1d' ? 1 : period === '1w' ? 5 : 23));
  const rows: Row[] = [];
  let end: string | undefined;
  while (remaining > 0) {
    const limit = Math.min(6000, remaining);
    const page = await query('daily', { ts_code: symbol, limit, ...(end ? { end_date: end } : {}) }, dailyFields);
    rows.push(...page);
    remaining -= limit;
    if (page.length < limit || remaining <= 0) break;
    const earliest = Math.min(...page.map(row => dateSeconds(row.trade_date)));
    const previous = new Date((earliest - 86_400) * 1000).toISOString().slice(0, 10).replaceAll('-', '');
    if (end && previous >= end) throw invalid();
    end = previous;
  }
  const dates = dailyRows(rows);
  if (period === '1d') return dates.slice(-count).map(([ts, row]) => dailyBar(symbol, ts, mergeDaily(row, barFields)));
  const bars = new Map<number, Kline>();
  for (const [ts, row] of dates) {
    const bar = dailyBar(symbol, ts, mergeDaily(row, barFields));
    const date = new Date(ts * 1000);
    const bucket = period === '1w'
      ? ts - ((date.getUTCDay() + 6) % 7) * 86_400 // Monday, even across calendar years
      : date.getUTCFullYear() * 12 + date.getUTCMonth();
    const first = bars.get(bucket);
    if (!first) {
      bars.set(bucket, bar);
    } else {
      first.high = Math.max(first.high, bar.high);
      first.low = Math.min(first.low, bar.low);
      first.close = bar.close;
      first.volume += bar.volume;
      first.timestamp = ts;
    }
  }
  return [...bars.values()].slice(-count);
}

const statements = {
  IS: {
    api: 'income', title: '合并利润表（年初至报告期末）',
    metrics: [
      ['total_revenue', 'TotalRevenue', '营业总收入'],
      ['revenue', 'OperatingRevenue', '营业收入'],
      ['operate_profit', 'OperatingIncome', '营业利润'],
      ['total_profit', 'TotalProfit', '利润总额'],
      ['n_income', 'NetProfit', '净利润'],
      ['n_income_attr_p', 'NetProfitToParent', '归母净利润'],
    ],
  },
  BS: {
    api: 'balancesheet', title: '合并资产负债表（期末）',
    metrics: [
      ['total_assets', 'TotalAssets', '总资产'],
      ['total_liab', 'TotalLiability', '总负债'],
      ['total_hldr_eqy_inc_min_int', 'TotalEquity', '股东权益合计'],
      ['total_hldr_eqy_exc_min_int', 'EquityToParent', '归母股东权益'],
      ['money_cap', 'MonetaryFunds', '货币资金'],
      ['contract_liab', 'ContractLiabilities', '合同负债'],
    ],
  },
  CF: {
    api: 'cashflow', title: '合并现金流量表（年初至报告期末）',
    metrics: [
      ['n_cashflow_act', 'NetOperateCashFlow', '经营活动现金流量净额'],
      ['n_cashflow_inv_act', 'NetInvestCashFlow', '投资活动现金流量净额'],
      ['n_cash_flows_fnc_act', 'NetFinanceCashFlow', '筹资活动现金流量净额'],
      ['n_incr_cash_cash_equ', 'NetCashIncrease', '现金及现金等价物净增加额'],
      ['c_cash_equ_end_period', 'EndingCash', '期末现金及现金等价物余额'],
      ['c_fr_sale_sg', 'CashReceivedFromSales', '销售商品、提供劳务收到的现金'],
    ],
  },
} as const;

const reportEnds = new Map([['qf', ''], ['q1', '0331'], ['saf', '0630'], ['3q', '0930'], ['af', '1231']]);
const labels = new Map([['0331', 'Q1'], ['0630', 'H1'], ['0930', '9M'], ['1231', 'FY']]);

interface Filing {
  row: Row;
  fpEnd: number;
  announcedAt?: number;
  period: string;
  year: number;
}

function filings(rows: Row[], suffix: string) {
  const byDate = new Map<string, Filing>();
  for (const row of rows) {
    // Only the consolidated cumulative series and its restatements. Never mix
    // parent-only, pre-adjustment or stand-alone quarter data into the series.
    if (!['1', '4'].includes(String(row.report_type))) continue;
    const end = String(row.end_date);
    const fpEnd = dateSeconds(end);
    const label = labels.get(end.slice(4));
    if (!label || !end.endsWith(suffix)) continue;
    const announcement = row.f_ann_date || row.ann_date;
    const announcedAt = announcement ? dateSeconds(announcement) : undefined;
    const previous = byDate.get(end);
    if (previous) {
      const current = String(row.update_flag) === '1';
      const wasCurrent = String(previous.row.update_flag) === '1';
      if (current !== wasCurrent ? wasCurrent : (announcedAt ?? 0) <= (previous.announcedAt ?? 0)) continue;
    }
    const year = Number(end.slice(0, 4));
    byDate.set(end, { row, fpEnd, announcedAt, year, period: `${label} ${year}` });
  }
  return byDate;
}

async function statement(query: Query, symbol: string, kind: Kind, suffix: string): Promise<FinancialStatement> {
  const { api, title, metrics } = statements[kind];
  const fields = ['ts_code', 'ann_date', 'f_ann_date', 'end_date', 'report_type', 'update_flag', ...metrics.map(([key]) => key)];
  const rows = await query(api, { ts_code: symbol, limit: 100 }, fields);
  const byDate = filings(rows, suffix);
  const ordered = [...byDate.values()].sort((a, b) => b.fpEnd - a.fpEnd);
  const accounts = metrics.map(([key, field, name]) => {
    const values: FinancialReportValue[] = [];
    for (const { row, ...period } of ordered) {
      const value = numberOf(row[key]);
      if (value === undefined) continue;
      const yearAgo = String(Number(row.end_date) - 10_000);
      const previous = numberOf(byDate.get(yearAgo)?.row[key]);
      const yoy = previous ? String((value - previous) / Math.abs(previous) * 100) : undefined;
      values.push({ ...period, value, yoy });
    }
    return { field, name, values };
  }).filter(account => account.values.length);
  if (!accounts.length) throw empty();
  return { indicators: [{ title, currency: 'CNY', periods: ordered.map(f => f.period), accounts }] };
}

async function financials(query: Query, symbol: string, input: Row): Promise<FinancialReport> {
  const kind = input.kind ?? 'ALL';
  const report = input.report ?? 'qf';
  if (kind !== 'ALL' && kind !== 'IS' && kind !== 'BS' && kind !== 'CF') {
    throw failure('INVALID_INPUT');
  }
  const suffix = typeof report === 'string' ? reportEnds.get(report) : undefined;
  if (typeof report !== 'string' || suffix === undefined) throw failure('INVALID_INPUT');
  const kinds: Kind[] = kind === 'ALL' ? ['IS', 'BS', 'CF'] : [kind];
  const entries = await Promise.all(kinds.map(async key => [key, await statement(query, symbol, key, suffix)]));
  return { symbol, source: 'tushare', report, statements: Object.fromEntries(entries) };
}

export class TushareFinancialDataProvider implements FinancialDataProvider {
  readonly id = 'tushare';
  readonly name = 'Tushare Pro';
  readonly kind = 'financial-data' as const;
  private generation = new AbortController();

  constructor(private readonly config: TushareConfig) {}

  capabilities() { return [...capabilities]; }
  markets() { return [{ id: 'CN', name: 'China A-shares' }]; }

  supportsInput(input: unknown): boolean {
    try {
      bind(input);
      return true;
    } catch {
      return false;
    }
  }

  async status(): Promise<ProviderHealth> {
    const configured = await this.config.getApiKey().then(key => !!key?.trim(), () => false);
    return {
      status: 'not-connected', lastCheck: Date.now(),
      diagnostic: configured ? 'degraded' : 'missing-credential',
      message: configured ? 'Configured. Test access to verify Tushare Pro data.' : safeMessages.CONFIG_MISSING,
      permissions: [{ id: 'realtime', label: 'Real-time data', granted: false }],
    };
  }

  /** The service owns request caching. Invalidate all readers of this generation. */
  clear() {
    this.generation.abort();
    this.generation = new AbortController();
  }

  private async run<T>(signal: AbortSignal | undefined, read: (query: Query) => Promise<T>): Promise<T> {
    const active = signal ? AbortSignal.any([signal, this.generation.signal]) : this.generation.signal;
    try {
      active.throwIfAborted();
      const key = (await this.config.getApiKey())?.trim();
      active.throwIfAborted();
      if (!key) throw failure('CONFIG_MISSING');
      const request = this.config.request ?? requestTushare;
      const result = await read(async (api, params, fields) => {
        active.throwIfAborted();
        const rows = await request(api, params, fields, key, active);
        active.throwIfAborted();
        if (params.ts_code && rows.some(row => row.ts_code !== params.ts_code)) throw invalid();
        return rows;
      });
      active.throwIfAborted();
      return result;
    } catch (error) {
      throw safeError(error, active);
    }
  }

  async stocks(signal?: AbortSignal): Promise<TushareStock[]> {
    return this.run(signal, async query => {
      const rows = await query('stock_basic', { list_status: 'L' }, stockFields);
      const directory = new Map<string, TushareStock>();
      for (const row of rows) {
        if (isMainlandStockSymbol(row.ts_code)) directory.set(row.ts_code, stock(row));
      }
      if (!directory.size) throw empty();
      return [...directory.values()];
    });
  }

  async moneyflow(symbol: string, signal?: AbortSignal): Promise<TushareMoneyflow> {
    if (!isMainlandStockSymbol(symbol)) throw unsupported();
    return this.run(signal, async query => {
      const rows = await query('moneyflow', { ts_code: symbol, limit: 1 }, flowFields);
      const [timestamp, row] = tradeRows(rows).at(-1)!;
      return {
        symbol, source: 'tushare', timestamp,
        // Tushare's L2 net figure is independent of the four order-size subtotals.
        netAmount: required(row.net_mf_amount, 10_000),
        grades: grades.map(([key, size]) => ({
          size,
          buy: required(row[`buy_${key}_amount`], 10_000),
          sell: required(row[`sell_${key}_amount`], 10_000),
        })),
      };
    });
  }

  private async profile(query: Query, symbol: string): Promise<StaticInfo> {
    let item = await this.config.lookupStock?.(symbol);
    if (!item) {
      const rows = await query('stock_basic', { list_status: 'L', ts_code: symbol }, stockFields);
      if (!rows.length) throw empty();
      item = stock(rows[0]);
    }
    if (item.symbol !== symbol || !item.name) throw invalid();
    const { name, industry, area, listDate } = item;
    return {
      source: 'tushare', symbol, name, industry, area, listDate,
      currency: 'CNY', exchange: symbol.endsWith('.SH') ? 'SSE' : 'SZSE',
    };
  }

  async execute<T>(capabilityId: CapabilityId, input: unknown, signal?: AbortSignal): Promise<ProviderResult<T>> {
    try {
      signal?.throwIfAborted();
      if (!capabilities.includes(capabilityId)) throw unsupported();
      const { symbol, instrumentId, input: options } = bind(input);
      const success = (data: unknown, timestamp?: number): ProviderResult<T> => stampProviderResult({
        ok: true, data: data as T,
        provenance: {
          providerId: this.id, providerName: this.name, fetchedAt: Date.now(),
          delayed: true, stale: false, ...(timestamp !== undefined ? { marketTime: timestamp * 1000 } : {}),
        },
      }, instrumentId);
      if (capabilityId === 'market.capitalFlow') {
        const flow = capitalFlow(await this.moneyflow(symbol, signal));
        return success(flow, flow.timestamp);
      }
      return await this.run(signal, async query => {
        switch (capabilityId) {
          case 'market.quote': {
            const data = quote(symbol, await query('daily', { ts_code: symbol, limit: 300 }, dailyFields));
            return success(data, data.timestamp);
          }
          case 'market.kline': {
            const data = await klines(query, symbol, options);
            return success(data, data.at(-1)?.timestamp);
          }
          case 'company.profile':
            return success(await this.profile(query, symbol));
          case 'company.valuation': {
            const data = valuation(symbol, await query('daily_basic', { ts_code: symbol, limit: 1 }, basicFields));
            return success(data, data.timestamp);
          }
          case 'company.financials': {
            const data = await financials(query, symbol, options);
            const periods = Object.values(data.statements).flatMap(statement =>
              statement.indicators.flatMap(group => group.accounts.map(account => account.values[0].fpEnd)));
            return success(data, Math.max(...periods));
          }
          default: throw unsupported();
        }
      });
    } catch (error) {
      const { code, message } = safeError(error, signal);
      return { ok: false, error: { code, message } };
    }
  }
}
