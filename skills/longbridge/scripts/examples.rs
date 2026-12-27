//! Compile with longbridge 4.0.5, the blocking feature and Tokio.
#![allow(dead_code)]
use longbridge::{
    blocking::{QuoteContextSync, TradeContextSync},
    quote::{PushEvent as Price, PushEventDetail, SubFlags, Trade},
    trade::{Order, PushEvent as Update, TopicType},
    Config, QuoteContext, Result, TradeContext,
};

use std::sync::Arc;

async fn channels(config: Arc<Config>) -> Result<(Vec<Trade>, Vec<Order>)> {
    let (quotes, mut prices) = QuoteContext::new(config.clone());
    let (orders, mut updates) = TradeContext::new(config);
    tokio::spawn(async move {
        while let Some(event) = prices.recv().await {
            match event.detail {
                PushEventDetail::Quote(q) => println!("{} last={}", event.symbol, q.last_done),
                PushEventDetail::Depth(d) => println!("{} asks={}", event.symbol, d.asks.len()),
                PushEventDetail::Brokers(_) | PushEventDetail::Trade(_) |
                PushEventDetail::Candlestick(_) => println!("{}", event.symbol),
            }
        }
    });
    tokio::spawn(async move {
        while let Some(event) = updates.recv().await {
            let Update::OrderChanged(order) = event;
            println!("{:?}", order.status);
        }
    });

    quotes.subscribe(["700.HK"], SubFlags::QUOTE | SubFlags::DEPTH).await?;
    orders.subscribe([TopicType::Private]).await?;
    let trades = quotes.trades("700.HK", 50).await?;
    let today = orders.today_orders(None).await?;
    Ok((trades, today))
}

fn blocking(config: Arc<Config>) {
    let quotes = QuoteContextSync::new(config.clone(), |_: Price| {});
    let orders = TradeContextSync::new(config, |_: Update| {});
    let _: Result<Vec<Trade>> = quotes.trades("700.HK", 50);
    let _: Result<Vec<Order>> = orders.today_orders(None);
}
