import {
  isMainlandStockSymbol, type CapabilityId, type Quote, type TushareStatus, type TushareStocks,
} from '@finagent/core';
import type { FinancialReport } from '@finagent/core/market-data';
import { z } from 'zod';
import { createCodeError } from '../../agent/errors.ts';
import type { NoticeQuery } from '../../filings/sources.ts';
import { isRecord } from '../../guards.ts';
import type { JsonFileStore } from '../../storage/json-file-store.ts';
import { withWriteLock } from '../../storage/write-lock.ts';
import { TushareFinancialDataProvider } from './adapter.ts';
import { requestTushare } from './transport.ts';

interface Vault {
  getCredential(key: string): Promise<string | undefined>;
  setCredential(key: string, value: string): Promise<void>;
  removeCredential(key: string): Promise<void>;
}

const preference = 'preferences.json';
const directory = 'stocks.json';
const stockList = z.object({
  updatedAt: z.number().int().positive().nullable(),
  items: z.array(z.object({
    symbol: z.string().refine(isMainlandStockSymbol),
    name: z.string().min(1).max(100),
    fullName: z.string().min(1).max(256).optional(),
    industry: z.string().optional(), area: z.string().optional(), listDate: z.string().optional(),
  })).max(15000),
});
const storageError = (): never => { throw createCodeError('TUSHARE_STORAGE', 'Tushare Pro local storage unavailable'); };
const invalid = () => createCodeError('INVALID_INPUT', 'Invalid Tushare Pro request');
const cancelled = () => createCodeError('ABORTED', 'Tushare Pro request cancelled');

type Rows = Awaited<ReturnType<typeof requestTushare>>;

/** A dedicated vault and a market-specific route. No account or model credentials are available here. */
export class TushareService {
  private readonly provider: TushareFinancialDataProvider;
  private readonly pending = new Map<string, Promise<Rows>>();
  private readonly cooldown = new Map<string, { until: number; code: string }>();
  private readonly recent = new Map<string, { until: number; rows: Rows }>();
  private catalog?: TushareStocks;
  private lifetime = new AbortController();
  private disposed = false;

  constructor(
    private readonly store: JsonFileStore,
    private readonly vault: Vault,
    private readonly resetMarketCache: () => void,
    private readonly request = requestTushare,
    private readonly now = Date.now,
  ) {
    this.provider = new TushareFinancialDataProvider({
      getApiKey: async () => {
        await this.requireEnabled();
        return this.vault.getCredential('tushare').catch(storageError);
      },
      request: (...args) => this.query(...args),
      lookupStock: async symbol => (await this.list()).items.find(item => item.symbol === symbol),
    });
  }

  private locked<T>(fn: () => Promise<T>) {
    return withWriteLock(this.store.resolve(preference), fn);
  }

  private async readStatus(): Promise<TushareStatus> {
    const state = await this.store.read<unknown>(preference, { configured: false, enabled: false }).catch(storageError);
    if (!isRecord(state) || typeof state.enabled !== 'boolean' || typeof state.configured !== 'boolean') return storageError();
    return { enabled: state.enabled && state.configured, configured: state.configured };
  }

  status() {
    return this.locked(() => this.readStatus());
  }

  private async requireEnabled() {
    const state = await this.status();
    if (this.disposed || !state.enabled) throw createCodeError('TUSHARE_DISABLED', 'Enable Tushare Pro in Connections');
  }

  private reset() {
    this.lifetime.abort();
    this.lifetime = new AbortController();
    this.provider.clear();
    this.pending.clear();
    this.recent.clear();
    this.cooldown.clear();
    this.resetMarketCache();
  }

  setToken(value: unknown) {
    return this.locked(async () => {
      if (value !== null && (typeof value !== 'string' || !/^[!-~]{1,512}$/.test(value.trim()))) throw invalid();
      const previous = await this.readStatus();
      this.reset();
      // Disable first so an interrupted rotation can never resume polling.
      await this.store.write(preference, { ...previous, enabled: false }).catch(storageError);
      if (value === null) await this.vault.removeCredential('tushare').catch(storageError);
      else await this.vault.setCredential('tushare', value.trim()).catch(storageError);
      const state = { configured: value !== null, enabled: false };
      await this.store.write(preference, state).catch(storageError);
      return state;
    });
  }

