# longbridge-value-screen

Prompt-only analysis skill. Screens an index constituent universe for stocks meeting value criteria (low PE/PB, high ROE, reasonable dividend yield), ranks candidates by composite value score, and presents a shortlist with rationale.

## Workflow

1. **Identify universe**: ask user for market (A-share / HK / US) and an index as screening pool (e.g. CSI 300, HSI, S&P 500).
2. Fetch constituent list from the chosen index.
3. Retrieve valuation and financial fields in bounded batches. Report excluded or failed members.
4. Apply value filters and score each stock.
5. Present top candidates with supporting data.

## CLI

```bash
# Index constituents
longbridge constituent <INDEX> --format json
# Examples include 000300.SH, HSI.HK and .SPX.US

longbridge calc-index <SYMBOL> --format json
longbridge financial-report <SYMBOL> --kind IS --format json
longbridge valuation <SYMBOL> --format json        # current snapshot + historical percentile
longbridge dividend <SYMBOL> --format json         # dividend history and yield
```

## Value Screening Criteria

Disclose any changes to the example filters. Use positive trailing PE below 20 for mainland or Hong Kong shares and below 25 for the US. Use positive PB below 2 and ROE above 10%. Optional checks cover yield above 2%, historical PE rank below 50 and gross margin above 20%. Score each retained issuer equally across the four ranks, favoring lower PE and PB and higher ROE and yield.

**Cyclical-industry caveat**: for energy, steel, banks, shipping — low PE near a cycle peak may not signal undervaluation. Flag these and suggest using PB or dividend yield as primary metric.

## Output template

```
Value Screen — <INDEX> (<N> stocks screened)  Source: Longbridge Securities
Date: <today>  Filters: PE<20, PB<2, ROE>10%

Rank  Symbol      Name         PE    PB    ROE    Div.Yield  Score   Note
1     <SYM>       <Name>       <N>   <N>   <N>%   <N>%       <N>/10
2     ...
...
(top 10 candidates)

[Interpretation]
- Top pick: <symbol> — <brief rationale>
- Key risk: <e.g. sector concentration, cyclical exposure>

⚠️ 筛选结果仅供参考，不构成投资建议。/ 篩選結果僅供參考，不構成投資建議。/ Screening results are for reference only. Not investment advice.
```

## Error handling

| Situation                       | 简体回复                                           | 繁體回復                                           | English reply                                                  |
| ------------------------------- | -------------------------------------------------- | -------------------------------------------------- | -------------------------------------------------------------- |
| `command not found: longbridge` | 回退到 MCP；若也不可用，请安装 longbridge-terminal | 回退到 MCP；若也不可用，請安裝 longbridge-terminal | Fall back to MCP; if unavailable, install longbridge-terminal. |
| No index specified              | 请告知要筛选的指数，如沪深300、恒生指数、标普500   | 請告知要篩選的指數，如滬深300、恒生指數、標普500   | Please specify an index, e.g. CSI 300, HSI, or S&P 500.        |
| constituent returns empty       | 未能获取成分股列表，请检查指数代码                 | 未能獲取成分股列表，請檢查指數代碼                 | Cannot fetch constituent list; check index symbol.             |
| calc-index missing fields       | 跳过该标的，标注数据缺失                           | 略過該標的，標注數據缺失                           | Skip symbol; note data gap.                                    |
