import { describe, expect, it } from 'bun:test'
import {
  checkSymbol,
  flagDuplicates,
  normalizeImportSymbol,
  parseCsv,
  parsePaste,
  parsePasteLine,
  splitCsvLine,
  splitCsvRows,
  toFiniteNumber,
} from './parsers.ts'

describe('normalizeSymbol', () => {
  it('uppercases and strips junk', () => {
    expect(normalizeImportSymbol(' aapl.us ')).toBe('AAPL.US')
    expect(normalizeImportSymbol('0700.hk')).toBe('0700.HK')
  })
})

describe('checkSymbol', () => {
  it('accepts canonical symbols with known markets', () => {
    for (const symbol of ['AAPL.US', '0700.HK', '600519.SH', '000001.SZ', 'D05.SG', 'BABA.HAS']) {
      expect(checkSymbol(symbol).ambiguous).toBe(false)
      expect(checkSymbol(symbol).issue).toBeUndefined()
    }
  })

  it('accepts US share-class tickers only with the US market suffix', () => {
    for (const symbol of ['BRK.B.US', 'BRK.A.US', 'brk.b.us']) {
      expect(checkSymbol(symbol)).toEqual({ symbol: symbol.toUpperCase(), ambiguous: false })
    }
    for (const invalid of ['BRK.B', 'BRK.B.HK', '600519.A.SH', 'BRK.BB.US', 'BRK.A.B.US', 'BRK..US', '.B.US', '123.B.US', 'BRK.1.US', 'ABCDEFG.B.US']) {
      const check = checkSymbol(invalid)
      expect(check.ambiguous).toBe(true)
      expect(check.issue).toContain('not a recognized ticker')
    }
    const illegal = checkSymbol('BRK#B.US')
    expect(illegal.ambiguous).toBe(true)
    expect(illegal.issue).toContain('invalid characters')
  })

  it('flags bare tickers as ambiguous with a market-suffix hint', () => {
    const check = checkSymbol('aapl')
    expect(check.ambiguous).toBe(true)
    expect(check.symbol).toBe('AAPL')
    expect(check.issue).toContain('600519.SH')
    expect(check.issue).toContain('300750.SZ')
    expect(checkSymbol('600519').issue).not.toContain('600519.US')
  })

  it('flags garbage as ambiguous', () => {
    const check = checkSymbol('AAPL.BBB')
    expect(check.ambiguous).toBe(true)
    expect(check.issue).toContain('not a recognized ticker')
  })

  it('flags an empty symbol as missing', () => {
    expect(checkSymbol('').issue).toBe('Missing symbol')
  })

  it('rejects unknown market suffixes', () => {
    expect(checkSymbol('AAPL.XX').ambiguous).toBe(true)
  })
})

describe('toFiniteNumber', () => {
  it('rejects cells containing only formatting characters', () => {
    for (const value of ['$', ',', ',,,', '$ ,', '\u00a0$\u00a0,\u00a0']) {
      expect(toFiniteNumber(value)).toBeUndefined()
    }
  })

  it('preserves explicit zero values', () => {
    for (const value of [0, '0', '0.00', '$0.00', ' 0,000.00 ']) {
      expect(toFiniteNumber(value)).toBe(0)
    }
  })

  it('coerces string numbers', () => {
    expect(toFiniteNumber('100')).toBe(100)
    expect(toFiniteNumber('180.50')).toBe(180.5)
    expect(toFiniteNumber('-45.2')).toBe(-45.2)
  })

  it('coerces real numbers and rejects non-finite', () => {
    expect(toFiniteNumber(100)).toBe(100)
    expect(toFiniteNumber(NaN)).toBeUndefined()
    expect(toFiniteNumber(Infinity)).toBeUndefined()
  })

  it('handles thousands separators and currency prefixes', () => {
    expect(toFiniteNumber('1,000')).toBe(1000)
    expect(toFiniteNumber('$180.50')).toBe(180.5)
    expect(toFiniteNumber(' 1,234.56 ')).toBe(1234.56)
  })

  it('keeps valid grouping with signs, currency prefixes and padding', () => {
    expect(toFiniteNumber('1,234,567.89')).toBe(1234567.89)
    expect(toFiniteNumber('+1,234')).toBe(1234)
    expect(toFiniteNumber('- 1,234.50 ')).toBe(-1234.5)
    expect(toFiniteNumber('$ 1,234.50')).toBe(1234.5)
    expect(toFiniteNumber('-$1,234.50')).toBe(-1234.5)
    expect(toFiniteNumber('1,234.')).toBe(1234)
  })

  it('rejects commas that do not form thousands groups', () => {
    for (const value of ['12,34', '1,23', '1234,567', '1,2345', '1,,234', '100,', ',100', '1,234,5', '1.234,56', '1,23 4', '$12,34', '-12,34', '0,123', '-0,500', '00,001', '001,234']) {
      expect(toFiniteNumber(value)).toBeUndefined()
    }
  })

  it('returns undefined for null, empty, and junk', () => {
    expect(toFiniteNumber(null)).toBeUndefined()
    expect(toFiniteNumber(undefined)).toBeUndefined()
    expect(toFiniteNumber('')).toBeUndefined()
    expect(toFiniteNumber('   ')).toBeUndefined()
    expect(toFiniteNumber('abc')).toBeUndefined()
  })
})

