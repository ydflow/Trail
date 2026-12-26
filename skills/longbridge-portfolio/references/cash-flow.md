# cash-flow

```
Cash flow records (deposits, withdrawals, dividends, settlements)

Returns: `flow_name`, symbol, `business_type`, balance, currency, `business_time`, description. Defaults to last 30 days if no dates provided. Example: longbridge cash-flow --start 2024-01-01 --end 2024-03-31

Usage: longbridge cash-flow [OPTIONS]

Options:
      --start <START>
          Start date (YYYY-MM-DD), defaults to 30 days ago

      --end <END>
          End date (YYYY-MM-DD), defaults to today
```

## Usage

```bash
longbridge cash-flow --format json
longbridge cash-flow --help
```
