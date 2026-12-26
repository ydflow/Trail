# longbridge-security-list

Overnight eligibility by market and the HK broker directory.

## Subcommands

> Run `longbridge <subcommand> --help` to confirm the current flag spelling and defaults.

| CLI command                              | Returns                                                          |
| ---------------------------------------- | ---------------------------------------------------------------- |
| `longbridge security-list --format json` | US overnight-eligible securities `[{symbol, name_en, name_cn}]`. |
| `longbridge participants --format json`  | HK broker directory `[{broker_id, name_en, name_cn}]`.           |

This lookup only addresses overnight eligibility. It cannot enumerate all listed stocks. Check actual backend availability for the requested market.

## Usage rules

- Distinguish a page size from a total count.
- For broker_id translation, find the matching row instead of dumping the whole directory.
- For "list all stocks" requests in non-US markets, ask the user to narrow scope (industry, name search) and route them to `longbridge-quote`.

## CLI

```bash
longbridge security-list      --format json
longbridge participants       --format json
```

## Output

- `security-list`: array of `{symbol, name_en, name_cn}` for US overnight-eligible names.
- `participants`: array of `{broker_id, name_en, name_cn}` for HK brokers.

If the provider rejects a requested market, explain the limitation and offer a per-symbol lookup.
