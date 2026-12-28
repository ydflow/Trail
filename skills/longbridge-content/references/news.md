# News digest

Resolve the listing first. Ask for the market and code if ambiguous. For a narrow query use only the relevant source. An overview may combine the three feeds. Use an equivalent read-only MCP tool only when configured.

```bash
longbridge news 600519.SH --format json
longbridge filing 600519.SH --format json
longbridge topic 600519.SH --format json
longbridge news search "AI chips" --format json
longbridge topic search "NVDA earnings" --format json
```

Show source, window, counts and dated facts. Group by catalyst (earnings), regulatory, strategic (partnerships), financial (capital actions), opinion (ratings) or other. Skip empty groups. Distinguish proposals, approvals and execution. Separate filings from commentary and verify the body before attributing details to it.

For community interest report sample size and coarse sentiment. Avoid quoting individual posts or repeating hype. Give the evidence for any inference about reaction. End with a neutral factual takeaway of at most 100 characters and a localized “For reference only. Not investment advice.”

If the feed is empty, its newest dated article is over seven days old, or the requested breaking event is missing, explain the gap. Where permitted, offer a web search and label its results separately from Longbridge.
