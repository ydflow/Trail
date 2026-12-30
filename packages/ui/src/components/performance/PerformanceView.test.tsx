import { afterAll, afterEach, beforeAll, describe, expect, it } from 'bun:test'
import { initReactI18next } from 'react-i18next'
import { createInstance } from 'i18next'
import { buildI18nOptions } from '@finagent/i18n'
import { getDefaultStore } from 'jotai'
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import type {
  PerformanceHorizon,
  SkillCalibration,
  SkillPerformance,
  StrategyCalibration,
  StrategyPerformance,
} from '@finagent/core'
import { installHappyDom } from '../../test/setupHappyDom'
import { performanceHorizonAtom } from '../../atoms/performanceAtoms'
import { CalibrationCard, type CalibrationRowView } from './CalibrationCard'
import { PerformanceCard, type PerformanceRowView } from './PerformanceCard'
import { PerformanceView } from './PerformanceView'

let restoreDom: (() => void) | undefined

// Views share the module-level atoms, so a view left mounted by one test would
// start its own refreshes during the next. Unmount every root after each test.
const mountedRoots: Array<ReturnType<typeof createRoot>> = []
function track(root: ReturnType<typeof createRoot>): ReturnType<typeof createRoot> {
  mountedRoots.push(root)
  return root
}

afterEach(() => {
  act(() => {
    for (const root of mountedRoots.splice(0)) root.unmount()
  })
})

beforeAll(() => {
  restoreDom = installHappyDom().restore
  // Initialize the renderer i18next instance so `useTranslation` resolves the
  // en-US resources (components call t('performance.*') in English).
  const instance = createInstance()
  instance.use(initReactI18next).init(buildI18nOptions({ locale: 'en-US' }))
})

afterAll(() => {
  restoreDom?.()
})

function renderText(element: React.ReactElement): string {
  const container = document.createElement('div')
  document.body.appendChild(container)
  const root = track(createRoot(container))
  act(() => {
    root.render(element)
  })
  return container.textContent ?? ''
}

async function flushAsync(rounds = 5): Promise<void> {
  for (let i = 0; i < rounds; i += 1) {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
  }
}

function installPerformanceApi(
  skills: SkillPerformance[],
  strategies: StrategyPerformance[],
  calibrations: SkillCalibration[] = [],
  strategyCalibrations: StrategyCalibration[] = []
): void {
  ;(window as { electronAPI?: unknown }).electronAPI = {
    performance: {
      skill: async ({ horizon }: { horizon: PerformanceHorizon }) => ({
        ok: true,
        data: skills.filter((s) => s.horizon === horizon),
      }),
      strategy: async ({ horizon }: { horizon: PerformanceHorizon }) => ({
        ok: true,
        data: strategies.filter((s) => s.horizon === horizon),
      }),
      calibration: async () => ({ ok: true, data: calibrations }),
      strategyCalibration: async () => ({ ok: true, data: strategyCalibrations }),
    },
  }
}

describe('PerformanceCard', () => {
  it('shows the Observational Only badge and em dashes for missing metrics', () => {
    const rows: PerformanceRowView[] = [
      {
        id: 's1',
        label: 'Skill One',
        samples: 5,
        hitRate: undefined,
        metric: undefined,
        unableRate: 0.2,
        insufficientData: true,
      },
    ]
    const text = renderText(
      <PerformanceCard
        title="Skill Performance"
        metricLabel="Avg Return"
        rows={rows}
        emptyMessage="No evaluated skill outcomes yet."
      />
    )
    expect(text).toContain('Skill One')
    expect(text).toContain('5')
    expect(text).toContain('Observational Only')
    // Never a fabricated '0%' — missing metrics render '—' (a zero render
    // would show as '0.00%').
    expect(text).not.toContain('0.00%')
    expect(text).toContain('—')
  })

  it('renders numbers for a sufficient group without the badge', () => {
    const rows: PerformanceRowView[] = [
      {
        id: 's2',
        label: 'Skill Two',
        samples: 40,
        hitRate: 0.65,
        metric: 2.4,
        unableRate: 0.05,
        insufficientData: false,
      },
    ]
    const text = renderText(
      <PerformanceCard
        title="Skill Performance"
        metricLabel="Avg Return"
        rows={rows}
        emptyMessage="empty"
      />
    )
    expect(text).toContain('65.0%')
    expect(text).toContain('+2.4%')
    expect(text).toContain('5.0%')
    expect(text).not.toContain('Observational Only')
  })

  it('shows the empty message when there are no rows', () => {
    const text = renderText(
      <PerformanceCard
        title="Strategy Performance"
        metricLabel="Median Excess Return"
        rows={[]}
        emptyMessage="No evaluated strategy outcomes yet."
      />
    )
    expect(text).toContain('No evaluated strategy outcomes yet.')
  })
})

