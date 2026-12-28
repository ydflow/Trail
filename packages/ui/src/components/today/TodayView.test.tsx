import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, setSystemTime } from 'bun:test'
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { Provider, createStore } from 'jotai'
import type { ApiResult, CalendarEvent, PortfolioSnapshot, Quote, ResearchReport } from '@finagent/core'
import { formatCurrency, formatDateTime, i18nCurrentLocale, i18nSetCurrentLocale } from '@finagent/i18n'
import { fallbackClient, FinagentClientProvider, type FinagentClient } from '../../client'
import { installHappyDom } from '../../test/setupHappyDom'
import { makeTestI18n, I18nextProvider } from '../../test/i18nTest'
import { TodayView } from './TodayView'
import { watchlistAtom } from '../../atoms'
import { PortfolioSection } from '../workspace/PortfolioSection'
import { ResearchReportView } from '../research/ResearchReportView'
import { research as enResearch } from '../../../../i18n/src/locales/en-US/research'
import { research as zhResearch } from '../../../../i18n/src/locales/zh-CN/research'

let restoreDom: (() => void) | undefined

beforeAll(() => {
  restoreDom = installHappyDom().restore
})

afterAll(() => {
  restoreDom?.()
})

const SNAPSHOT: PortfolioSnapshot = {
  baseCurrency: 'USD',
  totalAssets: 12345.67,
  marketValue: 12000,
  cash: 345.67,
  totalPnL: 234.56,
  todayPnL: -12.34,
  accounts: [],
  holdings: [],
  fetchedAt: Date.now(),
}

const CHANGE: Record<string, number> = {
  '600519.SH': 2.5,
  '300750.SZ': -3.1,
  '600276.SH': 1.2,
}

function makeQuote(symbol: string, changePercent: number): Quote {
  return {
    symbol,
    lastPrice: 100,
    change: 1,
    changePercent,
    volume: 1000,
    timestamp: Date.now(),
    high: 105,
    low: 95,
    open: 99,
    prevClose: 99,
  }
}

function clientWithPortfolio(): FinagentClient {
  return {
    ...fallbackClient,
    market: {
      ...fallbackClient.market,
      getPortfolio: async () => ({ ok: true, data: SNAPSHOT }),
      getQuote: async (symbol: string) => ({
        ok: true,
        data: makeQuote(symbol, CHANGE[symbol] ?? 0),
      }),
    },
    alerts: {
      loadRules: async () => ({ ok: true, data: [] }),
      saveRules: async () => ({ ok: true, data: undefined }),
      listEvents: async () => ({ ok: true, data: [] }),
      onTriggered: () => () => undefined,
    },
  }
}

async function flushAsync(rounds = 5): Promise<void> {
  for (let i = 0; i < rounds; i += 1) {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
  }
}

