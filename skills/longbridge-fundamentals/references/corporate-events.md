# longbridge-corporate-events

Event-driven analysis for a single listed company: identifies, classifies, and scores corporate events that may create short- to medium-term pricing dislocations.

> Simplified Chinese / Traditional Chinese / English.

## Workflow

1. Resolve the user's symbol to `<CODE>.<MARKET>` (e.g. `AAPL.US`, `700.HK`, `600519.SH`).
2. Fetch **latest news and announcements** using the news subcommand with `--format json`.
3. Fetch **regulatory filings** using the filing command with `--format json`.
4. Fetch **corporate actions** (dividends, splits, rights, buyback notices) using the corporate-actions subcommand with `--format json`.
5. Fetch **major shareholder changes** using the shareholder subcommand with `--format json`.
6. Optionally fetch **earnings / event calendar** using the finance-calendar subcommand with `--format json` to surface upcoming catalysts.
7. Classify each event into one of the standard types (see Output), assess sentiment (+/−/neutral), and estimate the expected price-impact window.
8. Output the event ledger and a summary directional signal.

## CLI

```bash
# Discover available subcommands and their flags
longbridge --help
longbridge <subcommand> --help   # run for each subcommand before use

# Latest news and announcements
longbridge news AAPL.US --format json

# Regulatory filings (SEC 8-K, HKEx announcements, CSRC disclosures)
longbridge filing AAPL.US --format json

# Corporate actions (dividends, splits, rights, buybacks)
longbridge corp-action AAPL.US --format json

# Major shareholder changes
longbridge shareholder AAPL.US --format json

# Upcoming earnings / event calendar
longbridge finance-calendar report --symbol AAPL.US --format json
```

## Output

### Event classification table

Classify each event found into one of these types:

| Type        | 简体        | 繁體        | English                          | Typical signal                       |
| ----------- | ----------- | ----------- | -------------------------------- | ------------------------------------ |
| `increase`  | 大股东增持  | 大股東增持  | Insider / major-shareholder buy  | Bullish                              |
| `decrease`  | 大股东减持  | 大股東減持  | Insider / major-shareholder sell | Bearish                              |
| `buyback`   | 股份回购    | 股份回購    | Share buyback                    | Bullish                              |
| `placement` | 定增 / 配股 | 定增 / 配股 | Private placement / rights issue | Dilutive / context-dependent         |
| `incentive` | 股权激励    | 股權激勵    | Equity incentive plan            | Moderately bullish                   |
| `ma`        | 并购重组    | 併購重組    | M&A / restructuring              | Event-specific                       |
| `index`     | 指数调整    | 指數調整    | Index inclusion / exclusion      | Inclusion bullish; exclusion bearish |
| `mgmt`      | 管理层变更  | 管理層變更  | Management change                | Context-dependent                    |
| `pledge`    | 股权质押    | 股權質押    | Share pledge (high ratio)        | Bearish risk flag                    |
| `st`        | ST / 摘帽   | ST / 摘帽   | A-share ST status change         | ST bearish; removal bullish          |
| `other`     | 其他公告    | 其他公告    | Other filing                     | Neutral until assessed               |

### Output structure

1. **Event ledger** — chronological list: date / type / headline / sentiment (+/−/neutral) / expected impact window.
2. **Top signal** — the single most market-moving event from the list, with a one-sentence rationale.
3. **Directional bias** — net assessment (accumulation / distribution / neutral), based on the balance of bullish vs bearish events in the last 30 days.
4. **Watch window** — suggest the next 1–4 weeks if a pending event (placement lock-up expiry, buyback completion deadline, index review date) is identified.

When no significant events are found, state so explicitly — do not invent signals.

**A-share-specific notes**:

- ST / 摘帽 events have mandatory trading limits and announcement timing rules; flag these clearly.
- Northbound (沪深港通) quota changes and index-rebalancing announcements (CSI 300 / SSE 50) are high-impact for A-share mid/large caps.

**HK-specific notes**:

- General mandate issuances (general mandate for new shares) are common HK dilution signals.
- Connected-transaction / related-party announcements require regulatory approval and carry governance risk.

## Error handling

| Situation                       | 简体回复                                    | 繁體回復                                    | English reply                                         |
| ------------------------------- | ------------------------------------------- | ------------------------------------------- | ----------------------------------------------------- |
| CLI unavailable | Use a configured read-only MCP equivalent if available. | — | — |
| No events found | 注明查询窗口和数据缺口 | 說明查詢時段及缺漏 | State the period and source coverage. An empty feed cannot rule out a corporate event. |
