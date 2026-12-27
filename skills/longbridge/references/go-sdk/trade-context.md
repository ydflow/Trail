# Go SDK — TradeContext

[Typed examples](../../scripts/examples.go) cover limit and replacement requests, order and execution history, balances, positions and private pushes. The order examples only construct requests.

Use the order ID from an acknowledged response. An uncertain submission needs reconciliation before any further action. Check supported order types and trading sessions with the target account and venue.

[Trade package](https://pkg.go.dev/github.com/longbridge/openapi-go@v0.21.0/trade)
