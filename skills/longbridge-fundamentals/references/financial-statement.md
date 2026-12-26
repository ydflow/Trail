# financial-statement

```
Financial statement (income / balance sheet / cash flow) for a symbol

Example: longbridge financial-statement TSLA.US --kind IS --report af Example: longbridge financial-statement 700.HK --kind BS --format json

Usage: longbridge financial-statement [OPTIONS] <SYMBOL>

Arguments:
  <SYMBOL>
          Symbol in <CODE>.<MARKET> format

Options:
      --kind <TYPE>
          Statement type: IS (income), BS (balance sheet), CF (cash flow), ALL

          [default: IS]

      --report <REPORT>
          Report period: af (annual), saf (semi-annual), qf (quarterly), cumul (cumulative)

          [default: af]
```

## Usage

```bash
longbridge financial-statement <SYMBOL> --format json
longbridge financial-statement --help
```