  setEnabled(enabled: unknown) {
    return this.locked(async () => {
      if (typeof enabled !== 'boolean') throw invalid();
      const state = await this.readStatus();
      if (enabled && (!state.configured || !(await this.vault.getCredential('tushare').catch(storageError)))) {
        throw createCodeError('CONFIG_MISSING', 'Configure Tushare Pro first');
      }
      if (state.enabled === enabled) {
        if (!enabled) this.reset(); // An explicit disable also cancels a pending connection test.
        return state;
      }
      return this.writeEnabled(state, enabled);
    });
  }

  private async writeEnabled(state: TushareStatus, enabled: boolean) {
    this.reset();
    const next = { ...state, enabled };
    await this.store.write(preference, next).catch(storageError);
    return next;
  }

  /** Keep all other markets and unsupported capabilities on the existing provider chain. */
  async route(id: CapabilityId, input: unknown) {
    if (!this.provider.capabilities().includes(id) || !this.provider.supportsInput(input)) return;
    if (this.disposed || !(await this.status()).enabled) return;
    return this.provider;
  }

  async test(): Promise<Quote> {
    await this.requireEnabled();
    // An explicit probe verifies the actual transport even if this quote is cached.
    this.recent.clear();
    return this.probe(this.provider);
  }

  /** Test only the saved token. No routing or polling until this exact credential has passed. */
  async testAndEnable() {
    const signal = this.lifetime.signal;
    const token = await this.locked(async () => {
      if (this.disposed || signal.aborted) throw cancelled();
      const state = await this.readStatus();
      if (state.enabled) throw invalid();
      const key = state.configured && await this.vault.getCredential('tushare').catch(storageError);
      if (!key) throw createCodeError('CONFIG_MISSING', 'Configure Tushare Pro first');
      return key;
    });

    // Do not hold the preference lock during I/O. Replacement, removal or disable aborts this generation.
    const probe = new TushareFinancialDataProvider({ getApiKey: async () => token, request: this.request });
    const quote = await this.probe(probe, signal);
    return this.locked(async () => {
      const state = await this.readStatus();
      if (signal.aborted || !state.configured || state.enabled) throw cancelled();
      const current = await this.vault.getCredential('tushare').catch(storageError);
      if (this.disposed || signal.aborted || current !== token) throw cancelled();
      const status = await this.writeEnabled(state, true);
      return { status, quote };
    });
  }

  private async probe(provider: TushareFinancialDataProvider, signal?: AbortSignal): Promise<Quote> {
    const result = await provider.execute<Quote>('market.quote', { symbol: '600519.SH' }, signal);
    if (!result.ok) throw createCodeError(result.error.code, result.error.message);
    return result.data;
  }

  private async list(): Promise<TushareStocks> {
    if (this.catalog) return this.catalog;
    const loaded = await this.store.read<unknown>(directory, { updatedAt: null, items: [] }).catch(storageError);
    const parsed = stockList.safeParse(loaded);
    if (!parsed.success) return storageError();
    return this.catalog ??= parsed.data;
  }

  async stocks(refresh: unknown): Promise<TushareStocks> {
    if (typeof refresh !== 'boolean') throw invalid();
    if (!refresh) return this.list();
    const signal = this.lifetime.signal;
    await this.requireEnabled();
    const items = await this.provider.stocks(signal);
    if (!items.length) throw createCodeError('NO_DATA', 'Empty Tushare Pro stock directory');
    const next = stockList.safeParse({ updatedAt: this.now(), items });
    if (!next.success) throw createCodeError('PARSE_FAILURE', 'Invalid Tushare Pro directory');
    return this.locked(async () => {
      if (signal.aborted) throw cancelled();
      await this.store.write(directory, next.data).catch(storageError);
      this.catalog = next.data;
      this.resetMarketCache();
      return next.data;
    });
  }

  async financials(symbol: unknown, kind: unknown): Promise<FinancialReport> {
    if (!isMainlandStockSymbol(symbol) || typeof kind !== 'string' || !['IS', 'BS', 'CF'].includes(kind)) throw invalid();
    await this.requireEnabled();
    const result = await this.provider.execute<FinancialReport>('company.financials', { symbol, kind });
    if (!result.ok) throw createCodeError(result.error.code, result.error.message);
    return result.data;
  }

