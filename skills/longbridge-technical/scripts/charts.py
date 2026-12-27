"""Read completed OHLCV bars from stdin. No network, account access or order routing."""
import json
import math
from datetime import datetime, timezone
from statistics import fmean, stdev
import sys
from typing import NamedTuple


class Bar(NamedTuple):
    time: int
    open: float
    high: float
    low: float
    close: float
    volume: float

    @property
    def body(self):
        return abs(self.open - self.close)


def timestamp(value):
    if isinstance(value, str) and not value.isdigit():
        dt = datetime.fromisoformat(value.replace('Z', '+00:00'))
        return int((dt if dt.tzinfo else dt.replace(tzinfo=timezone.utc)).timestamp())
    if isinstance(value, bool) or not float(value).is_integer():
        raise ValueError('Invalid bar time')
    epoch = int(value)
    return epoch // 1000 if epoch >= 10**12 else epoch


def read_bars(rows):
    if not isinstance(rows, list) or not rows:
        raise ValueError('Expected OHLCV array')
    bars = []
    symbols = set()
    for row in rows:
        if not isinstance(row, dict):
            raise ValueError('Missing bar')
        if row.get('symbol'):
            symbols.add(row['symbol'])
        raw = [row[field] for field in ('open', 'high', 'low', 'close', 'volume')]
        if any(isinstance(n, bool) or not math.isfinite(float(n)) for n in raw):
            raise ValueError('Non-finite price or volume')
        t = timestamp(row.get('timestamp', row.get('time')))
        bar = Bar(t, *map(float, raw))
        if not (0 < bar.low <= min(bar.open, bar.close) <= max(bar.open, bar.close) <= bar.high and bar.volume >= 0):
            raise ValueError('Invalid price range or volume')
        if len(symbols) > 1 or t <= 0 or (bars and bars[-1].time >= t):
            raise ValueError('Expected one symbol in increasing time order')
        bars.append(bar)
    return bars


def sign(value):
    return (value > 0) - (value < 0)


def candles(bars):
    matches = []
    for i in range(max(0, len(bars) - 5), len(bars)):
        c = bars[i]
        b, span = c.body, c.high - c.low
        upper, lower = c.high - max(c.open, c.close), min(c.open, c.close) - c.low
        side = sign(c.close - c.open)
        p = bars[i - 1] if i else None

        def record(name, weight):
            matches.append(dict(time=c.time, name=name, weight=weight))

        if span and b < .05 * span:
            record('Doji', 0)
        elif lower > 2 * b and upper < .1 * b:
            if p and p.close < c.close:
                record('Hanging Man', -1)
            else:
                record('Hammer', 1)
        elif upper > 2 * b and lower < .1 * b:
            if p and p.close > p.open:
                record('Shooting Star', -1)
            else:
                record('Inverted Hammer', 1)
        elif b > .9 * span:
            record('Bullish Marubozu' if side > 0 else 'Bearish Marubozu', side)

        if p and sign(p.close - p.open) == -side and side:
            if side * (p.close - c.open) > 0 and side * (c.close - p.open) > 0:
                record('Bullish Engulfing' if side > 0 else 'Bearish Engulfing', 2 * side)
            elif side * (c.close - (p.close + p.open) / 2) > 0:
                if side > 0 and c.open < p.low:
                    record('Piercing Line', 1)
                if side < 0 and c.open > p.high:
                    record('Dark Cloud Cover', -1)

        if i >= 2 and side:
            a = bars[i - 2]
            if (sign(a.close - a.open) == -side and p.body < .3 * a.body
                    and side * (c.close - (a.open + a.close) / 2) > 0):
                record('Morning Star' if side > 0 else 'Evening Star', 2 * side)
            elif (sign(a.close - a.open) == sign(p.close - p.open) == side
                  and side * (c.close - p.close) > 0 and side * (p.close - a.close) > 0):
                record('Three White Soldiers' if side > 0 else 'Three Black Crows', 2 * side)

    score = sum(m['weight'] for m in matches)
    return dict(score=score, bias=sign(score) if abs(score) >= 2 else 0, count=len(matches),
                recent=sorted(matches, key=lambda m: -m['time'])[:5])