describe('splitCsvRows', () => {
  it('handles CRLF and LF line endings', () => {
    expect(splitCsvRows('a,b\r\nc,d\r\n')).toEqual(['a,b', 'c,d'])
    expect(splitCsvRows('a,b\nc,d')).toEqual(['a,b', 'c,d'])
  })

  it('keeps quoted newlines inside one logical row', () => {
    expect(splitCsvRows('"a\nb",c\nd,e')).toEqual(['"a\nb",c', 'd,e'])
  })
})

describe('splitCsvLine', () => {
  it('splits commas and handles quoted cells', () => {
    expect(splitCsvLine('AAPL.US,Apple,100,180.5')).toEqual(['AAPL.US', 'Apple', '100', '180.5'])
    expect(splitCsvLine('"A, Inc.",AAPL.US')).toEqual(['A, Inc.', 'AAPL.US'])
    expect(splitCsvLine('"said ""hi""",x')).toEqual(['said "hi"', 'x'])
  })
})

describe('parseCsv', () => {
  it('accepts US share-class tickers in CSV and keeps invalid variants flagged', () => {
    const rows = parseCsv('Symbol,Quantity,Cost,Currency\nBRK.B.US,10,350,USD\nbrk.a.us,2,500000,USD\nBRK.B.HK,1,100,HKD\nBRK,1,100,USD\nBRK#B.US,1,100,USD')
    expect(rows).toHaveLength(5)
    expect(rows[0]).toMatchObject({ symbol: 'BRK.B.US', quantity: 10, costPrice: 350, currency: 'USD', confidence: 1, issues: [] })
    expect(rows[1]).toMatchObject({ symbol: 'BRK.A.US', quantity: 2, costPrice: 500000, currency: 'USD', confidence: 1, issues: [] })
    expect(rows[2].confidence).toBe(0.3)
    expect(rows[2].issues.join(' ')).toContain('not a recognized ticker')
    expect(rows[3].confidence).toBe(0.3)
    expect(rows[3].issues.join(' ')).toContain('missing a market suffix')
    expect(rows[4].confidence).toBe(0.3)
    expect(rows[4].issues.join(' ')).toContain('invalid characters')
  })

  it('flags altered ticker text for review while accepting edge whitespace and case', () => {
    const rows = parseCsv('symbol,quantity,cost\nAA#PL.US,2,100\n"aa pl.us",2,100')
    expect(rows[0].confidence).toBe(0.3)
    expect(rows[0].issues.join(' ')).toContain('AA#PL.US')
    expect(rows[1].confidence).toBe(0.3)
    expect(rows[1].issues.join(' ')).toContain('aa pl.us')
    const [expanded] = parseCsv('symbol,quantity,cost\nAAß.US,2,100')
    expect(expanded.confidence).toBe(0.3)
    expect(expanded.issues.join(' ')).toContain('AAß.US')
    const [valid] = parseCsv('symbol,quantity,cost\n" aaPl.us ",2,100')
    expect(valid).toMatchObject({ symbol: 'AAPL.US', confidence: 1, issues: [] })
  })

  it('keeps thousands separators inside tab-delimited numeric cells', () => {
    const [row] = parseCsv('Symbol\tQuantity\tCost\tCurrency\nAAPL.US\t1,000\t1,234.50\tUSD')
    expect(row).toMatchObject({ symbol: 'AAPL.US', quantity: 1000, costPrice: 1234.5, currency: 'USD', confidence: 1, issues: [] })
  })

  it('uses the header delimiter even when data contains commas and quoted newlines', () => {
    const [row] = parseCsv('Symbol\tName\tQuantity\tCost\nAAPL.US\t"Apple,\nInc."\t100\t180.5')
    expect(row).toMatchObject({ name: 'Apple,\nInc.', quantity: 100, costPrice: 180.5, issues: [] })
    const [plain] = parseCsv('Symbol\tName\tQuantity\tCost\nAAPL.US\tApple, Inc.\t100\t180.5')
    expect(plain).toMatchObject({ name: 'Apple, Inc.', quantity: 100, costPrice: 180.5, issues: [] })
  })

  it('does not split embedded tabs in comma-delimited fields', () => {
    const [row] = parseCsv('Symbol,Name,Quantity,Cost\nAAPL.US,Apple\tInc.,100,180.5')
    expect(row).toMatchObject({ name: 'Apple\tInc.', quantity: 100, costPrice: 180.5, issues: [] })
  })

  it('supports headerless TSV and explicit TSV header mappings', () => {
    const [row] = parseCsv('AAPL.US\tApple, Inc.\t1,000\t180.5')
    expect(row).toMatchObject({ name: 'Apple, Inc.', quantity: 1000, costPrice: 180.5, issues: [] })
    const [mapped] = parseCsv('Ticker\tUnits\tAvg Cost\nAAPL.US\t1,000\t180.5', { symbol: 'Ticker', quantity: 'Units', cost: 'Avg Cost' })
    expect(mapped).toMatchObject({ symbol: 'AAPL.US', quantity: 1000, costPrice: 180.5, issues: [] })
  })

  it('flags formatting-only quantities and costs without inventing zeros', () => {
    const rows = parseCsv('Symbol,Quantity,Cost\nAAPL.US,100,$\nMSFT.US,",",180.5\n0700.HK,500,320')
    expect(rows).toHaveLength(3)
    expect(rows[0].quantity).toBe(100)
    expect(rows[0].costPrice).toBeUndefined()
    expect(rows[0].confidence).toBe(0.6)
    expect(rows[0].issues).toEqual(['Invalid cost price "$"'])
    expect(rows[1].quantity).toBeUndefined()
    expect(rows[1].costPrice).toBe(180.5)
    expect(rows[1].confidence).toBe(0.6)
    expect(rows[1].issues).toEqual(['Invalid quantity ","'])
    expect(rows[2]).toMatchObject({ quantity: 500, costPrice: 320, confidence: 1, issues: [] })
  })

  it('flags ambiguous grouping in the affected field and keeps the original value', () => {
    const header = 'Symbol,Quantity,Cost,Currency'
    const [cost] = parseCsv(`${header}\n600519.SH,100,"12,34",CNY`)
    expect(cost.quantity).toBe(100)
    expect(cost.costPrice).toBeUndefined()
    expect(cost.confidence).toBe(0.6)
    expect(cost.issues).toEqual(['Invalid cost price "12,34"'])
    const [quantity] = parseCsv(`${header}\n600519.SH,"12,34",100,CNY`)
    expect(quantity.quantity).toBeUndefined()
    expect(quantity.costPrice).toBe(100)
    expect(quantity.confidence).toBe(0.6)
    expect(quantity.issues).toEqual(['Invalid quantity "12,34"'])
  })

  it('keeps thousands groups and plain decimals in quantities and costs', () => {
    for (const value of ['"1,234.50"', '1234.50']) {
      const [cost] = parseCsv(`Symbol,Quantity,Cost,Currency\n600519.SH,100,${value},CNY`)
      expect(cost).toMatchObject({ quantity: 100, costPrice: 1234.5, confidence: 1, issues: [] })
      const [quantity] = parseCsv(`Symbol,Quantity,Cost,Currency\n600519.SH,${value},100,CNY`)
      expect(quantity).toMatchObject({ quantity: 1234.5, costPrice: 100, confidence: 1, issues: [] })
    }
  })

  it('detects English headers and maps columns', () => {
    const rows = parseCsv('Symbol,Name,Quantity,Cost\nAAPL.US,Apple,100,180.5\n0700.HK,Tencent,500,320')
    expect(rows).toHaveLength(2)
    expect(rows[0]).toMatchObject({
      symbol: 'AAPL.US',
      name: 'Apple',
      quantity: 100,
      costPrice: 180.5,
      confidence: 1.0,
      issues: [],
    })
    expect(rows[1]).toMatchObject({ symbol: '0700.HK', name: 'Tencent', quantity: 500, costPrice: 320 })
  })

  it('detects 中文 headers', () => {
    const rows = parseCsv('代码,名称,数量,成本,货币\nAAPL.US,苹果,100,180.5,USD\n0700.HK,腾讯,500,320,HKD')
    expect(rows).toHaveLength(2)
    expect(rows[0]).toMatchObject({ symbol: 'AAPL.US', name: '苹果', quantity: 100, costPrice: 180.5, currency: 'USD' })
    expect(rows[1]).toMatchObject({ symbol: '0700.HK', currency: 'HKD' })
  })

  it('detects alias variants (qty / shares / price / code)', () => {
    const rows = parseCsv('Code,Shares,Price\nAAPL.US,100,180.5')
    expect(rows[0]).toMatchObject({ symbol: 'AAPL.US', quantity: 100, costPrice: 180.5 })
  })

  it('supports an explicit headerMapping override', () => {
    const rows = parseCsv('Ticker,Avg Cost,Units\nAAPL.US,180.5,100', { symbol: 'Ticker', cost: 'Avg Cost', quantity: 'Units' })
    expect(rows[0]).toMatchObject({ symbol: 'AAPL.US', quantity: 100, costPrice: 180.5 })
  })

  it('falls back to positional columns when there is no header', () => {
    const rows = parseCsv('AAPL.US,Apple,100,180.5')
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({ symbol: 'AAPL.US', name: 'Apple', quantity: 100, costPrice: 180.5 })
  })

  it('isolates malformed rows instead of throwing (spec §103)', () => {
    const rows = parseCsv('Symbol,Quantity,Cost\nAAPL.US,100,180.5\nBROKEN\n0700.HK,abc,320')
    expect(rows).toHaveLength(3)
    expect(rows[0].issues).toEqual([])
    expect(rows[1].symbol).toBe('BROKEN')
    expect(rows[1].confidence).toBe(0.3)
    expect(rows[1].issues.some((issue) => issue.includes('market suffix'))).toBe(true)
    expect(rows[2].quantity).toBeUndefined()
    expect(rows[2].issues).toContain('Invalid quantity "abc"')
    expect(rows[2].confidence).toBe(0.6)
  })

  it('treats blank rows as skipped, not malformed', () => {
    const rows = parseCsv('Symbol,Quantity,Cost\n\nAAPL.US,100,180.5\n\n')
    expect(rows).toHaveLength(1)
  })

  it('flags duplicate symbols (spec §103)', () => {
    const rows = parseCsv('Symbol,Quantity,Cost\nAAPL.US,100,180.5\naapl.us,50,190')
    expect(rows[0].issues).toEqual([])
    expect(rows[1].issues).toContain('Duplicate symbol "AAPL.US"')
  })

  it('returns an empty array for empty input', () => {
    expect(parseCsv('')).toEqual([])
    expect(parseCsv('\n\n')).toEqual([])
  })

  it('keeps a row when a required column is missing (review required)', () => {
    const rows = parseCsv('Symbol,Cost\nAAPL.US,180.5')
    expect(rows[0]).toMatchObject({ symbol: 'AAPL.US', costPrice: 180.5 })
    expect(rows[0].quantity).toBeUndefined()
    expect(rows[0].confidence).toBe(0.6)
    expect(rows[0].issues).toContain('Quantity missing')
  })
})

