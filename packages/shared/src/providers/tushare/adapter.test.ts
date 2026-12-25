import { describe, expect, test } from 'bun:test';
import type { CapitalFlow, FinancialReport, Kline, Quote } from '@finagent/core';
import { createCodeError } from '../../agent/errors.ts';
import { TushareFinancialDataProvider, type TushareConfig } from './adapter.ts';

const symbol = '600000.SH';
const day = {
  ts_code: symbol, trade_date: '20250103', open: 10, close: '11', high: 12, low: 9,
  pre_close: '10', change: 1, pct_chg: 10, vol: '1.01',
};
const snapshot = Date.parse('2025-01-03T15:00:00+08:00') / 1000;
const company = { ts_code: symbol, name: '示例', industry: '制造', area: '上海', list_date: '20160229' };

function fixture(request: NonNullable<TushareConfig['request']>, config: Partial<TushareConfig> = {}) {
  const calls: Array<{ api: string; params: Record<string, string | number>; fields: string[] }> = [];
  const provider = new TushareFinancialDataProvider({
    getApiKey: async () => 'offline',
    request: (api, params, fields, key, signal) => {
      calls.push({ api, params, fields });
      return request(api, params, fields, key, signal);
    },
    ...config,
  });
  return { provider, calls };
}

describe('Tushare provider contracts', () => {
  test('declares only CN EOD data, never probes in status and handles absent credentials safely', async () => {
    const { provider, calls } = fixture(async () => [], { getApiKey: async () => undefined });
    expect(provider.capabilities()).toEqual([
      'market.quote', 'market.kline', 'company.profile', 'company.valuation', 'company.financials', 'market.capitalFlow',
    ]);
    expect(provider.markets().map(market => market.id)).toEqual(['CN']);
    expect(await provider.status()).toMatchObject({ status: 'not-connected', diagnostic: 'missing-credential' });
    expect(await provider.execute('market.quote', { symbol })).toMatchObject({ ok: false, error: { code: 'CONFIG_MISSING' } });
    await expect(provider.stocks()).rejects.toMatchObject({ code: 'CONFIG_MISSING' });
    expect(calls).toHaveLength(0);
  });

  test('rejects foreign markets, indexes, invalid periods and intraday requests before transport', async () => {
    const { provider, calls } = fixture(async () => []);
    expect((await provider.status()).permissions).toEqual([expect.objectContaining({ granted: false })]);
    for (const value of ['000001.SH', '600000.SZ', 'AAPL.US', '123456.BJ', '900901.SH', '510300.SH', '399001.SZ']) {
      expect(await provider.execute('market.quote', { symbol: value })).toMatchObject({ error: { code: 'UNSUPPORTED_CAPABILITY' } });
    }
    for (const period of ['1m', '5m', '15m', '1h']) {
      expect(await provider.execute('market.kline', { symbol, period })).toMatchObject({ error: { code: 'UNSUPPORTED_CAPABILITY' } });
    }
    for (const limit of [0, -1, 1.5, 1001, NaN]) {
      expect(await provider.execute('market.kline', { symbol, limit })).toMatchObject({ error: { code: 'INVALID_INPUT' } });
    }
    expect(await provider.execute('market.intraday', { symbol })).toMatchObject({ error: { code: 'UNSUPPORTED_CAPABILITY' } });
    expect(await provider.execute('company.financials', { symbol, report: 'ttm' })).toMatchObject({ error: { code: 'INVALID_INPUT' } });
    expect(calls).toHaveLength(0);
  });

  test('binds CN equities with or without a provider alias and stamps canonical identity', async () => {
    const { provider } = fixture(async () => [day]);
    const instrument = { market: 'CN', assetType: 'equity', symbol: '600000', instrumentId: 'XSHG:600000', providerAliases: [] };
    const aliases = [{ providerId: 'tushare', symbol }];
    for (const item of [instrument, { ...instrument, symbol: 'alias', providerAliases: aliases }]) {
      expect(provider.supportsInput({ instrument: item })).toBe(true);
      expect(await provider.execute('market.quote', { instrument: item })).toMatchObject({
        ok: true, data: { symbol, instrumentId: instrument.instrumentId }, provenance: { instrumentId: instrument.instrumentId },
      });
    }
    for (const item of [{ ...instrument, market: 'US' }, { ...instrument, assetType: 'index' }]) {
      expect(provider.supportsInput({ instrument: item, symbol })).toBe(false);
      expect(await provider.execute('market.quote', { instrument: item, symbol })).toMatchObject({ error: { code: 'UNSUPPORTED_CAPABILITY' } });
    }
  });

  test('propagates cancellation, drops a late result after clear and allows a new generation', async () => {
    const signals: AbortSignal[] = [];
    const { provider } = fixture(async (_api, _params, _fields, _key, signal) => {
      signals.push(signal!);
      if (signals.length === 1) provider.clear();
      return [day];
    });
    expect(await provider.execute('market.quote', { symbol }, AbortSignal.abort())).toMatchObject({ error: { code: 'ABORTED' } });
    expect(await provider.execute('market.quote', { symbol })).toMatchObject({ error: { code: 'ABORTED' } });
    expect(await provider.execute('market.quote', { symbol })).toMatchObject({ ok: true });
    expect(signals.map(signal => signal.aborted)).toEqual([true, false]);
  });

  test('a reset during configuration lookup prevents the previous reader from starting a request', async () => {
    let resume!: (value: string) => void;
    const { provider, calls } = fixture(async () => [day], {
      getApiKey: () => new Promise<string>(resolve => { resume = resolve; }),
    });
    const pending = provider.execute('market.quote', { symbol });
    provider.clear();
    resume('offline');
    expect(await pending).toMatchObject({ error: { code: 'ABORTED' } });
    expect(calls).toHaveLength(0);
  });

  test('rejects empty or malformed snapshots without manufacturing zeros or a current date', async () => {
    const { provider } = fixture(async () => []);
    expect(await provider.execute('market.quote', { symbol })).toMatchObject({ error: { code: 'NO_DATA' } });
    for (const patch of [{ trade_date: '20240230' }, { close: null }, { high: '' }, { vol: 'NaN' }, { ts_code: '000001.SZ' }]) {
      const { provider } = fixture(async () => [{ ...day, ...patch }]);
      expect(await provider.execute('market.quote', { symbol })).toMatchObject({ error: { code: 'PARSE_FAILURE' } });
    }
  });
});

