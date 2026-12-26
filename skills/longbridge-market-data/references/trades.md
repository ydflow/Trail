# trades

```
Recent tick-by-tick trades

Returns: timestamp, price, volume, direction (up/down/neutral), `trade_type`. Example: longbridge trades TSLA.US --count 50

Usage: longbridge trades [OPTIONS] <SYMBOL>

Arguments:
  <SYMBOL>
          Symbol in <CODE>.<MARKET> format

Options:
      --count <COUNT>
          Number of trades to return (default: 20, max: 1000)

          [default: 20]
```

## Usage

```bash
longbridge trades <SYMBOL> --format json
longbridge trades --help
```
