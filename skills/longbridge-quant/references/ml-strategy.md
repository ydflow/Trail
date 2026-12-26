# longbridge-ml-strategy

Walk-forward machine-learning framework for stock direction prediction. Fetches historical OHLCV data, engineers technical features, trains a rolling classifier (Random Forest or Gradient Boosting), generates probabilistic buy/sell signals, and evaluates backtest performance.

## Validation

Use dated closes and volumes. State smoothing conventions and the direction horizon. Keep inconclusive outcomes separate from negative labels. Purge observations whose target cannot yet be known, retrain chronologically and evaluate only later bars. Separate directional accuracy from daily mark-to-market performance.

A trained forest can report impurity importance. If only a logistic model is available, identify the fallback and omit tree-specific statistics. If dependencies, usable labels or a test window are missing, report that limitation instead of inventing probabilities.

## CLI

```bash
longbridge kline --help

longbridge kline <SYMBOL> --period day --count 504 --format json
```

## Output

| Metric             | 简体     | 繁體     | English            |
| ------------------ | -------- | -------- | ------------------ |
| Current signal     | 当前信号 | 當前訊號 | Current signal     |
| Signal probability | 预测概率 | 預測概率 | Signal probability |
| Win rate           | 胜率     | 勝率     | Win rate           |
| Profit factor      | 盈亏比   | 盈虧比   | Profit factor      |
| Sharpe ratio       | 夏普比率 | 夏普比率 | Sharpe ratio       |
| Max drawdown       | 最大回撤 | 最大回撤 | Max drawdown       |
| Top features       | 重要特征 | 重要特徵 | Top features       |

Report the data source, uncertainty, validation periods and data-snooping risk.

> 以上内容仅供参考，不构成投资建议。投资决策请结合自身风险承受能力独立判断。
> The above is for reference only and does not constitute investment advice. Investment decisions should be made based on your own risk tolerance.

## Error handling

| Situation                        | 简体回复                                                         | 繁體回復                                  | English reply                                   |
| -------------------------------- | ---------------------------------------------------------------- | ----------------------------------------- | ----------------------------------------------- |
| CLI unavailable | Use a configured read-only MCP equivalent if available. | — | — |
| `not logged in` / `unauthorized` | 请运行 `longbridge auth login`                                   | 請執行 `longbridge auth login`            | Run `longbridge auth login`                     |
