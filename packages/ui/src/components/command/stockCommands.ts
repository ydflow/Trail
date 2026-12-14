import type { TushareStock } from '@finagent/core'
import type { PaletteCommand } from '../../atoms/commandPaletteAtoms'

type StockCommand = PaletteCommand & { stock?: TushareStock }

/** Keep existing actions and enrich watchlist / fully qualified ticker matches in place. */
export function addStockCommands(
  commands: PaletteCommand[],
  stocks: ReadonlyMap<string, TushareStock>,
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
    if (name === needle || symbol.slice(0, 6) === needle) exact.push(stock)
    else if (name.startsWith(needle) || symbol.startsWith(needle)) prefixes.push(stock)
    else if (name.includes(needle) || (needle.length >= 3 && symbol.includes(needle))) fragments.push(stock)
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
