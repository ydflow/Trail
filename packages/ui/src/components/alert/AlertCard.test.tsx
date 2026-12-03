import { afterAll, beforeAll, describe, expect, it } from 'bun:test'
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { createInstance } from 'i18next'
import { I18nextProvider, initReactI18next } from 'react-i18next'
import type { AlertRule } from '@finagent/core'
import { alerts as enAlerts } from '../../../../i18n/src/locales/en-US/alerts'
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
    resources: { 'en-US': { alerts: enAlerts } },
    lng: 'en-US',
    defaultNS: 'alerts',
    ns: ['alerts'],
    interpolation: { escapeValue: false },
    nsSeparator: '.',
    keySeparator: '.',
    initImmediate: false,
  })
  return instance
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
