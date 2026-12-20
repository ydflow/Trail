import { afterEach, expect, test } from 'bun:test';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { MarketDataService } from '../../agent/market-data-service.ts';
import { createCodeError } from '../../agent/errors.ts';
import { createPhaseOneCapabilities } from '../../capabilities/manifests/index.ts';
import { createCompanyFinancialsCapability, createMarketCapitalFlowCapability } from '../../capabilities/manifests/phase-two.ts';
import { extractFinancialMetrics } from '../../screening/strategies.ts';
import { JsonFileStore } from '../../storage/json-file-store.ts';
import { ProviderRouter } from '../router.ts';
import { createRouterFetchers } from '../router-fetchers.ts';
import type { requestTushare } from './transport.ts';
import { TushareService } from './service.ts';

const symbol = '600519.SH';
const stock = { ts_code: symbol, name: '测试公司', industry: '行业', list_date: '20201201' };
const bar = { ts_code: symbol, trade_date: '20261211', open: 2, high: 3, low: 1, close: 2.5, pre_close: 2, vol: 304 };
const dirs: string[] = [];
afterEach(async () => {
  for (const dir of dirs.splice(0)) await rm(dir, { force: true, recursive: true });
});

async function setup() {
  const dir = await mkdtemp(join(tmpdir(), 'trail-ts-test-'));
  dirs.push(dir);
  const keys = new Map<string, string>();
  const vault = {
    async getCredential(id: string) { return keys.get(id); },
    async setCredential(id: string, token: string) { keys.set(id, token); },
    async removeCredential(id: string) { keys.delete(id); },
  };
  const context = {
    calls: [] as string[], resets: 0, time: Date.now(),
    reply: (async api => {
      if (api === 'daily') return [bar];
      if (api === 'daily_basic') return [{ ...bar, pe_ttm: 31.2 }];
      if (api === 'stock_basic') return [stock];
      throw createCodeError('PERMISSION_DENIED', 'restricted');
    }) as typeof requestTushare,
  };
  const store = new JsonFileStore(dir);
  const create = () => new TushareService(store, vault, () => { context.resets++; }, (...args) => {
    context.calls.push(args[0]);
    expect(args[3]).toBe('test-only');
    return context.reply(...args);
  }, () => context.time);
  const service = create();
  const router = new ProviderRouter({ selectExclusive: (id, input) => service.route(id, input) });
  const fetchers = createRouterFetchers(router);
  const enable = async () => {
    await service.setToken('test-only');
    await service.setEnabled(true);
  };
  return { service, context, enable, router, fetchers, keys, vault, store, create };
}

test('reference prices and factors require an enabled connection and a matching symbol', async () => {
  const {service,enable,context} = await setup();
  await expect(service.reference(symbol)).rejects.toMatchObject({code:'TUSHARE_DISABLED'});
  await enable();
  context.reply = async (api,params) => [{ts_code:params.ts_code,trade_date:'20261211',
    [api==='index_daily'?'close':'adj_factor']: 1.23}];
  expect(await service.reference(symbol)).toEqual({'2026-12-11':1.23});
  expect(await service.reference('000300.SH')).toEqual({'2026-12-11':1.23});
  expect(context.calls).toEqual(['adj_factor','index_daily']);
  await expect(service.reference('X.US')).rejects.toMatchObject({code:'INVALID_INPUT'});
  context.reply = async () => [{ts_code:symbol,trade_date:'20261211',adj_factor:1}];
  await expect(service.reference('300750.SZ')).rejects.toMatchObject({code:'INVALID_INPUT'});
  await service.setEnabled(false);
  await expect(service.reference(symbol)).rejects.toMatchObject({code:'TUSHARE_DISABLED'});
});

test('consent and credentials are separate, and changing keys disables the connection', async () => {
  const { service, store, context, keys, create } = await setup();
  expect(await service.status()).toEqual({ configured: false, enabled: false });
  await expect(service.setEnabled(true)).rejects.toMatchObject({ code: 'CONFIG_MISSING' });
  for (const bad of ['', 'a b', {}, 4]) await expect(service.setToken(bad)).rejects.toMatchObject({ code: 'INVALID_INPUT' });
  expect(await service.setToken(' test-only ')).toEqual({ configured: true, enabled: false });
  await expect(service.test()).rejects.toMatchObject({ code: 'TUSHARE_DISABLED' });
  await expect(service.stocks(true)).rejects.toMatchObject({ code: 'TUSHARE_DISABLED' });
  await service.setEnabled(true);
  expect(await create().status()).toEqual({ configured: true, enabled: true });
  expect(await service.setToken('other-test')).toEqual({ configured: true, enabled: false });
  expect(await readFile(store.resolve('preferences.json'), 'utf8')).not.toContain('test');
  expect(await service.setToken(null)).toEqual({ configured: false, enabled: false });
  expect(keys.size).toBe(0);
  expect(context.calls).toEqual([]);
});

