# longbridge-asset-allocation

Prompt-only analysis skill. Explains major asset-allocation frameworks (MPT efficient frontier, Black-Litterman, risk parity, all-weather) and, when the user is logged in, applies them to their actual Longbridge portfolio data.

## Workflow

Choose a framework according to the user's time horizon, constraints and evidence. Use authorized holdings or a supplied list. When both are missing, request symbols. Compare assumptions and sensitivity before explaining hypothetical weights.

## CLI

Run `longbridge <subcommand> --help` to verify exact flags before calling.

```bash
# Current holdings (if user is logged in)
longbridge portfolio --format json
longbridge positions --format json

# Up to 252 returns before aligning to common observations
longbridge kline <SYMBOL> --period day --count 253 --format json

# Optional: valuation context
longbridge calc-index <SYMBOL> --format json
```

## Framework Reference

### MPT (Modern Portfolio Theory)

Report the estimation window, covariance assumptions, and constraints. Distinguish minimum variance from maximum Sharpe. Unconstrained solutions can include negative weights. With little history, describe volatility and avoid precise optimization.

### Black-Litterman

- Start from market-cap equilibrium weights (CAPM implied returns).
- Blend user's views (e.g. "I expect TSLA to outperform by 5%") via Bayesian update.
- Output: posterior expected returns + revised weights.
- Explain conceptually; provide numeric illustration when user supplies explicit views.

### Risk Parity

Distinguish inverse volatility from equal risk contributions. Correlation and leverage can change both the allocation and the risk.

### All-Weather (Bridgewater style)

Compare exposure across growth and inflation regimes. Explain missing or overlapping exposures.

Include data source, currency, dates, explicit risk-free assumption and material risks. Estimates are illustrative and are not investment advice.

## Error handling

| Situation                         | 简体回复                                           | 繁體回復                                           | English reply                                                  |
| --------------------------------- | -------------------------------------------------- | -------------------------------------------------- | -------------------------------------------------------------- |
| CLI unavailable | Use a configured read-only MCP equivalent if available. | — | — |
| stderr `not logged in`            | 未登录时将使用用户指定的标的做示例分析             | 未登入時將使用用戶指定的標的做示例分析             | Not logged in — will analyse user-specified symbols instead.   |
