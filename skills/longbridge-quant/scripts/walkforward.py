"""Offline examples with an explicit separation between prediction and realization."""
import itertools
import math

import numpy as np
import pandas as pd

try:
    from sklearn.ensemble import RandomForestClassifier
except ImportError:
    RandomForestClassifier = None


def features(frame):
    close = frame.close.astype(float)
    volume = frame.volume.astype(float)
    if not frame.index.is_monotonic_increasing or not frame.index.is_unique:
        raise ValueError('Unordered or duplicate candles')
    if not np.isfinite([close, volume]).all() or (close <= 0).any() or (volume < 0).any():
        raise ValueError('Invalid bar')
    macd = close.ewm(span=12, adjust=False).mean() - close.ewm(span=26, adjust=False).mean()
    delta = close.diff()
    # Exponential smoothing, seeded from the first 14 changes.
    def wilder(values):
        values = values.copy()
        if len(values) > 14:
            values.iloc[14] = values.iloc[1:15].mean()
        values.iloc[:14] = np.nan
        return values.ewm(alpha=1 / 14, adjust=False).mean()
    up, down = wilder(delta.clip(lower=0)), wilder(-delta.clip(upper=0))
    width = close.rolling(20)
    return pd.DataFrame({
        'macd': macd, 'signal': macd.ewm(span=9, adjust=False).mean(),
        'rsi': (100 * up / (up + down)).mask((up + down) == 0, 50),
        'width': 4 * width.std(ddof=0) / width.mean(),
        'volume': volume.pct_change(5, fill_method=None).replace([np.inf, -np.inf], np.nan),
        'momentum': close.pct_change(5, fill_method=None),
    })


def labels(close):
    future = close.shift(-5)
    return pd.Series(np.select([future > close * 1.01, future < close * .99], [1., 0.], default=np.nan),
                     index=close.index)


def classify(p):
    if not 0 <= p <= 1:
        raise ValueError('Invalid probability')
    return 1 if p > .60 else -1 if p < .40 else 0


def fit_logistic(x, y):
    """Fallback when sklearn is missing. Scaling statistics come from the training slice only."""
    center, scale = x.mean(axis=0), x.std(axis=0)
    scale[scale == 0] = 1

    def transform(samples):
        return np.column_stack([np.ones(len(samples)), (samples - center) / scale])

    design = transform(x)
    beta = np.zeros(design.shape[1])

    def probability(matrix):
        return 1 / (1 + np.exp(-np.clip(matrix @ beta, -40, 40)))

    for _ in range(300):
        beta -= .1 * (design.T @ (probability(design) - y) / len(y) + .001 * beta)
    return lambda samples: probability(transform(samples))


def walk_forward(frame):
    f = features(frame)
    outcome = labels(frame.close)
    predictions = pd.Series(np.nan, index=frame.index)
    windows = []
    ranking = None
    # Fit before bar t. A label for origin j needs the close at j+5, strictly before t.
    for t in range(252, len(frame), 60):
        train = f.iloc[t - 252:t - 5].dropna()
        train = train[outcome.loc[train.index].notna()]
        test = f.iloc[t:t + 60].dropna()
        y = outcome.loc[train.index].to_numpy()
        if len(np.unique(y)) != 2 or test.empty:
            continue
        if RandomForestClassifier is not None:
            model = RandomForestClassifier(n_estimators=100, random_state=971, n_jobs=1).fit(train.to_numpy(), y)
            ranking = sorted(zip(f.columns, model.feature_importances_), key=lambda z: -z[1])[:5]
            proba = model.predict_proba(test.to_numpy())[:, 1]
        else:
            proba = fit_logistic(train.to_numpy(), y)(test.to_numpy())
        predictions.loc[test.index] = proba
        windows.append((t - 252, frame.index.get_loc(train.index[-1]) + 5, t, min(len(frame), t + 60)))
    if not windows:
        return None
    signs = predictions.dropna().map(classify)
    # Direction uses the 5-day target. Daily mark-to-market uses only the position from the prior close.
    realized = outcome.loc[signs.index].dropna()
    calls = signs.loc[realized.index]
    directional = calls != 0
    hit_rate = ((calls[directional] > 0) == realized[directional]).mean() if directional.any() else None
    daily = frame.close.pct_change(fill_method=None) * signs.reindex(frame.index, fill_value=0).shift()
    performance = metrics(daily.loc[signs.index[0]:].iloc[1:]) if len(daily.loc[signs.index[0]:]) > 2 else None
    return dict(windows=windows, model='forest' if ranking else 'logistic', importance=ranking,
                predictions=predictions, hit_rate=hit_rate, performance=performance, source='Longbridge Securities')


def metrics(daily, periods=252):
    x = np.asarray(daily, dtype=float)
    if len(x) < 2 or not np.isfinite(x).all() or (x < -1).any():
        raise ValueError('Invalid daily returns')
    nav = np.cumprod(np.r_[1., 1 + x])
    drawdown = float((1 - nav / np.maximum.accumulate(nav)).max())
    sd = x.std(ddof=1)
    losses = -x[x < 0].sum()
    return dict(profit_factor=x[x > 0].sum() / losses if losses > 0 else None,
                sharpe=math.sqrt(periods) * x.mean() / sd if sd > 1e-15 else None, drawdown=drawdown,
                calmar=x.mean() * periods / drawdown if drawdown else None, cumulative=nav[-1] - 1)


def degradation(train, test):
    if train is None or test is None or train <= 0:
        return None
    return dict(retained=test / train, flag=test < .5 * train)


def optimize(close, fast=(5, 10), slow=(20, 40), window=252, step=60):
    if min(window, step) < 2 or not close.index.is_monotonic_increasing or not close.index.is_unique:
        raise ValueError('Invalid windows')
    grid = [(a, b) for a, b in itertools.product(fast, slow) if 0 < a < b < window]
    if not grid or (close <= 0).any() or not np.isfinite(close).all():
        raise ValueError('Invalid grid or prices')
    daily = close.pct_change(fill_method=None).fillna(0)
    returns = {}
    for a, b in grid:
        signal = close.rolling(a).mean() > close.rolling(b).mean()
        returns[a, b] = daily * signal.shift(1, fill_value=False)
    folds = []
    for t in range(window, len(close) - step + 1, step):
        scores = {k: metrics(r.iloc[t - window:t]) for k, r in returns.items()}
        valid = [k for k, v in scores.items() if v['sharpe'] is not None]
        if not valid:
            continue
        winner = max(valid, key=lambda k: scores[k]['sharpe'])
        oos = metrics(returns[winner].iloc[t:t + step])
        comparison = degradation(scores[winner]['sharpe'], oos['sharpe'])
        folds.append(dict(train=(t - window, t), test=(t, t + step), selected=winner,
                          scores=scores, oos=oos, comparison=comparison))
    return folds