test('test and enable checks the replacement token without exposing the route until a valid close arrives', async () => {
  const { service, context, create } = await setup();
  await expect(service.testAndEnable()).rejects.toMatchObject({ code: 'CONFIG_MISSING' });
  await service.setToken('previous');
  await service.setEnabled(true);
  await service.setToken('test-only');
  expect(context.calls).toEqual([]);
  const started = Promise.withResolvers<void>();
  const result = Promise.withResolvers<typeof bar[]>();
  context.reply = async (api, params) => {
    expect(api).toBe('daily');
    expect(params.ts_code).toBe(symbol);
    started.resolve();
    return result.promise;
  };
  const attempt = service.testAndEnable();
  await started.promise;
  expect(await service.route('market.quote', { symbol })).toBeUndefined();
  expect((await create().status()).enabled).toBe(false);
  result.resolve([bar]);
  const activated = await attempt;
  expect(activated).toMatchObject({ status: { enabled: true, configured: true }, quote: { symbol, lastPrice: bar.close } });
  expect(JSON.stringify(activated)).not.toContain('test-only');
  expect((await service.route('market.quote', { symbol }))?.id).toBe('tushare');
  expect(await create().status()).toEqual(activated.status);
  expect(context.calls).toEqual(['daily']);
});

test('bad credentials, empty data and mismatched quotes leave the saved token disabled for retry', async () => {
  const { service, context } = await setup();
  await service.setToken('test-only');
  const retry = context.reply;
  context.reply = async () => { throw createCodeError('AUTH_EXPIRED', 'server echoed test-only'); };
  const error = await service.testAndEnable().catch(e => e);
  expect(error.code).toBe('AUTH_EXPIRED');
  expect(error.message).not.toContain('test-only');
  for (const invalid of [[], [{ ...bar, ts_code: '300750.SZ' }], [{ ...bar, close: null }]]) {
    context.reply = async () => invalid;
    await expect(service.testAndEnable()).rejects.toThrow();
    expect(await service.status()).toEqual({ configured: true, enabled: false });
  }
  context.reply = retry;
  expect((await service.testAndEnable()).status.enabled).toBe(true);
});

test('a probe cannot enable a different credential saved by another service instance', async () => {
  const { service, context, create } = await setup();
  await service.setToken('test-only');
  context.reply = async () => {
    await create().setToken('different-credential');
    return [bar];
  };
  await expect(service.testAndEnable()).rejects.toMatchObject({ code: 'ABORTED' });
  expect(await service.status()).toEqual({ enabled: false, configured: true });
});

for (const action of ['replace', 'remove', 'disable'] as const) {
  test('a late successful connection test cannot undo ' + action, async () => {
    const { service, context, create } = await setup();
    await service.setToken('test-only');
    const started = Promise.withResolvers<AbortSignal>();
    const result = Promise.withResolvers<typeof bar[]>();
    context.reply = async (_api, _params, _fields, _token, signal) => {
      started.resolve(signal!);
      return result.promise;
    };
    const attempt = service.testAndEnable();
    const signal = await started.promise;
    if (action === 'disable') await service.setEnabled(false);
    else await service.setToken(action === 'replace' ? 'replacement' : null);
    expect(signal.aborted).toBe(true);
    result.resolve([bar]);
    await expect(attempt).rejects.toMatchObject({ code: 'ABORTED' });
    expect(await create().status()).toEqual({ configured: action !== 'remove', enabled: false });
  });
}

test('failed encrypted-key writes disable the connection without echoing the failing secret', async () => {
  const { service, vault, enable } = await setup();
  await enable();
  vault.setCredential = async () => { throw new Error('never expose this'); };
  await expect(service.setToken('bad')).rejects.toMatchObject({
    code: 'TUSHARE_STORAGE', message: 'Tushare Pro local storage unavailable',
  });
  expect((await service.status()).enabled).toBe(false);
});

