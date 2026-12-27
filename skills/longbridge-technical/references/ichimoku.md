# Ichimoku cloud

```bash
longbridge kline <SYMBOL> --period day --count 200 --format json
```

Use `scripts/charts.py cloud` with the completed bars on standard input. Distinguish the line's calculation date from its plotted date. Span B uses 52 bars and is displayed 26 bars forward. Today’s cloud needs 78 bars. Compare the current close with the close 26 bars earlier for the lagging line. Missing lines do not imply a neutral signal.
