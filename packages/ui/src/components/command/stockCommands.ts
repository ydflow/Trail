import { isMainlandStockSymbol, type TushareStock } from '@finagent/core'
import { normalizeSymbolInput, type PaletteCommand } from '../../atoms/commandPaletteAtoms'

export type SearchStock = TushareStock & { alias?: string }
type StockCommand = PaletteCommand & { stock?: SearchStock }

export function normalizeListing(query: string) {
  const typed = query.trim().toUpperCase()
  // Chinese IMEs can type ６００５１９．ＳＨ; fold width only for codes so names are matched as typed.
  const folded = typed.normalize('NFKC')
  const code = /^\d{1,6}(?:\.[A-Z]{0,3})?$/.test(folded) || normalizeSymbolInput(folded) ? folded : typed
  if (!/^\d{6}$/.test(code)) return code
  return [code + '.SH', code + '.SZ'].find(isMainlandStockSymbol) ?? code
}

/** Show why a result matched when the current trading name is abbreviated. */
export function matchingFullName(stock: SearchStock, query: string) {
  const needle = query.trim().toUpperCase()
  if (!needle || stock.name.toUpperCase().includes(needle)) return
  return [stock.fullName, stock.alias].find(value => value?.toUpperCase().includes(needle))
}

/** Keep existing actions and enrich watchlist / fully qualified ticker matches in place. */
export function addStockCommands(
  commands: PaletteCommand[],
  stocks: ReadonlyMap<string, SearchStock>,
  query: string,
  hint: string,
): StockCommand[] {
  const needle = query.trim().toUpperCase()
  if (!needle || !stocks.size) return commands

  const seen = new Set<string>()
  const results: StockCommand[] = []
  for (const command of commands) {
    if (!command.symbol) {
      results.push(command)
      continue
    }
    const symbol = command.symbol.toUpperCase()
    if (seen.has(symbol)) continue
    seen.add(symbol)
    const stock = stocks.get(symbol)
    results.push(stock ? { ...command, stock } : command)
  }

  // A short Chinese name fragment (e.g. 茅台) is meaningful even without a prefix match.
  const exact: TushareStock[] = []
  const prefixes: TushareStock[] = []
  const fragments: TushareStock[] = []
  for (const stock of stocks.values()) {
    const { symbol } = stock
    if (seen.has(symbol)) continue
    const name = stock.name.toUpperCase()
    const fullName = stock.fullName?.toUpperCase()
    const alias = stock.alias?.toUpperCase()
    if (name === needle || alias === needle || fullName === needle || symbol.slice(0, 6) === needle) exact.push(stock)
    else if (name.startsWith(needle) || alias?.startsWith(needle) || symbol.startsWith(needle) || fullName?.startsWith(needle)) prefixes.push(stock)
    else if (name.includes(needle) || alias?.includes(needle) || fullName?.includes(needle) || (needle.length >= 3 && symbol.includes(needle))) fragments.push(stock)
  }

  // A ticker in “Start research on …” should not take precedence over opening the stock.
  const firstAction = results.findIndex(command => command.kind === 'action')
  const matches = [...exact, ...prefixes, ...fragments].slice(0, 20).map<StockCommand>(stock => {
    const { symbol } = stock
    return { id: `symbol:${symbol}`, kind: 'symbol', label: symbol, hint, symbol, stock }
  })
  results.splice(firstAction === -1 ? results.length : firstAction, 0, ...matches)
  return results
}
