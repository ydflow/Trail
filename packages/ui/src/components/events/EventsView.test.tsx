import { afterAll, beforeAll, describe, expect, it } from 'bun:test'
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { ApiResult, CalendarEvent } from '@finagent/core'
import { getDefaultStore } from 'jotai'
import { activeSymbolAtom, navSectionAtom } from '../../atoms'
import { fallbackClient, FinagentClientProvider, type FinagentClient } from '../../client'
import { installHappyDom } from '../../test/setupHappyDom'
import { I18nextProvider, makeTestI18n } from '../../test/i18nTest'
import { EventsView } from './EventsView'

let restoreDom: (() => void) | undefined

beforeAll(() => {
  restoreDom = installHappyDom().restore
})

afterAll(() => {
  restoreDom?.()
})

const store = getDefaultStore()

const EVENT: CalendarEvent = {
  id: 'earnings-aapl',
  date: Math.floor(Date.now() / 1000) + 3600,
  type: 'earnings',
  activityType: 'quarterly-report',
  symbol: 'AAPL.US',
  name: 'Apple earnings',
  content: 'Quarterly results',
  localDate: 'Tomorrow',
}

async function flushAsync(rounds = 4): Promise<void> {
  for (let i = 0; i < rounds; i += 1) {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
  }
}

async function render(client: FinagentClient, locale: 'en-US' | 'zh-CN' = 'en-US') {
  const container = document.createElement('div')
  document.body.appendChild(container)
  const root = createRoot(container)
  await act(async () => {
    root.render(
      <I18nextProvider i18n={makeTestI18n(locale)}>
        <FinagentClientProvider client={client}>
          <EventsView />
        </FinagentClientProvider>
      </I18nextProvider>,
    )
  })
  return { container, root }
}

function eventRows(container: HTMLElement) {
  return Array.from(container.querySelectorAll('[data-testid="events-list"] article'), (row) => [
    row.querySelector('.trail-event-type')?.textContent,
    row.querySelector('h3')?.textContent,
  ])
}

const DATE_FORMAT = {
  month: 'short',
  day: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
} as const

/**
 * Expected text built with the interface language spelled out, so the test does
 * not depend on the host locale and the two languages are actually compared.
 */
function expectedDate(seconds: number, locale: 'en-US' | 'zh-CN'): string {
  return new Intl.DateTimeFormat(locale, DATE_FORMAT).format(seconds * 1000)
}

