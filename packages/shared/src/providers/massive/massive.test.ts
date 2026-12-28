import { afterEach, describe, expect, it, setSystemTime, spyOn } from 'bun:test'
import type { Kline, ProviderResult, Quote, StaticInfo } from '@finagent/core'
import { DEFAULT_INSTRUMENT_CATALOG } from '@finagent/core'
import { MassiveFinancialDataProvider } from './adapter.ts'
import { TtlCache } from './cache.ts'
import { ProviderRouter } from '../router.ts'
import { createRouterFetchers } from '../router-fetchers.ts'
import { MarketDataService } from '../../agent/market-data-service.ts'
import { createMarketQuoteCapability } from '../../capabilities/manifests/market-quote.ts'

const originalFetch = globalThis.fetch

afterEach(() => {
  globalThis.fetch = originalFetch
  setSystemTime()
})

type FetchResponder = (url: string, init?: RequestInit) => Response

function installFetch(responder: FetchResponder): Array<{ url: string; init?: RequestInit }> {
  const calls: Array<{ url: string; init?: RequestInit }> = []
  globalThis.fetch = (async (input: unknown, init?: RequestInit) => {
    const url = String(input)
    calls.push({ url, init })
    return responder(url, init)
  }) as typeof fetch
  return calls
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  })
}

function makeProvider(
  key: string | undefined,
  cache?: TtlCache<ProviderResult<unknown>>
): MassiveFinancialDataProvider {
  return new MassiveFinancialDataProvider({ getApiKey: async () => key, cache })
}

function snapshotPayload() {
  return {
    status: 'OK',
    ticker: {
      day: { c: 120.4229, h: 121.85, l: 119.9, o: 121.09, v: 42527868 },
      min: { c: 120.4229, t: 1699559040000 },
      prevDay: { c: 120.44, h: 120.69, l: 119.32, o: 119.5, v: 45223491 },
      lastTrade: { p: 120.42, s: 100, t: 1699559040000 },
      todaysChange: -0.0171,
      todaysChangePerc: -0.014,
      updated: 1699559040000000000,
    },
  }
}

