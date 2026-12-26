# insider-trades

```
SEC Form 4 insider trades for a US-listed company

Shows non-derivative transactions (direct stock buys, sells, grants, etc.) filed by corporate insiders (officers, directors, 10% owners) with the SEC. Only US-listed equities are supported (data source: SEC EDGAR Form 4).

Transaction types: BUY (P) | SELL (S) | GRANT (A) | DISP (D) | TAX (F) | EXERCISE (M/X) | GIFT (G)

Example: longbridge insider-trades TSLA.US Example: longbridge insider-trades AAPL.US --count 40 Example: longbridge insider-trades NVDA.US --format json

Usage: longbridge insider-trades [OPTIONS] <SYMBOL>

Arguments:
  <SYMBOL>
          Symbol in <CODE>.<MARKET> format (US market only, e.g. TSLA.US AAPL.US)

Options:
      --count <COUNT>
          Number of Form 4 filings to fetch (default: 20)

          [default: 20]
```

## Usage

```bash
longbridge insider-trades <SYMBOL> --format json
longbridge insider-trades --help
```
