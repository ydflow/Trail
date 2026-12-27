"""Historical pattern checks. The active, unconfirmed swing is never a pivot."""
from math import isclose, isfinite
from statistics import fmean

from charts import momentum, run, sign


def swings(bars, threshold=.05):
    if not 0 < threshold < 1:
        raise ValueError('Invalid threshold')
    high, low = (0, bars[0].high), (0, bars[0].low)
    result, direction = [], 0
    for i, b in enumerate(bars[1:], 1):
        # Do not infer the order of two extremes reached inside a single bar.
        up = b.high > low[1] * (1 + threshold) and b.low >= low[1]
        down = b.low < high[1] * (1 - threshold) and b.high <= high[1]
        if direction <= 0 and up and (direction or not down):
            result.append((*low, i))
            direction, high = 1, (i, b.high)
        elif direction >= 0 and down and (direction or not up):
            result.append((*high, i))
            direction, low = -1, (i, b.low)
        else:
            if b.high > high[1]:
                high = (i, b.high)
            if b.low < low[1]:
                low = (i, b.low)
    return result


def in_range(value, lo, hi):
    return (lo <= value <= hi or isclose(value, lo, abs_tol=1e-12, rel_tol=0)
            or isclose(value, hi, abs_tol=1e-12, rel_tol=0))


def alternating(points, n):
    if len(points) != n or any(not isfinite(p) or p <= 0 for p in points):
        return False
    return all((a-b)*(c-b) > 0 for a, b, c in zip(points, points[1:], points[2:]))


def impulse(points):
    if not alternating(points, 6):
        return None
    first, second, third, fourth, fifth = [abs(b - a) for a, b in zip(points, points[1:])]
    if second > first or third < min(first, fifth) or fourth >= third - second:
        return None
    return dict(w2=in_range(second / first, .382, .618), w3=third / first >= 1.618 - 1e-12,
                w4=in_range(fourth / third, .236, .382), w5=in_range(fifth / first, .8, 1.2))


def correction(points):
    if not alternating(points, 4):
        return None
    a, b, c = [abs(right - left) for left, right in zip(points, points[1:])]
    return dict(b=in_range(b / a, .382, .786), c=in_range(c / a, .8, 1.2))


# AB/XA, BC/AB, CD/BC and AD/XA. Tolerance applies relative to each endpoint.
PATTERNS = {
    'Gartley': ((.618, .618), (.382, .886), (1.272, 1.618), (.786, .786)),
    'Bat': ((.382, .500), (.382, .886), (1.618, 2.618), (.886, .886)),
    'Butterfly': ((.786, .786), (.382, .886), (1.618, 2.618), (1.272, 1.618)),
    'Crab': ((.382, .618), (.382, .886), (2.618, 3.618), (1.618, 1.618)),
}


def harmonic(points):
    if not alternating(points, 5):
        return None
    x, a, b, c, d = points
    xa, ab, bc, cd = [abs(right - left) for left, right in zip(points, points[1:])]
    actual = [ab / xa, bc / ab, cd / bc, abs(d - a) / xa]
    direction = sign(x - a)
    if sign(d - a) != direction:
        return None
    matches = {}
    for name, ranges in PATTERNS.items():
        bounds = [(lo * .95, hi * 1.05) for lo, hi in ranges]
        if not all(in_range(r, lo, hi) for r, (lo, hi) in zip(actual, bounds)):
            continue
        from_c = sorted(c + direction * bc * v for v in bounds[2])
        from_a = sorted(a + direction * xa * v for v in bounds[3])
        matches[name] = dict(ranges=ranges, zone=[max(from_c[0], from_a[0]), min(from_c[1], from_a[1])])
    return dict(ratios=actual, matches=matches, direction='rising XA' if a > x else 'falling XA')


def divergence(bars, previous, current, side):
    if side not in ('peak', 'trough') or not 14 <= previous < current < len(bars):
        raise ValueError('Compare two dated extremes of the same kind')
    line, _, rsi = momentum([b.close for b in bars[:current+1]])
    direction = 1 if side == 'peak' else -1
    price = [b.high if side == 'peak' else b.low for b in bars]

    def diverges(values):
        return (price[current] - price[previous]) * direction > 0 and (values[current] - values[previous]) * direction < 0

    return dict(macd=diverges(line), rsi=diverges(rsi))


def wave_flags(stage, signals, volumes):
    flags = []
    if any(signals.values()):
        if stage == 'fifth-peak':
            flags.append('bearish divergence')
        elif stage == 'c-trough':
            flags.append('bullish divergence')
    if stage == 'third' and len(volumes) >= 3 and volumes[2] > max(volumes[:2]):
        flags.append('third-wave volume expansion')
    return flags


def analyze(bars):
    pivots = swings(bars)
    values = [price for _, price, _ in pivots]
    result = dict(pivots=pivots, impulse=impulse(values[-6:]), correction=correction(values[-4:]),
                  harmonic=harmonic(values[-5:]))
    if len(pivots) >= 3 and pivots[-3][0] >= 14:
        side = 'peak' if values[-1] > values[-2] else 'trough'
        result['divergence'] = divergence(bars, pivots[-3][0], pivots[-1][0], side)
        result['volume'] = [fmean(b.volume for b in bars[left[0]+1:right[0]+1])
                            for left, right in zip(pivots[-6:], pivots[-6:][1:])]
        if result['impulse'] and side == 'peak':
            result['possibleFifth'] = wave_flags('fifth-peak', result['divergence'], result['volume'])
        if result['correction'] and side == 'trough':
            result['possibleC'] = wave_flags('c-trough', result['divergence'], result['volume'])
        if len(result['volume']) == 5:
            result['thirdVolume'] = wave_flags('third', {}, result['volume'])
    return result


if __name__ == '__main__':
    run({'patterns': analyze})
