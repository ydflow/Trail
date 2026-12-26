# longbridge-quote

Real-time quote, static info, and valuation indices for Longbridge-supported securities (HK / US / A-share / Singapore).

Confirm the listing when a name or code is ambiguous. Keep the market suffix and leading zeros.

## Subcommands

- Real-time quote data (last price, open, high, low, prev close, volume, turnover, trade status)
- Static reference data (name, industry, lot size, total/circulating shares, EPS, BPS, dividend yield, currency)
- Valuation indices (PE, PB, turnover rate, total market cap, change rates, etc.)

## Interpretation

Join each source by symbol, preserving unavailable optional values. A missing last price cannot stand in for zero. Show currency, source, and any uncertainty about the quote time.

## CLI examples

```bash
longbridge quote      NVDA.US --format json
longbridge quote      NVDA.US 700.HK 600519.SH --format json   # multi-symbol
longbridge static     600519.SH --format json
longbridge calc-index NVDA.US --format json   # valuation indices; use --help for index field names
```

## Error handling

| Situation                                         | LLM response                                                                                                                                              |
| ------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Missing CLI | Use an authorized provider if configured, or identify the unavailable data. |
| stderr contains `not logged in` / `unauthorized`  | Tell the user to run `longbridge auth login`.                                                                                                             |
| stderr contains `param_error` or "invalid symbol" | Re-check the `<CODE>.<MARKET>` format with the user.                                                                                                      |
