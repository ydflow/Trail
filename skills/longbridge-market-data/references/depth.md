# longbridge-depth

Orderbook depth, broker queue (HK-only), and tick-by-tick trades.

## Subcommands

| Subcommand | Returns                                                                                                          |
| ---------- | ---------------------------------------------------------------------------------------------------------------- |
| `depth`    | 5 / 10-level orderbook: per-level price / volume / order_num                                                     |
| `brokers`  | Per-level broker_id queue (**HK only**). Tell the user the queue is HK-only when they ask about a non-HK symbol. |
| `trades` | Recent prints with time, price, volume, direction and type. |

`broker_id` integers can be translated to names via `longbridge-security-list` → `participants`.

## Workflow

1. Resolve the symbol to `<CODE>.<MARKET>`.
2. Pick the subcommand by user intent (table above). For an "overview" intent, run `depth` + `brokers` (HK-only) + `trades` and merge.
3. **Off-hours warning**: outside trading hours, `depth` is the closing snapshot and `trades` are the last N of the previous session — call this out explicitly when responding.
4. Separate time-stamped prints from standing orders and explain the direction field as reported. Include the source.

## CLI

```bash
longbridge depth   700.HK                  --format json
longbridge brokers 700.HK                  --format json   # HK-only
longbridge trades  700.HK --count 50       --format json
```

## Output

- `depth` / `brokers`: `{asks: [...], bids: [...]}` (`brokers[i]` includes a `broker_id` array)
- `trades` may use `timestamp` and `trade_type` or `time` and `type`.

## Error handling

If the broker queue is unavailable, show depth and identify the missing data. Check that any alternative provider is enabled before attempting to use it.
