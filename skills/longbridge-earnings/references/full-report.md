# Full Report Workflow (Markdown Research Report)

Read this only when the user explicitly asked for a full report (完整报告 / 深度分析 / 研报 / "full report" / "research report"), or upgraded after a lite summary card.

For a requested file use `[SYMBOL]_Q[N]_[YEAR]_Earnings_Update.md`. Keep the charts and tables inside the report.

## Phase 1 — Data Collection

1. Reuse `RAW_DIR` for the same release if all required sources are present. Otherwise run from the skill package.

   ```bash
   python3 scripts/collect.py <SYMBOL> --full     # `python` on Windows
   ```

   The full collection adds balance sheet, cash flow, filings, industry valuation, peer comparison and rating history. Reuse exact raw values. Treat a semiannual fallback as a distinct period.

2. Match `fp_end` with the latest consensus period carrying an actual value and map to the issuer's fiscal calendar. Flag contradictions.

3. Check the transcript covers this fiscal period. Attribute material guidance and Q&A to the speaker.

4. Freeze consensus before the release. Disclose if only a revised estimate is available.

5. Use filing detail for supported HTML or text. For an unread PDF rely only on verified figures from the statements or segment data.

Disclose stale releases and confirm that the requested scope still applies.

## Phase 2 — Analysis

Work through these in order; each becomes a report section.

1. **Beat/miss** — for each KPI (revenue, EBIT, net income, adjusted NI, EPS, adjusted EPS): quantify the variance ($ and %), explain WHY (driver, one-time vs sustainable), connect to thesis. The CONSENSUS digest section has estimate/actual/comp for ~6 periods.
2. **Segments** — from SEGMENTS + (US) filing detail: what out/under-performed, mix shift, trend vs prior quarters.
3. **Margins** — compare consistent periods and isolate pricing, mix, costs and leverage.
4. **Guidance** — new vs prior vs Street; credibility (sandbagging track record); key assumptions. If none provided, say so explicitly and give your own outlook.
5. **Estimate revisions** — explain changes in revenue, operating profit and EPS for this and next fiscal year.
6. **Valuation** — use [valuation methods](valuation-methodologies.md) and explain the scenarios, evidence and weights.
7. **Rating decision** — upgrade/downgrade/maintain, driven by results + guidance + risk/reward at the new target. If estimates moved >5%, the target usually moves too; if unchanged, explicitly maintain.

## Phase 3 — Report Structure (Markdown)

```markdown
# [Company] ([Ticker]) — Q[X] FY[Year] Earnings Update
> [Event-driven headline, e.g. "DTC Strength Offsets Wholesale Weakness — Maintaining BUY, PT $95"]

Rating: **[BUY/HOLD/SELL] (maintained/raised/lowered)** | PT: **$XXX** (prior $XXX) | Price: $XXX | Upside: +XX%
Report date: YYYY-MM-DD | Results date: YYYY-MM-DD

## 1. Earnings Summary            ← verdict (BEAT/INLINE/MISS) + KPI scorecard table + 3-4 ■ takeaway bullets
## 2. Revenue Analysis            ← beat/miss explanation + quarterly progression table (8Q)
## 3. Segment Breakdown           ← segment table with █ share bars + YoY
## 4. Profitability               ← margin trend table (8Q) + drivers (+/− list)
## 5. Key Operating Metrics       ← company-specific KPIs vs expectations
## 6. Guidance & Outlook          ← new vs old vs Street table + credibility assessment
## 7. Earnings Call Highlights    ← tone, themes, 2-3 quotes with speaker attribution
## 8. Updated Estimates           ← old → new → change → reason, current FY + next FY
## 9. Valuation                   ← three methods, weights + rationale, full math
## 10. Bear / Base / Bull         ← range table + WACC × terminal-growth sensitivity table
## 11. Investment Thesis Update   ← per pillar: STRENGTHENED/UNCHANGED/WEAKENED + evidence
## 12. Risks                      ← new/changed risks, brief
## 13. Appendix (optional)        ← quarterly model detail, peer table
## Sources & References           ← all materials as Markdown links with dates
```

**Trend "charts" in Markdown** — quarterly progression with bars:

```markdown
| Quarter | Revenue (B) | YoY | Trend |
|---------|------------:|----:|-------|
| Q2'25A  | 185.9       | +17% | ███████████████▌ |
| Q3'25A  | 194.1       | +14% | ████████████████▏ |
```

**Style rules:**

- Lead with the measured change and the new information that explains it.
- Year notation: `A` actual (Q3'24A), `E` estimate (Q4'24E).
- Every table gets a `Source:` line (document + date). Every number traceable: company release/filing for actuals, digest CONSENSUS for estimates, transcript (speaker, link) for quotes.
- Cite the dated document using its descriptive title.
- Sources & References section at the end of the **file**. Do NOT paste a Sources section into the chat.

## Phase 4 — Deliver

In chat, link the file and highlight the result, estimate changes and implications for the thesis.
