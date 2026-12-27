# Pre-Earnings Preview

Give the preview inline. Write a Markdown file only on request.

> **Response language**: match the user's input language (Simplified / Traditional / English).
> File names, ticker symbols, CLI commands, and metric abbreviations (EPS, YoY, CapEx…) always
> stay in English.

## Data Sources

Priority: **CLI (primary) → Web Search (supplement)**.

If the CLI is unavailable, use configured read-only MCP tools or clearly label a preview based entirely on public sources.

| Data Needed                 | CLI Entry Point                                            |
| --------------------------- | ---------------------------------------------------------- |
| Prior filings & guidance    | `longbridge filing --help`                                 |
| Financial statements        | `longbridge financial-report --help`                       |
| Analyst consensus estimates | `longbridge consensus --help`                              |
| EPS estimates & revisions   | `longbridge forecast-eps --help`                           |
| Operating history           | `longbridge operating --help`                              |
| Quote & valuation           | `longbridge quote --help` / `longbridge calc-index --help` |
| Price trend                 | `longbridge kline --help`                                  |
| Capital flow & positioning  | `longbridge capital --help`                                |
| Analyst ratings             | `longbridge institution-rating --help`                     |
| News & events               | `longbridge news --help`                                   |

Web Search supplements: earnings call transcripts, options-implied move, whisper numbers,
recent industry events not yet in the CLI.

## Functional Modules

### Module A — Prior Quarter Guidance vs. Actual

Compare each reported result with management’s prior guidance for that period. Keep consensus separate. Explain changes in operating priorities and capital allocation.

If management gave no quantitative guidance (e.g. exploration-stage companies), use operational
milestone commitment vs. actual progress instead. Use `longbridge filing --help` to locate prior
filings; for transcripts not in the CLI, web-search "[company] Q[X] earnings call transcript".

### Module B — Recent Events Tracking

Surface events since the prior release relevant to this quarter, categorized by **Macro/policy**,
**Industry**, **Company**, **Market sentiment**. Each event: timestamp, source, relevance to the
upcoming earnings. Use `longbridge news --help` and `longbridge institution-rating --help`; web
search for events not yet indexed.

### Module C — Prior Earnings Call Q&A Summary

From the prior call transcript: **high-frequency analyst questions** (margins, segment growth,
capex…), **management's response** (key judgment, not verbatim), and **verification significance**
(which Q&A topics this quarter's results will answer). Source: web search for the transcript.

### Module D — Key Focus Framework for This Quarter

Synthesize A–C into an actionable preview:

- **Guidance fulfillment checklist**: each prior quantitative guidance item → the specific data
  point to check.
- **Beat / miss risk factors**: what could surprise in either direction.
- **3–5 key questions to watch**: plain language, combining institutional focus with the user's
  holding thesis.
- **Risk flags**: tail risks from prior management warnings + recent external events.

### Module E — Historical Guidance Fulfillment Tracking

Pull 4–8 quarters to establish management's track record: guidance-vs-actual table by quarter;
bias pattern (consistently conservative or optimistic?); metric reliability (tight vs. wide
historical deviation); and a **credibility assessment for the current guidance**. Use
`longbridge financial-report --help`, `longbridge operating --help`, `longbridge consensus --help`.

### Module F — Market Consensus vs. Management Guidance

Identify expectation gaps: current consensus for key metrics; comparison with management guidance
(above / below / within range); historical consensus accuracy; and **expectation-gap alerts**
flagging significant divergences as upside or downside risk. Use `longbridge consensus --help`
and `longbridge forecast-eps --help`.

## Preview

Use the section order, guidance calculation and optional file name in [preview.ts](../scripts/preview.ts). Date the analysis and the expected release. Identify missing evidence. If the release has already happened, switch to the post-earnings review.
