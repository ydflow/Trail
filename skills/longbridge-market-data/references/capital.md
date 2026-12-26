# longbridge-capital-flow

Today's capital flow time-series and order-size distribution for a single security.

## Subcommands

> A single `capital` command handles both modes — distribution snapshot (default) and time-series (`--flow`). Run `longbridge capital --help` to confirm.

| CLI command                                        | Returns                                                                                |
| -------------------------------------------------- | -------------------------------------------------------------------------------------- |
| `longbridge capital <SYMBOL> --format json`        | Cross-section snapshot: large / medium / small / super-large order buy & sell amounts. |
| `longbridge capital <SYMBOL> --flow --format json` | Today's main-capital net inflow / outflow time series.                                 |

## Workflow

1. Resolve a single symbol to `<CODE>.<MARKET>`.
2. Decide which mode: distribution snapshot (default), time-series (`--flow`), or both.
3. If local data is unavailable, report the gap. Use an alternate provider only when configured and authorized.
4. Summarise: net inflow direction (▲ / ▼), accumulated total, distribution skew. Cite Longbridge Securities.

## CLI

```bash
longbridge capital NVDA.US                  --format json     # snapshot
longbridge capital TSLA.US --flow           --format json     # time series
# Combined view → call both and merge in the LLM
```

## Interpretation

Separate the intraday distribution by order size from the cumulative flow series. Identify the session and currency. Preserve missing buckets as unavailable when the source omits them.
