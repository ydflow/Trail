# compare

```
Multi-stock valuation comparison (price, market cap, PE/PB/PS, ROE, ROA, div yield, and more)

Without extra symbols: shows the stock alongside server-selected industry peers. With extra symbols: compares the specified stocks side by side.

Example: longbridge compare AAPL.US Example: longbridge compare 9988.HK 700.HK 9999.HK --currency HKD

Usage: longbridge compare [OPTIONS] <SYMBOL> [OTHERS]...

Arguments:
  <SYMBOL>
          Base symbol in <CODE>.<MARKET> format

  [OTHERS]...
          Additional symbols to compare (up to 4)

Options:
      --currency <CURRENCY>
          Currency: USD | HKD | CNY (default: USD)

          [default: USD]
```

## Usage

```bash
longbridge compare <SYMBOL1> <SYMBOL2> --format json
longbridge compare --help
```
