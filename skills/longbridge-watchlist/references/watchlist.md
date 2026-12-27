# Watchlist groups

Follow the [shared write protocol](../SKILL.md). Resolve exact group names with `longbridge watchlist --format json`. Group writes use the trade scope under this integration's convention.

| Action                      | CLI invocation (typical shape — verify with `--help` before use)            |
| --------------------------- | --------------------------------------------------------------------------- |
| Create a new group          | `longbridge watchlist create "<name>" --format json`                        |
| Add symbols to a group      | `longbridge watchlist update <group_id> --add <SYMBOL> --format json`    |
| Remove symbols from a group | `longbridge watchlist update <group_id> --remove <SYMBOL> --format json` |
| Rename a group              | `longbridge watchlist update <group_id> --name "<new>" --format json`       |
| Delete a group              | `longbridge watchlist delete <group_id> --format json`                      |

Repeat `--add` or `--remove` per symbol. For a stale group ID, refresh the roster. Report the observed result and suggest checking the app if uncertain.
