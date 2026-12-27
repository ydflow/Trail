import unittest
from pathlib import Path
import sys
from unittest.mock import patch

import numpy as np
import pandas as pd

sys.path.insert(0, str(Path(__file__).resolve().parents[3] / 'skills/longbridge-quant/scripts'))
import walkforward as w


def candles(n=504):
    rng = np.random.default_rng(349)
    return pd.DataFrame({'close': 100 * np.exp(np.cumsum(rng.normal(.0004, .014, n))),
                         'volume': rng.integers(1, 200, n)}, index=pd.bdate_range('2020-03-01', periods=n))


class Rolling(unittest.TestCase):
    def test_trailing_features_and_strict_forward_labels(self):
        df = pd.DataFrame({'close': np.arange(1., 41.), 'volume': np.arange(0., 40.)})
        features = w.features(df)
        self.assertTrue(pd.isna(features.volume.iloc[5]))
        self.assertTrue(pd.isna(features.rsi.iloc[13]))
        self.assertEqual(features.rsi.iloc[14], 100)
        self.assertEqual(features.volume.iloc[15], .5)
        self.assertAlmostEqual(features.momentum.iloc[24], .25)
        self.assertAlmostEqual(features.width.iloc[19], 4 * np.sqrt(399 / 12) / 10.5)
        self.assertAlmostEqual(features.macd.iloc[1], 2 / 13 - 2 / 27)
        self.assertAlmostEqual(features.signal.iloc[1], (2 / 13 - 2 / 27) / 5)
        labels = w.labels(pd.Series([100] * 5 + [101, 99, 101.01, 98.99, 100]))
        self.assertEqual(labels.dropna().to_dict(), {2: 1., 3: 0.})
        self.assertEqual([w.classify(x) for x in [0, .399, .4, .6, .601, 1]], [-1, -1, 0, 0, 1, 1])
        with self.assertRaises(ValueError):
            w.features(df.iloc[::-1])

    def test_random_forest_produces_current_probabilities_with_no_label_leakage(self):
        df = candles()
        output = w.walk_forward(df)
        self.assertEqual(output['source'], 'Longbridge Securities')
        self.assertEqual(output['model'], 'forest')
        self.assertEqual([r[2] for r in output['windows']], [252, 312, 372, 432, 492])
        for start, last_label, first_prediction, end in output['windows']:
            self.assertLess(last_label, first_prediction)
            self.assertEqual(first_prediction - start, 252)
            self.assertLessEqual(end - first_prediction, 60)
        probs = output['predictions']
        self.assertEqual(len(probs.dropna()), 252)
        self.assertTrue(0 <= probs.iloc[-1] <= 1)
        self.assertTrue(0 <= output['hit_rate'] <= 1)
        features, weights = zip(*output['importance'])
        self.assertEqual(len(set(features)), 5)
        self.assertEqual(list(weights), sorted(weights, reverse=True))
        # Poison all closes after a refit bar. It must not move that bar's output.
        poisoned = df.copy()
        poisoned.iloc[313:, 0] *= 5
        reference = w.walk_forward(poisoned.iloc[:375])
        pd.testing.assert_series_equal(probs.iloc[:313], reference['predictions'].iloc[:313])
        future = df.close.pct_change().shift(-1).loc[probs.dropna().index].iloc[:-1].to_numpy()
        signals = np.array([w.classify(p) for p in probs.dropna().iloc[:-1]])
        self.assertAlmostEqual(output['performance']['cumulative'], np.prod(1 + future * signals) - 1)
        self.assertIsNone(w.walk_forward(df.iloc[:251]))
        self.assertIsNone(w.walk_forward(df.assign(close=1.0)))

    def test_logistic_fallback_is_independent_of_the_missing_classifier(self):
        df = candles(320)
        with patch.object(w, 'RandomForestClassifier', None):
            output = w.walk_forward(df)
            self.assertEqual(output['model'], 'logistic')
            self.assertIsNone(output['importance'])
            self.assertTrue(output['predictions'].dropna().between(0, 1).all())
            self.assertGreater(output['predictions'].dropna().std(), 0)

    def test_metrics_and_degradation_boundary(self):
        returns = np.array([.3, -.1, -.2, .5])
        stats = w.metrics(returns)
        self.assertAlmostEqual(stats['drawdown'], .28)
        self.assertAlmostEqual(stats['profit_factor'], 8 / 3)
        self.assertAlmostEqual(stats['sharpe'], returns.mean() / returns.std(ddof=1) * 252 ** .5)
        self.assertAlmostEqual(stats['calmar'], 31.5 / .28)
        self.assertIsNone(w.metrics([0, 0])['sharpe'])
        self.assertIsNone(w.metrics([.1, .2])['profit_factor'])
        self.assertTrue(w.degradation(1, .49)['flag'])
        self.assertFalse(w.degradation(1, .5)['flag'])
        self.assertIsNone(w.degradation(0, .4))

    def test_grid_selection_uses_only_prior_observations(self):
        close = candles(500).close
        runs = w.optimize(close)
        self.assertEqual(len(runs), 4)
        for i, row in enumerate(runs):
            self.assertEqual(row['train'], (60 * i, 252 + 60 * i))
            self.assertEqual(row['test'], (252 + 60 * i, 312 + 60 * i))
            self.assertEqual(len(row['scores']), 4)
            self.assertEqual(row['selected'], max(row['scores'], key=lambda k: row['scores'][k]['sharpe']))
            for key in ('sharpe', 'calmar', 'drawdown'):
                self.assertIn(key, row['oos'])
        poisoned = close.copy()
        poisoned.iloc[252:] *= 2
        replay = w.optimize(poisoned)[0]
        self.assertEqual(replay['scores'], runs[0]['scores'])
        self.assertEqual(replay['selected'], runs[0]['selected'])
        self.assertNotEqual(replay['oos'], runs[0]['oos'])
        self.assertEqual(w.optimize(close.iloc[:300]), [])

    def test_import_without_sklearn(self):
        import subprocess
        script = ("import sys; sys.modules['sklearn'] = None; import walkforward as w; "
                  "assert w.RandomForestClassifier is None; "
                  "import numpy as np; fit = w.fit_logistic(np.array([[-1], [1]]), np.array([0, 1])); "
                  "assert fit(np.array([[1]]))[0] > .5")
        subprocess.run([sys.executable, '-B', '-c', script], cwd=Path(w.__file__).parent, check=True, timeout=45)
