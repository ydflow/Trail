# longbridge-seasonality

Summarize return patterns using exchange-local trading dates. State the sample size, average and positive-day frequency for calendar groups and comparable windows around known holiday closures. Separate actual earnings dates from approximate reporting months. Explain small samples and multiple comparisons before calling a pattern significant.

## CLI

```bash
longbridge kline --help

# 5-year daily history
longbridge kline <SYMBOL> --period day --count 1260 --format json
```

## Output

| Effect          | 简体       | 繁體       | English                |
| --------------- | ---------- | ---------- | ---------------------- |
| Month effect    | 月份效应   | 月份效應   | Month-of-year effect   |
| Day-of-week     | 星期效应   | 星期效應   | Day-of-week effect     |
| Holiday drift   | 节假日效应 | 節假日效應 | Holiday drift          |
| Earnings season | 财报季效应 | 財報季效應 | Earnings season effect |
| Signal          | 信号       | 訊號       | Signal                 |

Output: one table per effect (Month / DOW / Holiday / Earnings), then a "Top Patterns" section with concrete entry/exit rules. Cite **Longbridge Securities** / **数据来源：长桥证券** / **數據來源：長橋證券**.

## Error handling

| Situation                        | 简体回复                                     | 繁體回復                                  | English reply                                                   |
| -------------------------------- | -------------------------------------------- | ----------------------------------------- | --------------------------------------------------------------- |
| `command not found: longbridge`  | 回退到 MCP 或提示安装 longbridge-terminal    | 回退到 MCP 或提示安裝 longbridge-terminal | Fall back to MCP or install longbridge-terminal                 |
| Fewer than 250 candles returned  | 数据不足以计算季节性，建议选择历史更长的标的 | 數據不足，建議選擇歷史更長的標的          | Insufficient data; choose a more liquid / longer-history symbol |
