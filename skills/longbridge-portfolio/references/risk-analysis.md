# longbridge-risk-analysis

Prompt-only analysis skill. Fetches price history and account positions to compute portfolio risk metrics (VaR, CVaR, max drawdown, Sharpe, Calmar) and runs historical scenario stress tests.

## Workflow

1. Fetch current positions (if logged in) or use user-specified symbols.
2. Align observations across holdings. State the actual number of daily returns, weight basis, confidence level and annual risk-free assumption.
3. Separate historical tail returns from normal-model estimates and explain the loss sign convention. With short histories, emphasize uncertainty and restrict the analysis to observable risk.

## CLI

Run `longbridge <subcommand> --help` to verify exact flags before calling.

```bash
# Current positions (if logged in)
longbridge portfolio --format json
longbridge positions --format json

longbridge kline <SYMBOL> --period day --count 253 --format json
```

## Report

Show currency, data source, volatility, drawdown, tail statistics and risk-adjusted returns. Leave ratios with a zero denominator unavailable.

Use a dated benchmark shock with a comparable sector sensitivity. If a portfolio beta is substituted, label the trailing regression window and its limitations. Stress results are hypothetical, not predictions or investment advice.

## Error handling

| Situation                       | 简体回复                                           | 繁體回復                                           | English reply                                                  |
| ------------------------------- | -------------------------------------------------- | -------------------------------------------------- | -------------------------------------------------------------- |
| `command not found: longbridge` | 回退到 MCP；若也不可用，请安装 longbridge-terminal | 回退到 MCP；若也不可用，請安裝 longbridge-terminal | Fall back to MCP; if unavailable, install longbridge-terminal. |
| stderr `not logged in`          | 未登录，请提供要分析的标的列表                     | 未登入，請提供要分析的標的列表                     | Not logged in — please provide symbol list to analyse.         |
| Single-asset portfolio          | 无法计算分散化效益，仅显示单资产指标               | 無法計算分散化效益，僅顯示單資產指標               | Single asset — cannot compute diversification benefit.         |
