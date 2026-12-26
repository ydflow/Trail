# longbridge-portfolio-diagnosis

Prompt-only analysis skill. Pulls live account data and recent price history to give a comprehensive portfolio health-check: concentration, sector mix, currency breakdown, factor tilt, cross-holding correlation, and benchmark deviation.

## Workflow

Convert holdings into one base currency before comparing weights and keep cash separate. Explain any missing FX or sector classifications. Show concentration, sector and listing-currency exposures, and how they differ from the selected benchmark.

## CLI

```bash
# Step 1: account summary + positions
longbridge portfolio --format json
longbridge positions --format json

# Sixty daily returns require a prior close
longbridge kline <SYMBOL> --period day --count 61 --format json

# Step 3: sector/valuation context per holding
longbridge calc-index <SYMBOL> --format json
```

Treat factor thresholds as illustrative. Compare positive earnings multiples separately from loss-making companies. Check that return windows align before interpreting correlation.

## Output template

```
Portfolio Diagnosis — Source: Longbridge Securities
Date: <today>

[Concentration]
- Top-5 holdings: <names> = <N>% of portfolio
- Risk: {Low (<40%) / Medium (40-60%) / High (>60%)}

[Sector Distribution]
- <Sector>: <N>%  (target suggestion if heavily concentrated)
- ...

[Currency Exposure]
- USD: <N>%  HKD: <N>%  CNY: <N>%  Other: <N>%

[Factor Tilt]
- Large-cap: <N>%  Small-cap: <N>%
- Value tilt: <N>%  Growth tilt: <N>%

[Correlation Risk]
- High-correlation pairs (r > 0.8): <list>
- Diversification note: ...

[Summary & Suggestions]
- Key risks: ...
- Suggested actions: ...

⚠️ 仅供参考，不构成投资建议。/ 僅供參考，不構成投資建議。/ For reference only. Not investment advice.
```

## Error handling

| Situation                           | 简体回复                                           | 繁體回復                                           | English reply                                                              |
| ----------------------------------- | -------------------------------------------------- | -------------------------------------------------- | -------------------------------------------------------------------------- |
| CLI unavailable | Use a configured read-only MCP equivalent if available. | — | — |
| Empty positions                     | 账户暂无持仓，无法诊断                             | 賬戶暫無持倉，無法診斷                             | No holdings found; cannot run diagnosis.                                   |
| kline data unavailable for a symbol | 跳过该标的相关性计算，标注数据缺失                 | 略過該標的相關性計算，標注數據缺失                 | Skip correlation for that symbol; note data gap.                           |
