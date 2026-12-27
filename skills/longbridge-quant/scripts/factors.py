"""Cross-sectional fixtures. Rows are securities unless a monthly panel is explicit."""
import math

import numpy as np
import pandas as pd
from scipy.stats import spearmanr

from walkforward import metrics


def batches(symbols, size):
    return [symbols[i:i + size] for i in range(0, len(symbols), size)]


def screen(frame, style):
    weight = pd.Series(dict(roe=.25, sales=.20, pe=.20, pb=.15, dividend=.10, profit=.10))
    if not frame.index.is_unique:
        raise ValueError('Duplicate instruments')
    clean = frame[weight.index].replace([np.inf, -np.inf], np.nan)
    if style == 'value':
        mask = ((clean.pe > 0) & (clean.pe < 20) & (clean.pb > 0) & (clean.pb < 2) &
                (clean.roe > .12) & (clean.dividend > .02))
    elif style == 'growth':
        mask = (clean.sales > .2) & (clean.profit > .2) & (clean.pe > 0) & (clean.pe < 40)
    else:
        raise ValueError('Unknown factor screen')
    passing = clean.loc[mask]
    scaled = ((passing - passing.min()) / (passing.max() - passing.min())).fillna(.5).where(passing.notna())
    scaled[['pe', 'pb']] = 1 - scaled[['pe', 'pb']]
    score = scaled.fillna(0).dot(weight) / scaled.notna().astype(float).dot(weight)
    result = scaled.assign(score=score).sort_values('score', ascending=False, kind='stable')
    schedule = batches(list(frame.index), 30)
    return dict(schedule=schedule, first_batch_partial=len(schedule) > 1, scored=result)


def multifactor(universe, closes, ic=None):
    columns = ['value', 'momentum', 'quality', 'lowvol']
    if not universe.index.is_unique or not closes.columns.is_unique or not closes.index.is_unique:
        raise ValueError('Duplicate instruments or dates')
    if not closes.index.is_monotonic_increasing or len(closes) < 61:
        raise ValueError('Insufficient ordered prices')
    if len(universe) > 50 and not np.isfinite(universe.turnover).all():
        raise ValueError('Cannot select by missing turnover')
    chosen = universe.sort_values('turnover', ascending=False, kind='stable').head(50)
    chosen = chosen[['pe', 'pb', 'roe']].replace([np.inf, -np.inf], np.nan)
    prices = closes.reindex(columns=chosen.index).iloc[-61:]
    valid = chosen.notna().all(axis=1) & (chosen.pe > 0) & (chosen.pb > 0)
    valid &= (prices > 0).all() & np.isfinite(prices).all()
    shares = chosen.loc[valid]
    prices = prices[shares.index]
    if shares.empty:
        raise ValueError('No usable factors')
    raw = pd.DataFrame({
        'value': .5 / shares.pe + .5 / shares.pb, 'quality': shares.roe,
        'momentum': prices.iloc[-1] / prices.iloc[0] - 1,
        'lowvol': -prices.pct_change(fill_method=None).iloc[1:].std() * math.sqrt(252),
    })[columns]
    z = ((raw - raw.mean()) / raw.std()).fillna(0)
    weights = pd.Series(.25, index=columns)
    if ic is not None:
        suggested = pd.Series(ic, dtype=float).reindex(columns)
        if np.isfinite(suggested).all() and suggested.abs().sum() > 0:
            weights = suggested / suggested.abs().sum()
    ranked = z.assign(score=z.dot(weights)).sort_values('score', ascending=False, kind='stable')
    count = len(ranked) // 5
    return dict(schedule=batches(list(chosen.index), 20), missing=list(chosen.index[~valid]),
                omitted=max(0, len(universe) - 50), raw=raw, ranked=ranked, weights=weights,
                upper=ranked.head(count), lower=ranked.tail(count), top=ranked.head(10), bottom=ranked.tail(10),
                source='Longbridge Securities')


def winsor(series):
    return series.clip(lower=series.quantile(.01), upper=series.quantile(.99))


def cross_section(factor, forward):
    data = pd.concat({'x': factor, 'r': forward}, axis=1).replace([np.inf, -np.inf], np.nan).dropna()
    if len(data) < 10 or not data.index.is_unique:
        raise ValueError('Need ten aligned securities')
    data['x'] = winsor(data.x)
    if min(data.x.nunique(), data.r.nunique()) < 2:
        raise ValueError('Rank correlation is undefined')
    ic = spearmanr(data.x, data.r).statistic
    ordered = data.sort_values('x', ascending=False, kind='stable')
    groups = np.array_split(ordered.r.to_numpy(), 10)
    deciles = np.array([group.mean() for group in groups])
    return dict(ic=ic, deciles=deciles, spread=deciles[0] - deciles[-1])


def multi_horizon(panel, signals):
    # PeriodIndex avoids substituting the next available row for a missing month.
    if not isinstance(panel.index, pd.PeriodIndex) or panel.index.freqstr != 'M' or not panel.index.is_unique:
        raise ValueError('Monthly observations required')
    if not signals.index.is_unique or not signals.index.is_monotonic_increasing:
        raise ValueError('Unordered signals')
    result = {}
    for horizon in [1, 2, 3, 6, 12]:
        records = {}
        for date, signal in signals.iterrows():
            if date not in panel.index or date + horizon not in panel.index:
                continue
            start, end = panel.loc[date], panel.loc[date + horizon]
            returns = end.where(end > 0) / start.where(start > 0) - 1
            records[date] = cross_section(signal, returns)
        result[horizon] = records
    return result


def ic_report(values, periods=12):
    series = pd.Series(values, dtype=float)
    if len(series) < 2 or not np.isfinite(series).all() or periods <= 0:
        raise ValueError('Invalid time series')
    sd = series.std()
    ir = series.mean() / sd if sd > 1e-15 else None
    annual = None if ir is None else ir * math.sqrt(periods)
    hit = (series > 0).mean()
    lag = None
    if len(series) > 2 and series.iloc[:-1].nunique() > 1 and series.iloc[1:].nunique() > 1:
        lag = series.autocorr(lag=1)
    return dict(mean=series.mean(), ir=ir, hit=hit, annual=annual, lag=lag,
                flags=(series.mean() > .03, ir is not None and ir > .5, hit > .55, annual is not None and annual > 1))


def spread_report(monthly):
    return metrics([x['spread'] for x in monthly], periods=12)
