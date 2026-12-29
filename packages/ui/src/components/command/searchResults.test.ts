import { describe, expect, it } from 'bun:test'
import { makeTestI18n } from '../../test/i18nTest'
import { parseSearch, searchDirectory, searchGroups, type Scope } from './searchResults'
import { normalizeListing } from './stockCommands'

const locale = makeTestI18n('zh-CN')
const context = {
  desktop: true, page: 'profile' as const, active: '300750.SZ',
  watchlist: ['600519.SH', '300750.SZ'],
  stocks: searchDirectory([{ symbol: '600519.SH', name: 'XD贵州茅' }]),
  t: (key: string) => locale.t(key),
}
const search = (query: string, filter: Scope = 'all', desktop = true) =>
  searchGroups({ ...context, desktop, ...parseSearch(query, filter) }).flatMap(group => group.rows)

describe('desktop search', () => {
  it('puts the current stock first and adapts shortcuts to the open workspace', () => {
    expect(search('').map(row => row.id)).toEqual([
      'research:300750.SZ', 'settings:connections', 'settings:llm', 'symbol:300750.SZ', 'symbol:600519.SH',
    ])
    const desk = searchGroups({ ...context, page: 'desk', scope: 'all', text: '' })
    expect(desk[0].rows.map(row => row.id)).toContain('page:archive')
    expect(search('300750').map(row => row.id)).toEqual(['symbol:300750.SZ'])
    expect(search('@600519', 'navigation')[0].stock?.name).toBe('贵州茅台')
    expect(search('＠XD贵州茅')[0].stock?.name).toBe('贵州茅台')
  })

  it('resolves commands and ordinary page labels without misreading 研究台 as a stock query', () => {
    for (const query of ['>研究 宁德时代', '＞分析300750', 'research 300750.sz']) {
      expect(search(query).map(row => row.id)).toEqual(['research:300750.SZ'])
    }
    expect(search('#profile', 'symbol')[0].label).toBe('个人与安全')
    expect(search('研究台')[0].id).toBe('page:desk')
    expect(search('研究台', 'all', false)).toHaveLength(0)
    expect(search('>模型')[0].settings).toBe('llm')
    expect(search('@模型')).toHaveLength(0)
    expect(search('不存在的标的')).toHaveLength(0)
  })

  it('reads full-width codes from a Chinese IME like their half-width form', () => {
    const ids = (query: string, filter: Scope = 'all') => search(query, filter).map(row => row.id)
    for (const [wide, narrow, id] of [
      ['＠６００５１９', '@600519', 'symbol:600519.SH'],
      ['@６００５１９．ＳＨ', '@600519.SH', 'symbol:600519.SH'],
      ['＞分析３００７５０', '>分析300750', 'research:300750.SZ'],
      ['６００５１９．ｓｈ', '600519.sh', 'symbol:600519.SH'],
    ]) {
      expect(ids(wide)).toEqual([id])
      expect(ids(wide)).toEqual(ids(narrow))
    }
    expect(ids('＠６００５')).toEqual(ids('@6005'))
    expect(ids('６００５１９', 'navigation')).toEqual(ids('600519', 'navigation'))
    expect(ids('＠６００５１９９')).toEqual([])
    expect(ids('研究台')).toEqual(['page:desk'])
    expect(normalizeListing('ＸＤ贵州茅')).toBe('ＸＤ贵州茅')
  })

  it('offers to open a US share-class stock from its full code', () => {
    const ids = (query: string) => search(query, 'all').map(row => row.id)
    for (const query of ['BRK.B.US', 'brk.b.us', 'ＢＲＫ．Ｂ．ＵＳ']) {
      expect(ids(query)).toEqual(['symbol:BRK.B.US'])
    }
    expect(ids('AAPL.US')).toEqual(['symbol:AAPL.US'])
    expect(ids('BRK.B')).toEqual([])
  })
})
