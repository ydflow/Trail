# ARK-inspired innovation diagnostic

Independent analysis, unaffiliated with ARK Invest or Cathie Wood. No endorsement or investment advice.

Use a five-year lens only when revenue depends materially on AI, autonomous systems, energy storage, multiomics or public blockchains. Explain that link with segment evidence. Distinguish a short commercial history from no viable commercial base. Suggest a better method for incumbents facing displacement, mature businesses and pre-commercial ventures. Flag short user horizons.

Reconcile aligned statements, segment totals, R&D, share count and quote first. Explain adjustments to retained earnings and operating cash, including dividend and working-capital signs. On a mismatch, give the discrepancy and sources and stop. Assess platform fit, innovation revenue, R&D intensity and quantified management milestones. Avoid unsupported composite scores.

For recent listings or pivots, identify missing forward evidence. Use dated milestones, consensus, cash runway, share dilution, capacity, customer pipeline and technology readiness. Stress funding needs in the downside case. Explain any unusually high growth assumption.

Compare bear, base and bull assumptions for addressable market, share, net margin and exit multiple. State year-five share count, weights and discount assumptions. Distinguish the modeled expectation from a prediction. Tie risks to a dated event that could change the conclusion.

## Evidence

For market size and cost learning, check the current original publication. Label unsupported market-size ranges as estimates. Leave an unverified learning rate unknown. Record issuer, report, period, retrieval date and URL beside each input, including any timing mismatch.

```bash
# Balance sheet — equity, debt, working capital (for reconciliation only; ARK analysis is forward-looking)
longbridge financial-report <SYMBOL> --kind BS --report af --format json   # last 3–5 annual
longbridge financial-report <SYMBOL> --kind BS --report qf --format json   # last 4 quarterly

# Income statement — revenue, segment mix, gross/operating margin, R&D
longbridge financial-report <SYMBOL> --kind IS --report af --format json
longbridge financial-report <SYMBOL> --kind IS --report qf --format json

# Cash flow — CFO, capex, FCF; for reconciliation and capital-intensity context
longbridge financial-report <SYMBOL> --kind CF --report af --format json
longbridge financial-report <SYMBOL> --kind CF --report qf --format json

# Snapshot: current price, PE, PB, shares outstanding, market cap
longbridge quote <SYMBOL> --format json
longbridge calc-index <SYMBOL> --format json

# Long-window history (used for sanity-checking current vs historical valuation, not as the primary anchor)
longbridge kline <SYMBOL> --period day --count 2500 --format json

# Company profile + classification (for platform-fit decision)
longbridge static <SYMBOL> --format json
longbridge company <SYMBOL> --format json

# Recent news + filings — for verifying management innovation vision claims
longbridge news <SYMBOL> --format json
longbridge filing <SYMBOL> --format json     # US; for HK use the appropriate filings endpoint per --help

# Forward consensus + share-count history — REQUIRED in Young-company mode
longbridge forecast-eps <SYMBOL> --format json   # check available EPS estimates
longbridge consensus <SYMBOL> --format json           # alternate consensus / sell-side dispersion
longbridge corp-action <SYMBOL> --format json           # check corporate actions against shares in dated filings
longbridge finance-calendar report --symbol <SYMBOL> --format json            # upcoming events for key-observation node
```

## Research leads

| Missing data                  | WebSearch query pattern                                              | Acceptable source authorities                      |
| ----------------------------- | -------------------------------------------------------------------- | -------------------------------------------------- |
| Sector TAM (general tech)     | `"<market name> market size 2030 Gartner"` `"<market name> TAM IDC"` | Gartner, IDC, Forrester, McKinsey Global Institute |
| Clean-energy TAM              | `"<segment> market size BloombergNEF"` `"<segment> 2030 IRENA"`      | BloombergNEF, IRENA                                |
| Battery learning rate         | `"battery learning rate" BloombergNEF`                               | BloombergNEF EV Outlook (latest annual)            |
| Solar PV learning rate        | `"solar PV learning rate" IRENA`                                     | IRENA Renewable Power Generation Costs             |
| DNA sequencing cost trend     | `"DNA sequencing cost" NHGRI`                                        | NHGRI cost database (latest update)                |
| AI compute / inference cost   | `"AI compute cost" learning rate "Epoch AI"`                         | Epoch AI, MLCommons, Stanford AI Index             |
| Autonomous-driving runway     | `site:ark-invest.com "autonomous" "Big Ideas"`                       | ARK Big Ideas (yearly, free)                       |
| Management innovation vision  | `"<CEO>" innovation roadmap shareholder letter`                      | Annual report, earnings call, IR deck              |
| Regulatory or policy overhangs | Relevant jurisdiction and reporting period | Responsible agency |
