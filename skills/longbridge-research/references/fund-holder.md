# fund-holder

```
Funds and ETFs that hold a given symbol

Returns: fund name, ticker, currency, weight (position ratio), and report date. Pass --count -1 to return all holders. Example: longbridge fund-holder AAPL.US Example: longbridge fund-holder AAPL.US --count 20 Example: longbridge fund-holder AAPL.US --format json

Usage: longbridge fund-holder [OPTIONS] <SYMBOL>

Arguments:
  <SYMBOL>
          Symbol in <CODE>.<MARKET> format

Options:
      --count <COUNT>
          Number of results to return (-1 for all)

          [default: 20]
```

## Usage

```bash
longbridge fund-holder <SYMBOL> --format json
longbridge fund-holder --help
```
