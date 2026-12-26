import { afterAll, beforeAll, describe, expect, it } from 'bun:test'
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { CalendarEvent } from '@finagent/core'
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

async function render(client: FinagentClient) {
  const container = document.createElement('div')
  document.body.appendChild(container)
  const root = createRoot(container)
  await act(async () => {
    root.render(
      <I18nextProvider i18n={makeTestI18n('en-US')}>
        <FinagentClientProvider client={client}>
          <EventsView />
        </FinagentClientProvider>
      </I18nextProvider>,
    )
  })
  return { container, root }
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
    expect(container.textContent).toContain('No upcoming events are available. Connect a market-data provider to populate this view.')
    expect(container.textContent).not.toContain('Invalid Date')
    expect(container.textContent).not.toContain('Oversized event')
    expect(container.querySelector('[data-testid="demo-badge"]')).toBeNull()
    expect(container.textContent).not.toContain('600519.SH')

    await act(async () => root.unmount())
    container.remove()
  })

  it('formats a valid event date when localDate is absent', async () => {
    const validDate = Date.UTC(2030, 0, 8) / 1000
    const formatted = new Intl.DateTimeFormat(undefined, {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(validDate * 1000)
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
    const { container, root } = await render(client)
    await flushAsync()

    expect(container.querySelector('.trail-event-date')?.textContent).toBe(formatted)
    expect(container.textContent).toContain('Formatted event')
    expect(container.textContent).not.toContain('Invalid Date')

    await act(async () => root.unmount())
    container.remove()
  })

  it('renders the source localDate unchanged when it is present', async () => {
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
              date: Date.UTC(2030, 0, 8) / 1000,
              localDate: '2030-01-08',
            },
          ],
        }),
      } as FinagentClient['market'],
    }
    const { container, root } = await render(client)
    await flushAsync()

    expect(container.querySelector('.trail-event-date')?.textContent).toBe('2030-01-08')
    expect(container.textContent).toContain('Sourced event')

    await act(async () => root.unmount())
    container.remove()
  })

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