describe('PerformanceView', () => {
  it('renders both cards, horizon tabs and empty states without a wired channel', async () => {
    const container = document.createElement('div')
    document.body.appendChild(container)
    const root = track(createRoot(container))
    await act(async () => {
      root.render(<PerformanceView />)
    })
    await flushAsync()

    const text = container.textContent ?? ''
    expect(text).toContain('Skill Performance')
    expect(text).toContain('Strategy Performance')
    expect(text).toContain('1 Week')
    expect(text).toContain('1 Month')
    expect(text).toContain('3 Months')
    expect(text).toContain('No evaluated skill outcomes yet.')
    expect(text).toContain('No evaluated strategy outcomes yet.')
  })

  it('renders aggregated rows from the performance channel (Observational Only + em dash)', async () => {
    installPerformanceApi(
      [
        {
          skillId: 'longbridge-value-investing',
          horizon: '1m',
          samples: 5,
          directionHitRate: 0.8,
          avgReturn: undefined,
          unableRate: 0.1,
          insufficientData: true,
        },
      ],
      [
        {
          strategyId: 'value',
          horizon: '1m',
          samples: 40,
          hitRate: 0.7,
          medianExcessReturn: 1.5,
          insufficientData: false,
        },
      ]
    )
    const container = document.createElement('div')
    document.body.appendChild(container)
    const root = track(createRoot(container))
    await act(async () => {
      root.render(<PerformanceView />)
    })
    await flushAsync()

    const text = container.textContent ?? ''
    expect(text).toContain('Longbridge Value Investing')
    expect(text).toContain('Value')
    expect(text).toContain('80.0%')
    expect(text).toContain('Observational Only')
    // avgReturn is undefined for the skill row → em dash, never '0.00%'.
    expect(text).not.toContain('0.00%')
    expect(text).toContain('—')
    expect(text).toContain('+1.5%')
  })

  it('keeps the latest 1m refresh when the earliest 1m response resolves last', async () => {
    type Pending = { horizon: PerformanceHorizon; resolve: (value: unknown) => void }
    const pendingSkill: Pending[] = []
    const pendingStrategy: Pending[] = []
    ;(window as { electronAPI?: unknown }).electronAPI = {
      performance: {
        skill: ({ horizon }: { horizon: PerformanceHorizon }) =>
          new Promise((resolve) => pendingSkill.push({ horizon, resolve })),
        strategy: ({ horizon }: { horizon: PerformanceHorizon }) =>
          new Promise((resolve) => pendingStrategy.push({ horizon, resolve })),
        calibration: async () => ({ ok: true, data: [] }),
        strategyCalibration: async () => ({ ok: true, data: [] }),
      },
    }
    const container = document.createElement('div')
    document.body.appendChild(container)
    const root = track(createRoot(container))
    await act(async () => {
      root.render(<PerformanceView />)
    })
    await flushAsync()

    // Request A: the default 1m refresh, which will resolve last.
    const earliestSkill = pendingSkill.shift()
    const earliestStrategy = pendingStrategy.shift()
    expect(earliestSkill?.horizon).toBe('1m')
    const findTab = (label: string) =>
      Array.from(container.querySelectorAll('button')).find((b) =>
        (b.textContent ?? '').includes(label)
      )
    await act(async () => {
      findTab('1 Week')?.click()
    })
    await flushAsync()

    // Request B: 1w, which the user leaves before it resolves.
    const weekSkill = pendingSkill.shift()
    const weekStrategy = pendingStrategy.shift()
    expect(weekSkill?.horizon).toBe('1w')
    await act(async () => {
      findTab('1 Month')?.click()
    })
    await flushAsync()

    // Request C: 1m again, the latest refresh, with the same horizon as A.
    const latestSkill = pendingSkill.shift()
    const latestStrategy = pendingStrategy.shift()
    expect(latestSkill?.horizon).toBe('1m')
    expect(container.textContent ?? '').toContain('Loading…')

    // B resolves while C is pending: it is stale, so it must not end loading or show data.
    await act(async () => {
      weekSkill?.resolve({ ok: true, data: [] })
      weekStrategy?.resolve({ ok: true, data: [] })
    })
    await flushAsync()
    expect(container.textContent ?? '').toContain('Loading…')
    expect(container.textContent ?? '').not.toContain('Weekly Result')

    // C resolves first and is the only result shown.
    await act(async () => {
      latestSkill?.resolve({
        ok: true,
        data: [
          {
            skillId: 'monthly-latest',
            horizon: '1m',
            samples: 40,
            directionHitRate: 0.5,
            avgReturn: 1,
            unableRate: 0,
            insufficientData: false,
          },
        ],
      })
      latestStrategy?.resolve({ ok: true, data: [] })
    })
    await flushAsync()
    expect(container.textContent ?? '').toContain('Monthly Latest')
    expect(container.textContent ?? '').not.toContain('Loading…')

    // A is the earliest 1m response and arrives last. It must not overwrite C.
    await act(async () => {
      earliestSkill?.resolve({
        ok: true,
        data: [
          {
            skillId: 'monthly-result',
            horizon: '1m',
            samples: 40,
            directionHitRate: 0.5,
            avgReturn: 1,
            unableRate: 0,
            insufficientData: false,
          },
        ],
      })
      earliestStrategy?.resolve({ ok: true, data: [] })
    })
    await flushAsync()

    const text = container.textContent ?? ''
    expect(text).toContain('Monthly Latest')
    expect(text).not.toContain('Monthly Result')
    expect(text).not.toContain('Loading…')
    expect(findTab('1 Month')?.getAttribute('aria-pressed')).toBe('true')
  })

  it('keeps the latest horizon when an earlier 1m response resolves after 1w', async () => {
    type Pending = { horizon: PerformanceHorizon; resolve: (value: unknown) => void }
    const pendingSkill: Pending[] = []
    const pendingStrategy: Pending[] = []
    ;(window as { electronAPI?: unknown }).electronAPI = {
      performance: {
        skill: ({ horizon }: { horizon: PerformanceHorizon }) =>
          new Promise((resolve) => pendingSkill.push({ horizon, resolve })),
        strategy: ({ horizon }: { horizon: PerformanceHorizon }) =>
          new Promise((resolve) => pendingStrategy.push({ horizon, resolve })),
        calibration: async () => ({ ok: true, data: [] }),
        strategyCalibration: async () => ({ ok: true, data: [] }),
      },
    }
    const container = document.createElement('div')
    document.body.appendChild(container)
    const root = track(createRoot(container))
    await act(async () => {
      root.render(<PerformanceView />)
    })
    await flushAsync()

    // Default 1m request is still pending when the user switches to 1w.
    const staleSkill = pendingSkill.shift()
    const staleStrategy = pendingStrategy.shift()
    expect(staleSkill?.horizon).toBe('1m')
    const oneWeek = Array.from(container.querySelectorAll('button')).find((b) =>
      (b.textContent ?? '').includes('1 Week')
    )
    await act(async () => {
      oneWeek?.click()
    })
    await flushAsync()

    const freshSkill = pendingSkill.shift()
    const freshStrategy = pendingStrategy.shift()
    expect(freshSkill?.horizon).toBe('1w')
    expect(container.textContent ?? '').toContain('Loading…')
    await act(async () => {
      freshSkill?.resolve({
        ok: true,
        data: [
          {
            skillId: 'weekly-result',
            horizon: '1w',
            samples: 40,
            directionHitRate: 0.5,
            avgReturn: 1,
            unableRate: 0,
            insufficientData: false,
          },
        ],
      })
      freshStrategy?.resolve({ ok: true, data: [] })
    })
    await flushAsync()
    expect(container.textContent ?? '').toContain('Weekly Result')
    expect(container.textContent ?? '').not.toContain('Loading…')

    // The stale 1m response arrives last and must not overwrite the 1w view.
    await act(async () => {
      staleSkill?.resolve({
        ok: true,
        data: [
          {
            skillId: 'monthly-result',
            horizon: '1m',
            samples: 40,
            directionHitRate: 0.5,
            avgReturn: 1,
            unableRate: 0,
            insufficientData: false,
          },
        ],
      })
      staleStrategy?.resolve({ ok: true, data: [] })
    })
    await flushAsync()

    const text = container.textContent ?? ''
    expect(text).toContain('Weekly Result')
    expect(text).not.toContain('Monthly Result')
    expect(text).not.toContain('Loading…')
    expect(oneWeek?.getAttribute('aria-pressed')).toBe('true')
  })
})

