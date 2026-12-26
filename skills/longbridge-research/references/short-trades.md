# short-trades

```
Daily short sale volume — shares sold short each trading day

Supports US and HK markets; market is inferred from the symbol suffix.

US: FINRA/NASDAQ daily short volume (`nus_amount`, `ny_amount`, `total_amount`, `rate`, `close`). Data source: NASDAQ + NYSE consolidated short sale reports. HK: HKEX daily short sale volume (`amount`, `balance`, `total_amount`, `rate`, `close`). Data source: HKEX daily short selling disclosure.

For total open short interest (cumulative undisclosed positions), use `short-positions`.

Example: longbridge short-trades AAPL.US Example: longbridge short-trades 700.HK

Usage: longbridge short-trades [OPTIONS] <SYMBOL>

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
longbridge short-trades <SYMBOL> --format json
longbridge short-trades --help
```
