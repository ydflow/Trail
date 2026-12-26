# longbridge-market-temp

Market-level state: open / close, calendar, sentiment temperature. Symbol-level questions belong in `longbridge-quote`.

## Market mapping

| User says                              | `<MARKET>`                 |
| -------------------------------------- | -------------------------- |
| 美股 / US / Nasdaq / S&P / Dow         | `US`                       |
| 港股 / HK / Hang Seng / 恒生 / 恆生    | `HK`                       |
| A 股 / 沪 / 深 / 上证 / 深证 / SH / SZ | `CN` (aliases: `SH`, `SZ`) |
| 新加坡 / SG / Straits / 海峡 / 海峽    | `SG`                       |

For opening status, match the target exchange's trading date with its local session schedule. Check holidays, half days, session breaks and daylight saving. Use market status to check exceptional closures. If a required schedule is missing, report the uncertainty.

## CLI

```bash
longbridge market-temp     HK                                          --format json
longbridge trading session                                              --format json
longbridge trading days    US --start 2026-04-28 --end 2026-05-31       --format json
longbridge market-temp     HK --history --start 2026-01-01 --end 2026-04-28 --format json
```

Report the market, observation time, numerical score and the provider’s description when available. Distinguish a snapshot from a historical series. Trail requests mainland sentiment by default, so pass a market explicitly when using the CLI.
