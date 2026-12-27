// Package examples shows the v0.21.0 Go interfaces without credentials or order submission.
package examples

import (
	"context"
	"time"

	"github.com/longbridge/openapi-go/content"
	"github.com/longbridge/openapi-go/quote"
	"github.com/longbridge/openapi-go/trade"
	"github.com/shopspring/decimal"
)

type quotes interface {
	OnQuote(func(*quote.PushQuote))
	OnDepth(func(*quote.PushDepth))
	Subscribe(context.Context, []string, []quote.SubType, bool) error
}

var _ quotes = (*quote.QuoteContext)(nil)

func subscribe(c context.Context, q quotes, symbol string, price func(*quote.PushQuote), depth func(*quote.PushDepth)) error {
	q.OnQuote(price)
	q.OnDepth(depth)
	return q.Subscribe(c, []string{symbol}, []quote.SubType{quote.SubTypeQuote, quote.SubTypeDepth}, true)
}

type updates interface {
	OnTrade(func(*trade.PushEvent))
	Subscribe(context.Context, []string) (*trade.SubResponse, error)
}

var _ updates = (*trade.TradeContext)(nil)

func orders(c context.Context, t updates, receive func(*trade.PushEvent)) (*trade.SubResponse, error) {
	t.OnTrade(receive)
	return t.Subscribe(c, []string{"private"})
}

// Request examples only. The following method expressions check types without invoking the API.
var (
	_ func(*content.ContentContext, context.Context, string) ([]*content.NewsItem, error)                   = (*content.ContentContext).News
	_ func(*content.ContentContext, context.Context, string) ([]*content.TopicItem, error)                  = (*content.ContentContext).Topics
	_ func(*quote.QuoteContext, context.Context, string) ([]*quote.FilingItem, error)                       = (*quote.QuoteContext).Filings
	_ func(*quote.QuoteContext, context.Context, []string) ([]*quote.SecurityQuote, error)                  = (*quote.QuoteContext).Quote
	_ func(*quote.QuoteContext, func(*quote.PushTrade))                                                     = (*quote.QuoteContext).OnTrade
	_ func(*quote.QuoteContext, func(*quote.PushBrokers))                                                   = (*quote.QuoteContext).OnBrokers
	_ func(*trade.TradeContext, context.Context, *trade.SubmitOrder) (string, error)                        = (*trade.TradeContext).SubmitOrder
	_ func(*trade.TradeContext, context.Context, *trade.ReplaceOrder) error                                 = (*trade.TradeContext).ReplaceOrder
	_ func(*trade.TradeContext, context.Context, string) error                                              = (*trade.TradeContext).CancelOrder
	_ func(*trade.TradeContext, context.Context, *trade.GetTodayOrders) ([]*trade.Order, error)             = (*trade.TradeContext).TodayOrders
	_ func(*trade.TradeContext, context.Context, *trade.GetHistoryOrders) ([]*trade.Order, bool, error)     = (*trade.TradeContext).HistoryOrders
	_ func(*trade.TradeContext, context.Context, *trade.GetTodayExecutions) ([]*trade.Execution, error)     = (*trade.TradeContext).TodayExecutions
	_ func(*trade.TradeContext, context.Context, *trade.GetHistoryExecutions) ([]*trade.Execution, error)   = (*trade.TradeContext).HistoryExecutions
	_ func(*trade.TradeContext, context.Context, *trade.GetAccountBalance) ([]*trade.AccountBalance, error) = (*trade.TradeContext).AccountBalance
	_ func(*trade.TradeContext, context.Context, []string) ([]*trade.StockPositionChannel, error)           = (*trade.TradeContext).StockPositions
)

func limit(symbol string, quantity uint64, price decimal.Decimal) *trade.SubmitOrder {
	return &trade.SubmitOrder{Symbol: symbol, OrderType: trade.OrderTypeLO, Side: trade.OrderSideBuy,
		SubmittedQuantity: quantity, SubmittedPrice: price, TimeInForce: trade.TimeTypeDay}
}

func replacement(id string, quantity uint64, price decimal.Decimal) *trade.ReplaceOrder {
	return &trade.ReplaceOrder{OrderId: id, Quantity: quantity, Price: price}
}

func history(symbol string, start, end time.Time) (*trade.GetHistoryOrders, *trade.GetHistoryExecutions) {
	return &trade.GetHistoryOrders{Symbol: symbol, StartAt: start.Unix(), EndAt: end.Unix()},
		&trade.GetHistoryExecutions{Symbol: symbol, StartAt: start, EndAt: end}
}

// Selected constants, grouped by the type expected by the API.
var (
	_ = []quote.SubType{
		quote.SubTypeQuote, quote.SubTypeDepth, quote.SubTypeBrokers, quote.SubTypeTrade,
	}
	_ = []quote.Period{
		quote.PeriodOneMinute, quote.PeriodFiveMinute, quote.PeriodFifteenMinute, quote.PeriodThirtyMinute,
		quote.PeriodSixtyMinute, quote.PeriodDay, quote.PeriodWeek, quote.PeriodMonth,
		quote.PeriodYear,
	}
	_ = []quote.AdjustType{
		quote.AdjustTypeNo, quote.AdjustTypeForward,
	}
	_ = []quote.CalcIndex{
		quote.CalcIndexLastDone, quote.CalcIndexChangeRate, quote.CalcIndexVolume, quote.CalcIndexTurnover,
		quote.CalcIndexPeTTMRatio, quote.CalcIndexPbRatio, quote.CalcIndexTotalMarketValue, quote.CalcIndexImpliedVolatility,
		quote.CalcIndexDELTA, quote.CalcIndexGAMMA, quote.CalcIndexTHETA, quote.CalcIndexVEGA,
	}
	_ = []trade.OrderType{
		trade.OrderTypeLO, trade.OrderTypeELO, trade.OrderTypeMO, trade.OrderTypeAO,
		trade.OrderTypeALO, trade.OrderTypeODD, trade.OrderTypeLIT, trade.OrderTypeMIT,
		trade.OrderTypeTSLPAMT, trade.OrderTypeTSLPPCT, trade.OrderTypeTSMAMT, trade.OrderTypeTSMPCT,
		trade.OrderTypeSLO,
	}
	_ = []trade.OrderSide{
		trade.OrderSideBuy, trade.OrderSideSell,
	}
	_ = []trade.TimeType{
		trade.TimeTypeDay, trade.TimeTypeGTC, trade.TimeTypeGTD,
	}
	_ = []trade.OutsideRTH{
		trade.OutsideRTHOnly, trade.OutsideRTHAny, trade.OutsideRTHUnknown,
	}
	_ = []trade.OrderStatus{
		trade.OrderNewStatus, trade.OrderFilledStatus, trade.OrderPartialFilledStatus, trade.OrderCanceledStatus,
		trade.OrderRejectedStatus, trade.OrderExpiredStatus, trade.OrderWaitToNew, trade.OrderPendingCancelStatus,
	}
	_ = []trade.Currency{
		trade.CurrencyHKD, trade.CurrencyUSD, trade.CurrencyCNH, trade.CurrencyDefault,
	}
)
