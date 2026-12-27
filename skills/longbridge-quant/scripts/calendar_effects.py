"""Calendar effects use normalized daily closes and externally supplied exchange holidays."""
import numpy as np
import pandas as pd


def summary(series):
    if series.empty:
        return None
    average = series.mean()
    return dict(mean=average, win=(series > 0).mean(), observations=len(series),
                sign='positive' if average > 0 else 'negative' if average < 0 else 'neutral')


def grouped(series, key):
    rows = {int(name): summary(group) for name, group in series.groupby(key)}
    spread = pd.Series([row['mean'] for row in rows.values()]).std()
    return {name: dict(row, extreme=bool(abs(row['mean']) > spread)) for name, row in rows.items()}


def seasonality(bars, zone, holidays=()):
    def instant(value):
        if isinstance(value, int):
            return pd.Timestamp(value, unit='ms' if value >= 10**11 else 's', tz='UTC')
        timestamp = pd.Timestamp(value)
        if timestamp.tz is None or pd.isna(timestamp):
            raise ValueError('Specify a timestamp offset')
        return timestamp.tz_convert('UTC')

    closes = pd.Series({instant(bar['time']): float(bar['close']) for bar in bars})
    if len(closes) != len(bars) or len(closes) < 2 or not np.isfinite(closes).all() or (closes <= 0).any():
        raise ValueError('Invalid series')
    closes = closes.sort_index()
    closes.index = closes.index.tz_convert(zone).tz_localize(None).normalize()
    if not closes.index.is_unique:
        raise ValueError('More than one observation per trading day')
    returns = np.log(closes).diff().dropna()
    weekdays = returns[returns.index.dayofweek < 5]
    windows = {}
    for start, end in holidays:
        lo, hi = pd.Timestamp(start), pd.Timestamp(end)
        if lo > hi:
            raise ValueError('Reversed holiday')
        left, right = returns[returns.index < lo].tail(3), returns[returns.index > hi].head(3)
        windows[start] = (summary(left), summary(right)) if len(left) == len(right) == 3 else None
    report = dict(year=grouped(returns, returns.index.year), month=grouped(returns, returns.index.month),
                  weekday=grouped(weekdays, weekdays.index.dayofweek), holiday=windows)
    if zone == 'America/New_York':
        proxy = returns.index.month.isin([1, 2, 4, 5, 7, 8, 10, 11])
        report['earnings_proxy'] = (summary(returns[proxy]), summary(returns[~proxy]))
    return report
