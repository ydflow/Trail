import { MAINLAND_LISTINGS, type TushareStock } from '@finagent/core'
import { buildPaletteCommands, filterCommands, type PaletteCommand, type PaletteLabels } from '../../atoms/commandPaletteAtoms'
import type { DesktopPage, SettingsTab } from '../../atoms'
import { mainlandNames } from '../stock/useMainlandNames'
import { addStockCommands, normalizeListing, type SearchStock } from './stockCommands'

export const scopes = ['all', 'symbol', 'navigation', 'action'] as const
export type Scope = typeof scopes[number]
export type SearchItem = PaletteCommand & { stock?: SearchStock; page?: DesktopPage; settings?: SettingsTab }
type Group = { title: string; rows: SearchItem[] }
type Params = {
  text: string; scope: Scope; desktop: boolean; page: DesktopPage; active: string | null
  watchlist: string[]; stocks: ReadonlyMap<string, SearchStock>; t: (key: string) => string
}

export function searchDirectory(items: TushareStock[]) {
  const names = mainlandNames(items)
  const stocks = new Map<string, SearchStock>()
  for (const item of items) {
    const name = names[item.symbol] ?? item.name
    // Keep exchange abbreviations such as XD贵州茅 searchable alongside the usual short name.
    stocks.set(item.symbol, name === item.name ? item : { ...item, name, alias: item.name })
  }
  for (const stock of MAINLAND_LISTINGS) if (!stocks.has(stock.symbol)) stocks.set(stock.symbol, stock)
  return stocks
}

export function parseSearch(query: string, filter: Scope) {
  const input = query.trim()
  const prefix = input.charAt(0).normalize('NFKC')
  const scope = prefix === '>' ? 'action' : prefix === '@' ? 'symbol' : prefix === '#' ? 'navigation' : undefined
  return { scope: scope ?? filter, text: scope ? input.slice(1).trimStart() : input }
}

const extraPages = [
  ['desk', 'Desk', '工作台'], ['entry', 'New research', '创建研究'], ['archive', 'Archive', '报告 历史'],
  ['tasks', 'Tasks', '进度'], ['graph', 'Graph', '图谱'], ['methods', 'Methods', '方法'], ['lab', 'Lab', '实验'],
] as const

/** Use the same symbol resolution for browsing and for explicit commands such as “>研究 300750”. */
export function searchGroups({ text, scope, desktop, page, active, watchlist, stocks, t }: Params): Group[] {
  const symbol = active ?? watchlist[0] ?? null
  const priority = active && watchlist.includes(active) ? [active, ...watchlist.filter(s => s !== active)] : watchlist
  const nav = (id: string) => t('navigation.' + id)
  const labels: PaletteLabels = {
    navigation: {
      today: nav('today'), discover: nav('discover'), watchlist: nav(desktop ? 'watchlist' : 'workspace'), portfolio: nav('portfolio'),
      events: nav('events'), research: nav('research'), thesis: nav(desktop ? 'reviews' : 'thesis'),
      compare: nav('compare'), alerts: nav('alerts'), skills: nav('skills'),
      evaluation: nav(desktop ? 'evaluationCenter' : 'evaluation'), profile: nav('profile'), settings: nav('settings'),
    },
    openSymbol: id => id, openSymbolHint: nav('paletteOpenSymbolHint'), goToHint: nav('paletteGoToHint'),
    quickActionHint: nav('paletteQuickActionHint'), openConnections: nav('paletteConnectionSettings'),
    quickActionSettingsHint: nav('paletteQuickActionSettingsHint'), startResearch: () => nav('paletteEnterResearch'),
  }
  const build = (query: string) => buildPaletteCommands({ query, labels, activeSymbol: symbol, watchlist })
  const defaults = build('')
  const pages: SearchItem[] = [
    ...(desktop ? extraPages.map(([page, en, zh]) => ({
      id: 'page:' + page, kind: 'navigation' as const, label: nav(page), page, keywords: [en, ...zh.split(' ')],
    })) : []),
    ...defaults.filter(row => row.kind === 'navigation'),
  ]
  const makeStock = (id: string): SearchItem => ({
    kind: 'symbol', id: 'symbol:' + id, symbol: id, label: id, stock: stocks.get(id),
  })
  function findStocks(input: string) {
    const needle = normalizeListing(input)
    const candidates = build(needle).filter(row => row.kind === 'symbol')
    return addStockCommands(candidates, stocks, needle, '').map(row => makeStock(row.symbol!))
  }
  const research = (id: string | null): SearchItem => ({
    id: 'research:' + (id ?? ''), kind: 'action', action: 'research-current',
    symbol: id ?? undefined, label: nav('paletteEnterResearch'), keywords: ['research', '分析', '研究'],
  })
  const settings = (id: SettingsTab, label: string, keywords: string[]): SearchItem => ({
    id: 'settings:' + id, kind: 'action', settings: id, label: nav(label), keywords,
  })
  const connections = settings('connections', 'paletteConnectionSettings', ['connections', 'Tushare', '长桥', '数据源', 'token'])
  const models = settings('llm', 'paletteOpenModels', ['models', 'API', 'LLM', '模型', '决策'])
  const extras = [connections, models, settings('diagnostics', 'paletteOpenDiagnostics', ['diagnostics', '检查'])]
  const groups: Group[] = []
  const add = (title: string, rows: SearchItem[]) => { if (rows.length) groups.push({ title: nav(title), rows }) }
  const intent = /^(?:研究|分析|research\s+)\s*(.+)$/i.exec(text)
  // An unprefixed single character after 研究 can be a page name, e.g. 研究台.
  if (intent && (scope === 'action' || (scope === 'all' && intent[1].length >= 2 && !pages.some(row => row.label.startsWith(text))))) {
    add('paletteActions', findStocks(intent[1]).map(row => research(row.symbol!)))
    if (groups.length) return groups
  }
  if (!text && scope === 'all') {
    const archive = pages.find(row => row.page === 'archive')
    const next = archive && !['archive', 'profile', 'settings'].includes(page) ? [archive, connections] : [connections, models]
    add('paletteContext', [research(symbol), ...next])
    add('following', priority.slice(0, 4).map(makeStock))
    if (!priority.length) add('palettePages', pages.slice(0, 4))
    return groups
  }
  if (desktop && scope === 'navigation' && !text) {
    const ordered = (keys: DesktopPage[]) => keys.flatMap(key => pages.filter(row => (row.page ?? row.section) === key))
    add('paletteStudyPages', ordered(['desk', 'entry', 'archive', 'tasks', 'graph', 'methods', 'research', 'lab', 'evaluation']))
    add('paletteMarketPages', ordered(['discover', 'watchlist', 'thesis', 'portfolio', 'compare', 'alerts', 'events', 'today']))
    add('paletteToolPages', ordered(['profile', 'settings', 'skills']))
    return groups
  }
  if (scope === 'symbol' && !text) {
    add('following', priority.map(makeStock))
    add('paletteStocks', [...stocks.keys()].filter(id => !priority.includes(id)).slice(0, 20).map(makeStock))
    return groups
  }
  if (scope === 'all' || scope === 'symbol') add('paletteStocks', findStocks(text))
  if (scope === 'all' || scope === 'navigation') add('palettePages', filterCommands(text, pages))
  if (scope === 'all' || scope === 'action') {
    // Search the action by intent, not by its implicit ticker (which already has a stock row).
    const matches = filterCommands(text, [research(null), ...extras])
    add('paletteActions', matches.map(row => row.action === 'research-current' ? research(symbol) : row))
  }
  return groups
}
