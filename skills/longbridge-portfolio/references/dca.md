# longbridge-dca

A recurring investment can commit real money. Trail's bundled registry exposes read-only account tools. Check actual capability and permissions before describing any action as available.

For any proposed change, preview the exact action and plan ID where applicable. Show symbol, amount, currency, frequency, weekday or month day, start and end conditions, and recurring financial consequences. Ask about missing terms. If a requested condition cannot be represented by the provider, stop. Require explicit confirmation of the unchanged preview in a later turn. Never infer consent from an acknowledgement or retry an uncertain write.

## CLI subcommands

`longbridge dca` carries read modes (no subcommand, plus `history` / `stats` / `calc-date` / `check`) and several mutating subcommands. **Always run `longbridge dca <subcommand> --help` first if you are not 100% sure of the current flag spelling, defaults, or argument order** — this protects against version drift, especially because monetary parameters are involved.

| Action                             | CLI invocation (typical shape — verify with `--help` before use)                                             |
| ---------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| List all plans                     | `longbridge dca --format json`                                                                               |
| Filter by status                   | `longbridge dca --status <Active\|Suspended\|Finished> --format json`                                        |
| Filter by symbol                   | `longbridge dca --symbol <SYMBOL> --format json`                                                             |
| Plan trade history (read)          | `longbridge dca history <PLAN_ID> --format json`                                                             |
| Stats summary (read)               | `longbridge dca stats --format json`                                                                         |
| Calculate next trade date (read)   | `longbridge dca calc-date <SYMBOL> --frequency daily --format json`                                                                 |
| Check symbol eligibility (read)    | `longbridge dca check <SYMBOL> --format json`                                                             |
| Create monthly plan (mutating)     | `longbridge dca create <SYMBOL> --amount <N> --frequency monthly --day-of-month <D> --format json`           |
| Create weekly plan (mutating)      | `longbridge dca create <SYMBOL> --amount <N> --frequency weekly --day-of-week <mon\|tue\|...> --format json` |
| Update an existing plan (mutating) | `longbridge dca update <PLAN_ID> --amount <N> --format json`                                                   |
| Pause a plan (mutating)            | `longbridge dca pause <PLAN_ID> --format json`                                                               |
| Resume a paused plan (mutating)    | `longbridge dca resume <PLAN_ID> --format json`                                                              |
| Stop a plan permanently (mutating) | `longbridge dca stop <PLAN_ID> --format json`                                                                |
| Set pre-trade reminder hours       | `longbridge dca set-reminder <HOURS> --format json`                                                              |

For an existing plan, verify its ID and current state. Recheck supported options and the user's authorization before any proposed change. Do not assume an alternate transport grants trading permission.

## Error handling

| Situation                                                                    | LLM response                                                                                                                                                                                                                          |
| ---------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Missing CLI | Report that local access is unavailable. Do not attempt a write. |
| Missing permission | Explain the required scope and leave login and permissions to the user. |
| Symbol not eligible for DCA                                                  | Run `longbridge dca check <SYMBOL> --format json` and summarize the reason. Do not retry.                                                                                                                                      |
| Insufficient buying power on the scheduled date                              | This typically surfaces as a downstream order failure, not at create-time. Surface the message without account details and ask the user how to proceed (top-up cash / pause / lower amount).                                                         |
| Bad `<PLAN_ID>` (not found)                                                  | Re-run `longbridge dca --format json` and re-check the id.                                                                                                                                                                            |
| Failed write | Check actual state and obtain fresh confirmation before any retry. |
