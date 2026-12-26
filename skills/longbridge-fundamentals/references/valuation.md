# longbridge-valuation

Prompt-only analysis skill. Orchestrates Longbridge CLI commands to answer _"is X expensive?"_ across three dimensions: current snapshot, historical percentile, industry context.

## CLI

Compare a dated snapshot with a consistent history and the industry distribution.
```bash
longbridge valuation TSLA.US --format json   # run --help for available flags and subcommand names
```

## Workflow

Use the same metric and fiscal basis across peers. Disclose missing dimensions. Omit percentile claims if there is less than one year of history or fewer than five peers. Intraday corrections require a dated live source.

## Output template

```
{Symbol} ({code}) valuation snapshot — Source: Longbridge Securities

[Current snapshot]
- PE (TTM): X
- PB:        X
- PS:        X
- EV/EBITDA: X (if available)
- Dividend yield: X%

[Historical (past 3y)]
- PE in N-th percentile (low / mid / high)
- PB in N-th percentile

[Industry (N peers)]
- Industry median PE: X → currently {premium/discount} of N%
- Industry rank: {position} / N (high / mid / low bucket)

[Combined]
From historical + industry views, valuation is {low / neutral / high} — historical N-th pct, {N% above/below} industry median.

⚠️ 以上数据仅供参考，不构成投资建议。/ 以上數據僅供參考，不構成投資建議。/ For reference only. Not investment advice.
```

(Translate into the user's language; keep numeric values as-is.)

## Cyclical industries — special handling

Energy / chemicals / steel / shipping / banks / property are cyclical: PE inverts (high PE near troughs because earnings are depressed; low PE near peaks may signal a top). When the symbol is in such an industry, **add the caveat**: _"Cyclical industry — PE percentile must be interpreted alongside industry cycle position; do not read 'high PE = expensive' mechanically."_

## Error handling

| Situation                       | Reply                                                                                |
| ------------------------------- | ------------------------------------------------------------------------------------ |
| `command not found: longbridge` | Fall back to MCP; if MCP also unavailable, tell user to install longbridge-terminal. |
| Valuation data returns empty    | "{symbol} has no valuation data (likely an obscure or newly listed name)."           |