describe('MassiveFinancialDataProvider', () => {
  it('declares its identity, market, and capabilities', () => {
    const provider = makeProvider('key')
    expect(provider.id).toBe('massive')
    expect(provider.name).toBe('Massive (Polygon.io)')
    expect(provider.kind).toBe('financial-data')
    expect(provider.markets()).toEqual([{ id: 'US', name: 'United States' }])
    expect(provider.capabilities()).toEqual(['market.quote', 'market.kline', 'company.profile'])
  })

  it('maps a snapshot quote (previous close + last trade) via query-param auth', async () => {
    const calls = installFetch(() => jsonResponse(snapshotPayload()))
    const provider = makeProvider('testkey')
    const result = await provider.execute<Quote>('market.quote', { symbol: 'AAPL.US' })

    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.data).toEqual({
      symbol: 'AAPL.US',
      lastPrice: 120.42,
      change: -0.0171,
      changePercent: -0.014,
      volume: 42527868,
      timestamp: 1699559040,
      high: 121.85,
      low: 119.9,
      open: 121.09,
      prevClose: 120.44,
    })
    expect(result.provenance.providerId).toBe('massive')
    expect(result.provenance.providerName).toBe('Massive (Polygon.io)')
    expect(result.provenance.delayed).toBe(true)
    expect(result.provenance.stale).toBe(false)
    // Quote.timestamp is epoch SECONDS; provenance.marketTime is epoch MS
    // — the magnitude assertion pins the unit conversion.
    expect(result.provenance.marketTime).toBe(1699559040_000)
    expect(result.provenance.marketTime! > 1e12).toBe(true)

    // First attempt uses the documented apiKey query param on the canonical host.
    expect(calls[0].url).toContain('https://api.massive.com')
    expect(calls[0].url).toContain('apiKey=testkey')
    expect(calls[0].url).toContain('/v2/snapshot/locale/us/markets/stocks/tickers/AAPL')
  })

  it('converts a canonical instrument to the Massive ticker and stamps instrumentId', async () => {
    const apple = DEFAULT_INSTRUMENT_CATALOG.find((item) => item.instrumentId === 'XNAS:AAPL')!
    const calls = installFetch(() => jsonResponse(snapshotPayload()))
    const provider = makeProvider('testkey')
    const result = await provider.execute<Quote>('market.quote', { instrument: apple })

    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.data.instrumentId).toBe('XNAS:AAPL')
    expect(result.provenance.instrumentId).toBe('XNAS:AAPL')
    expect(calls[0].url).toContain('/v2/snapshot/locale/us/markets/stocks/tickers/AAPL')
    expect(calls[0].url).not.toContain('AAPL.US')
  })

  it('uses an HTTPS endpoint override without exposing the API key in provider state', async () => {
    const calls = installFetch(() => jsonResponse(snapshotPayload()))
    const provider = new MassiveFinancialDataProvider({
      getApiKey: async () => 'canary-secret-123',
      getEndpoint: async () => 'https://proxy.example.test/',
    })

    const result = await provider.execute<Quote>('market.quote', { symbol: 'AAPL.US' })
    expect(result.ok).toBe(true)
    expect(calls[0].url).toStartWith('https://proxy.example.test/')
    expect(JSON.stringify(await provider.status())).not.toContain('canary-secret-123')
  })

  it('falls back to the previous close when the free tier omits OHLC', async () => {
    installFetch(() =>
      jsonResponse({
        ticker: {
          day: { c: 120.42, v: 1000 },
          prevDay: { c: 120.44 },
          lastTrade: { p: 120.42, t: 1699559040000 },
        },
      })
    )
    const provider = makeProvider('key')
    const result = await provider.execute<Quote>('market.quote', { symbol: 'AAPL.US' })

    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.data.open).toBe(120.44)
    expect(result.data.high).toBe(120.44)
    expect(result.data.low).toBe(120.44)
    expect(result.data.prevClose).toBe(120.44)
    expect(result.data.lastPrice).toBe(120.42)
    expect(result.data.change).toBeCloseTo(-0.02, 5)
  })

  describe('when the snapshot has no market time', () => {
    function payloadWithoutMarketTime() {
      return {
        status: 'OK',
        ticker: {
          day: { c: 188 },
          prevDay: { c: 186 },
        },
      }
    }

    it('keeps the quote timestamp unknown instead of stamping fetch time', async () => {
      installFetch(() => jsonResponse(payloadWithoutMarketTime()))
      const result = await makeProvider('testkey').execute<Quote>('market.quote', { symbol: 'AAPL.US' })

      expect(result.ok).toBe(true)
      if (!result.ok) return
      // No time field in the snapshot: lastTrade.t, min.t and updated are all absent.
      // Trail uses timestamp <= 0 to mean "market time unknown" (see market.quote manifest).
      expect(result.data.timestamp).toBe(0)
      expect(result.provenance.stale).toBe(true)
      expect(result.provenance.marketTime).toBeUndefined()
      // The fetch time is still recorded, and is not presented as the market time.
      expect(result.provenance.fetchedAt).toBeGreaterThan(0)
      // Price fields are still mapped normally.
      expect(result.data.lastPrice).toBe(188)
      expect(result.data.prevClose).toBe(186)
    })

    it('still uses a valid market time when the snapshot supplies one', async () => {
      installFetch(() => jsonResponse(snapshotPayload()))
      const result = await makeProvider('testkey').execute<Quote>('market.quote', { symbol: 'AAPL.US' })

      expect(result.ok).toBe(true)
      if (!result.ok) return
      expect(result.data.timestamp).toBe(1699559040)
      expect(result.provenance.marketTime).toBe(1699559040_000)
      expect(result.provenance.stale).toBe(false)
    })

    it('keeps market.quote stale after Massive provenance is merged', async () => {
      installFetch(() => jsonResponse(payloadWithoutMarketTime()))
      const router = new ProviderRouter()
      router.register(makeProvider('testkey'))
      const capability = createMarketQuoteCapability(createRouterFetchers(router))
      const direct = await makeProvider('testkey').execute<Quote>('market.quote', { symbol: 'AAPL.US' })
      const merged = await capability.execute({ symbol: 'AAPL.US' }, {})

      expect(direct.ok).toBe(true)
      if (!direct.ok) return
      expect(direct.data.timestamp).toBe(0)
      expect(merged.provenance.stale).toBe(true)
      expect(merged.provenance.marketTime).toBeUndefined()
      expect(merged.provenance.providerId).toBe('massive')
    })
  })

  it('maps daily aggregates to ascending Kline[]', async () => {
    installFetch(() =>
      jsonResponse({
        status: 'OK',
        ticker: 'AAPL',
        results: [
          { c: 74.3575, h: 75.145, l: 74.125, o: 74.2875, t: 1578027600000, v: 146535512 },
          { c: 75.0875, h: 75.15, l: 73.7975, o: 74.06, t: 1577941200000, v: 135647456 },
        ],
      })
    )
    const provider = makeProvider('key')
    const result = await provider.execute<Kline[]>('market.kline', { symbol: 'AAPL.US', limit: 100 })

    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.data).toHaveLength(2)
    expect(result.data[0].symbol).toBe('AAPL.US')
    expect(result.data[0].timestamp).toBe(1577941200)
    expect(result.data[0].close).toBe(75.0875)
    expect(result.data[1].timestamp).toBe(1578027600)
    expect(result.data[1].open).toBe(74.2875)
    expect(result.data[1].close).toBe(74.3575)
    expect(result.data[1].volume).toBe(146535512)
    // Kline timestamps are epoch SECONDS; provenance.marketTime is epoch MS
    // The last (most recent) bar is the market time.
    expect(result.provenance.marketTime).toBe(1578027600_000)
    expect(result.provenance.marketTime! > 1e12).toBe(true)
  })

  it('constructs fixed-date weekly and daily kline queries with sufficient lookback and base-aggregate limits', async () => {
    setSystemTime(new Date('2026-06-30T12:00:00Z'))
    const calls = installFetch(() => jsonResponse({ status: 'OK', ticker: 'AAPL', results: [] }))
    const provider = makeProvider('key')

    const weekly = await provider.execute<Kline[]>('market.kline', {
      symbol: 'AAPL.US',
      period: '1w',
      limit: 30,
    })
    expect(weekly.ok).toBe(true)

    const weeklyUrl = new URL(calls[0].url)
    expect(weeklyUrl.pathname).toBe('/v2/aggs/ticker/AAPL/range/1/week/2025-11-18/2026-06-30')
    expect(weeklyUrl.searchParams.get('adjusted')).toBe('true')
    expect(weeklyUrl.searchParams.get('sort')).toBe('desc')
    expect(Number(weeklyUrl.searchParams.get('limit'))).toBe(225)

    const daily = await provider.execute<Kline[]>('market.kline', {
      symbol: 'AAPL.US',
      period: '1d',
      limit: 30,
    })
    expect(daily.ok).toBe(true)

    const dailyUrl = new URL(calls[1].url)
    expect(dailyUrl.pathname).toBe('/v2/aggs/ticker/AAPL/range/1/day/2026-05-01/2026-06-30')
    expect(dailyUrl.searchParams.get('adjusted')).toBe('true')
    expect(dailyUrl.searchParams.get('sort')).toBe('desc')
    expect(Number(dailyUrl.searchParams.get('limit'))).toBe(30)
  })

  it('orders weekly candles chronologically, trims to the most recent requested count, and preserves shorter histories', async () => {
    setSystemTime(new Date('2026-06-30T12:00:00Z'))
    const weekMs = 7 * 24 * 60 * 60 * 1000
    const baseMs = Date.UTC(2026, 4, 25) // 2026-05-25
    // Five weekly bars returned newest-first (sort=desc), exceeding requested limit of 3.
    const fiveBarsDesc = [4, 3, 2, 1, 0].map((i) => ({
      o: 100 + i,
      h: 105 + i,
      l: 95 + i,
      c: 102 + i,
      v: 1000 * (i + 1),
      t: baseMs + i * weekMs,
    }))

    installFetch(() => jsonResponse({ status: 'OK', ticker: 'AAPL', results: fiveBarsDesc }))
    const provider = makeProvider('key')
    const trimmed = await provider.execute<Kline[]>('market.kline', {
      symbol: 'AAPL.US',
      period: '1w',
      limit: 3,
    })

    expect(trimmed.ok).toBe(true)
    if (!trimmed.ok) return
    expect(trimmed.data.map((bar) => bar.timestamp)).toEqual([
      Math.floor((baseMs + 2 * weekMs) / 1000),
      Math.floor((baseMs + 3 * weekMs) / 1000),
      Math.floor((baseMs + 4 * weekMs) / 1000),
    ])
    expect(trimmed.data.map((bar) => bar.close)).toEqual([104, 105, 106])
    expect(trimmed.provenance.marketTime).toBe(baseMs + 4 * weekMs)

    // When upstream history is shorter than requested, return all available candles chronologically.
    const twoBarsDesc = fiveBarsDesc.slice(0, 2)
    installFetch(() => jsonResponse({ status: 'OK', ticker: 'AAPL', results: twoBarsDesc }))
    const shorter = await makeProvider('key').execute<Kline[]>('market.kline', {
      symbol: 'AAPL.US',
      period: '1w',
      limit: 30,
    })

    expect(shorter.ok).toBe(true)
    if (!shorter.ok) return
    expect(shorter.data).toHaveLength(2)
    expect(shorter.data.map((bar) => bar.timestamp)).toEqual([
      Math.floor((baseMs + 3 * weekMs) / 1000),
      Math.floor((baseMs + 4 * weekMs) / 1000),
    ])
    expect(shorter.provenance.marketTime).toBe(baseMs + 4 * weekMs)
  })

  it('maps ticker details to the StaticInfo subset', async () => {
    installFetch(() =>
      jsonResponse({
        count: 1,
        results: {
          ticker: 'AAPL',
          name: 'Apple Inc.',
          market: 'stocks',
          locale: 'us',
          primary_exchange: 'XNAS',
          currency_name: 'usd',
          sic_description: 'Electronic Computers',
          homepage_url: 'https://www.apple.com',
        },
      })
    )
    const provider = makeProvider('key')
    const result = await provider.execute<StaticInfo>('company.profile', { symbol: 'AAPL.US' })

    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.data).toEqual({
      symbol: 'AAPL.US',
      name: 'Apple Inc.',
      exchange: 'XNAS',
      currency: 'usd',
    })
  })

  it('returns CONFIG_MISSING when no API key is configured', async () => {
    const provider = makeProvider(undefined)
    const result = await provider.execute('market.quote', { symbol: 'AAPL.US' })

    expect(result.ok).toBe(false)
    if (result.ok) return
    expect(result.error.code).toBe('CONFIG_MISSING')
    expect(result.error.message).toBe('Add an API key to connect')
  })

  it('returns UNSUPPORTED_CAPABILITY for undeclared capabilities', async () => {
    const provider = makeProvider('key')
    const result = await provider.execute('market.intraday', { symbol: 'AAPL.US' })

    expect(result.ok).toBe(false)
    if (result.ok) return
    expect(result.error.code).toBe('UNSUPPORTED_CAPABILITY')
  })

  it('serves repeated requests from cache (fetch called once)', async () => {
    const calls = installFetch(() => jsonResponse(snapshotPayload()))
    const provider = makeProvider('key')

    const first = await provider.execute<Quote>('market.quote', { symbol: 'AAPL.US' })
    const second = await provider.execute<Quote>('market.quote', { symbol: 'AAPL.US' })

    expect(first.ok).toBe(true)
    expect(second.ok).toBe(true)
    expect(calls).toHaveLength(1)
  })

  it('sends a real request when the cache is skipped and keeps ordinary quotes cached', async () => {
    let status = 200
    const payload = snapshotPayload()
    const calls = installFetch(() => jsonResponse(payload, status))
    const provider = makeProvider('key')
    const input = { symbol: 'AAPL.US' }
    const quote = () => provider.execute<Quote>('market.quote', input)
    const probe = () => provider.execute<Quote>('market.quote', input, undefined, { skipCache: true })

    await quote()
    expect(await quote()).toMatchObject({ ok: true, data: { lastPrice: 120.42 } })
    expect(calls).toHaveLength(1)

    status = 503
    expect(await probe()).toMatchObject({ ok: false, error: { code: 'UNKNOWN', retryable: true } })
    expect(calls).toHaveLength(2)
    expect(await quote()).toMatchObject({ ok: true, data: { lastPrice: 120.42 } })
    expect(calls).toHaveLength(2)

    status = 200
    payload.ticker.lastTrade.p = 130
    expect(await probe()).toMatchObject({ ok: true, data: { lastPrice: 130 } })
    expect(calls).toHaveLength(3)
    expect(await quote()).toMatchObject({ ok: true, data: { lastPrice: 130 } })
    expect(calls).toHaveLength(3)
  })

  it('keeps fifty entries for five minutes and evicts the oldest distinct key first', () => {
    const now = spyOn(Date, 'now').mockReturnValue(0)
    try {
      const cache = new TtlCache<number>()
      for (let i = 0; i < 50; i++) cache.set(String(i), i)
      cache.set('1', 100)
      expect(cache.get('0')).toBe(0)
      cache.set('50', 50)
      expect(cache.get('0')).toBeUndefined()
      now.mockReturnValue(299999)
      expect(cache.get('1')).toBe(100)
      now.mockReturnValue(300000)
      expect(cache.get('1')).toBeUndefined()
    } finally {
      now.mockRestore()
    }
  })

  it('records fallback rejection before HTTP for non-US listings, retaining delayed US provenance', async () => {
    const calls = installFetch(() => jsonResponse(snapshotPayload()))
    const router = new ProviderRouter()
    const fallback = makeProvider('fixture')
    const primary = makeProvider('unreachable')
    router.register({
      kind: 'financial-data', id: 'primary', name: 'Primary', capabilities: () => ['market.quote'],
      markets: () => primary.markets(), status: async () => ({ status: 'connected', lastCheck: 1 }),
      execute: async () => ({ ok: false, error: { code: 'TIMEOUT', message: 'fixture' } }),
    })
    router.register(fallback)
    router.setRouting({ primary: 'primary', fallback: 'massive' })
    for (const symbol of ['00700.HK', '600519.SH', '000001.SZ', 'D05.SG']) {
      const result = await router.execute('market.quote', { symbol })
      expect(result).toMatchObject({ ok: false, error: { code: 'TIMEOUT', failoverTrail: [
        { providerId: 'primary', code: 'TIMEOUT' },
        { providerId: 'massive', code: 'UNSUPPORTED_CAPABILITY' },
      ] } })
    }
    expect(calls).toHaveLength(0)
    const result = await router.execute('market.quote', { symbol: 'AAPL.US' })
    expect(result).toMatchObject({ ok: true, provenance: {
      providerId: 'massive', delayed: true, failoverTrail: [{ providerId: 'primary', code: 'TIMEOUT' }],
    } })
    expect(calls).toHaveLength(1)
  })

  it('hands the desktop quote the provider that answered, through failover, caching and recovery', async () => {
    const calls = installFetch(() => jsonResponse(snapshotPayload()))
    const router = new ProviderRouter()
    const live = {
      symbol: 'AAPL.US', lastPrice: 121, change: 0.56, changePercent: 0.46, volume: 1, timestamp: 1699559100,
      high: 122, low: 119, open: 121, prevClose: 120.44,
    }
    let down = false
    router.register({
      id: 'longbridge', name: 'Longbridge', kind: 'financial-data',
      capabilities: () => ['market.quote'], markets: () => [],
      status: async () => ({ status: 'connected', lastCheck: 0 }),
      execute: async <T>(): Promise<ProviderResult<T>> => down
        ? { ok: false, error: { code: 'TIMEOUT', message: 'slow' } }
        : { ok: true, data: live as T, provenance: {
            providerId: 'longbridge', providerName: 'Longbridge', fetchedAt: 1, stale: false,
          } },
    })
    router.register(makeProvider('key'))
    router.setRouting({ primary: 'longbridge', fallback: 'massive' })
    let now = 0
    const market = new MarketDataService({ fetchers: createRouterFetchers(router), quoteTTL: 100, now: () => now })

    const direct = await market.getQuote('AAPL.US')
    expect(direct).toMatchObject({ lastPrice: 121, provenance: { providerId: 'longbridge', providerName: 'Longbridge' } })
    expect(direct.provenance?.delayed).toBeUndefined()

    down = true
    now = 101
    const fallback = await market.getQuote('AAPL.US')
    expect(fallback).toMatchObject({ lastPrice: 120.42, provenance: {
      providerId: 'massive', providerName: 'Massive (Polygon.io)', delayed: true, stale: false,
    } })
    down = false
    expect(await market.getQuote('AAPL.US')).toEqual(fallback)
    expect(calls).toHaveLength(1)

    now = 202
    expect(await market.getQuote('AAPL.US')).toEqual(direct)
  })

  it('refetches after the cache TTL expires', async () => {
    const calls = installFetch(() => jsonResponse(snapshotPayload()))
    const provider = makeProvider('key', new TtlCache<ProviderResult<unknown>>({ ttlMs: 10 }))

    await provider.execute('market.quote', { symbol: 'AAPL.US' })
    await Bun.sleep(20)
    await provider.execute('market.quote', { symbol: 'AAPL.US' })

    expect(calls).toHaveLength(2)
  })

  it('returns ABORTED when the signal is already aborted', async () => {
    const calls = installFetch(() => jsonResponse(snapshotPayload()))
    const provider = makeProvider('key')
    const controller = new AbortController()
    controller.abort()

    const result = await provider.execute('market.quote', { symbol: 'AAPL.US' }, controller.signal)

    expect(result.ok).toBe(false)
    if (result.ok) return
    expect(result.error.code).toBe('ABORTED')
    expect(calls).toHaveLength(0)
  })

  it('rejects intraday kline periods without network calls and keeps daily/weekly paths', async () => {
    const calls = installFetch(() =>
      jsonResponse({
        status: 'OK',
        ticker: 'AAPL',
        results: [{ c: 74.3575, h: 75.145, l: 74.125, o: 74.2875, t: 1578027600000, v: 146535512 }],
      })
    )
    const provider = makeProvider('key')

    for (const period of ['1m', '5m', '15m', '1h'] as const) {
      const result = await provider.execute<Kline[]>('market.kline', { symbol: 'AAPL.US', period, limit: 2 })
      expect(result.ok).toBe(false)
      if (result.ok) continue
      expect(result.error.code).toBe('UNSUPPORTED_CAPABILITY')
    }
    expect(calls).toHaveLength(0)

    const daily = await provider.execute<Kline[]>('market.kline', { symbol: 'AAPL.US', period: '1d', limit: 2 })
    expect(daily.ok).toBe(true)
    expect(new URL(calls[0].url).pathname).toContain('/range/1/day/')

    const omitted = await provider.execute<Kline[]>('market.kline', { symbol: 'AAPL.US', limit: 2 })
    expect(omitted.ok).toBe(true)
    expect(new URL(calls[1].url).pathname).toContain('/range/1/day/')

    const weekly = await provider.execute<Kline[]>('market.kline', { symbol: 'AAPL.US', period: '1w', limit: 2 })
    expect(weekly.ok).toBe(true)
    expect(new URL(calls[2].url).pathname).toContain('/range/1/week/')
  })

  it('falls back to Bearer auth when the query-param form 401s', async () => {
    const calls: Array<{ url: string; init?: RequestInit }> = []
    globalThis.fetch = (async (input: unknown, init?: RequestInit) => {
      const url = String(input)
      calls.push({ url, init })
      return url.includes('apiKey=') ? jsonResponse({ status: 'NOT_AUTHORIZED' }, 401) : jsonResponse(snapshotPayload())
    }) as typeof fetch

    const provider = makeProvider('key')
    const result = await provider.execute<Quote>('market.quote', { symbol: 'AAPL.US' })

    expect(result.ok).toBe(true)
    expect(calls).toHaveLength(2)
    expect(calls[0].url).toContain('apiKey=key')
    expect(calls[0].init?.headers).toBeUndefined()
    expect(calls[1].init?.headers).toEqual({ Authorization: 'Bearer key' })
  })

  it.each([
    [401, 'AUTH_EXPIRED'],
    [403, 'ACCESS_DENIED'],
    [429, 'RATE_LIMITED'],
  ] as const)('maps HTTP %s to the stable diagnostic code %s', async (status, code) => {
    installFetch(() => jsonResponse({}, status))
    const result = await makeProvider('canary-secret-123').execute('market.quote', { symbol: 'AAPL.US' })

    expect(result.ok).toBe(false)
    if (result.ok) return
    expect(result.error.code).toBe(code)
    expect(result.error.message).not.toContain('canary-secret-123')
  })

  it('distinguishes a timed-out production request from a user abort', async () => {
    globalThis.fetch = ((_input: unknown, init?: RequestInit) =>
      new Promise((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => reject(init.signal?.reason), { once: true })
      })) as typeof fetch
    const result = await makeProvider('key').execute(
      'market.quote',
      { symbol: 'AAPL.US' },
      AbortSignal.timeout(1)
    )

    expect(result.ok).toBe(false)
    if (result.ok) return
    expect(result.error.code).toBe('TIMEOUT')
  })

  it('does not claim a configured key is connected before a production-path test', async () => {
    const withoutKey = await makeProvider(undefined).status()
    expect(withoutKey.status).toBe('not-connected')
    expect(withoutKey.message).toBe('Add an API key to connect')
    expect(withoutKey.permissions).toEqual([
      { id: 'realtime', label: 'Real-time data', granted: false },
    ])

    const configured = await makeProvider('key').status()
    expect(configured.status).toBe('not-connected')
    expect(configured.diagnostic).toBe('degraded')
    expect(configured.permissions).toEqual([
      { id: 'realtime', label: 'Real-time data', granted: false },
    ])
  })
})
