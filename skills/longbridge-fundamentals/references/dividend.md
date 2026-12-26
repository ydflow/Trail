# dividend

```
Dividend history and distribution details for a symbol

Example: longbridge dividend AAPL.US Example: longbridge dividend AAPL.US --page 2 Example: longbridge dividend AAPL.US --year 2025 Example: longbridge dividend detail AAPL.US

Usage: longbridge dividend [OPTIONS] [SYMBOL] [COMMAND]

Commands:
  detail  Dividend distribution scheme details
  help    Print this message or the help of the given subcommand(s)

Arguments:
  [SYMBOL]
          Symbol in <CODE>.<MARKET> format (omit when using a subcommand)

Options:
      --page <PAGE>
          Page number (default: 1)

          [default: 1]

      --year <YEAR>
          Filter by year (e.g. 2025)
```

## Usage

```bash
longbridge dividend <SYMBOL> --format json
longbridge dividend --help
```
