# Price alerts

Use the [shared write protocol](../SKILL.md). Ask for both price and direction. For existing alerts, match the symbol and exact terms against the latest list and show the ID. The local convention uses basic login.

| Action                     | CLI invocation (typical shape — verify with `--help` before use)                       |
| -------------------------- | -------------------------------------------------------------------------------------- |
| List all alerts            | `longbridge alert --format json`                                                       |
| List alerts for one symbol | `longbridge alert <SYMBOL> --format json`                                              |
| Add a price alert          | `longbridge alert add <SYMBOL> --price <PRICE> --direction <rise\|fall> --format json` |
| Delete an alert by id      | `longbridge alert delete <ALERT_ID> --format json`                                     |
| Enable an alert            | `longbridge alert enable <ALERT_ID> --format json`                                     |
| Disable an alert           | `longbridge alert disable <ALERT_ID> --format json`                                    |

For a rejected direction, check `longbridge alert add --help`. For a missing ID, refresh the list before preparing another preview.
