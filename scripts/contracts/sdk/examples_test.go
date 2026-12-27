package examples

import (
	"context"
	"reflect"
	"testing"
	"time"

	"github.com/longbridge/openapi-go/quote"
	"github.com/longbridge/openapi-go/trade"
	"github.com/shopspring/decimal"
)

// Deliver the initial snapshot synchronously inside Subscribe.
type prices struct {
	price func(*quote.PushQuote)
	depth func(*quote.PushDepth)
}

func (p *prices) OnQuote(f func(*quote.PushQuote)) { p.price = f }
func (p *prices) OnDepth(f func(*quote.PushDepth)) { p.depth = f }
func (p *prices) Subscribe(c context.Context, symbols []string, types []quote.SubType, initial bool) error {
	if initial && reflect.DeepEqual(symbols, []string{"700.HK"}) &&
		reflect.DeepEqual(types, []quote.SubType{quote.SubTypeQuote, quote.SubTypeDepth}) {
		p.price(&quote.PushQuote{})
		p.depth(&quote.PushDepth{})
	}
	return c.Err()
}

type events struct{ push func(*trade.PushEvent) }

func (e *events) OnTrade(f func(*trade.PushEvent)) { e.push = f }
func (e *events) Subscribe(c context.Context, topics []string) (*trade.SubResponse, error) {
	if reflect.DeepEqual(topics, []string{"private"}) {
		e.push(&trade.PushEvent{})
	}
	return nil, c.Err()
}

func TestFirstPush(t *testing.T) {
	var n, d, o int
	err := subscribe(t.Context(), &prices{}, "700.HK", func(*quote.PushQuote) { n++ }, func(*quote.PushDepth) { d++ })
	if err != nil || n != 1 || d != 1 {
		t.Fatalf("first quote/depth: %d/%d (%v)", n, d, err)
	}
	_, err = orders(t.Context(), &events{}, func(*trade.PushEvent) { o++ })
	if err != nil || o != 1 {
		t.Fatalf("first order: %d (%v)", o, err)
	}
}

func TestRequestTypes(t *testing.T) {
	price, err := decimal.NewFromString("50.00")
	if err != nil || !price.Equal(decimal.NewFromFloat(50.0)) {
		t.Fatal("decimal conversion")
	}
	a := limit("700.HK", 200, price)
	if a.Symbol != "700.HK" || a.OrderType != trade.OrderTypeLO || a.Side != trade.OrderSideBuy ||
		a.SubmittedQuantity != 200 || !a.SubmittedPrice.Equal(price) || a.TimeInForce != trade.TimeTypeDay {
		t.Fatal("limit request")
	}
	b := replacement("123", 100, price)
	if b.OrderId != "123" || b.Quantity != 100 || !b.Price.Equal(price) {
		t.Fatal("replace request")
	}
	start := time.Unix(1700000000, 1234)
	end := start.Add(time.Hour)
	h, f := history(a.Symbol, start, end)
	if h.StartAt != 1700000000 || h.EndAt != 1700003600 || f.StartAt != start || f.EndAt != end {
		t.Fatal("history units")
	}
	_ = &trade.GetTodayOrders{Symbol: a.Symbol, Status: []trade.OrderStatus{trade.OrderNewStatus, trade.OrderFilledStatus}}
	_ = &trade.GetTodayExecutions{Symbol: a.Symbol}
	_ = &trade.GetAccountBalance{Currency: trade.CurrencyHKD}
	if trade.CurrencyDefault != "" {
		t.Fatal("unexpected currency default")
	}
}