describe('TodayView', () => {
  it('keeps the confirmed portfolio and timestamp across failed background refreshes on both screens', async () => {
    const store = createStore()
    const client = clientWithPortfolio()
    const snapshot: PortfolioSnapshot = {
      ...SNAPSHOT, fetchedAt: 1700000000000, holdings: [{ symbol: 'AAPL.US', name: 'Apple' }],
    }
    let online = true
    client.market.getPortfolio = async () => online ? { ok: true, data: snapshot }
      : { ok: false, error: { code: 'NOT_CONNECTED', message: 'Offline' } }
    const i18n = makeTestI18n('en-US')
    const container = document.createElement('div')
    const root = createRoot(container)
    const render = async (screen: React.ReactNode) => {
      await act(async () => root.render(<I18nextProvider i18n={i18n}>
        <Provider store={store}><FinagentClientProvider client={client}>{screen}</FinagentClientProvider></Provider>
      </I18nextProvider>))
      await flushAsync()
    }
    const card = () => container.querySelector('.trail-portfolio-summary-card')!
    try {
      await render(<TodayView />)
      expect(card().querySelector('[role="status"]')).toBeNull()
      online = false
      for (const screen of [<PortfolioSection />, <TodayView />]) {
        await render(screen)
        const notice = card().querySelector('[role="status"]')?.textContent
        expect(notice).toContain('Showing the last available portfolio')
        expect(notice).toContain(formatDateTime(snapshot.fetchedAt))
        expect(card().textContent).toContain(formatCurrency(snapshot.totalAssets, snapshot.baseCurrency))
      }
      online = true
      await render(<PortfolioSection />)
      expect(card().querySelector('[role="status"]')).toBeNull()
    } finally { await act(async () => root.unmount()) }
  })

  it('renders portfolio + movers data without NaN/undefined', async () => {
    const container = document.createElement('div')
    document.body.appendChild(container)
    const root = createRoot(container)

    await act(async () => {
      root.render(
        <I18nextProvider i18n={makeTestI18n('en-US')}>
          <FinagentClientProvider client={clientWithPortfolio()}>
            <TodayView />
          </FinagentClientProvider>
        </I18nextProvider>
      )
    })
    await flushAsync()

    const text = container.textContent ?? ''
    expect(text).toContain('Today')
    expect(text).toContain('Portfolio')
    expect(text).toContain('Watchlist movers')
    // Real portfolio value renders through the currency formatter — the same
    // one the PortfolioCard uses (@finagent/i18n formatCurrency, locale
    // pinned to the i18n default). Comparing against lib/money's
    // system-locale formatMoney made this assertion host-dependent
    // ("US$12,345.67" on zh-CN Windows vs "$12,345.67" in the card).
    expect(text).toContain(formatCurrency(SNAPSHOT.totalAssets, SNAPSHOT.baseCurrency))
    const mover = container.querySelector('[data-testid="today-mover-300750.SZ"]')
    expect(mover?.textContent).toBe('300750.SZ')
    expect(mover?.parentElement?.textContent).toContain(formatCurrency(100, 'CNY'))
    // Numerics are optional-domain values — nothing may render as JS garbage.
    expect(text).not.toContain('NaN')
    expect(text).not.toContain('undefined')
    expect(text).not.toContain('[object Object]')

    await act(async () => {
      root.unmount()
    })
    container.remove()
  })

  it('puts META.US in the losers column when it is outside the absolute movers list', async () => {
    // Five gainers have larger |change| than META.US (-0.5%), so the shared
    // movers list drops it. Gainers/losers must still be chosen from all quotes.
    const changes: Record<string, number> = {
      'AAPL.US': 1.2, 'MSFT.US': 1.8, 'NVDA.US': 4.2, 'AMZN.US': 0.8, 'V.US': 0.6, 'META.US': -0.5,
    }
    const store = createStore()
    store.set(watchlistAtom, Object.keys(changes))
    const base = clientWithPortfolio()
    const client: FinagentClient = {
      ...base,
      market: {
        ...base.market,
        getQuote: async (symbol: string) => ({ ok: true, data: makeQuote(symbol, changes[symbol] ?? 0) }),
      },
    }
    const container = document.createElement('div')
    document.body.appendChild(container)
    const root = createRoot(container)
    try {
      await act(async () => {
        root.render(
          <I18nextProvider i18n={makeTestI18n('en-US')}>
            <Provider store={store}>
              <FinagentClientProvider client={client}>
                <TodayView />
              </FinagentClientProvider>
            </Provider>
          </I18nextProvider>
        )
      })
      await flushAsync()

      const columns = container.querySelector('.trail-today-mover-columns')
      const gainers = columns?.children[0]?.textContent ?? ''
      const losers = columns?.querySelector('.border-l')?.textContent ?? ''
      expect(losers).toContain('META.US')
      expect(losers).not.toContain('NVDA.US')
      expect(gainers).toContain('NVDA.US')
      expect(gainers).not.toContain('META.US')
    } finally {
      await act(async () => root.unmount())
      container.remove()
    }
  })

  it('renders translated Simplified Chinese copy in zh-CN', async () => {
    const container = document.createElement('div')
    document.body.appendChild(container)
    const root = createRoot(container)

    await act(async () => {
      root.render(
        <I18nextProvider i18n={makeTestI18n('zh-CN')}>
          <FinagentClientProvider client={clientWithPortfolio()}>
            <TodayView />
          </FinagentClientProvider>
        </I18nextProvider>
      )
    })
    await flushAsync()

    const text = container.textContent ?? ''
    expect(text).toContain('今日概览')
    expect(text).toContain('投资组合')
    expect(text).toContain('自选涨跌幅')
    expect(text).toContain('深度研究')
    // No English-only chrome leaks through in zh-CN.
    expect(text).not.toContain('Watchlist movers')
    expect(text).not.toContain('today.')

    await act(async () => {
      root.unmount()
    })
    container.remove()
  })
})