describe('confidence tiers (spec §48)', () => {
  it('1.0 when all required fields parse', () => {
    expect(parseCsv('Symbol,Quantity,Cost\nAAPL.US,100,180.5')[0].confidence).toBe(1.0)
  })

  it('0.6 when quantity or cost is missing', () => {
    expect(parseCsv('Symbol,Cost\nAAPL.US,180.5')[0].confidence).toBe(0.6)
    expect(parseCsv('Symbol,Quantity\nAAPL.US,100')[0].confidence).toBe(0.6)
    expect(parseCsv('Symbol\nAAPL.US')[0].confidence).toBe(0.6)
  })

  it('0.3 when the symbol is ambiguous, regardless of other fields', () => {
    expect(parseCsv('Symbol,Quantity,Cost\nAAPL,100,180.5')[0].confidence).toBe(0.3)
    expect(parsePasteLine('AAPL 100 180.5').confidence).toBe(0.3)
  })
})

describe('parsePaste (spec §46)', () => {
  it('keeps quantity in place when the trailing cost column is empty', () => {
    const [row] = parsePaste('AAPL.US,100,')
    expect(row.quantity).toBe(100)
    expect(row.costPrice).toBeUndefined()
    expect(row.issues).toEqual(['Cost price missing'])
    expect(row.confidence).toBe(0.6)
  })

  it('keeps cost and currency in place when quantity is empty', () => {
    const [row] = parsePaste('AAPL.US, ,180.5,USD')
    expect(row.quantity).toBeUndefined()
    expect(row.costPrice).toBe(180.5)
    expect(row.currency).toBe('USD')
    expect(row.issues).toEqual(['Quantity missing'])
    expect(row.confidence).toBe(0.6)
  })

  it('keeps a leading empty symbol column in tab-delimited paste', () => {
    const [row] = parsePaste('\t10\t180.5\tUSD')
    expect(row.issues).toContain('Missing symbol')
    expect(row).toMatchObject({ quantity: 10, costPrice: 180.5, currency: 'USD' })
  })

  it('keeps trailing empty columns in tab-delimited paste', () => {
    const [row] = parsePaste('AAPL.US\t10\t\t')
    expect(row.quantity).toBe(10)
    expect(row.costPrice).toBeUndefined()
    expect(row.issues).toContain('Cost price missing')
  })

  it.each([
    ['600519.SH,100,1,680', 100, 1, '680'],
    ['600519.SH,100,1,680,CNY', 100, 1, '680'],
    ['600519.SH,100,1,680.50,CNY', 100, 1, '680.50'],
    ['600519.SH,1,000,12.5,CNY', 1, 0, '12.5'],
    ['\t600519.SH,100,1,680,CNY', 100, 1, '680'],
  ])('flags columns shifted by an unquoted thousands comma: %s', (line, quantity, costPrice, currency) => {
    const [row] = parsePaste(line)
    expect(row).toMatchObject({ symbol: '600519.SH', quantity, costPrice, currency, confidence: 0.6 })
    expect(row.issues).toHaveLength(1)
    expect(row.issues[0]).toContain(`Currency "${currency}" is a number`)
    expect(row.issues[0]).toContain('Check cost and currency')
  })

  it('keeps the lower confidence of an ambiguous symbol when columns are shifted', () => {
    const [row] = parsePaste('600519,100,1,680,CNY')
    expect(row.confidence).toBe(0.3)
    expect(row.issues).toHaveLength(2)
  })

  it.each(['600519.SH\t100\t1680\t680', '600519.SH 100 1680 680'])('checks for shifted columns only in comma-delimited lines: %s', (line) => {
    expect(parsePaste(line)[0]).toMatchObject({ quantity: 100, costPrice: 1680, confidence: 1, issues: [] })
  })

  it.each([
    ['600519.SH,100,"1,680",CNY', 1680, 'CNY'],
    ['600519.SH\t100\t1,680\tCNY', 1680, 'CNY'],
    ['600519.SH,100,1680.5,CNY', 1680.5, 'CNY'],
    ['600519.SH,100,1680', 1680, undefined],
    ['600519.SH 100 1680 CNY', 1680, 'CNY'],
  ])('reads an unambiguous cost without a warning: %s', (line, costPrice, currency) => {
    const [row] = parsePaste(line)
    expect(row).toMatchObject({ symbol: '600519.SH', quantity: 100, costPrice, confidence: 1, issues: [] })
    expect(row.currency).toBe(currency)
  })

  it('parses tab columns when a cell contains a thousands comma', () => {
    const [row] = parsePaste('AAPL.US\t10\t1,180.50\tUSD')
    expect(row).toMatchObject({ symbol: 'AAPL.US', quantity: 10, costPrice: 1180.5, currency: 'USD', issues: [] })
  })

  it('flags ambiguous grouping in tab-delimited paste', () => {
    const [row] = parsePaste('600519.SH\t12,34\t56,78\tCNY')
    expect(row.quantity).toBeUndefined()
    expect(row.costPrice).toBeUndefined()
    expect(row.confidence).toBe(0.6)
    expect(row.issues).toEqual(['Invalid quantity "12,34"', 'Invalid cost price "56,78"'])
  })

  it('keeps every column when a TSV row has thousands commas in two cells', () => {
    const [row] = parsePaste('AAPL.US\t1,000,000\t1,180,000.50\tUSD')
    expect(row).toMatchObject({ symbol: 'AAPL.US', quantity: 1000000, costPrice: 1180000.5, currency: 'USD', issues: [] })
  })

  it('keeps each field when the commas define the cells and the tabs only pad them', () => {
    const [row] = parsePaste('AAPL.US,\t\t10,\t180.5,\tUSD\t')
    expect(row).toMatchObject({ symbol: 'AAPL.US', quantity: 10, costPrice: 180.5, currency: 'USD', issues: [] })
  })

  it('treats a tab after a comma as whitespace padding, not a TSV delimiter (CSV compatibility)', () => {
    const [row] = parsePaste('AAPL.US,\t 10, 180.5, USD')
    expect(row).toMatchObject({ symbol: 'AAPL.US', quantity: 10, costPrice: 180.5, currency: 'USD', issues: [] })
  })

  it('treats a leading indent tab as whitespace on a CSV row', () => {
    const [row] = parsePaste('\tAAPL.US, 10, 180.5, USD')
    expect(row).toMatchObject({ symbol: 'AAPL.US', quantity: 10, costPrice: 180.5, currency: 'USD', issues: [] })
  })

  it('keeps a real TSV row without a symbol beside an indented CSV row', () => {
    const [row] = parsePaste('\t10\t1,180.50\tUSD')
    expect(row).toMatchObject({ symbol: '', quantity: 10, costPrice: 1180.5, currency: 'USD' })
    expect(row.issues).toContain('Missing symbol')
  })

  it('keeps grouped quantities in their column when the TSV symbol is empty', () => {
    const [row] = parsePaste('\t1,000,000\t1,180,000.50\tUSD')
    expect(row).toMatchObject({
      symbol: '', quantity: 1000000, costPrice: 1180000.5, currency: 'USD', issues: ['Missing symbol'],
    })
  })

  it('keeps an empty cost after a grouped quantity with no symbol', () => {
    const [row] = parsePaste('\t1,000\t')
    expect(row).toMatchObject({ symbol: '', quantity: 1000, issues: ['Missing symbol'] })
    expect(row.costPrice).toBeUndefined()
  })

  it('keeps a numeric ticker in an indented CSV row with tab padding', () => {
    const [row] = parsePaste('\t700,\t10,\t180.5,\tHKD')
    expect(row).toMatchObject({ symbol: '700', quantity: 10, costPrice: 180.5, currency: 'HKD' })
  })

  it('keeps blank quantity column in tab-delimited paste', () => {
    const [row] = parsePaste('AAPL.US\t\t180.5\tUSD')
    expect(row.quantity).toBeUndefined()
    expect(row.costPrice).toBe(180.5)
    expect(row.currency).toBe('USD')
    expect(row.issues).toEqual(['Quantity missing'])
    expect(row.confidence).toBe(0.6)
  })

  it('keeps currency in place when cost is empty', () => {
    const [row] = parsePaste('AAPL.US,100, ,USD')
    expect(row.quantity).toBe(100)
    expect(row.costPrice).toBeUndefined()
    expect(row.currency).toBe('USD')
    expect(row.issues).toEqual(['Cost price missing'])
  })

  it('does not turn an empty symbol into a quantity ticker', () => {
    const [row] = parsePaste(',100,180.5,USD')
    expect(row.symbol).toBe('')
    expect(row.quantity).toBe(100)
    expect(row.costPrice).toBe(180.5)
    expect(row.currency).toBe('USD')
    expect(row.issues).toEqual(['Missing symbol'])
  })

  it('keeps both numeric fields missing when both columns are empty', () => {
    const [row] = parsePaste('AAPL.US, , ,USD')
    expect(row.quantity).toBeUndefined()
    expect(row.costPrice).toBeUndefined()
    expect(row.currency).toBe('USD')
    expect(row.issues).toEqual(['Quantity missing', 'Cost price missing'])
  })

  it('preserves the existing two-column symbol-cost shorthand', () => {
    const [row] = parsePaste('AAPL.US,180.5')
    expect(row.quantity).toBeUndefined()
    expect(row.costPrice).toBe(180.5)
    expect(row.issues).toEqual(['Quantity missing'])
    const [empty] = parsePaste('AAPL.US, ')
    expect(empty.quantity).toBeUndefined()
    expect(empty.costPrice).toBeUndefined()
    expect(empty.issues).toEqual(['Quantity missing', 'Cost price missing'])
  })

  it('flags formatting-only numeric cells in both paste formats', () => {
    for (const input of ['AAPL.US $ $', 'AAPL.US, $, $']) {
      const [row] = parsePaste(input)
      expect(row.quantity).toBeUndefined()
      expect(row.costPrice).toBeUndefined()
      expect(row.confidence).toBe(0.6)
      expect(row.issues).toEqual(['Invalid quantity "$"', 'Invalid cost price "$"'])
    }
  })

  it('accepts US share-class tickers in paste input', () => {
    const rows = parsePaste('BRK.B.US 10 350 USD\nbrk.a.us, 2, 500000, USD\nBRK.B 1 100 USD')
    expect(rows).toHaveLength(3)
    expect(rows[0]).toMatchObject({ symbol: 'BRK.B.US', quantity: 10, costPrice: 350, currency: 'USD', confidence: 1, issues: [] })
    expect(rows[1]).toMatchObject({ symbol: 'BRK.A.US', quantity: 2, costPrice: 500000, currency: 'USD', confidence: 1, issues: [] })
    expect(rows[2].confidence).toBe(0.3)
    expect(rows[2].issues.join(' ')).toContain('not a recognized ticker')
  })

  it('parses SYMBOL QTY COST', () => {
    const rows = parsePaste('AAPL.US 100 180.5')
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({ symbol: 'AAPL.US', quantity: 100, costPrice: 180.5, confidence: 1.0 })
  })

  it('parses SYMBOL, QTY, COST', () => {
    const rows = parsePaste('AAPL.US, 100, 180.5')
    expect(rows[0]).toMatchObject({ symbol: 'AAPL.US', quantity: 100, costPrice: 180.5, confidence: 1.0 })
  })

  it('parses SYMBOL, QTY, COST without spaces', () => {
    const rows = parsePaste('0700.HK,500,320')
    expect(rows[0]).toMatchObject({ symbol: '0700.HK', quantity: 500, costPrice: 320 })
  })

  it('parses symbol cost (two tokens)', () => {
    const rows = parsePaste('AAPL.US 180.5')
    expect(rows[0]).toMatchObject({ symbol: 'AAPL.US', costPrice: 180.5 })
    expect(rows[0].quantity).toBeUndefined()
    expect(rows[0].confidence).toBe(0.6)
  })

  it('parses a bare symbol', () => {
    const rows = parsePaste('AAPL.US')
    expect(rows[0].symbol).toBe('AAPL.US')
    expect(rows[0].confidence).toBe(0.6)
  })

  it('reads an optional fourth token as currency', () => {
    const rows = parsePaste('AAPL.US 100 180.5 HKD')
    expect(rows[0]).toMatchObject({ symbol: 'AAPL.US', quantity: 100, costPrice: 180.5, currency: 'HKD' })
  })

  it('parses multiple lines with mixed formats and extra whitespace', () => {
    const rows = parsePaste('  AAPL.US   100   180.5  \n0700.HK, 500, 320\nTSLA.US 250')
    expect(rows).toHaveLength(3)
    expect(rows[0]).toMatchObject({ symbol: 'AAPL.US', quantity: 100, costPrice: 180.5 })
    expect(rows[1]).toMatchObject({ symbol: '0700.HK', quantity: 500, costPrice: 320 })
    expect(rows[2]).toMatchObject({ symbol: 'TSLA.US', costPrice: 250 })
    expect(rows[2].confidence).toBe(0.6)
  })

  it('isolates a malformed line while keeping valid ones (spec §103)', () => {
    const rows = parsePaste('AAPL.US 100 180.5\nnot a ticker line\n0700.HK 500 320')
    expect(rows).toHaveLength(3)
    expect(rows[0].issues).toEqual([])
    expect(rows[1].confidence).toBe(0.3)
    expect(rows[1].issues.length).toBeGreaterThan(0)
    expect(rows[2].issues).toEqual([])
  })

  it('returns an empty array for empty input', () => {
    expect(parsePaste('')).toEqual([])
    expect(parsePaste('\n  \n')).toEqual([])
  })

  it('flags duplicates across lines', () => {
    const rows = parsePaste('AAPL.US 100 180.5\nAAPL.US 50 190')
    expect(rows[1].issues).toContain('Duplicate symbol "AAPL.US"')
  })
})