describe('EventsView', () => {
  it('falls back to badged sample events when calendar capability is unavailable', async () => {
    const { container, root } = await render(fallbackClient)
    await flushAsync()

    expect(container.querySelector('[data-testid="events-view"]')).not.toBeNull()
    // Sample-data fallback: badge is rendered and demo events populate the list.
    expect(container.querySelector('[data-testid="demo-badge"]')).not.toBeNull()
    expect(container.querySelector('[data-testid="events-list"]')).not.toBeNull()
    const events = container.querySelector('[data-testid="events-list"]')?.textContent
    expect(events).toContain('600519.SH')
    expect(events).toContain('China CPI')
    expect(events).toContain('LPR')

    await act(async () => root.unmount())
    container.remove()
  })

  it.each<['en-US' | 'zh-CN', string[][]]>([
    ['en-US', [
      ['Earnings', 'Kweichow Moutai quarterly report'],
      ['Macro data', 'China CPI release'],
      ['Macro data', 'China Loan Prime Rate (LPR) announcement'],
    ]],
    ['zh-CN', [
      ['财报', '贵州茅台季度报告'],
      ['宏观数据', '中国居民消费价格指数（CPI）'],
      ['宏观数据', '贷款市场报价利率（LPR）公告'],
    ]],
  ])('labels the built-in calendar categories in %s', async (locale, rows) => {
    const { container, root } = await render(fallbackClient, locale)
    await flushAsync()

    expect(eventRows(container)).toEqual(rows)
    expect(container.querySelector('[data-testid="demo-badge"]')).not.toBeNull()

    await act(async () => root.unmount())
    container.remove()
  })

  it.each([
    ['en-US', 'Earnings', 'Event'],
    ['zh-CN', '财报', '事件'],
  ] as const)('labels financial, unknown and missing provider categories in %s', async (locale, earnings, generic) => {
    const data = [
      { ...EVENT, id: 'missing', name: 'Missing', type: undefined as unknown as string, date: EVENT.date + 180 },
      { ...EVENT, id: 'custom', name: 'Custom', type: 'custom', date: EVENT.date + 120 },
      { ...EVENT, id: 'financial', name: 'Financial', type: 'financial', date: EVENT.date + 60 },
    ]
    const original = structuredClone(data)
    const { container, root } = await render({
      ...fallbackClient,
      market: { ...fallbackClient.market, getCalendarEvents: async () => ({ ok: true, data }) } as FinagentClient['market'],
    }, locale)
    await flushAsync()

    expect(eventRows(container)).toEqual([[earnings, 'Financial'], [generic, 'Custom'], [generic, 'Missing']])
    expect(container.querySelector('[data-testid="demo-badge"]')).toBeNull()
    expect(data).toEqual(original)

    await act(async () => root.unmount())
    container.remove()
  })

  it('renders real calendar data without the sample badge', async () => {
    store.set(navSectionAtom, 'events')
    store.set(activeSymbolAtom, null)
    const client: FinagentClient = {
      ...fallbackClient,
      market: {
        ...fallbackClient.market,
        getCalendarEvents: async () => ({ ok: true, data: [EVENT] }),
      } as FinagentClient['market'],
    }
    const { container, root } = await render(client)
    await flushAsync()

    expect(container.querySelector('[data-testid="demo-badge"]')).toBeNull()
    expect(container.querySelector('[data-testid="events-list"]')?.textContent).toContain('AAPL.US')
    expect(container.textContent).toContain('Apple earnings')

    const researchButton = container.querySelector<HTMLButtonElement>('button[aria-label="Open research for AAPL.US"]')
    expect(researchButton).not.toBeNull()
    await act(async () => researchButton?.dispatchEvent(new MouseEvent('click', { bubbles: true })))
    expect(store.get(activeSymbolAtom)).toBe('AAPL.US')
    expect(store.get(navSectionAtom)).toBe('research')

    await act(async () => root.unmount())
    container.remove()
  })

  it('falls back to badged sample events instead of inventing unlabeled data when the provider errors', async () => {
    const client: FinagentClient = {
      ...fallbackClient,
      market: {
        ...fallbackClient.market,
        getCalendarEvents: async () => ({ ok: false, error: { code: 'OFFLINE', message: 'Calendar offline' } }),
      } as FinagentClient['market'],
    }
    const { container, root } = await render(client)
    await flushAsync()

    // The error text is not surfaced as page state; the clearly-badged sample
    // list is rendered instead so the surface is never blank.
    expect(container.textContent).not.toContain('Calendar offline')
    expect(container.querySelector('[data-testid="demo-badge"]')).not.toBeNull()
    expect(container.querySelector('[data-testid="events-list"]')).not.toBeNull()

    await act(async () => root.unmount())
    container.remove()
  })

  it('renders the valid event and skips an oversized timestamp in a mixed payload', async () => {
    const validDate = Date.UTC(2030, 0, 8) / 1000
    const client: FinagentClient = {
      ...fallbackClient,
      market: {
        ...fallbackClient.market,
        getCalendarEvents: async () => ({
          ok: true,
          data: [
            { id: 'a', name: 'Valid event', type: 'financial', symbol: '', date: validDate },
            { id: 'b', name: 'Oversized event', type: 'financial', symbol: '', date: 8_640_000_000_001 },
            {
              id: 'c',
              name: 'Blank oversized event',
              type: 'financial',
              symbol: '',
              date: 8_640_000_000_001,
              localDate: '   ',
            },
          ],
        }),
      } as FinagentClient['market'],
    }
    const { container, root } = await render(client)
    await flushAsync()

    expect(container.querySelector('[data-testid="events-view"]')).not.toBeNull()
    expect(container.querySelector('[data-testid="events-list"]')).not.toBeNull()
    expect(container.textContent).toContain('Valid event')
    expect(container.textContent).not.toContain('Oversized event')
    // Whitespace is not a source date, so an out-of-range timestamp still skips the row.
    expect(container.textContent).not.toContain('Blank oversized event')
    expect(container.textContent).not.toContain('Invalid Date')
    expect(container.querySelector('[data-testid="demo-badge"]')).toBeNull()

    await act(async () => root.unmount())
    container.remove()
  })

  it('shows the empty state for a payload of only oversized events without falling back to demo data', async () => {
    const client: FinagentClient = {
      ...fallbackClient,
      market: {
        ...fallbackClient.market,
        getCalendarEvents: async () => ({
          ok: true,
          data: [
            { id: 'b', name: 'Oversized event', type: 'financial', symbol: '', date: 8_640_000_000_001 },
          ],
        }),
      } as FinagentClient['market'],
    }
    const { container, root } = await render(client)
    await flushAsync()

    expect(container.querySelector('[data-testid="events-view"]')).not.toBeNull()
    expect(container.querySelector('[data-testid="events-list"]')).toBeNull()
    expect(container.textContent).toContain('No upcoming events are available.')
    expect(container.textContent).not.toContain('Invalid Date')
    expect(container.textContent).not.toContain('Oversized event')
    expect(container.querySelector('[data-testid="demo-badge"]')).toBeNull()
    expect(container.textContent).not.toContain('600519.SH')

    await act(async () => root.unmount())
    container.remove()
  })

  it.each(['en-US', 'zh-CN'] as const)(
    'formats a valid event date in the %s interface language when localDate is absent',
    async (locale) => {
      const validDate = Date.UTC(2030, 0, 8) / 1000
      const client: FinagentClient = {
        ...fallbackClient,
        market: {
          ...fallbackClient.market,
          getCalendarEvents: async () => ({
            ok: true,
            data: [
              { id: 'dated', name: 'Formatted event', type: 'financial', symbol: 'AAPL.US', date: validDate },
            ],
          }),
        } as FinagentClient['market'],
      }
      const { container, root } = await render(client, locale)
      await flushAsync()

      expect(container.querySelector('.trail-event-date')?.textContent).toBe(expectedDate(validDate, locale))
      expect(container.textContent).toContain('Formatted event')
      expect(container.textContent).not.toContain('Invalid Date')

      await act(async () => root.unmount())
      container.remove()
    }
  )

  it.each(['en-US', 'zh-CN'] as const)(
    'renders the source localDate unchanged in the %s interface language',
    async (locale) => {
      // 2030-01-08 in the provider's own calendar: never re-derived from the
      // timestamp, which would shift the day for readers east or west of it.
      const at = Date.UTC(2030, 0, 8, 23, 30) / 1000
      const client: FinagentClient = {
        ...fallbackClient,
        market: {
          ...fallbackClient.market,
          getCalendarEvents: async () => ({
            ok: true,
            data: [
              {
                id: 'sourced',
                name: 'Sourced event',
                type: 'financial',
                symbol: 'AAPL.US',
                date: at,
                localDate: '2030-01-08',
              },
            ],
          }),
        } as FinagentClient['market'],
      }
      const { container, root } = await render(client, locale)
      await flushAsync()

      expect(container.querySelector('.trail-event-date')?.textContent).toBe('2030-01-08')
      expect(container.textContent).toContain('Sourced event')

      await act(async () => root.unmount())
      container.remove()
    })

  it.each(['en-US', 'zh-CN'] as const)(
    'formats a missing or whitespace localDate in %s and keeps the source date otherwise (#794)',
    async (locale) => {
      const at = Date.UTC(2030, 6, 14, 15, 30) / 1000
      const client: FinagentClient = {
        ...fallbackClient,
        market: {
          ...fallbackClient.market,
          getCalendarEvents: async () => ({
            ok: true,
            data: [
              { id: 'no-source', name: 'No source date', type: 'financial', symbol: 'AAPL.US', date: at },
              {
                id: 'blank-source',
                name: 'Blank source date',
                type: 'financial',
                symbol: 'AAPL.US',
                date: at,
                localDate: '   ',
              },
              {
                id: 'source-date',
                name: 'Source date',
                type: 'financial',
                symbol: 'AAPL.US',
                date: at,
                localDate: '2030-07-15',
              },
            ],
          }),
        } as FinagentClient['market'],
      }
      const { container, root } = await render(client, locale)
      await flushAsync()

      const cells = Array.from(container.querySelectorAll('.trail-event-date'), (cell) => cell.textContent)
      // Three separate events, all with a usable date: two fall back to the
      // timestamp in the interface language, the third keeps the provider's day.
      expect(cells).toEqual([expectedDate(at, locale), expectedDate(at, locale), '2030-07-15'])
      expect(container.textContent).not.toContain('Invalid Date')

      await act(async () => root.unmount())
      container.remove()
    }
  )

  it('keeps soonest-first order and research navigation for out-of-order valid events', async () => {
    store.set(navSectionAtom, 'events')
    store.set(activeSymbolAtom, null)
    const client: FinagentClient = {
      ...fallbackClient,
      market: {
        ...fallbackClient.market,
        getCalendarEvents: async () => ({
          ok: true,
          data: [
            {
              id: 'later',
              name: 'Later event',
              type: 'financial',
              symbol: 'MSFT.US',
              date: Date.UTC(2030, 0, 10) / 1000,
            },
            {
              id: 'sooner',
              name: 'Sooner event',
              type: 'financial',
              symbol: 'AAPL.US',
              date: Date.UTC(2030, 0, 8) / 1000,
            },
          ],
        }),
      } as FinagentClient['market'],
    }
    const { container, root } = await render(client)
    await flushAsync()

    const names = Array.from(container.querySelectorAll('.trail-event-row h3')).map((node) => node.textContent)
    expect(names).toEqual(['Sooner event', 'Later event'])

    const researchButton = container.querySelector<HTMLButtonElement>('button[aria-label="Open research for AAPL.US"]')
    expect(researchButton).not.toBeNull()
    await act(async () => researchButton?.dispatchEvent(new MouseEvent('click', { bubbles: true })))
    expect(store.get(activeSymbolAtom)).toBe('AAPL.US')
    expect(store.get(navSectionAtom)).toBe('research')

    await act(async () => root.unmount())
    container.remove()
  })
})

