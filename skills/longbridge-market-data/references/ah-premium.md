# A/H premium · Longbridge

For a dual listing, query the Hong Kong side. These are examples, not a complete cross-listing directory. If the pair is unknown, verify it before choosing a security. Historical windows count trading bars. The ratio uses both prices in the same currency. A negative value means H shares trade at a discount to A shares.

```json
{
  "examples": {
    "601398.SH": "1398.HK",
    "601939.SH": "939.HK",
    "601318.SH": "2318.HK",
    "600036.SH": "3968.HK",
    "601628.SH": "2628.HK"
  },
  "history": {
    "year": { "period": "day", "count": 250 },
    "month": { "period": "day", "count": 22 },
    "12 weeks": { "period": "week", "count": 12 },
    "default": { "period": "day", "count": 100 }
  },
  "today": { "mode": "intraday", "period": "", "count": 0 },
  "emptyResult": { "mode": "no_data", "remainingRequests": 0 },
  "invalidSymbol": { "mode": "reject", "remainingRequests": 0 },
  "ratio": "H_in_CNY / A_in_CNY - 1",
  "source": { "zh-CN": "数据来源:长桥证券", "zh-TW": "數據來源:長橋證券", "en": "Longbridge Securities" }
}
```

An empty series leaves the premium unknown. For example, an empty result for 700.HK needs no further request.