describe('TodayView upcoming event dates', () => {
  const originalTimeZone = process.env.TZ
  const originalLocale = i18nCurrentLocale()
  beforeEach(() => { setSystemTime(new Date('2030-07-19T00:00:00Z')) })
  afterEach(() => {
    setSystemTime()
    i18nSetCurrentLocale(originalLocale)
    if (originalTimeZone === undefined) delete process.env.TZ
    else process.env.TZ = originalTimeZone
  })

  const late = Date.UTC(2030, 6, 19, 20) / 1000
  const events: CalendarEvent[] = [
    { id: 'invalid', symbol: '', type: 'report', name: 'Invalid', date: 1e15 },
    { id: 'dated', symbol: '', type: 'report', name: 'Dated', date: late + 3, localDate: '2030-07-19' },
    { id: 'blank', symbol: '', type: 'report', name: 'Blank', date: late + 2, localDate: '  ' },
    { id: 'empty', symbol: '', type: 'report', name: 'Empty', date: late + 1, localDate: '' },
    { id: 'missing', symbol: '', type: 'report', name: 'Missing', date: late },
  ]

  async function eventRows(locale: 'en-US' | 'zh-CN') {
    const base = clientWithPortfolio()
    const market = { ...base.market, getCalendarEvents: async (): Promise<ApiResult<CalendarEvent[]>> => ({ ok: true, data: events }) }
    const container = document.createElement('div')
    const root = createRoot(container)
    try {
      await act(async () => root.render(
        <I18nextProvider i18n={makeTestI18n(locale)}>
          <Provider store={createStore()}>
            <FinagentClientProvider client={{ ...base, market }}><TodayView /></FinagentClientProvider>
          </Provider>
        </I18nextProvider>
      ))
      await flushAsync()
      return Array.from(container.querySelectorAll('li'))
        .map((row) => [row.querySelector('.truncate')?.textContent, row.querySelector('span.tnum')?.textContent])
        .filter(([name]) => events.some((event) => event.name === name))
    } finally { await act(async () => root.unmount()) }
  }

  it.each([
    ['America/New_York', 'en-US', 'Jul 19, 2030'],
    ['America/New_York', 'zh-CN', '2030年7月19日'],
    ['Asia/Shanghai', 'en-US', 'Jul 20, 2030'],
    ['Asia/Shanghai', 'zh-CN', '2030年7月20日'],
  ] as const)('falls back to the local day in %s for %s and keeps source dates', async (timeZone, locale, day) => {
    process.env.TZ = timeZone
    i18nSetCurrentLocale(locale)
    expect(await eventRows(locale)).toEqual([
      ['Missing', day], ['Empty', day], ['Blank', day], ['Dated', '2030-07-19'], ['Invalid', '—'],
    ])
  })
})