  /** On demand only. No free-form endpoint, symbol or field list from the renderer. */
  async reference(symbol: unknown) {
    const index = symbol === '000300.SH';
    if (!index && !isMainlandStockSymbol(symbol)) throw invalid();
    const signal = this.lifetime.signal;
    await this.requireEnabled();
    const token = await this.vault.getCredential('tushare').catch(storageError);
    if (!token || signal.aborted) throw cancelled();
    const field = index ? 'close' : 'adj_factor';
    const rows = await this.query(index ? 'index_daily' : 'adj_factor', { ts_code: symbol, limit: 1000 },
      ['ts_code','trade_date',field],token,signal);
    if (signal.aborted) throw cancelled();
    const result: Record<string,number> = {};
    for (const row of rows) {
      const date = String(row.trade_date).replace(/^(\d{4})(\d{2})(\d{2})$/,'$1-$2-$3');
      const value = row[field];
      if (row.ts_code !== symbol || !z.string().date().safeParse(date).success || result[date] != null ||
          typeof value !== 'number' || !Number.isFinite(value) || value<=0) throw invalid();
      result[date]=value;
    }
    if (!rows.length) throw createCodeError('NO_DATA','No matching data');
    return result;
  }

  async moneyflow(symbol: unknown) {
    if (!isMainlandStockSymbol(symbol)) throw invalid();
    await this.requireEnabled();
    return this.provider.moneyflow(symbol, this.lifetime.signal);
  }

  /** Only the separately authorized filing synchronizer calls this. A fresh
   * announcement window must never reuse the quote cache or an earlier grant. */
  async announcements(input: NoticeQuery, signal: AbortSignal): Promise<Rows> {
    const { symbol, from, through, page } = input;
    const day = z.string().date();
    if (!isMainlandStockSymbol(symbol) || page !== 1 || !day.safeParse(from).success ||
        !day.safeParse(through).success || from > through) throw invalid();
    const active = AbortSignal.any([signal, this.lifetime.signal]);
    if (active.aborted) throw cancelled();
    await this.requireEnabled();
    if (active.aborted) throw cancelled();
    const token = await this.vault.getCredential('tushare').catch(storageError);
    if (active.aborted) throw cancelled();
    if (!token) throw createCodeError('CONFIG_MISSING', 'Configure Tushare Pro first');
    const params: Record<string, string> = { ts_code: symbol };
    if (from === through) params.ann_date = from.replaceAll('-', '');
    else {
      params.start_date = from.replaceAll('-', '');
      params.end_date = through.replaceAll('-', '');
    }
    const rows = await this.request('anns_d', params, ['ts_code', 'ann_date', 'name', 'title', 'url', 'rec_time'], token, active);
    if (active.aborted) throw cancelled();
    return rows;
  }

  private async query(...[api, params, fields, token, signal]: Parameters<typeof requestTushare>): Promise<Rows> {
    const lifetime = this.lifetime.signal;
    if (this.disposed || signal?.aborted) throw cancelled();
    const cooldown = this.cooldown.get(api);
    if (cooldown && this.now() < cooldown.until) throw createCodeError(cooldown.code, 'Tushare Pro access temporarily limited');
    const key = JSON.stringify([api, params, fields]);
    const hit = this.recent.get(key);
    if (hit && this.now() < hit.until) return hit.rows;
    let active = this.pending.get(key);
    if (!active) {
      // Multiple panels share one request. Individual cancellations must not
      // cancel a sibling. Disabling/changing the provider aborts the whole group.
      active = this.request(api, params, fields, token, lifetime).then(rows => {
        if (lifetime.aborted) throw cancelled();
        if (rows.length && api !== 'stock_basic') {
          if (this.recent.size >= 32) this.recent.delete(this.recent.keys().next().value!);
          this.recent.set(key, { rows, until: this.now() + 30_000 });
        }
        return rows;
      }).catch(error => {
        if (lifetime.aborted) throw cancelled();
        if (error?.code === 'PERMISSION_DENIED' || error?.code === 'RATE_LIMITED') {
          this.cooldown.set(api, { code: error.code, until: this.now() + 60_000 });
        }
        throw error;
      }).finally(() => {
        if (!lifetime.aborted) this.pending.delete(key);
      });
      this.pending.set(key, active);
    }
    const rows = await active;
    if (signal?.aborted || lifetime.aborted) throw cancelled();
    return rows;
  }

  dispose() {
    this.disposed = true;
    this.reset();
  }
}
