# assets

```
Account asset overview — net assets, cash, buy power, margins, and per-currency breakdown

Returns: currency, `net_assets`, `total_cash`, `buy_power`, `max_finance_amount`, `remaining_finance_amount`, `init_margin`, `maintenance_margin`, `margin_call`, `risk_level`, and a `cash_infos` array with per-currency available/frozen/settling/withdrawable amounts. Example: longbridge assets Example: longbridge assets --currency HKD

Usage: longbridge assets [OPTIONS]

Options:
      --currency <CURRENCY>
          Filter by currency (e.g. USD HKD CNY SGD)

          [default: USD]
```

## Usage

```bash
longbridge assets --format json
longbridge assets --help
```
