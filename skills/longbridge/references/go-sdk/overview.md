# Go SDK Overview

**Module:** `github.com/longbridge/openapi-go` v0.21.0
**Docs:** https://longbridge.github.io/openapi/go/

## Install

```bash
go get github.com/longbridge/openapi-go@v0.21.0
```

For credentials configured locally, see the read-only example below.

### OAuth 2.0 (recommended)

```go
import (
    "github.com/longbridge/openapi-go/config"
    "github.com/longbridge/openapi-go/oauth"
)

o := oauth.New("your-client-id").
    OnOpenURL(func(url string) { fmt.Println("Open to authorize:", url) })
if err := o.Build(context.Background()); err != nil { log.Fatal(err) }

cfg, err := config.New(config.WithOAuthClient(o))
```

## Contexts

See [typed requests and subscriptions](../../scripts/examples.go) for request fields, callback registration and result forms. Close each successfully created quote or trade context when done.

## Quick Example

```go
package main

import (
    "context"
    "fmt"
    "log"

    "github.com/longbridge/openapi-go/config"
    "github.com/longbridge/openapi-go/quote"
)

func main() {
    cfg, err := config.New()
    if err != nil { log.Fatal(err) }

    ctx, err := quote.NewFromCfg(cfg)
    if err != nil { log.Fatal(err) }
    defer ctx.Close()

    quotes, err := ctx.Quote(context.Background(), []string{"700.HK", "AAPL.US"})
    if err != nil { log.Fatal(err) }
    for _, q := range quotes {
        fmt.Printf("%s last=%v\n", q.Symbol, q.LastDone)
    }
}
```
