import unittest
from pathlib import Path
import sys

import numpy as np
import pandas as pd

sys.path.insert(0, str(Path(__file__).resolve().parents[3] / 'skills/longbridge-quant/scripts'))
import calendar_effects
from factors import cross_section, ic_report, multi_horizon, multifactor, screen, spread_report, winsor


class CrossSection(unittest.TestCase):
    def test_monthly_horizons_deciles_and_winsorization(self):
        x = pd.Series(np.arange(20.))
        clipped = winsor(x)
        self.assertAlmostEqual(clipped.min(), .19)
        self.assertAlmostEqual(clipped.max(), 18.81)
        row = cross_section(x, (.01 * x)[::-1])
        self.assertAlmostEqual(row['ic'], 1)
        np.testing.assert_allclose(row['deciles'], [.185, .165, .145, .125, .105, .085, .065, .045, .025, .005])
        self.assertAlmostEqual(row['spread'], .18)
        self.assertAlmostEqual(cross_section(x, -x)['ic'], -1)
        # Missing March must not silently shift a February signal to April.
        months = pd.period_range('2025-01', periods=14, freq='M')
        panel = pd.DataFrame([100 + x * step for step in range(14)], index=months).drop(months[2])
        signals = pd.DataFrame([x, -x], index=months[:2])
        result = multi_horizon(panel, signals)
        self.assertEqual(list(result), [1, 2, 3, 6, 12])
        self.assertNotIn(months[1], result[1])
        self.assertNotIn(months[0], result[2])
        for h in [3, 6, 12]:
            self.assertAlmostEqual(result[h][months[1]]['ic'], -1)
            self.assertAlmostEqual(result[h][months[0]]['spread'], .18 * h)
        with self.assertRaises(ValueError):
            cross_section(x[:9], x)
        with self.assertRaises(ValueError):
            cross_section(x * 0, x)

    def test_ic_and_spread_summary(self):
        ic = [.2, 0, -.1, .3, .2]
        report = ic_report(ic)
        self.assertAlmostEqual(report['mean'], .12)
        self.assertAlmostEqual(report['hit'], .6)
        self.assertAlmostEqual(report['ir'], .12 / np.std(ic, ddof=1))
        self.assertAlmostEqual(report['annual'], report['ir'] * 12 ** .5)
        self.assertAlmostEqual(report['lag'], np.corrcoef(ic[:-1], ic[1:])[0, 1])
        self.assertEqual(report['flags'], (True, True, True, True))
        self.assertIsNone(ic_report([.1] * 5)['ir'])
        self.assertFalse(ic_report([1] * 11 + [0] * 9)['flags'][2])
        self.assertFalse(ic_report([.03] * 2)['flags'][0])
        spread = [.1, -.2, .3]
        stats = spread_report([{'spread': s} for s in spread])
        self.assertAlmostEqual(stats['cumulative'], 1.1 * .8 * 1.3 - 1)
        self.assertAlmostEqual(stats['sharpe'], np.mean(spread) / np.std(spread, ddof=1) * np.sqrt(12))
        self.assertAlmostEqual(stats['drawdown'], .2)

    def test_strict_candidate_filters_survivor_scaling_and_partial_batches(self):
        first = dict(roe=.15, sales=.3, pe=10, pb=1, dividend=.05, profit=.25)
        second = dict(roe=.14, sales=.4, pe=14, pb=1.8, dividend=.03, profit=.3)
        weak = {**first, 'roe': 0, 'sales': 99}
        universe = pd.DataFrame([first, second] + [weak] * 59)
        result = screen(universe, 'value')
        self.assertEqual([len(s) for s in result['schedule']], [30, 30, 1])
        self.assertTrue(result['first_batch_partial'])
        self.assertFalse(screen(universe.iloc[:30], 'value')['first_batch_partial'])
        ranked = result['scored']
        self.assertEqual(list(ranked.index), [0, 1])
        np.testing.assert_allclose(ranked.score, [.7, .3])
        for style, limits in [('value', dict(pe=20, pb=2, roe=.12, dividend=.02)),
                              ('growth', dict(sales=.2, profit=.2, pe=40))]:
            self.assertAlmostEqual(screen(universe.iloc[:1], style)['scored'].iloc[0].score, .5)
            for key, value in limits.items():
                self.assertTrue(screen(pd.DataFrame([{**first, key: value}]), style)['scored'].empty)
        partial = universe.iloc[:2].copy()
        partial.loc[0, 'sales'] = np.nan
        self.assertAlmostEqual(screen(partial, 'value')['scored'].loc[0, 'score'], .7 / .8)
        self.assertNotIn(0, screen(partial, 'growth')['scored'].index)
        # ROE only gates the value screen. The low-ROE names meet all three growth cutoffs.
        self.assertEqual(len(screen(universe, 'growth')['scored']), 61)
        universe.loc[2:, 'profit'] = .20
        self.assertEqual(len(screen(universe, 'growth')['scored']), 2)

    def test_ranked_universe_eligibility_negative_volatility_and_ic_weights(self):
        universe = pd.DataFrame([dict(turnover=i, pe=10 + i, pb=1, roe=i / 100) for i in range(51)])
        closes = pd.DataFrame({i: 5 + np.arange(61) * (i + 1) / 61 for i in range(51)})
        equal = multifactor(universe, closes)
        self.assertEqual([len(g) for g in equal['schedule']], [20, 20, 10])
        self.assertEqual(equal['omitted'], 1)
        self.assertEqual(equal['source'], 'Longbridge Securities')
        self.assertNotIn(0, equal['ranked'].index)
        self.assertEqual(len(equal['top']), 10)
        self.assertEqual(len(equal['bottom']), 10)
        self.assertTrue(equal['ranked'].score.is_monotonic_decreasing)
        self.assertEqual(list(equal['top'].index), list(equal['upper'].index))
        self.assertEqual(list(equal['bottom'].index), list(equal['lower'].index))
        raw = equal['raw'].loc[10]
        self.assertAlmostEqual(raw.value, .525)
        self.assertAlmostEqual(raw.momentum, closes[10][60] / closes[10][0] - 1)
        self.assertAlmostEqual(raw.lowvol, -np.std(np.diff(closes[10]) / closes[10].values[:-1], ddof=1) * 252 ** .5)
        z = equal['ranked'].drop(columns='score')
        np.testing.assert_allclose(z.mean(), 0, atol=1e-12)
        np.testing.assert_allclose(z.std(), 1)
        np.testing.assert_allclose(equal['ranked'].score, z.mean(axis=1))
        self.assertTrue(multifactor(universe, closes, {'value': .2})['weights'].eq(.25).all())
        universe.loc[1, 'pe'] = np.nan
        universe.loc[4, 'pb'] = np.nan
        weighted = multifactor(universe, closes, dict(value=1, momentum=2, lowvol=-1, quality=0))
        self.assertEqual(set(weighted['missing']), {1, 4})
        np.testing.assert_allclose(weighted['weights'], [.25, .5, 0, -.25])
        self.assertEqual(len(weighted['upper']), 9)
        with self.assertRaises(ValueError):
            multifactor(universe, closes.iloc[-60:])


