import math
import unittest
from pathlib import Path
import sys

import numpy as np
import pandas as pd
sys.path.insert(0, str(Path(__file__).resolve().parents[3] / 'skills/longbridge-quant/scripts'))
from statistics_checks import (
    aligned_log_prices, associations, band, bootstrap_ci, garch, half_life, pair_review,
    persistence, reject_null, residual_flag, unit_root,
)


class Statistics(unittest.TestCase):
    def test_intersection_before_log_differences_and_rolling(self):
        x = pd.Series(np.exp(np.sin(np.arange(120) / 4)))
        y = pd.Series(np.exp(-np.sin(np.arange(120) / 4))).drop(index=6)
        z = pd.Series(np.exp(np.cos(np.arange(120) / 3)))
        series = {'a': x[::-1], 'b': y, 'c': z}
        logs = aligned_log_prices(series)
        self.assertEqual(len(logs), 119)
        self.assertAlmostEqual(logs.a.diff().loc[7], math.log(x[7] / x[5]))
        report = associations(series)
        self.assertEqual(report['observations'], 118)
        self.assertEqual(report['pair'], ('a', 'b'))
        self.assertEqual(report['pearson'].shape, (3, 3))
        self.assertEqual(report['bands'].loc['a', 'b'], 'high')
        self.assertAlmostEqual(report['spearman'].loc['a', 'b'], -1)
        self.assertEqual(len(report['rolling']), 59)
        np.testing.assert_allclose(report['rolling'], -1)
        self.assertEqual([band(v) for v in [-.81, -.8, .2, -.1999, np.nan]],
                         ['high', 'intermediate', 'intermediate', 'low', None])

    def test_universe_and_invalid_sessions(self):
        x = pd.Series(range(1, 8))
        self.assertEqual(aligned_log_prices({i: x for i in range(10)}).shape, (7, 10))
        for series in [{1: x}, {i: x for i in range(11)}, {1: x, 2: pd.concat([x, x])},
                       {1: x, 2: x * 0}, {1: x[:2], 2: x[2:]}]:
            with self.assertRaises(ValueError):
                aligned_log_prices(series)
        with self.assertRaises(ValueError):
            pair_review(x, x * x)

    def test_cointegration_ols_and_nonstationary_counterexample(self):
        rng = np.random.default_rng(881)
        x = pd.Series(rng.normal(0, .025, 500).cumsum())
        eps = np.zeros(len(x))
        for i in range(1, len(x)):
            eps[i] = .6 * eps[i - 1] + rng.normal(0, .01)
        y = 1.1 + 1.3 * x + eps
        pair = pair_review(np.exp(y), np.exp(x))
        self.assertEqual(pair['source'], 'Longbridge Securities')
        self.assertAlmostEqual(pair['intercept'], 1.1, delta=.02)
        self.assertAlmostEqual(pair['beta'], 1.3, delta=.025)
        self.assertAlmostEqual(pair['mean'], pair['intercept'])
        self.assertAlmostEqual(pair['sd'], np.std(y - pair['beta'] * x, ddof=1))
        self.assertAlmostEqual(pair['z'], (y - pair['beta'] * x - pair['mean']).iloc[-1] / pair['sd'])
        self.assertAlmostEqual(pair['adf_stat'], pair['coint_stat'])
        self.assertFalse(pair['inconclusive'])
        self.assertLess(pair['adf_p'], .05)
        self.assertAlmostEqual(pair['half_life'], math.log(2) / .4, delta=.6)
        unrelated = pd.Series(rng.normal(0, .02, len(x)).cumsum())
        self.assertTrue(pair_review(np.exp(unrelated), np.exp(x))['inconclusive'])
        self.assertTrue(unit_root(eps)['rejects_unit_root'])
        self.assertFalse(unit_root(unrelated)['rejects_unit_root'])
        self.assertTrue(reject_null(.049999))
        self.assertFalse(reject_null(.05))
        self.assertFalse(reject_null(.7))
        self.assertIsNone(half_life([2 ** i for i in range(10)]))
        self.assertAlmostEqual(half_life([.5 ** i for i in range(10)]), 2 * math.log(2))

    def test_garch_diagnostics(self):
        rng = np.random.default_rng(293)
        z = rng.normal(size=2400)
        r = np.zeros(len(z))
        variance = 1
        for t in range(1, len(z)):
            variance = .1 + .4 * r[t-1] ** 2 + .5 * variance
            r[t] = math.sqrt(variance) * z[t]
        result = garch(r / 100)
        self.assertLess(result['lm_p'], .05)
        self.assertAlmostEqual(result['persistence'][0], sum(result['coefficients'][1:]))
        self.assertIsNone(garch(z / 100)['coefficients'])
        self.assertFalse(persistence(.1, .85)[1])
        self.assertTrue(persistence(.1, .851)[1])
        for data, expected in [([1, 1, -1, -1] * 20, 'unflagged'), ([1, -1] * 20, 'negative'),
                               ([1] * 10 + [-1] * 10, 'positive')]:
            self.assertEqual(residual_flag(data)[1], expected)

    def test_seeded_bootstrap_and_undefined_statistic(self):
        # For n=2 the three possible sample means are -1, 0 and 1.
        np.testing.assert_allclose(bootstrap_ci([-1, 1], np.mean), [-1, 1])
        low, high = bootstrap_ci([1, 3, 5, 7, 9], np.mean, n_boot=500)
        self.assertLess(low, 5)
        self.assertGreater(high, 5)
        with self.assertRaises(ValueError):
            bootstrap_ci([1, 2], lambda x: np.nan, n_boot=5)
