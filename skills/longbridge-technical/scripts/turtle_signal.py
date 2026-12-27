"""Offline Turtle diagnostics on completed daily bars and optional user-supplied values."""
import json
import math
import re
from datetime import datetime, timezone
from statistics import fmean
import sys

from charts import read_bars, true_ranges

MARKETS = {
    'SH': ('A股', 'CNY', '¥', 50_000_000),
    'SZ': ('A股', 'CNY', '¥', 50_000_000),
    'HK': ('港股', 'HKD', 'HK$', 10_000_000),
    'US': ('美股', 'USD', 'US$', 1_000_000),
    'SG': ('新加坡股', 'SGD', 'S$', 5_000_000),
}


def positive(n):
    return type(n) in (int, float) and math.isfinite(n) and n > 0


def volatility(bars):
    ranges = true_ranges(bars)
    if len(ranges) < 20:
        return None
    n = fmean(ranges[:20])
    for tr in ranges[20:]:
        n = (19 * n + tr) / 20
    return n


def breakout(bars, lookback):
    window = bars[-lookback-1:-1]
    if len(window) != lookback:
        raise ValueError('Incomplete lookback')
    close = bars[-1].close
    return int(close > max(b.high for b in window)) - int(close < min(b.low for b in window))


def previous_result(record, symbol):
    if record == 'none':
        return 'none'
    if (not isinstance(record, dict) or record.get('symbol') != symbol or record.get('system') != 'S1'
            or record.get('side') not in ('long', 'short') or not all(positive(record.get(k)) for k in ('entry', 'exit'))):
        return 'unchecked'
    pnl = (record['exit'] - record['entry']) * (1 if record['side'] == 'long' else -1)
    return 'win' if pnl > 0 else 'loss' if pnl < 0 else 'flat'


def exposure(n, equity=None, reference=None, direction=1, shares=None, used=None):
    if not positive(n) or direction not in (-1, 1):
        return {}
    result = {}
    if positive(reference):
        result.update(stop=reference - direction * 2 * n, increment=reference + direction * .5 * n)
    size = math.floor(equity * .01 / n) if positive(equity) else None
    if size is not None:
        result.update(unit=size, modeledRisk=2 * size * n)
    counts = dict(used or {})
    if positive(shares) and size:
        estimate = shares / size
        result['approxUnits'] = estimate
        counts['symbol'] = max(estimate, counts.get('symbol', 0))
    limits = {'symbol': 4, 'sector': 6, 'direction': 10, 'total': 12}
    if any(type(q) not in (int, float) or not math.isfinite(q) or q < 0 for q in counts.values()):
        raise ValueError('Invalid units')
    result['overLimit'] = [key for key, limit in limits.items() if key in counts and counts[key] + 1 > limit]
    result['limitsUnknown'] = [key for key in limits if key not in counts]
    return result


def liquidity(market, rows, eligible, unit, close):
    if len(rows) < 20:
        raise ValueError('Incomplete liquidity window')
    values = []
    for row in rows[-20:]:
        raw = row.get('turnover', row.get('amount'))
        if raw is None:
            break
        value = float(raw)
        if not math.isfinite(value) or value < 0:
            raise ValueError('Invalid turnover')
        values.append(value)
    turnover = fmean(values) if len(values) == 20 else None
    metric = fmean(float(r['volume']) for r in rows[-20:]) if market == 'US' else turnover
    return dict(average=metric, low=None if metric is None else metric < MARKETS[market][3],
                outside=None if eligible is None else not eligible,
                impact=None if unit is None or turnover is None else unit * close > .01 * turnover)


