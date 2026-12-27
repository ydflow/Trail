# Business quality and moat

Assess the durability of pricing power, financial health, capital allocation, valuation and industry runway. Separate business quality from the price paid. Compare the likely holding horizon with the user's actual time horizon and explain any mismatch.

```bash
longbridge financial-report <SYMBOL> --kind BS --report af --format json
longbridge financial-report <SYMBOL> --kind IS --report af --format json
longbridge financial-report <SYMBOL> --kind CF --report af --format json
longbridge calc-index <SYMBOL> --format json
longbridge quote <SYMBOL> --format json
```

Use comparable periods, currencies and consolidation scopes. Trace changes in equity beyond dividends before treating a residual as an error. For financial firms explain the sector-specific substitutes for ordinary leverage and free cash flow. Distinguish a short record from evidence of poor performance.

The offline `scripts/value.ts` report mode `moat` accepts sourced grades. It cannot infer a moat or fill an absent grading rubric. State the strongest evidence against the assessment, preserve unresolved discrepancies in the source appendix and close with a disclaimer.
