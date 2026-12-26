# portfolio

```
Portfolio overview — total assets, P/L, intraday P/L, holdings, and cash breakdown

Fetches live quotes, FX rates, and account balance concurrently, then computes all P/L figures in USD.

Returns: overview (`total_asset`, `market_cap`, `total_cash`, `total_pl`, `total_today_pl`, `margin_call`, `risk_level`, `credit_limit`, currency), holdings table, and cash balances.

Without subcommand: shows full portfolio overview. Subcommands: short-margin Example: longbridge portfolio Example: longbridge portfolio short-margin

Usage: longbridge portfolio [OPTIONS] [COMMAND]

Commands:
  short-margin  Short-selling margin deposit details for the current account
  help          Print this message or the help of the given subcommand(s)
```

## Usage

```bash
longbridge portfolio --format json
longbridge portfolio --help
```