function calendarClient(getCalendarEvents: () => Promise<ApiResult<CalendarEvent[]>>): FinagentClient {
  return { ...fallbackClient, market: { ...fallbackClient.market, getCalendarEvents } as FinagentClient['market'] }
}

const EMPTY_MESSAGES = [
  ['en-US', 'No upcoming events are available.'],
  ['zh-CN', '暂无可用的即将发生事件。'],
] as const

it.each(EMPTY_MESSAGES)('shows the %s empty state without samples when the calendar succeeds with no events', async (locale, message) => {
  const { container, root } = await render(calendarClient(async () => ({ ok: true, data: [] })), locale)
  try {
    await flushAsync()
    expect(Array.from(container.querySelectorAll('.trail-page-section div'), (element) => element.textContent)).toContain(message)
    expect(container.querySelector('[data-testid="demo-badge"]')).toBeNull()
    expect(container.querySelector('[data-testid="events-list"]')).toBeNull()
    expect(container.textContent).not.toContain('600519.SH')
  } finally {
    await act(async () => root.unmount())
    container.remove()
  }
})

it('lists only the returned events when the calendar succeeds', async () => {
  const second = { ...EVENT, id: 'earnings-msft', symbol: 'MSFT.US', name: 'Microsoft earnings' }
  const { container, root } = await render(calendarClient(async () => ({ ok: true, data: [EVENT, second] })))
  try {
    await flushAsync()
    const titles = Array.from(container.querySelectorAll('[data-testid="events-list"] h3'), (title) => title.textContent)
    expect(titles).toEqual(['Apple earnings', 'Microsoft earnings'])
    expect(container.querySelector('[data-testid="demo-badge"]')).toBeNull()
  } finally {
    await act(async () => root.unmount())
    container.remove()
  }
})

it.each([
  ['returns an error', async () => ({ ok: false as const, error: { code: 'OFFLINE', message: 'Calendar offline' } })],
  ['rejects', async () => { throw new Error('Calendar offline') }],
])('clears the samples and badge when the calendar first %s and a refresh succeeds with no events', async (_name, firstLoad) => {
  const loads: Array<() => Promise<ApiResult<CalendarEvent[]>>> = [firstLoad, async () => ({ ok: true, data: [] })]
  const { container, root } = await render(calendarClient(() => loads.shift()!()))
  try {
    await flushAsync()
    expect(container.querySelector('[data-testid="demo-badge"]')).not.toBeNull()
    expect(container.querySelectorAll('[data-testid="events-list"] article')).toHaveLength(3)

    const refresh = Array.from(container.querySelectorAll('button')).find((button) => button.textContent === 'Refresh')
    await act(async () => refresh?.click())
    await flushAsync()

    expect(loads).toHaveLength(0)
    expect(container.textContent).toContain('No upcoming events are available.')
    expect(container.querySelector('[data-testid="demo-badge"]')).toBeNull()
    expect(container.querySelector('[data-testid="events-list"]')).toBeNull()
  } finally {
    await act(async () => root.unmount())
    container.remove()
  }
})