describe('flagDuplicates', () => {
  it('passes through unique rows untouched', () => {
    const rows = parsePaste('AAPL.US 100 180.5\n0700.HK 500 320')
    const copy = [...rows]
    const flagged = flagDuplicates(copy)
    expect(flagged).toBe(copy)
    expect(flagged[0].issues).toEqual([])
    expect(flagged[1].issues).toEqual([])
  })
})

describe('parseCsv quote handling', () => {
  it('flags unterminated quote at EOF and preserves prior rows', () => {
    const csv = 'Symbol,Quantity,Cost,Name\nNVDA.US,1,100,NVIDIA\nAAPL.US,10,125.5,"Apple\nMSFT.US,8,405,Microsoft'
    const rows = parseCsv(csv)
    expect(rows).toHaveLength(2)
    expect(rows[0]).toMatchObject({ symbol: 'NVDA.US', quantity: 1, costPrice: 100, name: 'NVIDIA', confidence: 1, issues: [] })
    expect(rows[1]).toMatchObject({ symbol: 'AAPL.US', confidence: 0 })
    expect(rows[1].issues.some((i) => /unterminated.*quote/i.test(i) && /line\s*3\b/i.test(i))).toBe(true)
  })
  it('records the file line of an unterminated record and clears it once the quote is fixed', () => {
    const broken = 'Symbol,Quantity,Cost,Name\n600519.SH,100,1450,贵州茅台\n300750.SZ,200,180.50,"宁德时代\n600276.SH,100,45,恒瑞医药\n'
    const rows = parseCsv(broken)
    expect(rows).toHaveLength(2)
    expect(rows[0]).toMatchObject({ symbol: '600519.SH', quantity: 100, costPrice: 1450, name: '贵州茅台', confidence: 1, issues: [] })
    expect(rows.map((row) => row.unterminatedQuoteLine)).toEqual([undefined, 3])
    expect(parseCsv(`\r\n${broken.replace(/\n/g, '\r\n')}`).at(-1)?.unterminatedQuoteLine).toBe(4)
    const fixed = parseCsv(broken.replace('"宁德时代', '"宁德时代"'))
    expect(fixed.map((row) => [row.symbol, row.name, row.issues])).toEqual([
      ['600519.SH', '贵州茅台', []],
      ['300750.SZ', '宁德时代', []],
      ['600276.SH', '恒瑞医药', []],
    ])
    expect(fixed.every((row) => row.unterminatedQuoteLine === undefined)).toBe(true)
  })
  it.each([
    ['two missing closing quotes', '600519.SH,100,1450,"贵州茅台\n300750.SZ,200,180.50,"宁德时代\n600276.SH,100,45,恒瑞医药\n', [2, undefined]],
    ['three missing closing quotes', '600519.SH,100,1450,"贵州茅台\n300750.SZ,200,180.50,"宁德时代\n600276.SH,100,45,"恒瑞医药\n', [2, 4]],
    ['two stray inch marks', 'AAPL.US,1,2,Pipe 5"\nMSFT.US,1,2,Bolt\nNVDA.US,1,2,Rod 6"\n', [2]],
  ])('flags records merged by %s', (_, records, lines) => {
    const rows = parseCsv(`Symbol,Quantity,Cost,Name\n${records}`)
    expect(rows.map((row) => row.unterminatedQuoteLine)).toEqual(lines)
    expect(rows[0].confidence).toBe(0)
    expect(rows[0].issues).toEqual(['Unterminated quoted field at line 2'])
  })
  it('flags a header merged with the first holding', () => {
    const rows = parseCsv('Symbol,Quantity,Cost,"Name\n600519.SH,100,1450,"贵州茅台\n300750.SZ,200,180.50,宁德时代\n')
    expect(rows.map((row) => row.unterminatedQuoteLine)).toEqual([1, undefined])
  })
  it.each([',', '\t'])('accepts multiline fields and quotes inside a single line separated by %j', (delimiter) => {
    const csv = [
      ['Symbol', 'Name', 'Quantity', 'Cost'],
      ['AAPL.US', ' "Apple ""Big""\nInc." ', '"1,000"', '2'],
      ['"MSFT.US"', 'Foo "Bar" Inc', '1', '2'],
      ['"NVDA.US"', '"NVIDIA\nCorp"', '1', '2'],
    ].map((cells) => cells.join(delimiter)).join('\n')
    expect(parseCsv(csv).map((row) => [row.symbol, row.name, row.quantity, row.issues])).toEqual([
      ['AAPL.US', 'Apple "Big"\nInc.', 1000, []],
      ['MSFT.US', 'Foo Bar Inc', 1, []],
      ['NVDA.US', 'NVIDIA\nCorp', 1, []],
    ])
  })
  it('parses valid CRLF multiline quoted fields', () => {
    const csv = 'Symbol,Quantity,Cost,Name\r\nAAPL.US,10,125.5,"Apple\r\nInc."\r\nMSFT.US,8,405,Microsoft\r\n'
    const rows = parseCsv(csv)
    expect(rows).toHaveLength(2)
    expect(rows[0]).toMatchObject({ symbol: 'AAPL.US', quantity: 10, costPrice: 125.5, name: 'Apple\nInc.', confidence: 1, issues: [] })
    expect(rows[1]).toMatchObject({ symbol: 'MSFT.US', quantity: 8, costPrice: 405, name: 'Microsoft', confidence: 1, issues: [] })
  })
  it('parses escaped double quotes inside quoted fields', () => {
    const csv = 'Symbol,Quantity,Cost,Name\r\nNVDA.US,2,100,"NVDA ""AI"" Corp"\r\n'
    const rows = parseCsv(csv)
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({ symbol: 'NVDA.US', quantity: 2, costPrice: 100, name: 'NVDA "AI" Corp', confidence: 1, issues: [] })
  })
})
