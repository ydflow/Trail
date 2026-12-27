# Rust SDK Overview

**Crate:** `longbridge` v4.0.5
**Docs:** https://longbridge.github.io/openapi/rust/longbridge/

## Add to Cargo.toml

```toml
[dependencies]
longbridge = { version = "=4.0.5", features = ["blocking"] }
tokio = { version = "1", features = ["rt-multi-thread", "macros"] }
rust_decimal = "1"
time = "0.3"
```

> **Note:** Previously named `longport`. The crate was renamed to `longbridge`.

## Import

```rust
use longbridge::{
    Config, Market, QuoteContext, TradeContext,
    quote::{Period, SubFlags, AdjustType, TradeSessions, PushEvent},
    trade::{OrderType, OrderSide, TimeInForceType, OutsideRTH, SubmitOrderOptions},
    Decimal,
};
```

## Authentication

### OAuth 2.0 (Recommended)

```rust
use longbridge::{Config, QuoteContext};
use longbridge::oauth::OAuthBuilder;

// Token cached at ~/.longbridge/openapi/tokens/<client_id>
let oauth = OAuthBuilder::new("your-client-id")
    .build(|url| println!("Open URL to authorize: {url}"))
    .await?;
let config = Config::from_oauth(oauth);
```

## Config Options

```rust
use std::sync::Arc;
use longbridge::{Config, Language, PushCandlestickMode};

let config = Arc::new(
    Config::from_oauth(oauth)
        .language(Language::EN)
        .enable_overnight(false)
        .push_candlestick_mode(PushCandlestickMode::Realtime)
);
```

## Contexts and pushes

[Compiled examples](../../scripts/examples.rs) show Tokio receivers and the optional `blocking` interface. Match quote updates on the event detail and use the outer symbol. Keep receivers alive during the subscription.

## Error Handling

```rust
use longbridge::Error;

match ctx.quote(["INVALID.XX"]).await {
    Ok(quotes) => { /* ... */ }
    Err(Error::OpenApi { code, message, .. }) => eprintln!("API error {code}: {message}"),
    Err(e) => eprintln!("Other error: {e}"),
}
```

## Environment Variables

Same as Python SDK — see [Python overview](../python-sdk/overview.md#environment-variables).
