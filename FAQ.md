# Frequently asked questions

Trail is a local first AI investment research desktop. It connects market data, charts and deep research so judgements can be traced and risks can be reviewed.

## Is Trail investment advice?

No. Trail is a research workspace. It can help organise evidence and review risk, but it does not know your financial situation and its output is not a recommendation to buy or sell any asset.

## What does local first mean here?

Trail is designed to keep your research workspace on your own machine where possible. Check the README for the current details on data sources, model providers and network access.

## Which README should I read?

The main README is in Chinese, with English and Turkish versions in `README.en.md` and `README.tr.md`. Use the version you read most comfortably, then check recent issues for setup changes.

## Where do API keys go?

Follow the setup guide in the README and keep real keys in local configuration that is not committed. Never paste keys, account details or private portfolio data into issues.

## How do I get support?

Search existing issues first. Include your operating system, Trail version or commit, data source, symbol type, steps to reproduce and exact error text. Remove account identifiers, holdings and private notes before posting.

## Troubleshooting

### Market data does not load

Check your network connection, data source configuration and whether the symbol is supported by that source. Note the market, symbol and time of the failed request.

### Charts are blank or incomplete

Try a different date range, confirm the data source returned candles for that period, and note your display scaling if the chart area renders but labels are missing.

### The research copilot does not answer

Check the configured model provider, local key and quota. Try a short question with a public symbol to separate provider errors from private workspace data problems.

### A conclusion has no evidence links

Save the question, the sources Trail used, and the section where evidence is missing. Evidence gaps are easier to review when the exact claim is quoted.

### The app does not start from source

Use the package manager and scripts described in the README, install dependencies from the repository root, and include the first error from the terminal in your report.
