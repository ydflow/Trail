import { afterAll, beforeAll, expect, it } from 'bun:test'
import React, { act } from 'react'
import { createStore, getDefaultStore, Provider } from 'jotai'
import { activeSymbolAtom, activeViewAtom, navSectionAtom, watchlistAtom } from '../../atoms'
import { commandPaletteOpenAtom, openStockSearchAtom } from '../../atoms/commandPaletteAtoms'
import { fallbackClient, FinagentClientProvider, type FinagentClient } from '../../client'
import { withI18n } from '../../test/i18n'
import { I18nextProvider, makeTestI18n } from '../../test/i18nTest'
import { installHappyDom } from '../../test/setupHappyDom'

let dom: ReturnType<typeof installHappyDom>
const previousObserver = Object.getOwnPropertyDescriptor(globalThis, 'ResizeObserver')

beforeAll(() => {
  dom = installHappyDom()
  Object.defineProperty(globalThis, 'ResizeObserver', { configurable: true, value: dom.window.ResizeObserver })
})

afterAll(() => {
  if (previousObserver) Object.defineProperty(globalThis, 'ResizeObserver', previousObserver)
  else Reflect.deleteProperty(globalThis, 'ResizeObserver')
  dom.restore()
})

it('searches one local directory per open, merges duplicate matches and opens a stock without adding it', async () => {
  const { createRoot } = await import('react-dom/client')
  const { CommandPalette } = await import('./CommandPalette')
  const container = document.createElement('div')
  document.body.append(container)
  const root = createRoot(container)
  const store = getDefaultStore()
  const previous = {
    symbol: store.get(activeSymbolAtom), view: store.get(activeViewAtom),
    section: store.get(navSectionAtom), watchlist: store.get(watchlistAtom),
  }
  const reads: boolean[] = []
  const unexpected = async () => { throw new Error('Unexpected Tushare operation') }
  const client: FinagentClient = {
    ...fallbackClient,
    tushare: {
      status: unexpected, setEnabled: unexpected, setToken: unexpected, test: unexpected, testAndEnable: unexpected,
      financials: unexpected, moneyflow: unexpected,
      stocks: async refresh => {
        reads.push(refresh)
        if (reads.length > 1) throw new Error('private diagnostic')
        return { ok: true, data: { updatedAt: 1, items: [
          { symbol: '600519.SH', name: '贵州茅台' },
          { symbol: '000001.SZ', name: '平安银行' },
          { symbol: '601398.SH', name: '工商银行' },
          { symbol: '600123.SH', name: 'XD示例科', fullName: '示例科技股份有限公司' },
          { symbol: '600519.SH', name: '贵州茅台' },
        ] } }
      },
    },
  }
  const search = (value: string) => act(async () => {
    const input = container.querySelector('input')!
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, value)
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })
  try {
    store.set(watchlistAtom, ['000001.SZ'])
    store.set(activeViewAtom, 'chart')
    store.set(navSectionAtom, 'settings')
    await act(async () => root.render(withI18n(
      <FinagentClientProvider client={client}><CommandPalette /></FinagentClientProvider>, 'zh-CN',
    )))
    expect(reads).toEqual([])
    await act(async () => store.set(commandPaletteOpenAtom, true))
    await search('000001')
    expect(container.querySelectorAll('[role="option"]')).toHaveLength(1)
    expect(container.textContent).toContain('平安银行')
    await search('600519.sh')
    expect(container.querySelectorAll('[role="option"]')).toHaveLength(1)
    expect(container.textContent).toContain('贵州茅台')
    for (const query of ['xd示例', '示例科技', '例科技', '示例科技股份有限公司']) {
      await search(query)
      const options = container.querySelectorAll('[data-testid="tushare-stock"]')
      expect(options).toHaveLength(1)
      expect(options[0].textContent).toContain('XD示例科')
      expect(options[0].textContent).toContain('600123.SH')
      if (query !== 'xd示例') expect(options[0].textContent).toContain('示例科技股份有限公司')
    }
    await search('银行')
    await act(async () => {
      container.querySelector('input')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }))
    })
    expect(container.querySelector('[aria-selected="true"]')?.textContent).toContain('工商银行')
    await search('茅台')
    const stock = container.querySelector<HTMLElement>('[data-testid="tushare-stock"]')!
    expect(stock.dataset.symbol).toBe('600519.SH')
    expect(reads).toEqual([false])
    await act(async () => {
      container.querySelector('input')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, isComposing: true }))
    })
    expect(store.get(commandPaletteOpenAtom)).toBe(true)
    await act(async () => stock.click())
    expect(store.get(activeSymbolAtom)).toBe('600519.SH')
    expect(store.get(activeViewAtom)).toBe('overview')
    expect(store.get(navSectionAtom)).toBe('watchlist')
    expect(store.get(watchlistAtom)).toEqual(['000001.SZ'])
    expect(store.get(commandPaletteOpenAtom)).toBe(false)
    await act(async () => store.set(commandPaletteOpenAtom, true))
    await search('aapl.us')
    expect(container.textContent).toContain('AAPL.US')
    expect(container.textContent).not.toContain('private diagnostic')
    expect(reads).toEqual([false, false])
  } finally {
    await act(async () => root.unmount())
    store.set(commandPaletteOpenAtom, false)
    store.set(activeSymbolAtom, previous.symbol)
    store.set(activeViewAtom, previous.view)
    store.set(navSectionAtom, previous.section)
    store.set(watchlistAtom, previous.watchlist)
    container.remove()
  }
})