def cloud(bars):
    if len(bars) < 52:
        raise ValueError('Need 52 bars for an unshifted Span B')

    def midpoint(series, n):
        window = series[-n:]
        if len(window) == n:
            return (max(b.high for b in window) + min(b.low for b in window)) / 2

    tenkan, kijun = midpoint(bars, 9), midpoint(bars, 26)
    prior = midpoint(bars[:-1], 9) - midpoint(bars[:-1], 26)
    cross = 'up' if tenkan > kijun and prior <= 0 else 'down' if tenkan < kijun and prior >= 0 else 'none'
    origin = bars[:-26]
    a = (midpoint(origin, 9) + midpoint(origin, 26)) / 2
    b = midpoint(origin, 52)
    c = bars[-1].close
    lag = sign(c - origin[-1].close)
    position = score = None
    if b is not None:
        position = 'above' if c > max(a, b) else 'below' if c < min(a, b) else 'inside'
        score = 2 * (int(position == 'above') - int(position == 'below'))
        score += sign(tenkan - kijun) * (1 if cross == 'none' else 2)
        score += sign(a - b) + lag + int(c > tenkan) + int(c > kijun)
    return dict(tenkan=tenkan, kijun=kijun, spanA=a, spanB=b, priceVsCloud=position, tkCross=cross,
                lagVsClose={-1: 'below', 0: 'equal', 1: 'above'}[lag], canPlotBothToday=b is not None,
                score=score, bias=None if score is None else sign(score) * (2 if abs(score) >= 5 else int(abs(score) >= 2)))


def smooth(values, alpha):
    result = [values[0]]
    for value in values[1:]:
        result.append(result[-1] + alpha * (value - result[-1]))
    return result


def momentum(closes):
    line = [a - b for a, b in zip(smooth(closes, 2/13), smooth(closes, 2/27))]
    signal = smooth(line, 2/10)
    changes = [b - a for a, b in zip(closes, closes[1:])]
    gains = smooth([max(delta, 0) for delta in changes], 1/14)
    losses = smooth([max(-delta, 0) for delta in changes], 1/14)
    rsi = [None] + [100 * g / (g + loss) if g + loss else 50.0 for g, loss in zip(gains, losses)]
    return line, signal, rsi


def true_ranges(bars):
    return [max(b.high, p.close) - min(b.low, p.close) for p, b in zip(bars, bars[1:])]


def indicators(bars):
    if len(bars) < 200:
        raise ValueError('Need 200 bars for all seven votes')
    closes = [b.close for b in bars]
    line, signal, rsi = momentum(closes)
    hist = [a - b for a, b in zip(line, signal)]
    ema50 = smooth(closes, 2/51)[-1]
    ema200 = smooth(closes, 2/201)[-1]
    rsv = []
    for i in range(9, len(bars) + 1):
        window = bars[i-9:i]
        low, high = min(b.low for b in window), max(b.high for b in window)
        rsv.append(100 * (window[-1].close - low) / (high - low) if high > low else 50)
    k = smooth(rsv, 1/3)
    j = 3 * k[-1] - 2 * smooth(k, 1/3)[-1]
    mid, spread = fmean(closes[-20:]), 2 * stdev(closes[-20:])
    up, down = [], []
    for p, b in zip(bars, bars[1:]):
        rise, drop = b.high - p.high, p.low - b.low
        up.append(rise if rise > max(0, drop) else 0)
        down.append(drop if drop > max(0, rise) else 0)
    moves = zip(smooth(up, 1/14), smooth(down, 1/14))
    atr = smooth([bars[0].high - bars[0].low, *true_ranges(bars)], 1/14)[1:]
    di = [(100 * a / tr, 100 * b / tr) if tr else (0, 0) for (a, b), tr in zip(moves, atr)]
    adx = smooth([100 * abs(a-b) / (a+b) if a+b else 0 for a, b in di], 1/14)[-1]
    obv = sum(b.volume * sign(b.close - p.close) for p, b in zip(bars[-5:], bars[-4:]))
    votes = dict(MACD=sign(hist[-1]) if sign(hist[-1]) == sign(hist[-1] - hist[-2]) else 0,
                 RSI=int(rsi[-1] < 30) - int(rsi[-1] > 70), KDJ=int(j < 20) - int(j > 80),
                 Bollinger=int(closes[-1] < mid - spread) - int(closes[-1] > mid + spread),
                 EMA_cross=sign(ema50 - ema200), ADX=sign(di[-1][0] - di[-1][1]) if adx > 25 else 0,
                 OBV=sign(obv))
    total = sum(votes.values())
    return dict(votes=votes, score=total, bias=sign(total) if abs(total) >= 3 else 0, macd=line[-1],
                signal=signal[-1], histogram=hist[-1], rsi=rsi[-1], j=j, bands=[mid - spread, mid + spread],
                ema50=ema50, ema200=ema200, adx=adx, di=di[-1], obvChange=obv,
                averages={n: dict(level=fmean(closes[-n:]), slope=(closes[-1] - closes[-n-1]) / n)
                          for n in (20, 50)})


def run(handlers):
    try:
        if len(sys.argv) != 2 or sys.argv[1] not in handlers:
            raise ValueError('Expected analysis mode')
        data = json.load(sys.stdin)
        result = handlers[sys.argv[1]](read_bars(data))
        print(json.dumps(result, allow_nan=False))
    except (ValueError, TypeError, KeyError, OverflowError, IndexError):
        raise SystemExit('Invalid input or insufficient history for the requested analysis') from None


if __name__ == '__main__':
    run({'candles': candles, 'cloud': cloud, 'indicators': indicators})
