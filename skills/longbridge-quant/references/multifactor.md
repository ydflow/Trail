# longbridge-multifactor

Compare value, momentum, quality and low volatility across a dated universe. Check issuer-level turnover before limiting coverage. Identify missing observations and short histories. State how inputs are standardized and how factor weights are derived. If usable historical ICs are missing, disclose the equal-weight fallback.

## CLI

```bash
longbridge constituent --help
longbridge calc-index --help
longbridge kline --help

longbridge constituent <INDEX>  --format json
longbridge calc-index <SYMBOL>  --format json
longbridge kline <SYMBOL> --period day --count 61 --format json
```

Supported index examples: `HSI.HK`, `SPX.US`, `IXIC.US`, `DJI.US`, `000300.SH`.

## Output

| Column          | 简体            | 繁體            | English          |
| --------------- | --------------- | --------------- | ---------------- |
| Composite score | 综合得分        | 綜合得分        | Composite score  |
| Value Z         | 价值因子 Z 值   | 價值因子 Z 值   | Value Z-score    |
| Momentum Z      | 动量因子 Z 值   | 動量因子 Z 值   | Momentum Z-score |
| Quality Z       | 质量因子 Z 值   | 質量因子 Z 值   | Quality Z-score  |
| Low-vol Z       | 低波动因子 Z 值 | 低波動因子 Z 值 | Low-vol Z-score  |
| Signal          | 信号            | 訊號            | Signal           |

Compare the two ends of the ranking with component scores, data source and coverage limitations. Treat ranks as relative descriptions, not trade instructions.

## Error handling

| Situation                        | 简体回复                                  | 繁體回復                                  | English reply                                   |
| -------------------------------- | ----------------------------------------- | ----------------------------------------- | ----------------------------------------------- |
| CLI unavailable | Use a configured read-only MCP equivalent if available. | — | — |
