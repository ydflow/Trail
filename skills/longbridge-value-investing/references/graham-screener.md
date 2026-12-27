# Net current asset screen

Distinguish an unchanged discount from a deteriorating business. Look for persistent cash outflows and insider selling, declining asset coverage, pressure on the industry and receivables outgrowing sales. Check the evidence for each warning before flagging it.

```bash
longbridge constituent <INDEX> --format json
longbridge static <SYMBOL> --format json
longbridge financial-report <SYMBOL> --kind BS --report qf --format json
longbridge financial-report <SYMBOL> --kind IS --report af --format json
longbridge financial-report <SYMBOL> --kind CF --report qf --format json
```

```bash
longbridge dividend <SYMBOL> --format json
longbridge shareholder <SYMBOL> --format json
```

Use `scripts/value.ts` mode `grahamScreen` with explicit point assignments for a scored ranking. Unscored rows can still be compared on disclosed metrics. Preserve suspended snapshots, exceptions and source dates outside the default ranking. Explain waiting time and dividend coverage. Past yield is not a promised return.