test('only the enabled mainland stock route is claimed, including reconciliation candidates', async () => {
  const { service, context, enable, router } = await setup();
  expect(await service.route('market.quote', { symbol })).toBeUndefined();
  await enable();
  for (const other of ['AAPL.US', '000001.SH', '0700.HK', '600519.SZ', '001234.BJ']) {
    expect(await service.route('market.quote', { symbol: other })).toBeUndefined();
  }
  expect(await service.route('portfolio.summary', { symbol })).toBeUndefined();
  await expect(service.moneyflow('AAPL.US')).rejects.toMatchObject({ code: 'INVALID_INPUT' });
  await expect(service.financials(symbol, ['IS'])).rejects.toMatchObject({ code: 'INVALID_INPUT' });
  await expect(service.stocks('yes')).rejects.toMatchObject({ code: 'INVALID_INPUT' });
  expect(context.calls).toEqual([]);
  const results = await router.executeAll('company.financials', { symbol, kind: 'IS' });
  expect(results).toMatchObject([{ ok: false, error: { code: 'PERMISSION_DENIED' } }]);
  expect(context.calls).toEqual(['income']);
  await service.setEnabled(false);
  expect(await service.route('market.quote', { symbol })).toBeUndefined();
});

test('manual directory survives restart and failed refresh; profiles can reuse cached listings', async () => {
  const { service, enable, create, fetchers, context } = await setup();
  await enable();
  expect((await service.stocks(false)).items).toHaveLength(0);
  const saved = await service.stocks(true);
  expect(saved.items[0]).toMatchObject({ symbol, name: stock.name, listDate: '2020-12-01' });
  expect(await create().stocks(false)).toEqual(saved);
  expect(await fetchers.getStaticInfo(symbol)).toMatchObject({ symbol, name: stock.name, source: 'tushare' });
  expect(context.calls).toEqual(['stock_basic']);
  context.reply = async () => [];
  await expect(service.stocks(true)).rejects.toMatchObject({ code: 'NO_DATA' });
  await service.setEnabled(false);
  expect(await create().stocks(false)).toEqual(saved);
});

test('reads legacy stock directories offline and persists both names on the next manual update', async () => {
  const { store, service, create, context, enable } = await setup();
  const legacy = { updatedAt: 1, items: [{ symbol, name: 'XD示例科' }] };
  await store.write('stocks.json', legacy);
  expect(await service.stocks(false)).toEqual(legacy);
  expect(context.calls).toEqual([]);
  await enable();
  context.reply = async () => [{ ...stock, name: 'XD示例科', fullname: '示例科技股份有限公司' }];
  await service.stocks(true);
  const saved = await create().stocks(false);
  expect(saved.items[0]).toMatchObject({ symbol, name: 'XD示例科', fullName: '示例科技股份有限公司' });
  expect(context.calls).toEqual(['stock_basic']);
});

test('simultaneous quote and K-line calls share a request but testing probes the transport', async () => {
  const { enable, service, fetchers, context } = await setup();
  await enable();
  const [quote, candles] = await Promise.all([fetchers.getQuote(symbol), fetchers.getKline({ symbol, period: '1d', limit: 30 })]);
  expect(quote.lastPrice).toEqual(candles[0]?.close);
  expect(quote.volume).toBe(30400);
  expect(context.calls).toEqual(['daily']);
  expect((await service.test()).lastPrice).toBe(2.5);
  expect(context.calls).toEqual(['daily', 'daily']);
});

test('limited datasets cool down without blocking other endpoints or returning substitute rows', async () => {
  const { service, enable, context } = await setup();
  await enable();
  context.reply = async api => {
    if (api === 'daily') return [bar];
    throw createCodeError('RATE_LIMITED', 'internal message');
  };
  for (let i = 0; i < 2; i++) await expect(service.moneyflow(symbol)).rejects.toMatchObject({ code: 'RATE_LIMITED' });
  expect((await service.test()).lastPrice).toBe(bar.close);
  expect(context.calls).toEqual(['moneyflow', 'daily']);
  context.time += 61_000;
  await expect(service.moneyflow(symbol)).rejects.toMatchObject({ code: 'RATE_LIMITED' });
  expect(context.calls.at(-1)).toBe('moneyflow');
});

test('a late response cannot repopulate a disabled catalog even with a non-cooperative transport', async () => {
  const { service, enable, context } = await setup();
  await enable();
  const started = Promise.withResolvers<AbortSignal>();
  const result = Promise.withResolvers<typeof stock[]>();
  context.reply = async (_api, _params, _fields, _token, signal) => {
    started.resolve(signal!);
    return result.promise;
  };
  const pending = service.stocks(true);
  const signal = await started.promise;
  await service.setEnabled(false);
  expect(signal.aborted).toBe(true);
  result.resolve([stock]);
  await expect(pending).rejects.toMatchObject({ code: 'ABORTED' });
  expect((await service.stocks(false)).items).toEqual([]);
});