describe('CalibrationCard', () => {
  it('shows base weight, adjustment, bounded final weight and the Observational Only badge', () => {
    const rows: CalibrationRowView[] = [
      {
        id: 'c1',
        label: 'Skill One',
        baseWeight: 1,
        historicalAdjustment: 0.15,
        finalWeight: 1.15,
        samples: 50,
        insufficientData: false,
      },
      {
        id: 'c2',
        label: 'Skill Two',
        baseWeight: 1,
        historicalAdjustment: undefined,
        finalWeight: undefined,
        samples: 5,
        insufficientData: true,
      },
    ]
    const text = renderText(
      <CalibrationCard title="Skill Calibration" rows={rows} emptyMessage="empty" />
    )
    expect(text).toContain('Skill One')
    expect(text).toContain('1.00')
    expect(text).toContain('+0.15')
    expect(text).toContain('1.15')
    // Bounds are visible so a bounded weight is never presented as arbitrary.
    expect(text).toContain('0.75')
    expect(text).toContain('1.25')
    expect(text).toContain('Skill Two')
    expect(text).toContain('Observational Only')
    // Below min samples the adjustment/final weight render '—', never 0.00.
    expect(text).not.toContain('0.00%')
  })

  it('shows the empty message when there are no rows', () => {
    const text = renderText(
      <CalibrationCard title="Strategy Calibration" rows={[]} emptyMessage="No calibrated strategy outcomes yet." />
    )
    expect(text).toContain('No calibrated strategy outcomes yet.')
  })
})

