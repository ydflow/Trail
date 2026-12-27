# longbridge-sharelist

Community stock lists (Sharelist): browse, create, and manage public curated stock collections that other Longbridge users can subscribe to.

Follow the [shared write protocol](../SKILL.md) for changes to owned lists. Distinguish public lists from subscriptions and verify the full membership before sorting.

```bash
# Read operations (no login required)
longbridge sharelist --format json                          # My lists and subscribed lists
longbridge sharelist popular --count 10 --format json      # Popular community lists
longbridge sharelist detail <ID> --format json             # List details + constituents

# Write operations (login required — two-step confirm first)
longbridge sharelist create --name "我的精选" --format json
longbridge sharelist add <ID> TSLA.US AAPL.US --format json
longbridge sharelist remove <ID> TSLA.US --format json
longbridge sharelist delete <ID> --format json
longbridge sharelist sort <ID> TSLA.US AAPL.US 700.HK --format json

# Always check flags first
longbridge sharelist --help
```

## Output

**List roster** — table: ID / name / owner / subscribers / symbols / created date.

**List detail / constituents** — table: rank / symbol / company name / last price / change% / market cap (if available).

**Write result** — confirm success with the list ID and action taken; show the updated constituent count.

Cite **Longbridge Securities** as the data source.
