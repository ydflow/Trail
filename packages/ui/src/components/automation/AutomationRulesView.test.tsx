import { afterAll, beforeAll, describe, expect, it } from 'bun:test'
import React, { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { Provider } from 'jotai'
import type { AutomationRule, AutomationRun } from '@finagent/core'
import { fallbackClient, FinagentClientProvider, type FinagentClient } from '../../client'
import { installHappyDom } from '../../test/setupHappyDom'
import { withI18n } from '../../test/i18n'
import { AutomationRulesView } from './AutomationRulesView'
import { RuleCard } from './RuleCard'

let restoreDom: (() => void) | undefined

beforeAll(() => {
  restoreDom = installHappyDom().restore
})

afterAll(() => {
  restoreDom?.()
})

const RULE: AutomationRule = {
  id: 'rule-1',
  type: 'watchlist-daily-review',
  enabled: true,
  notify: 'material-only',
  createdAt: 1_700_000_000_000,
}

const RUN: AutomationRun = {
  id: 'run-1',
  ruleId: 'rule-1',
  ranAt: 1_700_000_000_000,
  evaluated: 5,
  materialChanges: 1,
  analyzed: 1,
  notified: true,
  failures: [],
}

interface SaveRecord {
  rule: AutomationRule
  calls: number
}

function clientWithRules(options: {
  save?: (rule: AutomationRule) => void
  saveOk?: boolean
  saveGate?: Promise<void>
  finish?: (id: string) => Promise<AutomationRun>
  run?: AutomationRun
  rules?: AutomationRule[]
} = {}): {
  client: FinagentClient
  saveCalls: SaveRecord[]
  runRuleCalls: string[]
} {
  const saveCalls: SaveRecord[] = []
  const runRuleCalls: string[] = []
  const currentRun = options.run ?? RUN
  const client: FinagentClient = {
    ...fallbackClient,
    automation: {
      listRules: async () => ({ ok: true, data: options.rules ?? [RULE] }),
      saveRule: async (rule: AutomationRule) => {
        saveCalls.push({ rule, calls: saveCalls.length + 1 })
        options.save?.(rule)
        if (options.saveGate) await options.saveGate
        return options.saveOk === false
          ? { ok: false as const, error: { code: 'SAVE_FAILED', message: 'disk is read-only' } }
          : { ok: true as const, data: rule }
      },
      removeRule: async () => ({ ok: true, data: undefined }),
      runRule: async (input: { ruleId: string }) => {
        runRuleCalls.push(input.ruleId)
        return { ok: true, data: options.finish ? await options.finish(input.ruleId) : currentRun }
      },
      listRuns: async () => ({ ok: true, data: [currentRun] }),
      buildBrief: async () => ({ ok: false, error: { code: 'NONE', message: 'missing' } }),
    },
  } as unknown as FinagentClient
  return { client, saveCalls, runRuleCalls }
}

async function flushAsync(rounds = 5): Promise<void> {
  for (let i = 0; i < rounds; i += 1) {
    await act(async () => {
      const { promise, resolve } = Promise.withResolvers<void>()
      setTimeout(resolve, 0)
      await promise
    })
  }
}

function render(client: FinagentClient): { container: HTMLDivElement; root: Root } {
  const container = document.createElement('div')
  document.body.appendChild(container)
  const root = createRoot(container)
  return { container, root }
}

describe('AutomationRulesView', () => {
  it('renders rule cards with schedule summary and notify mode', async () => {
    const { client } = clientWithRules()
    const { container, root } = render(client)

    await act(async () => {
      root.render(
        withI18n(
          <FinagentClientProvider client={client}>
            <AutomationRulesView />
          </FinagentClientProvider>
        )
      )
    })
    await flushAsync()

    const text = container.textContent ?? ''
    expect(text).toContain('Watchlist daily review')
    expect(text).toContain('Weekdays 16:30')
    expect(text).toContain('Material only')
    expect(text).toContain('Last run')
    expect(text).toContain('5 evaluated')

    await act(async () => {
      root.unmount()
    })
    container.remove()
  })

  it('carries rounded minutes into the next hour', async () => {
    const { client } = clientWithRules({
      rules: [
        { ...RULE, id: 'rule-2', hour: 16.999 },
        { ...RULE, id: 'rule-3', hour: 16.5 },
      ],
    })
    const { container, root } = render(client)

    await act(async () => {
      root.render(
        withI18n(
          <FinagentClientProvider client={client}>
            <AutomationRulesView />
          </FinagentClientProvider>
        )
      )
    })
    await flushAsync()

    const text = container.textContent ?? ''
    expect(text).toContain('Weekdays 17:00')
    expect(text).toContain('Weekdays 16:30')
    expect(text).not.toContain('16:60')

    await act(async () => {
      root.unmount()
    })
    container.remove()
  })

  it.each([
    ['Asia/Shanghai', 'en-US', ['Mon 16:30', 'Sun, Wed, Sat 16:30', 'Daily 16:30', 'Weekdays 16:30']],
    ['Asia/Shanghai', 'zh-CN', ['周一 16:30', '周日, 周三, 周六 16:30', '每日 16:30', '工作日 16:30']],
    ['America/Los_Angeles', 'en-US', ['Mon 16:30', 'Sun, Wed, Sat 16:30', 'Daily 16:30', 'Weekdays 16:30']],
    ['America/Los_Angeles', 'zh-CN', ['周一 16:30', '周日, 周三, 周六 16:30', '每日 16:30', '工作日 16:30']],
  ] as const)('shows the configured weekdays in %s for %s', async (timeZone, locale, summaries) => {
    const originalTimeZone = process.env.TZ
    process.env.TZ = timeZone
    const { client } = clientWithRules({
      rules: [[1], [0, 3, 6], [0, 1, 2, 3, 4, 5, 6], [1, 2, 3, 4, 5]].map((days, index) => ({
        ...RULE,
        id: `rule-${index}`,
        hour: 16.5,
        days,
      })),
    })
    const { container, root } = render(client)

    try {
      await act(async () => {
        root.render(
          withI18n(
            <FinagentClientProvider client={client}>
              <AutomationRulesView />
            </FinagentClientProvider>,
            locale
          )
        )
      })
      await flushAsync()

      const shown = Array.from(container.querySelectorAll('div'))
        .filter((node) => node.childElementCount === 0)
        .map((node) => node.textContent ?? '')
        .filter((text) => text.endsWith('16:30'))
      expect(shown).toEqual([...summaries])
    } finally {
      await act(async () => {
        root.unmount()
      })
      container.remove()
      if (originalTimeZone === undefined) delete process.env.TZ
      else process.env.TZ = originalTimeZone
    }
  })
  

  it('shows an explicit no-material-change outcome for a completed run', async () => {
    const quietRun: AutomationRun = {
      ...RUN,
      materialChanges: 0,
      analyzed: 0,
      notified: false,
      outcome: 'no_material_update',
      scopeSnapshot: {
        kind: 'portfolio',
        symbols: ['AAPL.US', 'MSFT.US'],
        capturedAt: RUN.ranAt,
      },
    }
    const { client } = clientWithRules({ run: quietRun })
    const { container, root } = render(client)

    await act(async () => {
      root.render(
        withI18n(
          <FinagentClientProvider client={client}>
            <AutomationRulesView />
          </FinagentClientProvider>
        )
      )
    })
    await flushAsync()

    expect(container.textContent ?? '').toContain('No material changes')

    await act(async () => {
      root.unmount()
    })
    container.remove()
  })

  it('toggle calls saveRule with the flipped rule', async () => {
    const { client, saveCalls } = clientWithRules()
    const { container, root } = render(client)

    await act(async () => {
      root.render(
        withI18n(
          <FinagentClientProvider client={client}>
            <AutomationRulesView />
          </FinagentClientProvider>
        )
      )
    })
    await flushAsync()

    const toggle = container.querySelector('[role="switch"]')
    expect(toggle).not.toBeNull()
    await act(async () => {
      ;(toggle as HTMLElement).click()
    })
    await flushAsync()

    expect(saveCalls).toHaveLength(1)
    expect(saveCalls[0]?.rule.id).toBe('rule-1')
    expect(saveCalls[0]?.rule.enabled).toBe(false)
    expect(container.querySelector('[role="switch"]')?.getAttribute('aria-checked')).toBe('false')
    expect(container.querySelector('[role="alert"]')).toBeNull()

    await act(async () => {
      root.unmount()
    })
    container.remove()
  })

  it('restores the previous toggle state and explains a failed save', async () => {
    const { client, saveCalls } = clientWithRules({ saveOk: false })
    const { container, root } = render(client)

    await act(async () => {
      root.render(
        withI18n(
          <FinagentClientProvider client={client}>
            <AutomationRulesView />
          </FinagentClientProvider>
        )
      )
    })
    await flushAsync()

    const toggle = container.querySelector('[role="switch"]')
    expect(toggle?.getAttribute('aria-checked')).toBe('true')
    await act(async () => {
      ;(toggle as HTMLElement).click()
    })
    await flushAsync()

    expect(saveCalls).toHaveLength(1)
    expect(saveCalls[0]?.rule.enabled).toBe(false)
    expect(container.querySelector('[role="switch"]')?.getAttribute('aria-checked')).toBe('true')
    expect(container.querySelector('[role="alert"]')?.textContent).toContain(
      'Could not save the rule change. Please try again.'
    )

    await act(async () => {
      root.unmount()
    })
    container.remove()
  })

  it('allows one pending save per rule and restores each failed toggle', async () => {
    let finish!: () => void
    const saveGate = new Promise<void>((resolve) => { finish = resolve })
    const { client, saveCalls } = clientWithRules({
      saveGate, saveOk: false, rules: [RULE, { ...RULE, id: 'rule-2' }],
    })
    const { container, root } = render(client)
    const switches = () => Array.from(container.querySelectorAll<HTMLButtonElement>('[role="switch"]'))
    try {
      await act(async () => root.render(withI18n(
        <FinagentClientProvider client={client}><AutomationRulesView /></FinagentClientProvider>
      )))
      await flushAsync()
      await act(async () => { switches()[0].click() })
      expect(switches().map(button => button.disabled)).toEqual([true, false])
      await act(async () => {
        switches()[0].click()
        switches()[1].click()
      })
      expect(saveCalls.map(entry => entry.rule.id)).toEqual(['rule-1', 'rule-2'])
      await act(async () => { finish(); await saveGate })
      await flushAsync()
      expect(switches().map(button => button.disabled)).toEqual([false, false])
      expect(switches().map(button => button.getAttribute('aria-checked'))).toEqual(['true', 'true'])
      expect(container.querySelector('[role="alert"]')).not.toBeNull()
    } finally {
      finish()
      await act(async () => root.unmount())
      container.remove()
    }
  })

  it('Run now calls runRule with the rule id', async () => {
    const { client, runRuleCalls } = clientWithRules()
    const { container, root } = render(client)

    await act(async () => {
      root.render(
        withI18n(
          <FinagentClientProvider client={client}>
            <AutomationRulesView />
          </FinagentClientProvider>
        )
      )
    })
    await flushAsync()

    const runButton = Array.from(container.querySelectorAll('button')).find((button) =>
      (button.textContent ?? '').includes('Run now')
    )
    expect(runButton).not.toBeUndefined()
    await act(async () => {
      runButton?.click()
    })
    await flushAsync()

    expect(runRuleCalls).toEqual(['rule-1'])

    await act(async () => {
      root.unmount()
    })
    container.remove()
  })

  it('shows an empty state when the channel is missing', async () => {
    const { container, root } = render(fallbackClient)

    await act(async () => {
      root.render(
        withI18n(
          <FinagentClientProvider client={fallbackClient}>
            <AutomationRulesView />
          </FinagentClientProvider>
        )
      )
    })
    await flushAsync()

    expect(container.textContent ?? '').toContain('No automation rules yet.')

    await act(async () => {
      root.unmount()
    })
    container.remove()
  })
})

it('tracks simultaneous rule runs independently, including a failed first run', async () => {
  const a = Promise.withResolvers<AutomationRun>()
  const b = Promise.withResolvers<AutomationRun>()
  const { client, runRuleCalls } = clientWithRules({
    rules: [RULE, { ...RULE, id: 'rule-2', type: 'weekly-thesis-review' }],
    finish: id => id === RULE.id ? a.promise : b.promise,
  })
  const { container, root } = render(client)
  try {
    await act(async () => { root.render(withI18n(
      <FinagentClientProvider client={client}><AutomationRulesView /></FinagentClientProvider>
    )) })
    await flushAsync()
    const buttons = Array.from(container.querySelectorAll('button')).filter(b => b.textContent?.includes('Run now'))
    expect(buttons).toHaveLength(2)
    for (const button of buttons) await act(async () => button.click())
    expect(buttons.map(b => b.disabled)).toEqual([true, true])
    await act(async () => a.reject(new Error('offline')))
    expect(buttons.map(b => b.disabled)).toEqual([false, true])
    await act(async () => b.resolve({ ...RUN, ruleId: 'rule-2', id: 'run-2', evaluated: 21 }))
    expect(buttons.map(b => b.disabled)).toEqual([false, false])
    expect(runRuleCalls).toEqual(['rule-1', 'rule-2'])
    expect(container.textContent).toContain('21 evaluated')
  } finally {
    act(() => root.unmount())
    container.remove()
  }
})

for (const { locale, watchlist, portfolio, runNow, runningText } of [
  { locale: 'zh-CN', watchlist: '每日自选回顾', portfolio: '投资组合每日简报', runNow: '立即运行', runningText: '运行中…' },
  { locale: 'en-US', watchlist: 'Watchlist daily review', portfolio: 'Portfolio daily brief', runNow: 'Run now', runningText: 'Running…' },
] as const) {
  it(`names each run button after its rule in ${locale}`, async () => {
    const { container, root } = render(fallbackClient)
    const ran: string[] = []
    const show = (running: boolean) => act(async () => { root.render(withI18n(
      <>
        <RuleCard rule={RULE} running={running} onToggle={() => {}} onRun={id => ran.push(id)} />
        <RuleCard rule={{ ...RULE, id: 'rule-2', type: 'portfolio-daily-brief' }} running={running} onToggle={() => {}} onRun={id => ran.push(id)} />
      </>, locale
    )) })
    const runButtons = () => Array.from(container.querySelectorAll<HTMLButtonElement>('button:not([role="switch"])'))
    const names = () => runButtons().map(button => button.getAttribute('aria-label') ?? button.textContent)
    try {
      await show(false)
      expect(runButtons().map(button => button.textContent)).toEqual([runNow, runNow])
      expect(names()).toEqual([`${watchlist} ${runNow}`, `${portfolio} ${runNow}`])
      for (const button of runButtons()) await act(async () => button.click())
      expect(ran).toEqual(['rule-1', 'rule-2'])

      await show(true)
      expect(runButtons().map(button => button.textContent)).toEqual([runningText, runningText])
      expect(names()).toEqual([`${watchlist} ${runningText}`, `${portfolio} ${runningText}`])
      expect(runButtons().map(button => button.disabled)).toEqual([true, true])
    } finally {
      act(() => root.unmount())
      container.remove()
    }
  })
}

async function renderTwoRulesAndPaused(): Promise<{
  finish: (id: string, run?: AutomationRun) => Promise<void>
  runButtons: () => string[]
  click: (index: number, times?: number) => Promise<void>
  switches: () => HTMLButtonElement[]
  saveCalls: SaveRecord[]
  runRuleCalls: string[]
  cleanup: () => void
}> {
  const pending = new Map<string, ReturnType<typeof Promise.withResolvers<AutomationRun>>>()
  const { client, saveCalls, runRuleCalls } = clientWithRules({
    rules: [
      RULE,
      { ...RULE, id: 'rule-2', type: 'weekly-thesis-review' },
      { ...RULE, id: 'rule-3', type: 'portfolio-daily-brief', enabled: false },
    ],
    finish: id => {
      const request = Promise.withResolvers<AutomationRun>()
      pending.set(id, request)
      return request.promise
    },
  })
  const { container, root } = render(client)
  await act(async () => { root.render(withI18n(
    <Provider><FinagentClientProvider client={client}><AutomationRulesView /></FinagentClientProvider></Provider>
  )) })
  await flushAsync()
  const switches = () => Array.from(container.querySelectorAll<HTMLButtonElement>('[role="switch"]'))
  const buttons = () => Array.from(container.querySelectorAll<HTMLButtonElement>('button:not([role="switch"])'))
  return {
    finish: async (id, run) => {
      await act(async () => {
        if (run) pending.get(id)?.resolve(run)
        else pending.get(id)?.reject(new Error('offline'))
      })
      await flushAsync()
    },
    runButtons: () => buttons().map(button => `${button.textContent}${button.disabled ? ' (disabled)' : ''}`),
    click: async (index, times = 1) => {
      await act(async () => {
        for (let i = 0; i < times; i += 1) buttons()[index]?.click()
      })
    },
    switches,
    saveCalls,
    runRuleCalls,
    cleanup: () => {
      act(() => root.unmount())
      container.remove()
    },
  }
}

const READY = 'Run now'
const BUSY = 'Running… (disabled)'
const PAUSED = 'Run now (disabled)'

it.each(['rule-1', 'rule-2'])('keeps each rule busy until its own run ends when %s finishes first', async (first) => {
  const second = first === 'rule-1' ? 'rule-2' : 'rule-1'
  const view = await renderTwoRulesAndPaused()
  try {
    expect(view.runButtons()).toEqual([READY, READY, PAUSED])
    await view.click(0, 2)
    expect(view.runButtons()).toEqual([BUSY, READY, PAUSED])
    await view.click(1)
    expect(view.runButtons()).toEqual([BUSY, BUSY, PAUSED])
    await view.click(0)
    await view.click(2)
    expect(view.runRuleCalls).toEqual(['rule-1', 'rule-2'])

    await view.finish(first, { ...RUN, id: 'first', ruleId: first })
    expect(view.runButtons()).toEqual(first === 'rule-1' ? [READY, BUSY, PAUSED] : [BUSY, READY, PAUSED])
    await view.finish(second, { ...RUN, id: 'second', ruleId: second })
    expect(view.runButtons()).toEqual([READY, READY, PAUSED])
    expect(view.runRuleCalls).toEqual(['rule-1', 'rule-2'])
  } finally {
    view.cleanup()
  }
})

it('retries a failed rule while the other rule is still running', async () => {
  const view = await renderTwoRulesAndPaused()
  try {
    await view.click(0)
    await view.click(1)
    await view.finish('rule-1')
    expect(view.runButtons()).toEqual([READY, BUSY, PAUSED])

    await view.click(0)
    expect(view.runButtons()).toEqual([BUSY, BUSY, PAUSED])
    expect(view.runRuleCalls).toEqual(['rule-1', 'rule-2', 'rule-1'])

    await view.finish('rule-2', { ...RUN, id: 'other', ruleId: 'rule-2' })
    expect(view.runButtons()).toEqual([BUSY, READY, PAUSED])
    await view.finish('rule-1', { ...RUN, id: 'retry' })
    expect(view.runButtons()).toEqual([READY, READY, PAUSED])
    expect(view.runRuleCalls).toEqual(['rule-1', 'rule-2', 'rule-1'])
  } finally {
    view.cleanup()
  }
})

it('keeps the enable switches usable while a rule is running', async () => {
  const view = await renderTwoRulesAndPaused()
  try {
    await view.click(0)
    expect(view.switches().map(toggle => toggle.disabled)).toEqual([false, false, false])
    await act(async () => view.switches()[2]?.click())
    await flushAsync()
    expect(view.saveCalls.map(({ rule }) => [rule.id, rule.enabled])).toEqual([['rule-3', true]])
    expect(view.runButtons()).toEqual([BUSY, READY, READY])

    await act(async () => view.switches()[0]?.click())
    await flushAsync()
    expect(view.saveCalls.map(({ rule }) => [rule.id, rule.enabled])).toEqual([['rule-3', true], ['rule-1', false]])
    expect(view.runButtons()).toEqual([BUSY, READY, READY])

    await view.finish('rule-1', RUN)
    expect(view.runButtons()).toEqual([PAUSED, READY, READY])
    expect(view.runRuleCalls).toEqual(['rule-1'])
  } finally {
    view.cleanup()
  }
})
