# longbridge-pairs-trading

Statistical-arbitrage strategy for a pair of correlated securities. Tests for cointegration, estimates hedge ratio, computes spread Z-score, and outputs actionable long/short signals with half-life and position sizing guidance.

## Workflow

Align both series by session. Explain regression direction and whether the intercept is included in the spread. Distinguish residual diagnostics from the Engle–Granger decision. Report an inconclusive result if the sample, variation or evidence is insufficient.

Compare the current standardized spread with its history. A half-life estimate needs a stable mean-reverting model. Note borrow, liquidity and non-simultaneous execution risks.

## CLI

```bash
longbridge kline --help

longbridge kline <SYMBOL_A> --period day --count 252 --format json
longbridge kline <SYMBOL_B> --period day --count 252 --format json
```

## Output

| Metric                | 简体         | 繁體         | English               |
| --------------------- | ------------ | ------------ | --------------------- |
| Hedge ratio β         | 对冲比率     | 對沖比率     | Hedge ratio           |
| Cointegration p-value | 协整 p 值    | 協整 p 值    | Cointegration p-value |
| Spread Z-score        | 价差 Z 分    | 價差 Z 分    | Spread Z-score        |
| Half-life             | 半衰期（天） | 半衰期（天） | Half-life (days)      |
| Signal                | 交易信号     | 交易訊號     | Trade signal          |

Explain the result and limitations with the underlying price source and observation dates.

> 以上内容仅供参考，不构成投资建议。投资决策请结合自身风险承受能力独立判断。
> The above is for reference only and does not constitute investment advice. Investment decisions should be made based on your own risk tolerance.

## Error handling

| Situation                        | 简体回复                                  | 繁體回復                                  | English reply                                   |
| -------------------------------- | ----------------------------------------- | ----------------------------------------- | ----------------------------------------------- |
| CLI unavailable | Use a configured read-only MCP equivalent if available. | — | — |
