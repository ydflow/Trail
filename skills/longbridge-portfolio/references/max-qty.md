# max-qty

```
Estimate maximum buy or sell quantity given current account balance

Returns: `cash_max_qty` (cash only), `margin_max_qty` (with margin financing). Example: longbridge max-qty TSLA.US --side buy --price 250

Usage: longbridge max-qty [OPTIONS] --side <SIDE> <SYMBOL>

Arguments:
  <SYMBOL>
          Symbol in <CODE>.<MARKET> format

Options:
      --side <SIDE>
          Order side: buy | sell  (case-insensitive, REQUIRED)

      --price <PRICE>
          Limit price as a decimal string, e.g. 250.00 (required for LO orders)

      --order-type <ORDER_TYPE>
          Order type: LO | MO | ELO | ALO  (case-insensitive, default: LO)

          [default: LO]
```

## Usage

```bash
longbridge max-qty <SYMBOL> --side buy --format json
longbridge max-qty --help
```
