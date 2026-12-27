"""Reproducible calculations for normalized chronological price series."""
from itertools import combinations
from math import isfinite, log

import numpy as np
import pandas as pd
from arch import arch_model
from statsmodels.regression.linear_model import OLS
from statsmodels.stats.diagnostic import het_arch
from statsmodels.stats.stattools import durbin_watson
from statsmodels.tools.tools import add_constant
from statsmodels.tsa.stattools import adfuller, coint


def aligned_log_prices(series):
    if not 2 <= len(series) <= 10:
        raise ValueError('Expected 2–10 distinct instruments')
    if any(not frame.index.is_unique for frame in series.values()):
        raise ValueError('Repeated session')
    prices = pd.concat(series, axis=1, join='inner').dropna().sort_index()
    if len(prices) < 3 or not np.isfinite(prices.to_numpy()).all() or (prices <= 0).any().any():
        raise ValueError('Insufficient common prices')
    return np.log(prices)


def band(r):
    if not isfinite(r):
        return None
    return 'high' if abs(r) > .8 else 'low' if abs(r) < .2 else 'intermediate'


def associations(series):
    returns = aligned_log_prices(series).diff().dropna()
    corr = returns.corr()
    pairs = [(a, b) for a, b in combinations(returns.columns, 2) if isfinite(corr.loc[a, b])]
    pair = max(pairs, key=lambda p: abs(corr.loc[p]), default=None)
    rolling = None if not pair else returns[pair[0]].rolling(60).corr(returns[pair[1]]).dropna()
    return dict(pearson=corr, spearman=returns.corr(method='spearman'), bands=corr.map(band),
                pair=pair, rolling=rolling, observations=len(returns))


def reject_null(p):
    if not 0 <= p <= 1:
        raise ValueError('Invalid p value')
    return p < .05


def half_life(spread):
    slope = OLS(np.diff(spread), add_constant(np.asarray(spread)[:-1], has_constant='add')).fit().params[1]
    return -log(2) / slope if -1 < slope < 0 else None


def pair_review(a, b):
    values = aligned_log_prices({'left': a, 'right': b})
    if len(values) < 30 or (values.std() < 1e-12).any():
        raise ValueError('Insufficient overlapping or variable prices')
    x, y = values.right.to_numpy(), values.left.to_numpy()
    model = OLS(y, add_constant(x)).fit()
    intercept, beta = model.params
    spread = y - beta * x
    s = spread.std(ddof=1)
    if s < 1e-12:
        raise ValueError('Degenerate spread')
    # A residual ADF statistic and an Engle-Granger p value have different reference distributions.
    adf = adfuller(model.resid, regression='n', autolag='aic')
    stat, p_value, critical = coint(y, x, trend='c', autolag='aic')
    return dict(beta=beta, intercept=intercept, mean=spread.mean(), sd=s,
                z=(spread[-1] - spread.mean()) / s, half_life=half_life(spread),
                adf_stat=adf[0], adf_p=adf[1], coint_stat=stat, coint_p=p_value, critical=critical,
                inconclusive=not reject_null(p_value), source='Longbridge Securities')


def unit_root(values):
    stat, p, _, _, critical, _ = adfuller(values, autolag='AIC')
    return dict(stat=stat, p=p, critical=critical, rejects_unit_root=reject_null(p))


def persistence(alpha, beta):
    if min(alpha, beta) < 0 or not isfinite(alpha + beta):
        raise ValueError('Invalid persistence')
    return alpha + beta, alpha + beta > .95 + 1e-12


def garch(returns):
    scaled = np.asarray(returns) * 100
    p = het_arch(scaled - scaled.mean(), nlags=5)[1]
    if not reject_null(p):
        return dict(lm_p=p, coefficients=None)
    fit = arch_model(scaled, vol='Garch', p=1, q=1).fit(disp='off')
    if fit.convergence_flag:
        raise ValueError('Fit did not converge')
    alpha, beta = fit.params['alpha[1]'], fit.params['beta[1]']
    return dict(lm_p=p, coefficients=(fit.params['omega'], alpha, beta), persistence=persistence(alpha, beta))


def residual_flag(residuals):
    d = durbin_watson(np.asarray(residuals))
    if not isfinite(d):
        return None
    return d, 'positive' if d < 1.5 else 'negative' if d > 2.5 else 'unflagged'


def bootstrap_ci(values, stat_fn, n_boot=10000, ci=.95, seed=13):
    data = np.asarray(values, dtype=float)
    if not 0 < ci < 1 or len(data) < 2 or n_boot < 2 or not np.isfinite(data).all():
        raise ValueError('Invalid sample or confidence level')
    rng = np.random.default_rng(seed)
    samples = [stat_fn(rng.choice(data, len(data), replace=True)) for _ in range(n_boot)]
    if not np.isfinite(samples).all():
        raise ValueError('Undefined statistic')
    return np.quantile(samples, [(1 - ci) / 2, (1 + ci) / 2])
