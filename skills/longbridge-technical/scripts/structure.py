"""Offline structural diagnostics. Input is a single time-ordered daily series."""
from datetime import datetime, timezone
import json
import math
import sys

from charts import read_bars, sign


def fractals(bars):
    for i in range(1, len(bars) - 1):
        a, b, c = bars[i-1:i+2]
        if a.high < b.high > c.high and a.low < b.low > c.low:
            yield i, 'high', b.high
        elif a.low > b.low < c.low and a.high > b.high < c.high:
            yield i, 'low', b.low


def structure(bars):
    if len(bars) < 50:
        raise ValueError('At least 50 bars required')
    swings = {i: (kind, price) for i, kind, price in fractals(bars)}
    levels, trend, breaks, gaps = {}, 0, [], []
    last = {}
    for i, bar in enumerate(bars):
        if i >= 2:
            prev = bars[i-2]
            if prev.high < bar.low:
                gaps.append((i, 1, prev.high, bar.low))
            elif prev.low > bar.high:
                gaps.append((i, -1, bar.high, prev.low))
        # Confirm the center bar only when its right neighbor has closed.
        if i - 1 in swings:
            kind, price = swings[i-1]
            levels[kind] = price
        for key, direction in [('high', 1), ('low', -1)]:
            if key not in levels or direction * (bar.close - levels[key]) <= 0:
                continue
            breaks.append(dict(index=i, direction=direction, price=levels.pop(key),
                               kind='ChoCH' if trend == -direction else 'BOS', orderBlock=last.get(-direction)))
            trend = direction
            break
        last[sign(bar.close - bar.open)] = i
    return dict(breaks=breaks, gaps=gaps)


def chan(rows, bars):
    def partial(reason):
        return dict(reason=reason, localFractals=list(fractals(bars)), strokes=None, centers=None, segments=None)

    if not all(r.get('symbol') and r.get('amount', r.get('turnover')) is not None for r in rows):
        return partial('missing symbol or turnover')
    try:
        from czsc import CZSC, Freq, RawBar
    except ImportError:
        return partial('czsc unavailable')
    raw = []
    for i, (row, bar) in enumerate(zip(rows, bars)):
        turnover = float(row.get('amount', row.get('turnover')))
        if not math.isfinite(turnover) or turnover < 0:
            raise ValueError('Invalid turnover')
        raw.append(RawBar(symbol=row['symbol'], id=i, freq=Freq.D,
                          dt=datetime.fromtimestamp(bar.time, timezone.utc).replace(tzinfo=None),
                          open=bar.open, close=bar.close, high=bar.high, low=bar.low, vol=bar.volume, amount=turnover))
    c = CZSC(raw)
    return dict(fractals=[(f.dt.isoformat(), str(f.mark), f.fx) for f in c.fx_list],
                strokes=[(b.sdt.isoformat(), b.edt.isoformat(), b.low, b.high) for b in c.finished_bis],
                centers=[(z.sdt.isoformat(), z.edt.isoformat(), z.zd, z.zg) for z in c.zs_list if z.is_valid()],
                segments=len(c.seg_list) if hasattr(c, 'seg_list') else None)


if __name__ == '__main__':
    try:
        if len(sys.argv) != 2 or sys.argv[1] not in ('chan', 'smc'):
            raise ValueError('Expected chan or smc')
        data = json.load(sys.stdin)
        series = read_bars(data)
        analysis = chan(data, series) if sys.argv[1] == 'chan' else structure(series)
        print(json.dumps(analysis, allow_nan=False))
    except (AttributeError, IndexError, KeyError, ValueError, TypeError, OverflowError, OSError):
        raise SystemExit('Expected compatible daily OHLCV input and analysis mode') from None
