# Python SDK — QuoteContext

`QuoteContext` (sync) / `AsyncQuoteContext` (async) — market data, subscriptions, watchlist.

## Creation

```python
# Sync
ctx = QuoteContext(config)

# Async — use classmethod, NOT constructor
async_ctx = AsyncQuoteContext.create(config)
# or with explicit loop for async callbacks:
async_ctx = AsyncQuoteContext.create(config, loop_=asyncio.get_running_loop())
```

## Push Subscriptions

### Set callbacks (both sync and async contexts)

```python
ctx.set_on_quote(lambda symbol, event: print(symbol, event))
ctx.set_on_depth(lambda symbol, event: print(symbol, event))
ctx.set_on_brokers(lambda symbol, event: print(symbol, event))
ctx.set_on_trades(lambda symbol, event: print(symbol, event))
ctx.set_on_candlestick(lambda symbol, event: print(symbol, event))
```

```python
async def on_quote(symbol: str, event: PushQuote) -> None:
    print(symbol, event.last_done)

async_ctx = AsyncQuoteContext.create(config, loop_=asyncio.get_running_loop())
async_ctx.set_on_quote(on_quote)
```

Push types: `PushQuote`, `PushDepth`, `PushBrokers`, `PushTrades`, `PushCandlestick`

### subscribe / unsubscribe

```python
ctx.subscribe(["700.HK", "AAPL.US"], [SubType.Quote, SubType.Depth])
ctx.unsubscribe(["AAPL.US"], [SubType.Quote])
resp: list[Subscription] = ctx.subscriptions()
```

### subscribe_candlesticks

```python
# Returns initial snapshot; push arrives via set_on_candlestick
candles: list[Candlestick] = ctx.subscribe_candlesticks("700.HK", Period.Min_1, TradeSessions.Intraday)
ctx.unsubscribe_candlesticks("700.HK", Period.Min_1)
```

## Market Data (pull)

### static_info

```python
resp: list[SecurityStaticInfo] = ctx.static_info(["700.HK", "AAPL.US"])
# Fields: symbol, name_en, name_zh, exchange, currency, lot_size,
#         total_shares, circulating_shares, eps, eps_ttm, bps, dividend_yield
```

### quote

```python
resp: list[SecurityQuote] = ctx.quote(["700.HK", "AAPL.US", "TSLA.US"])
for item in resp:
    for session in (item.pre_market_quote, item.post_market_quote, item.overnight_quote):
        if session is not None:
            print(item.symbol, session.last_done)
```

### option_quote / warrant_quote

```python
options: list[OptionQuote] = ctx.option_quote(["AAPL230317P160000.US"])
warrants: list[WarrantQuote] = ctx.warrant_quote(["21125.HK"])
```

### depth

```python
resp = ctx.depth("700.HK")     # SecurityDepth
# resp.asks: List[Depth], resp.bids: List[Depth]
# Depth fields: position, price, volume, order_num
```

### brokers

```python
resp = ctx.brokers("700.HK")   # SecurityBrokers
# resp.ask_brokers: List[Brokers], resp.bid_brokers: List[Brokers]
```

### participants

```python
resp: list[ParticipantInfo] = ctx.participants()
```

### trades

```python
resp: list[Trade] = ctx.trades("700.HK", 50)
```

### intraday

```python
resp: list[IntradayLine] = ctx.intraday("700.HK")
resp = ctx.intraday("700.HK", TradeSessions.All)              # include pre/post
```

### candlesticks (recent N)

```python
resp = ctx.candlesticks("700.HK", Period.Day, 100, AdjustType.NoAdjust)
resp = ctx.candlesticks("700.HK", Period.Min_5, 200, AdjustType.ForwardAdjust, TradeSessions.All)
# Returns: List[Candlestick]
# Fields: close, open, high, low, volume, turnover, trade_session, timestamp
```

### history_candlesticks_by_offset

