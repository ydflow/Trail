# top-movers

```
Top movers combine abnormal price changes with associated news and industry context. An association does not establish causality.

Sort: hot (default) | time | change

Example: longbridge top-movers Example: longbridge top-movers --market HK Example: longbridge top-movers --market US --sort time --count 50

Usage: longbridge top-movers [OPTIONS]

Options:
      --market <MARKET>
          Market filter: HK | US | CN | SG (omit for all markets)

      --sort <SORT>
          Sort order: hot (default) | time | change

          [default: hot]
          [possible values: hot, time, change]

      --count <COUNT>
          Number of results (default: 20)

          [default: 20]
```

## Usage

```bash
longbridge top-movers --format json
longbridge top-movers --help
```
