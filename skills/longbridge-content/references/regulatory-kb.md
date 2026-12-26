# Regulatory questions

Identify the venue, board, instrument, account or investor category, trade date and event. Check the applicable notice and its effective date, including amendments, exemptions and transition periods. Cite the rule and clause before giving a numerical limit, deadline or breach consequence. If offline, name what still needs verification.

| Scope | Official starting points | Distinctions to check |
| --- | --- | --- |
| Mainland trading | [SSE](https://www.sse.com.cn/lawandrules/sselawsrules2025/stocks/exchange/c/c_20260424_10816482.shtml), [SZSE](https://www.szse.cn/lawrules/rule/trade/current/t20260424_620190.html), [BSE](https://www.bse.cn/jygl_list/200028217.html) | Board and risk status, listing phase, temporary halts vs daily limits, product eligibility for same-day resale, use vs withdrawal of proceeds, short list and borrow requirements |
| Listing status | [SSE listing rules](https://www.sse.com.cn/lawandrules/sselawsrules2025/stocks/mainipo/c/c_20260424_10816589.shtml) | Use the relevant board’s own rules. Check audited periods, revenue exclusions, trading-day windows and notices before distinguishing a warning from termination. |
| Hong Kong trading | [Trading mechanism](https://www.hkex.com.hk/services/trading/securities/overview/trading-mechanism?sc_lang=en), [VCM](https://www.hkex.com.hk/Global/Exchange/FAQ/Securities-Market/Trading/VCM?sc_lang=en) | Session, instrument tier and cooling-off conditions. Read the issuer’s board lot, and distinguish odd lots and unlisted grey-market trades. |
| Clearing | [HKEX settlement](https://www.hkex.com.hk/Services/Settlement-and-Depository/Settlement?sc_lang=en) | Product, settlement calendar and broker availability of cash |
| Short sales | [HKEX](https://www.hkex.com.hk/services/trading/securities/overview/regulated-short-selling?sc_lang=en) | Designated security on the trade date, borrow evidence, order marking and exceptions |
| Listing tests | [HKEX](https://www.hkex.com.hk/join-our-market/ipo/listing-with-hkex?sc_lang=en) | Board, financial track record, alternative tests and suspension notices |
| Disclosure | [SFC Part XV](https://www.sfc.hk/en/Rules-and-standards/Securities-and-Futures-Ordinance-Part-XV---Disclosure-of-Interests) | Person, triggering interest, knowledge date and business-day calendar |
| US | [SEC](https://www.sec.gov/rules-regulations), [FINRA margin rules](https://www.finra.org/rules-guidance/rulebooks/finra-rules/4210) | Broker transition date, margin vs cash account, short sales, settlement and halts |
| Digital assets | [IRS](https://www.irs.gov/filing/digital-assets) | US reporting only. Verify residency, jurisdiction and tax year for taxes and transfer duties. |

```bash
longbridge market-status --format json
longbridge static 700.HK --format json
```

Use market status and instrument metadata only for the corresponding live fields. Refer personal eligibility and tax decisions to a qualified adviser.