describe('Tushare EOD data', () => {
  test('uses latest unadjusted close, regular-session shares, and the Shanghai close in seconds', async () => {
    const { provider, calls } = fixture(async () => [day, { ...day, trade_date: '20250102', close: 9 }]);
    const result = await provider.execute<Quote>('market.quote', { symbol: ' 600000.sh ' });
    expect(result).toMatchObject({
      ok: true,
      data: { source: 'tushare', symbol, timestamp: snapshot, volume: 101, lastPrice: 11, prevClose: 10, change: 1, changePercent: 10 },
      provenance: { providerId: 'tushare', providerName: 'Tushare Pro', delayed: true, marketTime: snapshot * 1000 },
    });
    expect(calls[0]).toMatchObject({ api: 'daily', params: { ts_code: symbol, limit: 300 } });
    expect(JSON.stringify(result)).not.toContain('offline');
  });

  test('sorts bars, deduplicates dates and aggregates across calendar years without filling closed days', async () => {
    const yearEnd = { ...day, trade_date: '20241231', open: 9, low: 8, high: 13, vol: '2' };
    const previous = { ...day, trade_date: '20241227', open: 11, low: 7, high: 14, vol: 3 };
    const { provider } = fixture(async () => [day, yearEnd, previous, yearEnd]);
    const bars = async (period: string, limit = 2) => {
      const result = await provider.execute<Kline[]>('market.kline', { symbol, period, limit });
      if (!result.ok) throw result.error;
      return result.data;
    };
    expect((await bars('1d')).map(bar => bar.volume)).toEqual([200, 101]);
    expect(await bars('1w', 1)).toEqual([
      { source: 'tushare', symbol, timestamp: snapshot, open: 9, close: 11, high: 13, low: 8, volume: 301 },
    ]);
    const monthly = await bars('1M');
    expect(monthly.map(bar => bar.volume)).toEqual([500, 101]);
    expect(monthly[0]).toMatchObject({ open: 11, high: 14, low: 7, timestamp: Date.parse('2024-12-31T07:00:00Z') / 1000 });
    expect(await bars('1mo')).toEqual(monthly);
  });

  test('normalizes valuation multiples, TTM yield in percent and market value in CNY', async () => {
    const { provider } = fixture(async () => [{
      ts_code: symbol, trade_date: day.trade_date, pe: null, pe_ttm: '9.5', ps_ttm: 1.4, pb: 0,
      dv_ttm: 3.2, total_mv: 61.12, circ_mv: 51.21, turnover_rate: '2.35', volume_ratio: '1.1',
    }]);
    expect(await provider.execute('company.valuation', { symbol })).toMatchObject({
      ok: true,
      data: {
        source: 'tushare', symbol, timestamp: snapshot, pe: undefined, peTtm: 9.5, psTtm: 1.4, pb: 0, dpsRate: 3.2,
        turnoverRate: 2.35, volumeRatio: 1.1, totalMarketValue: 611200, circulatingMarketValue: 512100,
      },
      provenance: { marketTime: snapshot * 1000 },
    });
  });

  test('refuses conflicting daily rows for one date in either order', async () => {
    const other = { ...day, close: 12 };
    const earlier = { ...day, trade_date: '20250102' };
    for (const rows of [[day, other], [other, day], [earlier, day, other], [other, earlier, day]]) {
      const { provider } = fixture(async () => rows);
      expect(await provider.execute('market.quote', { symbol })).toMatchObject({ ok: false, error: { code: 'PARSE_FAILURE' } });
      for (const period of ['1d', '1w', '1M']) {
        expect(await provider.execute('market.kline', { symbol, period })).toMatchObject({ ok: false, error: { code: 'PARSE_FAILURE' } });
      }
    }
  });

  test('a conflict only fails the reads that use the conflicting value', async () => {
    const latest = { ...day, trade_date: '20250106' };
    for (const pair of [[day, { ...day, close: 12 }], [{ ...day, close: 12 }, day]]) {
      const { provider } = fixture(async () => [...pair, latest]);
      expect(await provider.execute<Quote>('market.quote', { symbol })).toMatchObject({ ok: true, data: { lastPrice: 11 } });
      expect(await provider.execute<Kline[]>('market.kline', { symbol, count: 1 })).toMatchObject({ ok: true, data: [{ close: 11 }] });
      expect(await provider.execute('market.kline', { symbol, count: 2 })).toMatchObject({ error: { code: 'PARSE_FAILURE' } });
    }
    for (const pair of [[day, { ...day, pre_close: 9 }], [{ ...day, pre_close: 9 }, day]]) {
      const { provider } = fixture(async () => pair);
      expect(await provider.execute('market.quote', { symbol })).toMatchObject({ error: { code: 'PARSE_FAILURE' } });
      expect(await provider.execute<Kline[]>('market.kline', { symbol })).toMatchObject({ ok: true, data: [{ close: 11 }] });
    }
  });

  test('merges numerically equal daily rows once and lets no blank replace a value', async () => {
    const equal = { ...day, close: 11, open: '10.0', vol: 1.01 };
    const blank = { ...day, vol: null, change: '', pct_chg: undefined };
    const next = { ...day, trade_date: '20250106' };
    for (const rows of [[day, equal, blank, next], [next, blank, equal, day]]) {
      const { provider } = fixture(async () => rows);
      for (const period of ['1d', '1w', '1M']) {
        const result = await provider.execute<Kline[]>('market.kline', { symbol, period });
        expect(result.ok && result.data.map(bar => [bar.close, bar.volume])).toEqual(
          period === '1M' ? [[11, 202]] : [[11, 101], [11, 101]]);
      }
    }
    for (const rows of [[day, blank], [blank, day]]) {
      const { provider } = fixture(async () => rows);
      expect(await provider.execute<Quote>('market.quote', { symbol })).toMatchObject({
        ok: true, data: { lastPrice: 11, change: 1, changePercent: 10, volume: 101 },
      });
    }
    // A real zero is a value, so it still conflicts with a trading volume.
    const { provider } = fixture(async () => [day, { ...day, vol: 0 }]);
    expect(await provider.execute('market.kline', { symbol })).toMatchObject({ error: { code: 'PARSE_FAILURE' } });
  });

  test('walks back beyond the daily limit using the day before the first trading date', async () => {
    const weekdays = Array.from({ length: 6000 }, (_, i) => {
      const date = new Date(Date.UTC(2000, 0, 3 + i + 2 * Math.floor(i / 5)));
      return { ...day, trade_date: date.toISOString().slice(0, 10).replaceAll('-', '') };
    });
    const { provider, calls } = fixture(async (_api, params) =>
      params.end_date ? [{ ...day, trade_date: '19991231', vol: 7 }] : weekdays);
    const result = await provider.execute<Kline[]>('market.kline', { symbol, period: '1M', count: 300 });
    expect(calls.map(call => call.params)).toEqual([
      { ts_code: symbol, limit: 6000 },
      { ts_code: symbol, limit: 900, end_date: '20000102' },
    ]);
    if (!result.ok) throw result.error;
    expect(result.data[0]).toMatchObject({ timestamp: Date.parse('1999-12-31T07:00:00Z') / 1000, volume: 700 });
  });

  test('keeps the four published size buckets, folds the top two for the shared contract and retains the independent net', async () => {
    const flow = {
      ts_code: symbol, trade_date: day.trade_date, net_mf_amount: '-2.5',
      buy_sm_amount: 1.13, sell_sm_amount: 0, buy_md_amount: 2, sell_md_amount: 3,
      buy_lg_amount: 4, sell_lg_amount: 5, buy_elg_amount: 6, sell_elg_amount: 7,
    };
    const { provider } = fixture(async () => [flow]);
    expect(await provider.moneyflow(symbol)).toEqual({
      symbol, source: 'tushare', timestamp: snapshot, netAmount: -25000,
      grades: [
        { size: 'small', buy: 11300, sell: 0 },
        { size: 'medium', buy: 20000, sell: 30000 },
        { size: 'large', buy: 40000, sell: 50000 },
        { size: 'extraLarge', buy: 60000, sell: 70000 },
      ],
    });
    expect(await provider.execute<CapitalFlow>('market.capitalFlow', { symbol })).toMatchObject({
      data: {
        source: 'tushare', netAmount: -25000,
        capitalIn: { small: 11300, medium: 20000, large: 100000 }, capitalOut: { small: 0, medium: 30000, large: 120000 },
      },
      provenance: { marketTime: snapshot * 1000 },
    });
    const partial = fixture(async () => [{ ...flow, net_mf_amount: null }]);
    await expect(partial.provider.moneyflow(symbol)).rejects.toMatchObject({ code: 'PARSE_FAILURE' });
  });

  test('queries only the requested profile, or reads the local directory without downloading stocks', async () => {
    const { provider, calls } = fixture(async () => [company]);
    expect(await provider.execute('company.profile', { symbol })).toMatchObject({
      data: { source: 'tushare', symbol, name: company.name, industry: company.industry, area: company.area, exchange: 'SSE', currency: 'CNY', listDate: '2016-02-29' },
    });
    expect(calls).toHaveLength(1);
    expect(calls[0]).toMatchObject({ api: 'stock_basic', params: { ts_code: symbol, list_status: 'L' } });
    const local = fixture(async () => [], { lookupStock: async symbol => ({ symbol, name: '目录名称' }) });
    expect(await local.provider.execute('company.profile', { symbol: '000001.SZ' })).toMatchObject({
      data: { name: '目录名称', exchange: 'SZSE' },
    });
    expect(local.calls).toHaveLength(0);
  });

  test('manual directory refresh excludes non-mainland listings, duplicates and unwanted fields', async () => {
    const { provider, calls } = fixture(async () => [
      company, { ...company, name: 'XD示例科', fullname: ' 示例科技股份有限公司 ', extra: 'ignored' },
      { ...company, ts_code: '000001.SZ', fullname: null }, { ...company, ts_code: '920001.BJ' },
    ]);
    const list = await provider.stocks();
    expect(list.map(item => item.symbol)).toEqual([symbol, '000001.SZ']);
    expect(calls[0].fields).toContain('fullname');
    expect(list[0]).toMatchObject({ name: 'XD示例科', fullName: '示例科技股份有限公司' });
    expect(list[1].fullName).toBeUndefined();
    expect(list[0]).not.toHaveProperty('extra');
    expect(calls[0].params).toEqual({ list_status: 'L' });
  });
});

