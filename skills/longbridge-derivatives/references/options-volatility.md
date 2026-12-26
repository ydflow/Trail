# longbridge-options-volatility

Prompt-only analysis skill. Compares implied volatility (IV) against historical volatility (HV), computes IV percentile rank, and surfaces the volatility smile / skew for options strategy guidance.

## CLI

Run `longbridge <subcommand> --help` to verify exact flags. Primary calls (may be run concurrently):

```bash
# 1. Option chain — get IV across strikes for a specific expiry
longbridge option chain <SYMBOL> --date <YYYY-MM-DD> --format json

# 2. Option volume — call/put volume for sentiment context
longbridge option volume <SYMBOL> --format json

# 3. Daily kline — compute historical volatility (60-day window typical)
longbridge kline <SYMBOL> --period day --count 60 --format json

# If unsure of exact flags:
longbridge option --help
longbridge kline --help
```

## Workflow

Choose one liquid expiry. Align both sides by strike and report the number of valid strikes. Use annualized sample volatility of daily log returns (252 trading days). Only calculate an IV percentile with comparable historical IV observations. A positive put skew describes relative pricing, without establishing motive.

## Output template

```
{Symbol} volatility snapshot — Source: Longbridge Securities

[IV vs HV]
- ATM IV (nearest expiry): X%
- 60-day HV: X%
- IV/HV ratio: X  → {rich / fair / cheap}

[Historical IV percentile, window and sample size if available]

[Vol Smile / Skew]
- Put skew (OTM put IV − ATM IV): X pp
- Call skew (OTM call IV − ATM IV): +X pp
- Shape: {positive skew / flat / negative skew}

[Interpretation and liquidity limitations]
⚠️ 以上分析仅供参考，不构成投资建议。/ 以上分析僅供參考，不構成投資建議。/ For reference only. Not investment advice.
```

## Error handling

| Situation                       | 简体回复                                                | 繁體回復                                                | English reply                                                 |
| ------------------------------- | ------------------------------------------------------- | ------------------------------------------------------- | ------------------------------------------------------------- |
| CLI unavailable | Use a configured read-only MCP equivalent if available. | — | — |
| Sparse history | Skip HV below 20 closes, flag 20–59 as indicative. Omit the smile below five distinct strikes. | — | — |
