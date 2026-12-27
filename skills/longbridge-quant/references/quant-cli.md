# Quant indicators

The standalone [Navi CLI](https://navi-lang.org/docs/install.md) can check a script locally and replay supplied bars. The Longbridge command submits the script to a remote service. Keep private data out of the source and obtain authorization before any submission.

## Example script (Navi)

```nv
indicator("RSI");

let length = input.int(14, "Length", minval: 1);
let rsi = ta.rsi(close, length);

plot(rsi, "RSI");
plot(70.0, "OB");
plot(30.0, "OS");
```

```bash
navi check rsi.nv
```

## Remote syntax

Choose a supported language explicitly for non-Navi scripts. Inputs follow script declaration order. Inspect the actual response for available plots and report fields.

```bash
cat rsi.nv | longbridge quant run 600519.SH --start 2025-01-01 --end 2026-01-31 --language navi --input '[14]' --format json
```
