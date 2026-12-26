# short-positions

```
Short selling open interest — undisclosed short positions held over time

Supports US and HK markets; market is inferred from the symbol suffix.

US: bi-weekly FINRA short interest data (`short_interest`, `rate`, `days_to_cover`, `close`). HK: daily HKEX disclosed short positions (`open_short_shares`, `balance`, `cost`, `rate`).

For daily short sale volume (shares sold short each day), use `short-trades`.

Example: longbridge short-positions AAPL.US Example: longbridge short-positions 700.HK

Usage: longbridge short-positions [OPTIONS] <SYMBOL>

Arguments:
  <SYMBOL>
          Symbol in <CODE>.<MARKET> format (US or HK, e.g. AAPL.US 700.HK)

Options:
      --count <COUNT>
          Number of records to return (1–100, default: 20)

          [default: 20]
```

## Usage

```bash
longbridge short-positions <SYMBOL> --format json
longbridge short-positions --help
```