```python
# forward=True: query forward from `time`; forward=False: backward
resp = ctx.history_candlesticks_by_offset(
    "700.HK", Period.Day, AdjustType.NoAdjust,
    forward=False, count=100, time=datetime(2024, 1, 1)
)
```

### history_candlesticks_by_date

```python
resp: list[Candlestick] = ctx.history_candlesticks_by_date(
    "700.HK", Period.Day, AdjustType.ForwardAdjust,
    start=date(2024, 1, 1), end=date(2024, 12, 31)
)
```

## Options

```python
dates: list[date] = ctx.option_chain_expiry_date_list("AAPL.US")
strikes: list[OptionChainContract] = ctx.option_chain_info_by_date("AAPL.US", date(2024, 1, 19))
```

## Warrants

```python
issuers: list[IssuerInfo] = ctx.warrant_issuers()

resp: list[WarrantInfo] = ctx.warrant_list(
    "700.HK",
    sort_by=WarrantSortBy.LastDone,
    sort_order=SortOrderType.Ascending,
    warrant_type=[WarrantType.Call],     # optional filters
)
```

## Trading Calendar

Import [the calendar helper](../../scripts/sdk_fields.py) from the skill’s scripts directory.

```python
from sdk_fields import recent_week

sessions: list[MarketTradingSession] = ctx.trading_session()
days: MarketTradingDays = ctx.trading_days(Market.HK, *recent_week(date.today()))
```

## Capital & Indexes

```python
flow: list[CapitalFlowLine] = ctx.capital_flow("700.HK")
dist = ctx.capital_distribution("700.HK")  # CapitalDistributionResponse

indexes = ctx.calc_indexes(
    ["700.HK", "AAPL.US"],
    [CalcIndex.LastDone, CalcIndex.PeTtmRatio, CalcIndex.PbRatio, CalcIndex.TotalMarketValue]
)  # List[SecurityCalcIndex]
```

## Watchlist

```python
groups: list[WatchlistGroup] = ctx.watchlist()

def create_example(ctx: QuoteContext) -> int:
    return ctx.create_watchlist_group("My Group", securities=["700.HK", "AAPL.US"])

def update_example(ctx: QuoteContext, group_id: int) -> None:
    ctx.update_watchlist_group(group_id, name="Updated Name", securities=["TSLA.US"],
                               mode=SecuritiesUpdateMode.Add)

def delete_example(ctx: QuoteContext, group_id: int) -> None:
    ctx.delete_watchlist_group(group_id, purge=False)
```

## Security List & Market Temperature

```python
securities: list[Security] = ctx.security_list(Market.HK)
securities = ctx.security_list(Market.US, SecurityListCategory.Overnight)

temp: MarketTemperature = ctx.market_temperature(Market.HK)
hist: HistoryMarketTemperatureResponse = ctx.history_market_temperature(
    Market.HK, date(2024, 1, 1), date(2024, 3, 31)
)
```

## Realtime Cache (after subscribe)

These return data from the local push cache without making a network call:

```python
ctx.subscribe(["700.HK"], [SubType.Quote, SubType.Depth, SubType.Brokers, SubType.Trade])
candles: list[Candlestick] = ctx.subscribe_candlesticks("700.HK", Period.Min_1)

# Read after receiving the relevant initial events.
quotes: list[RealtimeQuote] = ctx.realtime_quote(["700.HK"])
depth: SecurityDepth = ctx.realtime_depth("700.HK")
brokers: SecurityBrokers = ctx.realtime_brokers("700.HK")
trades: list[Trade] = ctx.realtime_trades("700.HK", 100)
candles = ctx.realtime_candlesticks("700.HK", Period.Min_1, 50)
```

## Filings

```python
items: list[FilingItem] = ctx.filings("700.HK")
# Each item: symbol, name, title, lang, type, url, published_at
```

## Account Info

```python
member_id = ctx.member_id()                    # int
level     = ctx.quote_level()                  # str (e.g. "2")
packages: list[QuotePackageDetail] = ctx.quote_package_details()
```