class Calendar(unittest.TestCase):
    def test_exchange_dates_holidays_months_weekdays_and_earnings_proxy(self):
        dates = pd.bdate_range('2019-01-01', periods=1260, tz='America/New_York') + pd.Timedelta(hours=16)
        dates = dates[~((dates.month == 12) & (dates.day == 25))]
        change = np.where(dates.month == 1, .02, np.where(dates.weekday == 2, -.005, .001))
        bars = [dict(time=t.isoformat(), close=float(np.exp(level))) for t, level in zip(dates, change.cumsum())]
        result = calendar_effects.seasonality(bars[::-1], 'America/New_York',
                                              [('2020-12-25', '2020-12-25'), ('2030-01-01', '2030-01-01')])
        self.assertEqual(len(result['month']), 12)
        self.assertEqual(len(result['year']), 5)
        self.assertEqual(len(result['weekday']), 5)
        jan = result['month'][1]
        self.assertTrue(jan['extreme'])
        self.assertAlmostEqual(jan['mean'], .02)
        self.assertEqual(jan['win'], 1)
        self.assertEqual(jan['sign'], 'positive')
        self.assertTrue(result['weekday'][2]['extreme'])
        before, after = result['holiday']['2020-12-25']
        self.assertEqual(before['observations'], 3)
        self.assertEqual(after['observations'], 3)
        self.assertAlmostEqual(after['mean'], (.001 + .001 - .005) / 3)
        self.assertIsNone(result['holiday']['2030-01-01'])
        self.assertGreater(result['earnings_proxy'][0]['mean'], result['earnings_proxy'][1]['mean'])
        sh = [{'time': '2026-01-0' + str(i) + 'T16:00:00Z', 'close': i} for i in range(4, 8)]
        cn = calendar_effects.seasonality(sh, 'Asia/Shanghai')
        self.assertNotIn('earnings_proxy', cn)
        self.assertEqual(list(cn['weekday']), [1, 2, 3])
        self.assertAlmostEqual(cn['weekday'][1]['mean'], np.log(5 / 4))

    def test_epoch_seconds_milliseconds_and_ambiguous_time(self):
        for multiplier in [1, 1000]:
            bars = [dict(time=(1700000000 + 86400 * i) * multiplier, close=10) for i in range(4)]
            report = calendar_effects.seasonality(bars, 'Asia/Shanghai')
            self.assertEqual(report['year'][2023]['observations'], 3)
            self.assertEqual(report['month'][11]['sign'], 'neutral')
            bars[0]['time'] = '2023-11-01 14:00'
            with self.assertRaises(ValueError):
                calendar_effects.seasonality(bars, 'Asia/Shanghai')
