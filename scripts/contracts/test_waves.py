from pathlib import Path
import sys
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / 'skills/longbridge-technical/scripts'))
from charts import Bar
from waves import analyze, correction, divergence, harmonic, impulse, swings, wave_flags


def bars(prices):
    return [Bar(i, v, v, v, v, 100 + i) for i, v in enumerate(prices, 1)]


class WaveChecks(unittest.TestCase):
    def test_strict_five_percent_extreme_merge_and_past_only_confirmations(self):
        history = bars([100, 105, 106, 109, 110, 105, 104, 102, 101, 107, 120, 115, 108, 101, 110])
        expected = [(0, 100, 2), (4, 110, 6), (8, 101, 9), (10, 120, 12), (13, 101, 14)]
        self.assertEqual(swings(history), expected)
        for i in range(1, len(history)+1):
            self.assertEqual(swings(history[:i]), [p for p in expected if p[-1] < i])
        self.assertEqual(swings(bars([100, 95])), [])
        self.assertEqual(swings(bars([100, 94, 110])), [(0, 100, 1), (1, 94, 2)])
        self.assertEqual(swings(bars([100, 105, 94]), .2), [])
        with self.assertRaises(ValueError):
            swings(history, 0)
        for size in (10, 13, 15):
            sample = bars([100] * 19 + [98] + [b.close for b in history[:size]])
            self.assertEqual(len(analyze(sample)['volume']), len(swings(sample))-1)

    def test_impulse_rules_are_distinct_from_fibonacci_guidance(self):
        values = [100, 110, 105, 125, 120, 130]
        for points in (values, [240-x for x in values]):
            self.assertEqual(impulse(points), dict(w2=True, w3=True, w4=True, w5=True))
        self.assertIsNone(impulse([100, 110, 99, 125, 120, 130]))   # 2 exceeds 1
        self.assertIsNone(impulse([100, 110, 105, 125, 110, 120]))  # 4 touches 1
        self.assertIsNone(impulse([100, 110, 108, 116, 114, 124]))  # 3 is shortest
        self.assertIsNone(impulse([100, 110, 110, 120, 115, 130]))
        self.assertEqual(impulse([100, 110, 109, 120, 118, 122]), dict(w2=False, w3=False, w4=False, w5=False))
        self.assertTrue(impulse([100, 110, 100, 118, 113, 121])['w5'])
        self.assertTrue(impulse([100, 110, 105, 121.18, 116, 128])['w3'])
        self.assertTrue(impulse([100, 110, 105, 121.18, 116, 128])['w5'])

    def test_abc_retracement_and_extension_boundaries(self):
        for b, c in [(3.82, 8), (7.86, 12)]:
            self.assertEqual(correction([120, 110, 110+b, 110+b-c]), dict(b=True, c=True))
        self.assertEqual(correction([120, 110, 118, 105]), dict(b=False, c=False))
        self.assertIsNone(correction([120, 110, 110, 95]))

    def test_harmonic_ratios_and_intersecting_zones_in_both_directions(self):
        for name, ab, bc, ad in [('Gartley', .618, .5, .786), ('Bat', .45, .8, .886),
                                 ('Butterfly', .786, .7, 1.272), ('Crab', .5, .88, 1.618)]:
            points = [100, 200, 200-100*ab, 200-100*ab*(1-bc), 200-100*ad]
            for values in (points, [300-p for p in points]):
                with self.subTest(name=name, values=values):
                    result = harmonic(values)
                    self.assertEqual(list(result['matches']), [name])
                    for got, wanted in zip(result['ratios'], [ab, bc, (ad-ab+ab*bc)/(ab*bc), ad]):
                        self.assertAlmostEqual(got, wanted)
                    lo, hi = result['matches'][name]['zone']
                    self.assertTrue(lo <= values[-1] <= hi)
                    self.assertEqual(len(result['matches'][name]['ranges']), 4)
        self.assertIsNone(harmonic([10] * 5))
        self.assertEqual(harmonic([100, 200, 110, 190, 20])['matches'], {})

    def test_oscillator_divergences_do_not_peek_at_later_bars(self):
        self.assertEqual(wave_flags('fifth-peak', {'macd': True}, []), ['bearish divergence'])
        self.assertEqual(wave_flags('c-trough', {'rsi': True}, []), ['bullish divergence'])
        self.assertEqual(wave_flags('third', {}, [100, 90, 105]), ['third-wave volume expansion'])
        self.assertEqual(wave_flags('third', {}, [100, 90, 100]), [])
        prices = [100 + i for i in range(24)] + [112] * 15 + [125]
        for data, side in [(prices, 'peak'), ([300-p for p in prices], 'trough')]:
            for future in ([], [500, 1, 1000] * 20):
                self.assertEqual(divergence(bars(data + future), 23, 39, side), dict(macd=True, rsi=True))
        self.assertEqual(divergence(bars([100] * 40), 23, 39, 'peak'), dict(macd=False, rsi=False))
        with self.assertRaises(ValueError):
            divergence(bars(prices), 39, 23, 'trough')
