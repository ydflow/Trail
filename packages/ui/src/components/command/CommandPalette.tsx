import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Command as CommandPrimitive } from 'cmdk'
import {
  Activity, ArrowDown, ArrowUp, Bell, Bot, BriefcaseBusiness, CalendarDays, ChartCandlestick,
  ChartNoAxesCombined, Check, ChevronRight, CirclePlus, ClipboardList, Columns2, Command, CornerDownLeft,
  FileSearch, FlaskConical, FolderClosed, Layers3, Library, PanelsTopLeft,
  Search, SearchX, Settings2, SlidersHorizontal, Star, Undo2, Unplug, UserRound, Waypoints, X,
  type LucideIcon,
} from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useAtom, useAtomValue, useSetAtom } from 'jotai'
import type { TushareStock } from '@finagent/core'
import { useFinagentClient } from '../../client'
import { matchingFullName } from './stockCommands'
import { parseSearch, scopes, searchDirectory, searchGroups, type Scope, type SearchItem } from './searchResults'
import {
  activeSymbolAtom, activeViewAtom, agentPanelExpandedAtom, agentSessionsDrawerAtom, desktopEnabledAtom, desktopPageAtom, navSectionAtom,
  selectDesktopSymbolAtom, settingsTabAtom, watchlistAtom,
} from '../../atoms'
import { commandPaletteOpenAtom, paletteStartAtom } from '../../atoms/commandPaletteAtoms'
import './palette.css'

export function useCommandPaletteHotkey(): void {
  const setOpen = useSetAtom(commandPaletteOpenAtom)
  useEffect(() => {
    function toggle(event: KeyboardEvent) {
      if (event.defaultPrevented || event.repeat || event.isComposing || event.altKey || event.shiftKey) return
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        setOpen(open => !open)
      }
    }
    window.addEventListener('keydown', toggle)
    return () => window.removeEventListener('keydown', toggle)
  }, [setOpen])
}

const filters = {
  all: ['all', Layers3, 'palettePrompt'],
  symbol: ['paletteStocks', ChartCandlestick, 'paletteStockPrompt'],
  navigation: ['palettePages', PanelsTopLeft, 'palettePagePrompt'],
  action: ['paletteActions', Command, 'paletteCommandPrompt'],
} as const
const icons: Record<string, LucideIcon> = {
  portfolio: BriefcaseBusiness, today: CalendarDays, discover: ChartNoAxesCombined, entry: CirclePlus,
  archive: FolderClosed, tasks: ClipboardList, graph: Waypoints, methods: Library, lab: FlaskConical,
  desk: PanelsTopLeft, watchlist: ChartCandlestick, research: FileSearch, events: CalendarDays, thesis: Bell,
  compare: Columns2, alerts: Bell, skills: Bot, evaluation: Activity, settings: Settings2, profile: UserRound,
  connections: Unplug, llm: SlidersHorizontal, diagnostics: Activity,
}

export const CommandPalette: React.FC = () => {
  const initial = useAtomValue(paletteStartAtom)
  useCommandPaletteHotkey()
  return initial ? <SearchDialog initial={initial} /> : null
}

type Change = { symbol: string; previous: number; label: string; query: string }
function Match({ value, text }: { value: string; text: string }) {
  const at = text ? value.toLowerCase().indexOf(text.toLowerCase()) : -1
  if (at < 0) return <>{value}</>
  return <>{value.slice(0, at)}<mark>{value.slice(at, at + text.length)}</mark>{value.slice(at + text.length)}</>
}
const modifier = () => /Mac/.test(navigator.platform) ? '⌘' : 'Ctrl'

