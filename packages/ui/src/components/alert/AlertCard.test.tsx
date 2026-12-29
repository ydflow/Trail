import { afterAll, beforeAll, describe, expect, it } from 'bun:test'
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { createInstance } from 'i18next'
import { I18nextProvider, initReactI18next } from 'react-i18next'
import type { AlertRule } from '@finagent/core'
import { formatDate, formatDateTime } from '@finagent/i18n'
import { alerts as enAlerts } from '../../../../i18n/src/locales/en-US/alerts'
import { portfolio as enPortfolio } from '../../../../i18n/src/locales/en-US/portfolio'
import { alerts as zhAlerts } from '../../../../i18n/src/locales/zh-CN/alerts'
import { buildAlertRule } from '../../atoms/alertAtoms'
import { installHappyDom } from '../../test/setupHappyDom'
import { AlertCard } from './AlertCard'

let restoreDom: (() => void) | undefined

beforeAll(() => {
  restoreDom = installHappyDom().restore
})

afterAll(() => {
  restoreDom?.()
})

function makeI18n() {
  const instance = createInstance()
  instance.use(initReactI18next).init({
    resources: {
      'en-US': { alerts: enAlerts, portfolio: enPortfolio },
      'zh-CN': { alerts: zhAlerts },
    },
    lng: 'en-US',
    defaultNS: 'alerts',
    ns: ['alerts', 'portfolio'],
    interpolation: { escapeValue: false },
    nsSeparator: '.',
    keySeparator: '.',
    initAsync: false,
  })
  return instance
}

async function labelsOf(rules: AlertRule[]): Promise<string[]> {
  const container = document.createElement('div')
  document.body.appendChild(container)
  const root = createRoot(container)
  await act(async () => {
    root.render(
      <I18nextProvider i18n={makeI18n()}>
        {rules.map(rule => <AlertCard key={rule.id} rule={rule} />)}
      </I18nextProvider>,
    )
  })
  const labels = Array.from(container.querySelectorAll('button[aria-label]'), b => b.getAttribute('aria-label') ?? '')
  await act(async () => root.unmount())
  container.remove()
  return labels
}

async function summaryOf(rule: AlertRule): Promise<string> {
  const container = document.createElement('div')
  document.body.appendChild(container)
  const root = createRoot(container)
  await act(async () => {
    root.render(
      <I18nextProvider i18n={makeI18n()}>
        <AlertCard rule={rule} />
      </I18nextProvider>,
    )
  })
  const text = container.textContent ?? ''
  await act(async () => root.unmount())
  container.remove()
  return text
}

const weightRule = (minWeight?: number, maxWeight?: number) =>
  buildAlertRule({ type: 'position_weight', symbol: 'NVDA.US', minWeight, maxWeight }, 'w', 0)

describe('AlertCard accessible button names', () => {
  it('distinguishes two price thresholds on the same symbol', async () => {
    const labels = await labelsOf([
      buildAlertRule({ type: 'price_above', symbol: 'NVDA.US', targetPrice: 100 }, 'a', 0),
      buildAlertRule({ type: 'price_above', symbol: 'NVDA.US', targetPrice: 200 }, 'b', 0),
    ])
    expect(new Set(labels).size).toBe(labels.length)
    expect(labels.some(label => label.startsWith('Remove alert for NVDA.US (Above '))).toBe(true)
    expect(labels.some(label => label.includes('100'))).toBe(true)
    expect(labels.some(label => label.includes('200'))).toBe(true)
    expect(labels.join(' ')).not.toContain('undefined')
  })

  it('names a drawdown rule by the localized portfolio title, not an internal id', async () => {
    const labels = await labelsOf([buildAlertRule({ type: 'portfolio_drawdown', threshold: 0.1 }, 'd', 0)])
    expect(labels).toContain('Disable alert for Portfolio (Drawdown > 10%)')
    expect(labels).toContain('Remove alert for Portfolio (Drawdown > 10%)')
  })
})

describe('AlertCard percent summaries', () => {
  it('keeps the decimals of a weight range', async () => {
    expect(await summaryOf(weightRule(0.125, 0.254))).toContain('Weight outside [12.5%, 25.4%]')
  })

  it('keeps whole-number weights readable and an open upper bound as ∞', async () => {
    expect(await summaryOf(weightRule(0.1, 0.3))).toContain('Weight outside [10%, 30%]')
    expect(await summaryOf(weightRule(0.1, undefined))).toContain('Weight outside [10%, ∞]')
    expect(await summaryOf(weightRule(undefined, 0.3))).toContain('Weight outside [0%, 30%]')
  })

  it('keeps the decimals of a drawdown threshold', async () => {
    const rule = (threshold: number) => buildAlertRule({ type: 'portfolio_drawdown', threshold }, 'd', 0)

    expect(await summaryOf(rule(0.025))).toContain('Drawdown > 2.5%')
    expect(await summaryOf(rule(0.1))).toContain('Drawdown > 10%')
  })
})

describe('AlertCard dates', () => {
  const createdAt = Date.UTC(2026, 7, 18, 8, 30)
  const lastTriggeredAt = Date.UTC(2026, 7, 19, 2, 5)

  it('formats the created and last-triggered dates with the active UI language', async () => {
    const i18n = makeI18n()
    const rule: AlertRule = {
      ...buildAlertRule({ type: 'price_above', symbol: 'AAPL.US', targetPrice: 200 }, 'dates', createdAt),
      lastTriggeredAt,
    }
    const container = document.createElement('div')
    document.body.appendChild(container)
    const root = createRoot(container)
    // A direct Date#toLocale* call would follow the host locale again (#778).
    const dateToLocaleDateString = Date.prototype.toLocaleDateString
    const dateToLocaleString = Date.prototype.toLocaleString
    const reject = () => { throw new Error('the card must format dates through @finagent/i18n') }

    try {
      Date.prototype.toLocaleDateString = reject
      Date.prototype.toLocaleString = reject
      await act(async () => {
        root.render(
          <I18nextProvider i18n={i18n}>
            <AlertCard rule={rule} />
          </I18nextProvider>,
        )
      })
      for (const locale of ['en-US', 'zh-CN', 'en-US'] as const) {
        await act(async () => { await i18n.changeLanguage(locale) })
        const text = container.textContent ?? ''
        expect(text).toContain(formatDate(createdAt, locale))
        expect(text).toContain(formatDateTime(lastTriggeredAt, locale))
      }
    } finally {
      Date.prototype.toLocaleDateString = dateToLocaleDateString
      Date.prototype.toLocaleString = dateToLocaleString
      await act(async () => root.unmount())
      container.remove()
    }
  })

  it('omits the last-triggered line while the rule never fired', async () => {
    const rule = buildAlertRule({ type: 'price_above', symbol: 'AAPL.US', targetPrice: 200 }, 'dates', createdAt)
    const text = await summaryOf(rule)

    expect(text).toContain(formatDate(createdAt, 'en-US'))
    expect(text).not.toContain('Last triggered')
  })
})