test('research retains routed source, daily timestamps, and cumulative periods without false sequential growth', async () => {
  const { fetchers, enable, context } = await setup();
  await enable();
  const prior = context.reply;
  context.reply = async (...args) => {
    if (args[0] === 'income') return ['20260630','20260331'].map((end_date, i) => ({
      ts_code: symbol, report_type: '1', end_date, revenue: 120 - i * 50, ann_date: '20260815',
    }));
    if (args[0] === 'moneyflow') return [{ ...bar, net_mf_amount: 17, ...Object.fromEntries(
      args[2].filter(k => /^(buy|sell)_/.test(k)).map(k => [k, 1]),
    ) }];
    return prior(...args);
  };
  const selected = ['market.quote', 'market.kline', 'company.profile', 'company.valuation'];
  for (const cap of createPhaseOneCapabilities(fetchers).filter(cap => selected.includes(cap.id))) {
    const result = await cap.execute({ symbol });
    expect(result.provenance).toMatchObject({ provider: 'tushare', delayed: true });
  }
  const report = await createCompanyFinancialsCapability(fetchers).execute({ symbol, kind: 'IS' });
  expect(report.provenance.provider).toBe('tushare');
  expect(extractFinancialMetrics({ symbol, evidence: [], financials: report.data }).revenueGrowth).toBeUndefined();
  const flow = await createMarketCapitalFlowCapability(fetchers).execute({ symbol });
  expect(flow.provenance.provider).toBe('tushare');
  expect(flow.data.netAmount).toBe(170000);
});

test('clearing the market cache suppresses stale in-flight writes after a provider switch', async () => {
  const { service, enable } = await setup();
  await enable();
  const fresh = await service.test();
  const slow = Promise.withResolvers<typeof fresh>();
  let count = 0;
  const market = new MarketDataService({ fetchers: { getQuote: async () => ++count === 1 ? slow.promise : fresh } });
  const old = market.getQuote(symbol);
  market.clear();
  expect(await market.getQuote(symbol)).toEqual(fresh);
  slow.resolve({ ...fresh, lastPrice: 99 });
  await old;
  expect(await market.getQuote(symbol)).toEqual(fresh);
  expect(count).toBe(2);
});

test('announcements are scoped, fresh and independent of market result caching', async () => {
  const { service, enable, context } = await setup();
  const query = { symbol, from: '2026-04-24', through: '2026-04-24', page: 1 };
  const request = (args = query) => service.announcements(args, new AbortController().signal);
  await expect(request()).rejects.toMatchObject({ code: 'TUSHARE_DISABLED' });
  await enable();
  for (const patch of [{ symbol: '600519.SZ' }, { from: '2026-02-30' }, { through: '2025-01-01' }, { page: 2 }]) {
    await expect(request({ ...query, ...patch })).rejects.toMatchObject({ code: 'INVALID_INPUT' });
  }
  const params: unknown[] = [];
  context.reply = async (api, input, fields) => {
    expect(api).toBe('anns_d');
    expect(fields).toEqual(['ts_code', 'ann_date', 'name', 'title', 'url', 'rec_time']);
    params.push(input);
    return [{ ts_code: symbol, title: '公告' }];
  };
  await request();
  await request();
  await request({ ...query, through: '2026-04-30' });
  expect(params).toEqual([
    { ts_code: symbol, ann_date: '20260424' },
    { ts_code: symbol, ann_date: '20260424' },
    { ts_code: symbol, start_date: '20260424', end_date: '20260430' },
  ]);
});

test('revocation aborts a running announcements request and fences late replies', async () => {
  const { service, enable, context } = await setup();
  await enable();
  const started = Promise.withResolvers<AbortSignal>();
  const delayed = Promise.withResolvers<Record<string, unknown>[]>();
  context.reply = async (_api, _params, _fields, _token, signal) => {
    started.resolve(signal!);
    return delayed.promise;
  };
  const active = service.announcements({ symbol, from: '2026-01-01', through: '2026-01-01', page: 1 }, new AbortController().signal);
  const signal = await started.promise;
  await service.setToken(null);
  expect(signal.aborted).toBe(true);
  delayed.resolve([{ title: 'late' }]);
  await expect(active).rejects.toMatchObject({ code: 'ABORTED' });
});
