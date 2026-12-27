# Wave timing review

Use completed sessions for the same listing and adjustment basis. Compare at least 250 daily bars with the weekly context. Check the security name and recent disclosures for special treatment, suspension, resumption, confirmed fraud or delisting before interpreting continuity.

```bash
longbridge kline <SYMBOL> --period day --count 300 --format json
longbridge kline <SYMBOL> --period week --count 100 --format json
longbridge news <SYMBOL> --count 5 --format json
```

Separate two plausible wave counts from the supporting momentum evidence. When they disagree, explain what would resolve the conflict and withhold the diagram and target levels. Use `scripts/waves.py patterns` and `scripts/charts.py indicators` on the same daily JSON array. Compare the last two confirmed peaks or troughs for divergence. Check volume separately from price and momentum.

Identify any benchmark proxy and disclose tracking differences. Examples for a relevant market or sector follow.

```bash
longbridge kline 2800.HK --period day --count 60 --format json
longbridge kline SPY.US --period day --count 60 --format json
longbridge kline <SECTOR_ETF> --period day --count 30 --format json
```

Explain how the count, momentum and market context inform the interpretation. Close with uncertainties specific to the stock. This review is for reference only and does not constitute investment advice.
