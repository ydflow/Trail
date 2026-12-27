# Net current asset analysis

Check that the business has recoverable operating assets. Financial institutions, property trusts and holding shells need a different valuation basis. Explain any industry-specific recovery discounts and why reported assets might be hard to realise.

```bash
longbridge financial-report <SYMBOL> --kind BS --report af --format json
longbridge financial-report <SYMBOL> --kind IS --report af --format json
longbridge financial-report <SYMBOL> --kind CF --report af --format json
longbridge calc-index <SYMBOL> --format json
longbridge quote <SYMBOL> --format json
```

Compare the default and adjusted liquidation estimates against the same share count. A discount can persist for years. Distinguish a dated catalyst from a possible sector re-rating or gradual accumulation. Explain what cash burn, collection problems or insider activity would invalidate the case.

Use the offline `scripts/value.ts` mode `graham` with sourced inputs. Leave unsupported scores blank. Explain any residual that matters to the reader, list sources and periods, and close with a disclaimer.
