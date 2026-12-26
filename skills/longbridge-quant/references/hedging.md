# longbridge-hedging

Design and evaluate hedging strategies for a portfolio or single position using Longbridge market data — from simple Beta hedges to options-based protection and cross-asset tail-risk hedges.

## Workflow

### Step 1 — Identify hedge objective

Clarify with the user:

- What is being hedged: single position, portfolio, or sector exposure?
- Risk to hedge: market Beta, tail event, currency, or volatility?
- Hedge horizon: days, weeks, or months?
- Cost tolerance: zero-cost (collar) or willing to pay premium?

### Comparison

Use dated prices, contract specifications and a common currency. For beta hedging, compare the theoretical ratio with whole-contract exposure and remaining basis risk. For options, separate the put floor, net premium and any upside cap from the short call. Do not quote an efficiency ratio against zero net premium.

Compare the portfolio with and without protection under the same shocks. Discuss tail risk, financing, FX basis, liquidity and expiry mismatch. Explain where a historical relationship could fail.

## CLI

```bash
longbridge kline --help
longbridge option --help
longbridge positions --help

longbridge kline <SYMBOL> --period day --count 61 --format json
longbridge option chain <SYMBOL> --format json
longbridge positions --format json
```

## Output

Show assumptions, modeled protection, residual exposure and fees together. State where the model ignores exercise or settlement constraints.

Always note: hedging reduces risk but also limits upside.

> 以上内容仅供参考，不构成投资建议。投资决策请结合自身风险承受能力独立判断。/ The above is for reference only and does not constitute investment advice. Please make investment decisions independently based on your own risk tolerance.

## Error handling

| Situation                       | 简体回复                                                  | 繁體回覆                                                  | English reply                                                      |
| ------------------------------- | --------------------------------------------------------- | --------------------------------------------------------- | ------------------------------------------------------------------ |
| `command not found: longbridge` | 请安装 longbridge-terminal 或检查 MCP 配置。              | 請安裝 longbridge-terminal 或檢查 MCP 配置。              | Install longbridge-terminal or check MCP config.                   |
| stderr: `not logged in`         | 请运行 `longbridge auth login`（需 Trade 权限查看持仓）。 | 請執行 `longbridge auth login`（需 Trade 權限查看持倉）。 | Run `longbridge auth login` (Trade scope needed for positions).    |
| No option chain data            | 该标的无期权数据，请尝试对应指数期权或 ETF 期权。         | 該標的無期權數據，請嘗試指數或 ETF 期權。                 | No option chain for this symbol; try index or ETF options instead. |
| Negative or missing Beta        | Beta 数据不足，将使用市值加权 Beta=1 作为默认值。         | Beta 數據不足，使用 Beta=1 作為默認值。                   | Insufficient Beta data; defaulting to Beta = 1.                    |
