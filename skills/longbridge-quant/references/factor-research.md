# longbridge-factor-research

A systematic framework for testing whether a quantitative factor adds predictive value for future returns — covering IC analysis, information ratio, decile portfolio construction, and factor decay.

## Workflow

### Define the factor

Clarify with the user:

- Factor name and calculation (e.g. trailing-12M PE, 1M price momentum, ROE YoY change).
- Universe: index constituent (e.g. CSI 300, HSI, S&P 500) or custom list.
- Test period (e.g. 2020-01-01 to 2024-12-31).
- Holding period (e.g. monthly rebalance).

### Evidence and interpretation

Align point-in-time factor observations and membership with subsequent holding periods. Avoid using future reports or today’s constituents as historical inputs. Keep missing months visible.

Compare rank correlation over multiple horizons, stability across dates and equal-weighted decile spreads. Explain outlier handling, rank ties and the direction of the long–short spread. Separate observed persistence from untested assumptions about turnover, costs and future results.

## CLI

```bash
longbridge constituent --help
longbridge calc-index --help
longbridge kline --help

longbridge constituent <INDEX> --format json
longbridge calc-index <SYMBOL> --format json
longbridge kline <SYMBOL> --period day --count 252 --format json
```

## Output

Present:

1. Factor definition and universe summary.
2. IC time series chart (describe in text if no chart tool).
3. Summary statistics table (Mean IC, IC Std Dev, IR, hit rate).
4. Decile return bar chart description (decile 1 to 10 cumulative return).
5. IC decay table across horizons.
6. Interpretation: is the factor effective? Recommended holding period?

## Error handling

| Situation                       | 简体回复                                               | 繁體回覆                                         | English reply                                                             |
| ------------------------------- | ------------------------------------------------------ | ------------------------------------------------ | ------------------------------------------------------------------------- |
| `command not found: longbridge` | 请安装 longbridge-terminal 或检查 MCP 配置。           | 請安裝 longbridge-terminal 或檢查 MCP 配置。     | Install longbridge-terminal or check MCP config.                          |
| Index not found                 | 请检查指数代码格式，如 000300.SH / HSI.HK / SPX.US。   | 請確認指數代碼，如 000300.SH / HSI.HK / SPX.US。 | Check index ticker format, e.g. 000300.SH / HSI.HK / SPX.US.              |
| Insufficient history            | 该标的历史数据不足以进行回测，请缩短测试期或更换标的。 | 歷史數據不足，請縮短測試期或更換標的。           | Insufficient price history; shorten the test period or change the symbol. |