describe('Performance table names', () => {
  it('names each table after the card title a screen reader reads above it (#787)', async () => {
    // The horizon tab is module state; an earlier test leaves it on 1w, and the
    // skill/strategy loaders filter by horizon.
    getDefaultStore().set(performanceHorizonAtom, '1m')
    installPerformanceApi(
      [
        {
          skillId: 'longbridge-value-investing',
          horizon: '1m',
          samples: 40,
          directionHitRate: 0.6,
          avgReturn: 1.2,
          unableRate: 0,
          insufficientData: false,
        },
      ],
      [
        {
          strategyId: 'value',
          horizon: '1m',
          samples: 40,
          hitRate: 0.6,
          medianExcessReturn: 1.5,
          insufficientData: false,
        },
      ],
      [
        {
          skillId: 'longbridge-value-investing',
          baseWeight: 1,
          historicalReliability: 0.8,
          sampleConfidence: 0.5,
          unablePenalty: 0.005,
          finalBoundedWeight: 1.15,
          samples: 50,
          insufficientData: false,
        },
      ],
      [
        {
          strategyId: 'value',
          baseWeight: 1,
          historicalReliability: 0.7,
          sampleConfidence: 1,
          unablePenalty: 0.01,
          finalBoundedWeight: 1.09,
          samples: 120,
          insufficientData: false,
        },
      ]
    )
    const container = document.createElement('div')
    document.body.appendChild(container)
    const root = track(createRoot(container))
    await act(async () => {
      root.render(<PerformanceView />)
    })
    await flushAsync()

    // A screen reader names a table from the elements aria-labelledby points at.
    // Without them every one of the four tables is announced as just "table".
    const names = Array.from(container.querySelectorAll('table')).map((table) =>
      (table.getAttribute('aria-labelledby') ?? '')
        .split(' ')
        .filter(Boolean)
        .map((id) => document.getElementById(id)?.textContent ?? '')
        .join(' ')
    )
    expect(names).toEqual([
      'Skill Performance',
      'Strategy Performance',
      'Skill Calibration',
      'Strategy Calibration',
    ])
  })
})