it('opens local research while a quote and the calendar are both pending', async () => {
  const store = createStore()
  store.set(watchlistAtom, ['600519.SH'])
  const pending = Promise.withResolvers<ApiResult<Quote>>()
  const calendar = Promise.withResolvers<ApiResult<CalendarEvent[]>>()
  const client = clientWithPortfolio()
  const api = window as unknown as { electronAPI?: unknown }
  const original = api.electronAPI
  const report = { id: 'local-1', summary: 'saved offline', symbol: '600519.SH', generatedAt: 1, stance: 'neutral' }
  api.electronAPI = { research: { listReports: async () => ({ ok: true, data: [report] }) } }
  const container = document.createElement('div')
  const root = createRoot(container)
  try {
    const market = { ...client.market, getQuote: () => pending.promise, getCalendarEvents: () => calendar.promise }
    await act(async () => { root.render(
      <Provider store={store}><I18nextProvider i18n={makeTestI18n('en-US')}>
        <FinagentClientProvider client={{ ...client, market }}><TodayView /></FinagentClientProvider>
      </I18nextProvider></Provider>
    ) })
    expect(container.querySelector('[data-testid="today-continue-600519.SH"]')?.getAttribute('data-report-id')).toBe(report.id)
    expect(container.textContent).toContain('saved offline')
    await act(async () => pending.resolve({ ok: true, data: makeQuote('600519.SH', 5) }))
    expect(container.querySelector('[data-testid="today-mover-600519.SH"]')).not.toBeNull()
    await act(async () => calendar.reject(new Error('offline')))
    expect(container.textContent).toContain('saved offline')
  } finally {
    await act(async () => root.unmount())
    if (original === undefined) delete api.electronAPI
    else api.electronAPI = original
  }
})

it.each([
  ['zh-CN', ['看多', '看空', '中性', '本地规则综合']],
  ['en-US', ['POSITIVE', 'NEGATIVE', 'NEUTRAL', 'Local synthesis']],
] as const)('names recent reports in %s as the report itself does', async (locale, labels) => {
  const base = {
    symbol: '600519.SH', summary: 'summary', confidence: 0.5, sections: [], bullCase: [], bearCase: [],
    catalysts: [], risks: [], capabilityRuns: [], runStatus: 'completed',
  }
  const plan = { request: { question: 'Q', symbol: '600519.SH', timeZone: 'UTC', allowedSources: [] } }
  const reports = [
    { ...base, id: 'r0', generatedAt: 4, stance: 'bullish' },
    { ...base, id: 'r1', generatedAt: 3, stance: 'bearish' },
    { ...base, id: 'r2', generatedAt: 2, stance: 'neutral' },
    { ...base, id: 'r3', generatedAt: 1, stance: 'neutral', plan },
  ] as unknown as ResearchReport[]
  const store = createStore()
  store.set(watchlistAtom, ['600519.SH'])
  const i18n = makeTestI18n(locale)
  i18n.addResourceBundle(locale, 'research', locale === 'zh-CN' ? zhResearch : enResearch)
  const api = window as unknown as { electronAPI?: unknown }
  const original = api.electronAPI
  api.electronAPI = { research: { listReports: async () => ({ ok: true, data: reports }) } }
  const container = document.createElement('div')
  const root = createRoot(container)
  try {
    await act(async () => { root.render(
      <Provider store={store}><I18nextProvider i18n={i18n}>
        <FinagentClientProvider client={clientWithPortfolio()}>
          <TodayView />
          {reports.map(report => <ResearchReportView key={report.id} report={report} />)}
        </FinagentClientProvider>
      </I18nextProvider></Provider>
    ) })
    const rows = Array.from(container.querySelectorAll('button[data-report-id]'))
    expect(rows.map(row => row.getAttribute('data-report-id'))).toEqual(['r0', 'r1', 'r2', 'r3'])
    expect(rows.map(row => row.closest('li')?.textContent?.split(' · ')[1])).toEqual([...labels])
    expect(Array.from(container.querySelectorAll('[data-testid="research-report"] h3'), title => title.textContent)).toEqual([...labels])
  } finally {
    await act(async () => root.unmount())
    if (original === undefined) delete api.electronAPI
    else api.electronAPI = original
  }
})
