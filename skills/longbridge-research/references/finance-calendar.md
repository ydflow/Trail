# Financial calendar

Start with a dated timeline in one display time zone. Explain which markets and sources it covers. By default cover today through the third following calendar day, extending each market through its next session if necessary. Allow for different holidays, half days and local trading hours.

Only use authorized holdings and watchlist data for personal tags. If unavailable, identify the coverage gap and offer public events or a user-supplied list. Keep a major macro release visible even when nobody on the list reports that day.

```bash
longbridge finance-calendar report --format json
longbridge finance-calendar macrodata --format json
longbridge finance-calendar dividend --format json
longbridge finance-calendar closed --format json
longbridge finance-calendar split --format json
longbridge finance-calendar ipo --format json
```

Mention overnight earnings separately from upcoming releases. Explain direct and indirect exposure, what would change the assessment and any closure that delays a reaction. Distinguish observed cross-market moves from hypotheses. A thin feed or a capped query cannot establish that nothing happened.

For reference only. This calendar does not constitute investment advice.
