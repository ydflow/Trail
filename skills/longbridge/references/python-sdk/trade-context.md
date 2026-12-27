# Python SDK — TradeContext

`TradeContext` (sync) / `AsyncTradeContext` (async) — order management, positions, account.

## Creation

```python
# Sync
ctx = TradeContext(config)

# Async
async_ctx = AsyncTradeContext.create(config)
```

## Order Push

```python
def on_order_changed(event: PushOrderChanged):
    print(event.symbol, event.status, event.executed_quantity)

ctx.set_on_order_changed(on_order_changed)
ctx.subscribe([TopicType.Private])    # start receiving push
ctx.unsubscribe([TopicType.Private])
```

## Submit Order

```python
from decimal import Decimal
from longbridge.openapi import TradeContext, Config, OrderSide, OrderType, TimeInForceType

def limit_example(ctx: TradeContext) -> str:
    response = ctx.submit_order(
        symbol="700.HK", order_type=OrderType.LO, side=OrderSide.Buy,
        submitted_quantity=Decimal(200), time_in_force=TimeInForceType.Day,
        submitted_price=Decimal("50.00"),
    )
    return response.order_id
```

Check the [conditional fields](../../scripts/sdk_fields.py) for the sample order type. Confirm venue and session eligibility separately using the [current order specification](https://open.longbridge.com/docs/trade/order/submit).

## Replace / Cancel Order

```python
def replace_example(ctx: TradeContext, order_id: str) -> None:
    ctx.replace_order(order_id=order_id, quantity=Decimal(100), price=Decimal("100.00"))

def cancel_example(ctx: TradeContext, order_id: str) -> None:
    ctx.cancel_order(order_id)
```

## Query Orders

```python
# Today's orders
orders = ctx.today_orders(
    symbol="700.HK",                              # optional
    status=[OrderStatus.Filled, OrderStatus.New], # optional
    side=OrderSide.Buy,                           # optional
    market=Market.HK,                             # optional
    order_id="123456",                            # optional
)  # List[Order]

# Historical orders (no today)
orders = ctx.history_orders(
    symbol="700.HK",
    status=[OrderStatus.Filled],
    side=OrderSide.Buy,
    market=Market.HK,
    start_at=datetime(2024, 1, 1),
    end_at=datetime(2024, 12, 31),
)  # List[Order]

# Order detail (includes charge breakdown)
detail = ctx.order_detail("701276261045858304")  # OrderDetail
```

## Executions

```python
# Today's fills
execs = ctx.today_executions(symbol="700.HK", order_id=None)  # List[Execution]

# Historical fills
execs = ctx.history_executions(
    symbol="700.HK",
    start_at=datetime(2024, 1, 1),
    end_at=datetime(2024, 12, 31),
)  # List[Execution]
# Execution fields: order_id, trade_id, symbol, trade_done_at, quantity, price
```

## Account Balance

```python
balances = ctx.account_balance()              # List[AccountBalance]
balances = ctx.account_balance("HKD")        # filter by currency

# AccountBalance fields:
# currency, total_cash, max_finance_amount, remaining_finance_amount,
# risk_level, margin_call, net_assets, buy_power, cash_infos: List[CashInfo]
```

## Cash Flow

```python
flows: list[CashFlow] = ctx.cash_flow(
    start_at=datetime(2024, 1, 1),
    end_at=datetime(2024, 12, 31),
    business_type=BalanceType.Cash,  # optional: Cash | Stock | Fund
    symbol="700.HK",                 # optional
    page=1,                          # optional, default 1
    size=50,                         # optional, default 50
)
```

## Positions

```python
stock_pos = ctx.stock_positions()                       # StockPositionsResponse
stock_pos = ctx.stock_positions(symbols=["700.HK"])     # filter

fund_pos  = ctx.fund_positions()                        # FundPositionsResponse
fund_pos  = ctx.fund_positions(symbols=["HK123"])
```

**StockPositionsResponse:** `.channels: List[StockPositionChannel]`
Each channel: `account_channel`, `positions: List[StockPosition]`

**StockPosition fields:** `symbol`, `symbol_name`, `quantity`, `available_quantity`,
`currency`, `cost_price`, `market`, `init_quantity`

## Margin & Estimation

```python
ratio = ctx.margin_ratio("TSLA.US")   # MarginRatio
# Fields: im_factor (initial), mm_factor (maintenance), fm_factor (forced liq.)

est = ctx.estimate_max_purchase_quantity(
    symbol="700.HK",
    order_type=OrderType.LO,
    side=OrderSide.Buy,
    price=Decimal("50.00"),
    currency="HKD",          # optional
    fractional_shares=False, # optional
)  # EstimateMaxPurchaseQuantityResponse
# Fields: cash_max_qty, margin_max_qty
```

## Async example

```python
async def limit_async(ctx: AsyncTradeContext) -> str:
    response = await ctx.submit_order(
        symbol="700.HK", order_type=OrderType.LO, side=OrderSide.Buy,
        submitted_quantity=Decimal(100), time_in_force=TimeInForceType.Day,
        submitted_price=Decimal("50.00"),
    )
    return response.order_id
```