function SearchDialog({ initial }: { initial: Scope }) {
  const { t } = useTranslation()
  const { tushare } = useFinagentClient()
  const setOpen = useSetAtom(commandPaletteOpenAtom)
  const [watchlist, setWatchlist] = useAtom(watchlistAtom)
  const active = useAtomValue(activeSymbolAtom)
  const desktop = useAtomValue(desktopEnabledAtom)
  const page = useAtomValue(desktopPageAtom)
  const select = useSetAtom(selectDesktopSymbolAtom)
  const navigate = useSetAtom(desktopPageAtom)
  const setExpanded = useSetAtom(agentPanelExpandedAtom)
  const setDrawer = useSetAtom(agentSessionsDrawerAtom)
  const setActiveSymbol = useSetAtom(activeSymbolAtom)
  const setActiveView = useSetAtom(activeViewAtom)
  const setNavSection = useSetAtom(navSectionAtom)
  const setSettingsTab = useSetAtom(settingsTabAtom)
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState(initial)
  const [highlight, setHighlight] = useState('')
  const [change, setChange] = useState<Change>()
  const [undone, setUndone] = useState(false)
  const [items, setItems] = useState<TushareStock[] | null | undefined>(tushare ? undefined : [])
  const [retry, setRetry] = useState(0)
  const input = useRef<HTMLInputElement>(null)
  const list = useRef<HTMLDivElement>(null)
  const { scope, text } = parseSearch(query, filter)
  const stocks = useMemo(() => searchDirectory(items ?? []), [items])
  const groups = useMemo(() => searchGroups({ scope, text, watchlist, active, page, desktop, stocks, t }),
    [scope, text, watchlist, active, page, desktop, stocks, t])
  const rows = groups.flatMap(group => group.rows)
  const selected = rows.find(row => row.id === highlight) ?? rows[0]
  const ticker = selected?.kind === 'symbol' ? selected.symbol : undefined
  const watching = !!ticker && watchlist.includes(ticker)
  const close = () => setOpen(false)
  // Only navigation leaves an expanded chat. Escape and watchlist edits stay in place.
  const finishNavigation = () => {
    setDrawer(false)
    setExpanded(false)
    close()
  }
  const labelFor = (symbol: string) => stocks.get(symbol)?.name || symbol

  useEffect(() => {
    if (!tushare) return
    let active = true
    void tushare.stocks(false).then(result => {
      if (active) setItems(result.ok ? result.data.items : null)
    }).catch(() => { if (active) setItems(null) })
    return () => { active = false }
  }, [tushare, retry])

  // Focus before the next keystroke can reach the underlying conversation.
  useLayoutEffect(() => {
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null
    input.current?.focus()
    return () => {
      if (opener?.isConnected) opener.focus({ preventScroll: true })
    }
  }, [])

  function edit(value: string) {
    setQuery(value)
    setHighlight('')
    setUndone(false)
    if (list.current) list.current.scrollTop = 0
  }
  function switchTo(next: Scope, value = text) {
    setFilter(next)
    edit(value)
    input.current?.focus()
  }
  function openSymbol(symbol: string, research: boolean) {
    const next = research ? 'research' : 'watchlist'
    if (desktop) select(symbol, next)
    else {
      setActiveSymbol(symbol)
      setActiveView('overview')
      setNavSection(next)
    }
  }
  function execute(row: SearchItem) {
    if (row.kind === 'symbol' && row.symbol) openSymbol(row.symbol, false)
    else if (row.page) navigate(row.page)
    else if (row.section) setNavSection(row.section)
    else if (row.settings) {
      setSettingsTab(row.settings)
      setNavSection('settings')
    } else if (row.action === 'research-current') {
      if (row.symbol) openSymbol(row.symbol, true)
      else if (desktop) navigate('entry')
      else setNavSection('research')
    }
    finishNavigation()
  }
  function toggleWatch(symbol: string) {
    const previous = watchlist.indexOf(symbol)
    setHighlight('symbol:' + symbol)
    setChange({ symbol, label: labelFor(symbol), previous, query })
    setUndone(false)
    setWatchlist(values => previous < 0 ? [...values, symbol] : values.filter(id => id !== symbol))
    input.current?.focus()
  }
  function undo() {
    if (!change) return
    const { symbol, previous } = change
    setWatchlist(values => {
      const next = values.filter(id => id !== symbol)
      if (previous >= 0) next.splice(previous, 0, symbol)
      return next
    })
    setChange(undefined)
    setUndone(true)
    if (change.query === query) setHighlight('symbol:' + symbol)
    input.current?.focus()
  }

  function keyboard(event: React.KeyboardEvent<HTMLDivElement>) {
    if (event.nativeEvent.isComposing || event.nativeEvent.keyCode === 229) {
      event.stopPropagation()
      return
    }
    const mod = (event.ctrlKey || event.metaKey) && !event.altKey && !event.shiftKey
    const key = event.key.toLowerCase()
    if (event.key === 'Tab') {
      const targets = Array.from(event.currentTarget.querySelectorAll<HTMLElement>('input, button:not(:disabled):not([tabindex="-1"])'))
      const index = targets.indexOf(document.activeElement as HTMLElement)
      event.preventDefault()
      targets[(index + (event.shiftKey ? -1 : 1) + targets.length) % targets.length]?.focus()
      return
    }
    if (event.key === 'Escape' || (mod && key === 'k')) close()
    else if (mod && desktop && key === 'n') { navigate('entry'); finishNavigation() }
    else if (mod && ticker && key === 'd') { if (!event.repeat) toggleWatch(ticker) }
    else if (mod && change?.query === query && key === 'z') undo()
    else if (mod && ticker && key === 'enter') { openSymbol(ticker, true); finishNavigation() }
    else if (event.altKey && !event.ctrlKey && /^[1-4]$/.test(key)) switchTo(scopes[Number(key) - 1])
    else if (key === 'enter' && event.target instanceof HTMLButtonElement) event.target.click()
    else return
    event.preventDefault()
    event.stopPropagation()
  }

  const stockScope = scope === 'symbol' || (scope === 'all' && !!text && (!selected || selected.kind === 'symbol'))
  const directoryHint = items === undefined ? 'paletteLoading' : items === null ? 'paletteDirectoryError'
    : items.length === 0 ? 'paletteNoDirectory' : undefined
  const emptyHint = scope === 'symbol' ? 'paletteTryStock' : scope === 'navigation' ? 'paletteAllPages'
    : scope === 'action' ? 'paletteCommandsExample' : 'paletteTry'
  return <div className="tk-overlay" role="dialog" aria-modal="true" aria-label={t('navigation.paletteSearchAria')}
    onKeyDownCapture={keyboard} onMouseDown={event => { if (event.target === event.currentTarget) close() }}>
    {/* Moving the pointer to a footer action must not change its keyboard-selected target. */}
    <CommandPrimitive label={t('navigation.paletteSearchAria')} shouldFilter={false} loop disablePointerSelection
      className="tk-search" value={selected?.id ?? ''} onValueChange={setHighlight}>
      <div className="tk-field">
        <Search size={22}/>
        <CommandPrimitive.Input ref={input} value={query} onValueChange={edit}
          placeholder={t('navigation.' + filters[scope][2])} aria-label={t('navigation.paletteSearchAria')}
          autoComplete="off" spellCheck={false}/>
        {query && <button type="button" aria-label={t('navigation.paletteReset')} className="tk-clear" onClick={() => switchTo(filter, '')}>
          <X size={15}/></button>}
        <button type="button" className="tk-esc" aria-label={t('navigation.paletteClose')} onClick={close}><kbd>Esc</kbd></button>
      </div>
      <div className="tk-filters" role="group" aria-label={t('navigation.search')}>
        {scopes.map((id, i) => {
          const [label, Icon] = filters[id]
          return <button key={id} type="button" aria-pressed={id === scope} data-testid={'search-' + id}
            title={t('navigation.' + label) + ' · Alt+' + (i + 1)} onClick={() => switchTo(id)}>
            <Icon size={15}/>{t('navigation.' + label)}
          </button>
        })}
        {text ? <span className="tk-caption" role="status">{t('navigation.paletteMatches', { count: rows.length })}</span> :
          scope === 'all' && <button type="button" className="tk-prompt" onClick={() => switchTo('action', '')}>
            {t('navigation.paletteHintActions')}
          </button>}
      </div>
      <CommandPrimitive.List className="tk-list" ref={list} aria-busy={stockScope && items === undefined} aria-label={t('navigation.paletteResultsAria')}>
        {stockScope && directoryHint && <div className="tk-notice" role="status">
          {t('navigation.' + directoryHint)}
          {items === null && <button type="button" onClick={() => { setItems(undefined); setRetry(n => n + 1) }}>{t('common.retry')}</button>}
          {items !== undefined && <button type="button" onClick={() => execute({ id: 'connections', kind: 'action', label: '', settings: 'connections' })}>
            {t('navigation.paletteConnectionSettings')}</button>}
        </div>}
        {!rows.length && !(stockScope && items === undefined) && <div className="tk-empty" role="status">
          <SearchX size={29}/><strong>{t('navigation.paletteUnknown')}</strong><p>{t('navigation.' + emptyHint)}</p>
          <button type="button" onClick={() => scope === 'all' ? switchTo('all', '') : switchTo('all')}>
            {t(scope === 'all' ? 'navigation.paletteReset' : 'navigation.paletteEverywhere')}
          </button>
        </div>}
        {groups.map(group => <CommandPrimitive.Group key={group.title} heading={group.title}>
          {group.rows.map(row => {
            const { symbol, stock } = row
            const research = row.action === 'research-current'
            const isStock = row.kind === 'symbol'
            const name = symbol && labelFor(symbol)
            const title = research && name ? t('navigation.paletteActionResearch', { name }) : isStock && name ? name : row.label
            const more = stock && matchingFullName(stock, text)
            const Icon = research ? FileSearch : (icons[row.section ?? row.page ?? row.settings ?? ''] ?? ChartCandlestick)
            const current = isStock ? symbol === active : desktop && page === (row.page ?? row.section)
            const followed = !!symbol && watchlist.includes(symbol)
            const item = <CommandPrimitive.Item className="tk-row" key={row.id} value={row.id}
              data-testid={stock ? 'tushare-stock' : undefined} data-symbol={stock?.symbol}
              data-kind={row.kind} onSelect={() => execute(row)}>
              <span className="tk-icon"><Icon size={17}/></span>
              <span className="tk-text" title={stock?.fullName}>
                <span><strong><Match value={title} text={text}/></strong>
                  {symbol && symbol !== name && <small><Match value={symbol} text={text}/></small>}</span>
                {more && <small><Match value={more} text={text}/></small>}
              </span>
              {current && <span className="tk-current">{t('navigation.paletteCurrent')}</span>}
              {isStock && followed && <span className="sr-only">{t('navigation.paletteWatching')}</span>}
              {row.page === 'entry' && <kbd>{modifier()} N</kbd>}
              <CornerDownLeft className="tk-return" size={16}/><ChevronRight className="tk-go" size={15}/>
            </CommandPrimitive.Item>
            if (!isStock || !symbol) return item
            const watchLabel = t(followed ? 'navigation.paletteRemove' : 'navigation.paletteAdd')
            const researchLabel = t('navigation.paletteActionResearch', { name })
            return <div key={row.id} className="tk-stock-row">
              {item}
              <div className="tk-quick">
                <button type="button" tabIndex={-1} title={researchLabel} aria-label={researchLabel}
                  onClick={() => { openSymbol(symbol, true); finishNavigation() }}><FileSearch size={16}/></button>
                <button type="button" tabIndex={-1} title={watchLabel} aria-label={watchLabel + ' · ' + name}
                  aria-pressed={followed} onClick={() => toggleWatch(symbol)}>
                  <Star size={15} fill={followed ? 'currentColor' : 'none'}/>
                </button>
              </div>
            </div>
          })}
        </CommandPrimitive.Group>)}
      </CommandPrimitive.List>
      <footer className="tk-footer">
        {change ? <div className="tk-feedback" role="status"><Check size={15}/>
          <span>{t(change.previous < 0 ? 'navigation.paletteAdded' : 'navigation.paletteRemoved', { name: change.label })}</span>
          <button type="button" onClick={undo} title={change.query === query ? modifier() + '+Z' : undefined}>
            <Undo2 size={14}/>{t('navigation.paletteUndo')}
          </button>
        </div> : undone ? <span role="status"><Check size={15}/>{t('navigation.paletteUndoDone')}</span>
          : <div className="tk-help">
            {selected ? <><kbd><ArrowUp size={12}/></kbd><kbd><ArrowDown size={12}/></kbd>{t('navigation.palettePick')}
              <kbd><CornerDownLeft size={12}/></kbd>{t(selected.kind === 'action' ? 'navigation.paletteExecute' : 'navigation.paletteOpen')}</> :
              <><kbd>Esc</kbd>{t('navigation.paletteClose')}</>}
          </div>}
        {ticker && <div className="tk-actions">
          <button type="button" data-testid="search-watch" onClick={() => toggleWatch(ticker)}>
            <Star size={14} fill={watching ? 'currentColor' : 'none'}/>
            {t(watching ? 'navigation.paletteRemove' : 'navigation.paletteAdd')}<kbd>{modifier()} D</kbd>
          </button>
          <button type="button" data-testid="search-research" onClick={() => { openSymbol(ticker, true); finishNavigation() }}>
            <FileSearch size={15}/>{t('navigation.paletteEnterResearch')}<kbd>{modifier()} ↵</kbd>
          </button>
        </div>}
      </footer>
    </CommandPrimitive>
  </div>
}
