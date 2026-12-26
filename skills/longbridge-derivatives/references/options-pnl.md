# longbridge-options-pnl

Prompt-only analysis skill. Fetches live option quotes, then computes and explains payoff diagrams, breakevens, max profit/loss, and Greeks sensitivities for single-leg and multi-leg option positions.

## CLI

Run `longbridge <subcommand> --help` to verify exact flags.

```bash
# Fetch option quote (IV, Greeks, premium) for a known OCC symbol
longbridge option quote <OCC_SYMBOL> --format json

# Discover OCC symbol from underlying + expiry
longbridge option chain <SYMBOL> --format json
longbridge option chain <SYMBOL> --date <YYYY-MM-DD> --format json

# Underlying spot price for payoff x-axis range
longbridge quote <SYMBOL> --format json
```

## Workflow

For each leg record the underlying, expiry, side, strike, premium, contract count and multiplier. For a common expiry sum each signed, scaled intrinsic value less its signed premium. Check strike intervals for breakevens, including flat regions and unbounded tails. Different expiries need an intermediate valuation assumption. Keep missing Greeks unknown unless the inputs and a pricing model are available.

## Output template

```
{Strategy name} P&L snapshot — Source: Longbridge Securities

[Position]
Leg 1: {Buy/Sell} {N} {SYMBOL} {YYMMDD} {C/P} K={strike}  Premium={prem}
...

[Payoff at expiry]
S      Net P&L
{S-30%} {$X}
{S-15%} {$X}
{ATM}   {$X}  ← current spot
{S+15%} {$X}
{S+30%} {$X}

[Key metrics]
- Breakeven: ${X} [and ${Y} for two-sided strategies]
- Max profit: ${X} {at S ≥/≤ $Y / unlimited}
- Max loss:   ${X} {at S ≤/≥ $Y / unlimited}

[Net Greeks (current)]
- Delta: {X}  (position moves ~${X} per $1 in underlying)
- Gamma: {X}
- Theta: {X} / day  (time decay per calendar day)
- Vega:  {X} / 1% IV change

⚠️ 以上分析仅供参考，不构成投资建议。/ 以上分析僅供參考，不構成投資建議。/ For reference only. Not investment advice.
```

## Error handling

| Situation                       | 简体回复                                         | 繁體回復                                         | English reply                                                 |
| ------------------------------- | ------------------------------------------------ | ------------------------------------------------ | ------------------------------------------------------------- |
| CLI unavailable | Use a configured read-only MCP equivalent if available. | — | — |
| OCC symbol not found in chain   | 请提供到期日和行权价以便查找合约                 | 請提供到期日和行權價以便查找合約                 | Please provide expiry and strike to locate the contract       |
