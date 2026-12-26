# longbridge-risk-return

Risk-return optimisation — evaluate portfolio efficiency versus the efficient frontier and recommend optimal asset allocation.

## Workflow

1. Fetch current portfolio and positions.
2. Ask the user for:
   - Risk preference: Conservative (低风险) / Balanced (稳健) / Aggressive (进取)
   - Investment horizon: short (1–2y) / medium (3–5y) / long (5y+)
   - Any constraints: max single-stock weight, excluded asset classes
3. Convert positions into one base currency and align trading dates before measuring return, volatility, drawdown, Sharpe and correlations.
4. Compare with feasible allocations only. Label the frontier method, distance units and constraints. Avoid converting distance to an unsupported score.

## CLI

```bash
# Account portfolio summary
longbridge portfolio --format json

# Current positions
longbridge positions --format json

# 1-year daily OHLCV per holding (run for each symbol)
longbridge kline <SYMBOL> --period day --count 253 --format json

# FX rates for currency normalisation
longbridge exchange-rate --format json
```

## Report

Compare the current portfolio with alternatives at similar risk. Give the sample window, risk-free assumption, FX dates, allocation changes, uncertainty and data sources. Treat scenarios as illustrations, not investment advice.

## Error handling

| Situation                          | 简体回复                                           | 繁體回復                                           | English reply                                               |
| ---------------------------------- | -------------------------------------------------- | -------------------------------------------------- | ----------------------------------------------------------- |
| Not logged in                      | 请运行 `longbridge auth login` 并授予 Trade 权限。 | 請執行 `longbridge auth login` 並授予 Trade 權限。 | Run `longbridge auth login` with Trade scope.               |
| Short history | State the missing dates. Do not quietly substitute a proxy. | — | — |
| Empty portfolio                    | 账户暂无持仓。                                     | 賬戶暫無持倉。                                     | No positions found in the account.                          |
| `command not found: longbridge`    | 请安装 longbridge-terminal 或通过 MCP 连接。       | 請安裝 longbridge-terminal 或透過 MCP 連線。       | Install longbridge-terminal or connect via MCP.             |
