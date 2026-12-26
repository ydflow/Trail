# intraday

```
Intraday minute-by-minute price and volume lines for today (or a historical date)

Returns: timestamp, price, volume, turnover, `avg_price`. Use `--session all` to include pre-market and post-market lines. Use `--date YYYYMMDD` to fetch a historical day's intraday data. Example: longbridge intraday TSLA.US Example: longbridge intraday TSLA.US --session all Example: longbridge intraday TSLA.US --date 20240115

Usage: longbridge intraday [OPTIONS] <SYMBOL>

Arguments:
  <SYMBOL>
          Symbol in <CODE>.<MARKET> format

Options:
      --session <SESSION>
          Trade session filter: `intraday` (default) | `all` (includes pre/post market)

          [default: intraday]

      --date <DATE>
          Historical date in YYYYMMDD format (omit for today's live data)
```

## Usage

```bash
longbridge intraday <SYMBOL> --format json
longbridge intraday --help
```
