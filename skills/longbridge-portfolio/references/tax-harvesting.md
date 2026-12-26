# longbridge-tax-harvesting

Read-only review of possible US tax-loss scenarios. Use authorized lot records, prices, transaction dates and explicit tax-rate assumptions. Distinguish economic loss from an allowable deduction. Avoid estimating personal tax treatment from the listing venue or an average account cost.

For each loss, show the holding period, gross illustration and possible overlapping acquisitions. Flag unavailable history. Do not declare a substitute safe based on a different ticker or issuer. Verify the applicable year and special cases with a tax professional using [IRS Publication 550](https://www.irs.gov/publications/p550). This is not tax or investment advice.

## CLI

Run `longbridge <subcommand> --help` to verify exact flags before calling.

```bash
# Positions with cost basis
longbridge positions --format json

# Current prices (run concurrently for each symbol)
longbridge quote <SYMBOL> --format json
```

Report dates and sources without account identifiers. If the account or cost basis is unavailable, ask for redacted lot data. Never place orders. If there are no unrealized losses, say so and stop.