it('opens in stock mode and undoes removal in place without losing the original watchlist order', async () => {
  const { createRoot } = await import('react-dom/client')
  const { CommandPalette } = await import('./CommandPalette')
  const store = createStore()
  const original = ['600519.SH', '300750.SZ']
  store.set(watchlistAtom, original)
  store.set(openStockSearchAtom)
  const container = document.createElement('div')
  document.body.append(container)
  const root = createRoot(container)
  try {
    await act(async () => root.render(withI18n(<Provider store={store}><CommandPalette /></Provider>, 'zh-CN')))
    expect(container.querySelector('[data-testid="search-symbol"]')?.getAttribute('aria-pressed')).toBe('true')
    const input = container.querySelector('input')!
    await act(async () => container.querySelector<HTMLButtonElement>('[data-testid="search-watch"]')!.click())
    expect(store.get(watchlistAtom)).toEqual(['300750.SZ'])
    expect(container.textContent).toContain('撤销')
    expect(document.activeElement).toBe(input)
    await act(async () => {
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true }))
    })
    expect(store.get(watchlistAtom)).toEqual(original)
    expect(container.textContent).toContain('已撤销')
    // Mouse actions belong to the row, even when another stock has keyboard focus.
    const star = container.querySelector<HTMLButtonElement>('[aria-label="移出自选 · 宁德时代"]')!
    await act(async () => star.click())
    expect(store.get(watchlistAtom)).toEqual(['600519.SH'])
    expect(store.get(commandPaletteOpenAtom)).toBe(true)
    const key = (key: string, mods: KeyboardEventInit) => act(async () => {
      input.dispatchEvent(new KeyboardEvent('keydown', { key, ...mods, bubbles: true }))
    })
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, '600519')
      input.dispatchEvent(new Event('input', { bubbles: true }))
    })
    // A changed query owns its native Undo. Only the footer should restore the row now.
    await key('z', { ctrlKey: true })
    await key('z', { metaKey: true })
    expect(store.get(watchlistAtom)).toEqual(['600519.SH'])
    const undo = container.querySelector<HTMLButtonElement>('footer [role="status"] button')!
    expect(undo.hasAttribute('title')).toBe(false)
    await act(async () => undo.click())
    expect(store.get(watchlistAtom)).toEqual(original)
    for (const [index, scope] of ['all', 'symbol', 'navigation', 'action'].entries()) {
      await key(String(index + 1), { altKey: true })
      expect(container.querySelector('[data-testid="search-' + scope + '"]')?.getAttribute('aria-pressed')).toBe('true')
      expect(input.value).toBe('600519')
      expect(document.activeElement).toBe(input)
    }
    await key('2', { altKey: true })
    await key('d', { metaKey: true })
    await key('d', { metaKey: true, repeat: true })
    expect(store.get(watchlistAtom)).toEqual(['300750.SZ'])
    await key('z', { metaKey: true })
    expect(store.get(watchlistAtom)).toEqual(original)
  } finally {
    await act(async () => root.unmount())
    container.remove()
  }
})

for (const shortcut of ['Ctrl+K', '⌘K', 'Escape']) {
  it(`returns focus to the opener when closed with ${shortcut}`, async () => {
    const { createRoot } = await import('react-dom/client')
    const { CommandPalette } = await import('./CommandPalette')
    const container = document.createElement('div')
    const opener = document.createElement('button')
    document.body.append(opener, container)
    const root = createRoot(container)
    const toggle = { key: 'k', ctrlKey: shortcut !== '⌘K', metaKey: shortcut === '⌘K', bubbles: true }
    try {
      await act(async () => root.render(<I18nextProvider i18n={makeTestI18n('en-US')}><CommandPalette /></I18nextProvider>))
      opener.focus()
      await act(async () => { opener.dispatchEvent(new KeyboardEvent('keydown', toggle)) })
      await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()))
      const input = container.querySelector('input')
      expect(input).not.toBeNull()
      expect(document.activeElement).toBe(input)
      const close = shortcut === 'Escape' ? { key: 'Escape', bubbles: true } : toggle
      await act(async () => { input!.dispatchEvent(new KeyboardEvent('keydown', close)) })
      expect(container.querySelector('input')).toBeNull()
      expect(document.activeElement === opener).toBe(true)
    } finally {
      await act(async () => root.unmount())
      getDefaultStore().set(commandPaletteOpenAtom, false)
      container.remove()
      opener.remove()
    }
  })
}