def analyze(data):
    if data.get('mode') == 'explain':
        return {'status': 'explain'}
    if data.get('status') in ('suspended', 'delisted'):
        return {'status': data['status']}
    symbol = data['symbol']
    market = symbol.split('.')[-1]
    if (market not in MARKETS or not re.fullmatch(r'[A-Z0-9]{1,6}\.(US|SG|HK|SH|SZ)', symbol)
            or data.get('confirmedClose') is not True):
        raise ValueError('Check market and completion status')
    rows = [r for r in data['bars'] if r.get('session', 'regular') == 'regular' and r.get('closed', True) is True]
    if not rows or len(rows) < 60:
        return {'status': 'short history', 'count': len(rows)}
    if any(r.get('symbol', symbol) != symbol for r in rows):
        raise ValueError('Mixed listings')
    bars = read_bars(rows)
    n = volatility(bars)
    side = data.get('side', 'long')
    if side not in ('long', 'short'):
        raise ValueError('Unknown side')
    direction = 1 if side == 'long' else -1
    history = previous_result(data.get('previous'), symbol)
    systems = {}
    selected = data.get('system', 'both')
    for name, lookbacks in [('S1', (20, 10)), ('S2', (55, 20))]:
        if selected not in ('both', name):
            continue
        level = breakout(bars, lookbacks[0])
        skipped = name == 'S1' and history == 'win' and level != 0
        systems[name] = dict(breakout=level, skipped=skipped, exit=breakout(bars, lookbacks[1]) == -direction)
    if not systems:
        raise ValueError('Unknown system')
    same_currency = data.get('currency') == MARKETS[market][1]
    latest = data.get('lastEntry')
    basis = latest if positive(latest) else data.get('averageCost')
    sizing = exposure(n, data.get('equity') if same_currency else None, basis if same_currency else None,
                      direction, data.get('shares'), data.get('used'))
    price = bars[-1].close
    if 'increment' in sizing:
        sizing['atIncrement'] = (price - sizing['increment']) * direction >= 0
        sizing['estimatedBasis'] = not positive(latest)
    warning = liquidity(market, rows, data.get('inPool'), sizing.get('unit'), price)
    source = 'Longbridge' if data.get('source') == 'longbridge' else '输入样本'
    return dict(status='ok', symbol=symbol, date=bars[-1].time, price=price, n=n, source=source,
                systems=systems, previous=history, sizing=sizing, liquidity=warning)


def render(result, brief=False):
    disclaimer = '仅供参考，不构成投资建议。模型风险额不代表实际亏损上限。'
    if result['status'] != 'ok':
        return {'explain': '海龟策略用历史价格通道观察趋势，用真实波幅衡量波动。',
                'short history': '完整信号需要至少 60 根已收盘日线。',
                'suspended': '标的停牌，未计算。', 'delisted': '标的退市，未计算。'}[result['status']] + '\n' + disclaimer
    market = result['symbol'].split('.')[-1]
    title, _, money, _ = MARKETS[market]
    timestamp = datetime.fromtimestamp(result['date'], timezone.utc)
    lines = [f"{title} {result['symbol']} · 收盘数据截至 {timestamp:%Y-%m-%d %H:%M} UTC"]
    checks = result['liquidity']
    if checks['low'] or checks['outside']:
        lines.append('流动性或样本池警告，注意滑点。')
    if checks['impact']:
        lines.append('单位金额超过日均成交额的 1.0%。')
    if checks['low'] is None or checks['outside'] is None:
        lines.append('流动性或样本池信息不完整。')
    if market in ('SH', 'SZ'):
        lines.append('若适用 T+1，今日新买部分需待下一允许交易日，核对可卖数量。')
    rows = [('收盘', money + format(result['price'], '.2f')), ('真实波幅均值 ATR', money + format(result['n'], '.2f'))]
    for key, check in result['systems'].items():
        state = {-1: '下破', 0: '区间内', 1: '上破'}[check['breakout']]
        if check['skipped']:
            state += '，上次盈利，跳过'
        if check['exit']:
            state += '，触及退出条件'
        rows.append((key, state))
    if 'S1' in result['systems']:
        lines.append('S1 例外规则' + ('未检查' if result['previous'] == 'unchecked' else '已核对'))
    size = result['sizing']
    if 'unit' in size:
        rows.append(('单位股数 Unit', str(size['unit'])))
    if 'stop' in size:
        rows.append(('估算止损' if size['estimatedBasis'] else '止损参考', money + format(size['stop'], '.2f')))
        if not brief:
            rows.append(('半倍波幅位置', money + format(size['increment'], '.2f')))
    if size.get('overLimit'):
        lines.append('新增一个单位将超过限额。')
    if not brief and size.get('limitsUnknown'):
        lines.append('部分仓位上限无法核实。')
    if len(rows) > 3:
        lines.extend(['', '|项目|观察|', '|---|---|', *(f'|{k}|{v}|' for k, v in rows), ''])
    else:
        lines.extend(f'{k} {v}' for k, v in rows)
    lines.extend(['来源 ' + result['source'], disclaimer])
    text = '\n'.join(lines)
    if len(text) > (300 if brief else 1500):
        raise ValueError('Output exceeds the selected limit')
    return text


if __name__ == '__main__':
    try:
        analysis = analyze(json.load(sys.stdin))
        mode = sys.argv[1:]
        if mode not in ([], ['--brief'], ['--full']):
            raise ValueError('Unknown output mode')
        print(render(analysis, mode == ['--brief']) if mode else json.dumps(analysis, allow_nan=False))
    except (TypeError, ValueError, KeyError, IndexError, AttributeError, OverflowError):
        raise SystemExit('Invalid input for offline analysis') from None
