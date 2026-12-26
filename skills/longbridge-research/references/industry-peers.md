# industry-peers

```
Industry peer group tree for a BK `counter_id`

Returns the hierarchical sub-sector tree for an industry group, with stock count, daily change, and YTD change at each level.

Use `industry-rank` to discover industry Counter IDs, then pass one here.

Example: longbridge industry-peers BK/US/IN00258 Example: longbridge industry-peers BK/HK/IN20337

Usage: longbridge industry-peers [OPTIONS] <SYMBOL>

Arguments:
  <SYMBOL>
          BK `counter_id` from `industry-rank`, e.g. BK/US/IN00258

Options:
      --market <MARKET>
          Market override (default: inferred from symbol suffix)
```

## Usage

```bash
longbridge industry-peers <INDUSTRY_SYMBOL> --format json
longbridge industry-peers --help
```