describe('CalibrationView wiring', () => {
  it('renders calibration rows from the calibration channel with adjustments and badge', async () => {
    installPerformanceApi(
      [],
      [],
      [
        {
          skillId: 'longbridge-value-investing',
          baseWeight: 1,
          historicalReliability: 0.8,
          sampleConfidence: 0.5,
          unablePenalty: 0.005,
          finalBoundedWeight: 1.15,
          samples: 50,
          insufficientData: false,
        },
        {
          skillId: 'macro-watch',
          baseWeight: 1,
          historicalReliability: null,
          sampleConfidence: null,
          unablePenalty: null,
          finalBoundedWeight: null,
          samples: 12,
          insufficientData: true,
        },
      ],
      [
        {
          strategyId: 'value',
          baseWeight: 1,
          historicalReliability: 0.7,
          sampleConfidence: 1,
          unablePenalty: 0.01,
          finalBoundedWeight: 1.09,
          samples: 120,
          insufficientData: false,
        },
      ]
    )
    const container = document.createElement('div')
    document.body.appendChild(container)
    const root = track(createRoot(container))
    await act(async () => {
      root.render(<PerformanceView />)
    })
    await flushAsync()

    const text = container.textContent ?? ''
    expect(text).toContain('Calibration (Advanced)')
    expect(text).toContain('Skill Calibration')
    expect(text).toContain('Strategy Calibration')
    expect(text).toContain('Longbridge Value Investing')
    expect(text).toContain('1.00')
    expect(text).toContain('+0.15')
    expect(text).toContain('1.15')
    expect(text).toContain('Macro Watch')
    expect(text).toContain('Observational Only')
    expect(text).toContain('Value')
    expect(text).toContain('1.09')
    // Bounded range is shown on the card.
    expect(text).toContain('0.75')
    expect(text).toContain('1.25')
    // Informational-only disclaimer is visible.
    expect(text).toContain('Informational only')
  })

  it('shows calibration empty states when the calibration channel is unwired', async () => {
    // No electronAPI at all — every loader degrades to [].
    delete (window as { electronAPI?: unknown }).electronAPI
    const container = document.createElement('div')
    document.body.appendChild(container)
    const root = track(createRoot(container))
    await act(async () => {
      root.render(<PerformanceView />)
    })
    await flushAsync()

    const text = container.textContent ?? ''
    expect(text).toContain('Calibration (Advanced)')
    expect(text).toContain('No calibrated skill outcomes yet.')
    expect(text).toContain('No calibrated strategy outcomes yet.')
  })
})
