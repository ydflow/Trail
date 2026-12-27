# Technical indicators

```bash
longbridge kline <SYMBOL> --period day --count 200 --format json
```

The offline calculator `scripts/charts.py indicators` reads the JSON array on standard input. Report the latest values and individual votes for MACD, RSI, KDJ, Bollinger bands, the EMA pair, ADX and OBV. Explain conflicting signals before summarising. Several votes may reflect the same price movement.
