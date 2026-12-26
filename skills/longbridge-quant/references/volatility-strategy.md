# longbridge-volatility-strategy

Computes 20-day and 60-day historical volatility (HV) for a stock, ranks the current level as a percentile over the trailing year, identifies the vol regime (low / normal / high), and recommends a corresponding options strategy.

## Workflow

Use close-to-close log returns on a consistent adjustment basis. Compare short and medium annualized realized volatility, then locate the short value within its rolling history. Disclose ties and unavailable windows. A historical volatility rank alone cannot establish option pricing or future volatility.

## CLI

```bash
# Run --help first to confirm flag names
longbridge kline --help

longbridge kline <SYMBOL> --period day --count 253 --format json
```

The JSON array returns rows with fields `time`, `open`, `high`, `low`, `close`, `volume`.

## Output

| Metric        | 简体           | 繁體           | English                   |
| ------------- | -------------- | -------------- | ------------------------- |
| HV20          | 20日历史波动率 | 20日歷史波動率 | 20-day HV                 |
| HV60          | 60日历史波动率 | 60日歷史波動率 | 60-day HV                 |
| HV Percentile | 波动率百分位   | 波動率百分位   | HV Percentile             |
| Regime        | 波动率状态     | 波動率狀態     | Vol Regime                |
| Signal        | 波动率环境参考 | 波動率環境參考 | Vol Environment Reference |

Present results as a compact table followed by a description of the current vol environment and relevant strategy characteristics. Cite data source as **Longbridge Securities** / **数据来源：长桥证券** / **數據來源：長橋證券**.

> 以上内容仅供参考，不构成投资建议。投资决策请结合自身风险承受能力独立判断。/ The above is for reference only and does not constitute investment advice.

## Error handling

| Situation                        | 简体回复                                  | 繁體回復                                  | English reply                                               |
| -------------------------------- | ----------------------------------------- | ----------------------------------------- | ----------------------------------------------------------- |
| CLI unavailable | Use a configured read-only MCP equivalent if available. | — | — |
