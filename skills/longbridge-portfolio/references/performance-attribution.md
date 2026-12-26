# longbridge-performance-attribution

Decomposes a portfolio's return into attributable components using Brinson-Hood-Beebower sector attribution and multi-factor regression. Answers: "did I add value through industry allocation or stock selection?" and "how much of my alpha is market beta vs true skill?".

## Workflow

Use the portfolio and benchmark for the same dates, sectors and currency. Separate a historical attribution from a proxy based on current weights. Center allocation on the total benchmark return, then reconcile allocation, selection and interaction to active return.

For large universes, a top-ten detail view is partial. Name omissions and do not label its return as the full portfolio. Fit market, momentum and quadratic timing effects only with enough aligned return observations. Disclose the risk-free series and uncertainty. A positive coefficient alone does not establish skill.

## CLI

```bash
longbridge positions --format json
longbridge portfolio --format json
longbridge kline <BENCHMARK> --period day --count 253 --format json
longbridge kline <SYMBOL> --period day --count 253 --format json
```

## Output

| Component          | 简体      | 繁體      | English              |
| ------------------ | --------- | --------- | -------------------- |
| Allocation effect  | 配置效应  | 配置效應  | Allocation effect    |
| Selection effect   | 选股效应  | 選股效應  | Selection effect     |
| Interaction effect | 交互效应  | 交互效應  | Interaction effect   |
| Market beta        | 市场β     | 市場β     | Market β             |
| Alpha (Jensen)     | 超额收益α | 超額收益α | Jensen α             |
| Timing ability γ   | 择时系数  | 擇時係數  | Timing coefficient γ |

Include sources and distinguish measured contributions from interpretation.

## Error handling

| Situation                        | 简体回复                                        | 繁體回復                                        | English reply                                   |
| -------------------------------- | ----------------------------------------------- | ----------------------------------------------- | ----------------------------------------------- |
| `command not found: longbridge`  | 回退到 MCP 或提示安装 longbridge-terminal       | 回退到 MCP 或提示安裝 longbridge-terminal       | Fall back to MCP or install longbridge-terminal |
| `not logged in` / `unauthorized` | 请运行 `longbridge auth login`（需 Trade 权限） | 請執行 `longbridge auth login`（需 Trade 權限） | Run `longbridge auth login` with Trade scope    |
| Empty positions                  | 账户暂无持仓，无法归因                          | 賬戶暫無持倉                                    | No positions found; nothing to attribute        |
