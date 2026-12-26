# shareholder

```
Institutional shareholders for a symbol

Without flags: institution list (change direction, sort). --top: Top20 major shareholders across multiple periods (includes individuals and insiders). --object-id: Holding history and trade detail for a specific shareholder (use `object_id` from --top).

Example: longbridge shareholder AAPL.US Example: longbridge shareholder AAPL.US --top Example: longbridge shareholder AAPL.US --object-id 1001 Example: longbridge shareholder AAPL.US --range inc --sort owned

Usage: longbridge shareholder [OPTIONS] <SYMBOL>

Arguments:
  <SYMBOL>
          Symbol in <CODE>.<MARKET> format

Options:
      --top
          Show Top20 major shareholders (multi-period, includes individuals and insiders)

      --object-id <ID>
          Show holding and trade detail for a specific shareholder ID (from --top output)

      --range <RANGE>
          Filter by change direction: all | inc (increase) | dec (decrease)

          [default: all]

      --sort <SORT>
          Sort field: chg (change) | owned (holdings) | time (report date)

          [default: chg]

      --order <ORDER>
          Sort order: desc | asc

          [default: desc]

      --count <COUNT>
          Max number of institutions to show (default mode)

          [default: 50]

      --periods <PERIODS>
          Number of reporting periods to show with --top (default: 1 = Latest only)

          [default: 1]
```

## Usage

```bash
longbridge shareholder <SYMBOL> --format json
longbridge shareholder --help
```
