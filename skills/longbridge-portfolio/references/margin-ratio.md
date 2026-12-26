# margin-ratio

```
Margin ratio requirements for a symbol

Returns: `im_factor` (initial), `mm_factor` (maintenance), `fm_factor` (forced liquidation). Example: longbridge margin-ratio TSLA.US

Usage: longbridge margin-ratio [OPTIONS] <SYMBOL>

Arguments:
  <SYMBOL>
          Symbol in <CODE>.<MARKET> format
```

## Usage

```bash
longbridge margin-ratio <SYMBOL> --format json
longbridge margin-ratio --help
```