describe('Tushare consolidated statements', () => {
  const quarter = {
    ts_code: symbol, report_type: '1', update_flag: '1', end_date: '20250331', ann_date: '20250419', f_ann_date: '20250420',
  };
  const numbers = {
    income: { total_revenue: 130, revenue: '125', operate_profit: null, n_income: 0, n_income_attr_p: -4 },
    balancesheet: { total_assets: '5500', total_liab: 3000, total_hldr_eqy_inc_min_int: 2500 },
    cashflow: { n_cashflow_act: '22.5', n_cashflow_inv_act: -4, n_cash_flows_fnc_act: 6, c_cash_equ_end_period: 40 },
  };

  test('preserves CNY, actual disclosure date, nils, signed and zero values for all three statements', async () => {
    const { provider, calls } = fixture(async api => [{ ...quarter, ...numbers[api as keyof typeof numbers] }]);
    const result = await provider.execute<FinancialReport>('company.financials', { symbol });
    if (!result.ok) throw result.error;
    expect(calls.map(call => call.api)).toEqual(['income', 'balancesheet', 'cashflow']);
    expect(result.data).toMatchObject({ symbol, report: 'qf', source: 'tushare' });
    const { IS, BS, CF } = result.data.statements;
    const income = IS!.indicators[0];
    expect(income.currency).toBe('CNY');
    expect(income.periods).toEqual(['Q1 2025']);
    expect(income.accounts.map(account => account.field)).toEqual([
      'TotalRevenue', 'OperatingRevenue', 'NetProfit', 'NetProfitToParent',
    ]);
    expect(income.accounts.map(account => account.values[0].value)).toEqual([130, 125, 0, -4]);
    expect(income.accounts[1].values[0]).toMatchObject({
      period: 'Q1 2025', year: 2025, value: 125,
      fpEnd: Date.parse('2025-03-31') / 1000, announcedAt: Date.parse('2025-04-20') / 1000,
    });
    expect(result.provenance.marketTime).toBe(Date.parse('2025-03-31'));
    expect(BS!.indicators[0].accounts[0]).toMatchObject({ field: 'TotalAssets', values: [{ value: 5500 }] });
    expect(CF!.indicators[0].accounts.map(account => account.values[0].value)).toEqual([22.5, -4, 6, 40]);
  });

  test('requests contract liabilities and sales receipts without filling gaps or dropping zero amounts', async () => {
    const { provider, calls } = fixture(async api => [
      { ...quarter, ...numbers[api as keyof typeof numbers], contract_liab: '0', c_fr_sale_sg: '82.35' },
      { ...quarter, end_date: '20241231', contract_liab: null, c_fr_sale_sg: ' ' },
      { ...quarter, end_date: '20240331', contract_liab: '14.52', c_fr_sale_sg: 0 },
    ]);
    const result = await provider.execute<FinancialReport>('company.financials', { symbol });
    if (!result.ok) throw result.error;
    expect(calls.find(call => call.api === 'balancesheet')!.fields.at(-1)).toBe('contract_liab');
    expect(calls.find(call => call.api === 'cashflow')!.fields.at(-1)).toBe('c_fr_sale_sg');
    const { BS, CF } = result.data.statements;
    expect(BS!.indicators[0].accounts.at(-1)).toMatchObject({
      field: 'ContractLiabilities', name: '合同负债',
      values: [{ period: 'Q1 2025', value: 0, yoy: '-100' }, { period: 'Q1 2024', value: 14.52 }],
    });
    expect(CF!.indicators[0].accounts.at(-1)).toMatchObject({
      field: 'CashReceivedFromSales', name: '销售商品、提供劳务收到的现金',
      values: [{ period: 'Q1 2025', value: 82.35, yoy: undefined }, { period: 'Q1 2024', value: 0 }],
    });
  });

  test('deduplicates corrected periods before extracting accounts, excludes parent-only and single-quarter rows, and compares like periods', async () => {
    const { provider, calls } = fixture(async () => [
      { ...quarter, update_flag: '0', revenue: 2, total_profit: 3 },
      { ...quarter, end_date: '20241231', ann_date: '20250301', f_ann_date: null, revenue: 380 },
      { ...quarter, revenue: 120 },
      { ...quarter, f_ann_date: '20250421', revenue: 125 },
      { ...quarter, end_date: '20240331', report_type: '4', revenue: 100 },
      ...['2', '3', '5', '6', '7'].map(report_type => ({ ...quarter, report_type, f_ann_date: '20250425', revenue: 999 })),
    ]);
    const result = await provider.execute<FinancialReport>('company.financials', { symbol, kind: 'IS' });
    if (!result.ok) throw result.error;
    expect(calls.map(call => call.api)).toEqual(['income']);
    expect(Object.keys(result.data.statements)).toEqual(['IS']);
    const accounts = result.data.statements.IS!.indicators[0].accounts;
    expect(accounts).toHaveLength(1);
    expect(accounts[0].values.map(item => item.value)).toEqual([125, 380, 100]);
    expect(accounts[0].values[0].yoy).toBe('25');
    expect(accounts[0].values[1].announcedAt).toBe(Date.parse('2025-03-01') / 1000);
  });

  test('applies requested fiscal period and statement filters', async () => {
    const { provider, calls } = fixture(async () =>
      ['0331', '0630', '0930', '1231'].map((suffix, index) =>
        ({ ...quarter, end_date: '2024' + suffix, total_assets: 100 + index })));
    for (const [report, expected] of [['q1', 100], ['saf', 101], ['3q', 102], ['af', 103]] as const) {
      const result = await provider.execute<FinancialReport>('company.financials', { symbol, kind: 'BS', report });
      if (!result.ok) throw result.error;
      expect(result.data.statements.BS!.indicators[0].accounts[0].values.map(entry => entry.value)).toEqual([expected]);
    }
    expect(calls.every(call => call.api === 'balancesheet')).toBe(true);
  });

  test('a missing or denied statement never looks like a successful complete report', async () => {
    for (const code of ['NO_DATA', 'PERMISSION_DENIED']) {
      const { provider } = fixture(async api => {
        if (api === 'cashflow') {
          if (code === 'NO_DATA') return [];
          throw createCodeError(code, 'untrusted vendor response');
        }
        return [{ ...quarter, ...numbers[api as keyof typeof numbers] }];
      });
      const result = await provider.execute('company.financials', { symbol });
      expect(result).toMatchObject({ ok: false, error: { code } });
      expect(JSON.stringify(result)).not.toContain('untrusted');
    }
  });

  test('passes stable error codes without exposing exception text in directory or provider responses', async () => {
    for (const code of ['AUTH_EXPIRED', 'RATE_LIMITED', 'TUSHARE_STORAGE', 'TUSHARE_DISABLED', 'NETWORK_ERROR', 'TIMEOUT']) {
      const { provider } = fixture(async () => { throw createCodeError(code, 'private details'); });
      const result = await provider.execute('market.quote', { symbol });
      expect(result).toMatchObject({ ok: false, error: { code } });
      expect(JSON.stringify(result)).not.toContain('private details');
      await expect(provider.stocks()).rejects.toMatchObject({ code });
    }
    const { provider } = fixture(async () => [], { getApiKey: async () => { throw new Error('private details'); } });
    expect(JSON.stringify(await provider.execute('market.quote', { symbol }))).not.toContain('private details');
  });
});
