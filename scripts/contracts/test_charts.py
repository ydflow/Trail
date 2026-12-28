import json
import math
import re
from pathlib import Path
import subprocess
import sys
import unittest

ROOT = Path(__file__).resolve().parents[2]
SCRIPTS = ROOT / 'skills/longbridge-technical/scripts'
sys.path.insert(0, str(SCRIPTS))
import charts


def bars(*rows):
    return [charts.Bar(i, *row, 100) for i, row in enumerate(rows, 1)]


def sample():
    raw = [dict(timestamp=1710000000 + i * 86400, open='105', high='108', low='105', close='106', volume='100')
           for i in range(200)]
    for index, high, low in [(-60, 120, 88), (-45, 118, 90), (-27, 112, 102),
                             (-16, 116, 92), (-10, 114, 92), (-3, 114, 104)]:
        raw[index].update(high=str(high), low=str(low))
    raw[-1]['close'] = '105.5'
    return raw


def run_mode(mode, raw):
    return subprocess.run([sys.executable, '-B', SCRIPTS / 'charts.py', mode], text=True, input=raw,
                          capture_output=True, timeout=10)


class TechnicalCharts(unittest.TestCase):
    def test_shipped_analysis_inputs_and_offline_modes(self):
        modes = {'candlestick': 'charts.py candles', 'technical': 'charts.py indicators',
                 'ichimoku': 'charts.py cloud', 'smc': 'structure.py smc', 'chanlun': 'structure.py chan'}
        for name, mode in modes.items():
            with self.subTest(name=name):
                page = (SCRIPTS.parent / 'references' / (name + '.md')).read_text(encoding='utf8')
                self.assertIn('scripts/' + mode, page)
                self.assertTrue((SCRIPTS / mode.split()[0]).is_file())
                count = 300 if name == 'chanlun' else 200
                self.assertRegex(page, rf'longbridge kline <SYMBOL> --period day --count {count} --format json\b')
                self.assertNotIn('smartmoneyconcepts', page)
                self.assertFalse(re.search(r'pip install|\x60{3}python', page))

    def test_blind_ichimoku_case_from_200_raw_bars(self):
        cases = json.loads((ROOT / 'scripts/eval/skill-cases.json').read_text(encoding='utf8'))
        key = next(case['expected'] for case in cases if case['id'] == 'longbridge-technical')
        result = run_mode('cloud', json.dumps(sample()))
        self.assertEqual(result.returncode, 0, result.stderr)
        actual = json.loads(result.stdout)
        self.assertTrue(actual['canPlotBothToday'])
        short = charts.cloud(charts.read_bars(sample()[-60:]))
        actual['canPlotBothToday'] = short['canPlotBothToday']
        self.assertEqual({k: actual[k] for k in key}, key)
        self.assertIsNone(short['priceVsCloud'])
        self.assertIsNone(short['score'])

    def test_cloud_displacement_partial_windows_and_equalities(self):
        flat = bars(*[(10, 11, 9, 10)] * 78)
        with self.assertRaises(ValueError):
            charts.cloud(flat[:51])
        for count in [52, 60, 77]:
            self.assertIsNone(charts.cloud(flat[:count])['spanB'])
        result = charts.cloud(flat)
        self.assertEqual((result['spanB'], result['tkCross'], result['lagVsClose'], result['score']),
                         (10, 'none', 'equal', 0))
        falling = charts.read_bars(sample())
        inverse = [charts.Bar(b.time, 210-b.open, 210-b.low, 210-b.high, 210-b.close, 100) for b in falling]
        self.assertEqual(charts.cloud(inverse)['tkCross'], 'down')
        self.assertEqual(charts.cloud(inverse)['lagVsClose'], 'above')
        for close, expected in [(9, 'below'), (10, 'inside'), (11, 'above')]:
            self.assertEqual(charts.cloud([*flat[:-1], flat[-1]._replace(close=close)])['priceVsCloud'], expected)

    def test_patterns_count_each_match_once_and_order_latest_five(self):
        result = charts.candles(bars((12, 13, 9, 10), (9, 15, 8, 13)))
        self.assertEqual((result['score'], result['count'], result['bias']), (2, 1, 1))
        many = charts.candles(bars(*[(i, i+1, i, i+1) for i in range(2, 10)]))
        self.assertEqual((len(many['recent']), many['count'], many['score']), (5, 10, 15))
        self.assertEqual([r['time'] for r in many['recent']], [8, 8, 7, 7, 6])

    def test_all_fifteen_pattern_branches(self):
        cases = {
            'Doji': [(10, 11, 9, 10)],
            'Hammer': [(11, 12, 7, 12)],
            'Hanging Man': [(8, 10, 7, 9), (11, 12, 7, 12)],
            'Shooting Star': [(8, 10, 7, 9), (10, 15, 10, 11)],
            'Inverted Hammer': [(10, 15, 10, 11)],
            'Bullish Marubozu': [(8, 9, 8, 9)],
            'Bearish Marubozu': [(9, 9, 8, 8)],
            'Bullish Engulfing': [(12, 13, 9, 10), (9, 15, 8, 13)],
            'Bearish Engulfing': [(10, 13, 9, 12), (13, 14, 8, 9)],
            'Piercing Line': [(14, 15, 9, 10), (8, 14, 7, 13)],
            'Dark Cloud Cover': [(10, 15, 9, 14), (16, 17, 10, 11)],
            'Morning Star': [(14, 15, 9, 10), (10, 11, 9, 10), (10, 14, 9, 13)],
            'Evening Star': [(10, 15, 9, 14), (14, 15, 13, 14), (14, 15, 10, 11)],
            'Three White Soldiers': [(8, 10, 7, 9), (9, 11, 8, 10), (10, 12, 9, 11)],
            'Three Black Crows': [(11, 12, 9, 10), (10, 11, 8, 9), (9, 10, 7, 8)],
        }
        for name, series in cases.items():
            with self.subTest(name=name):
                result = charts.candles(bars(*series))
                self.assertIn(name, [event['name'] for event in result['recent']])

    def test_all_seven_votes_handle_flat_and_trending_prices(self):
        flat = bars(*[(10, 10, 10, 10)] * 200)
        with self.assertRaises(ValueError):
            charts.indicators(flat[:-1])
        result = charts.indicators(flat)
        self.assertEqual(len(result['votes']), 7)
        self.assertEqual(set(result['votes'].values()), {0})
        self.assertEqual((result['rsi'], result['j'], result['adx']), (50, 50, 0))
        for direction in (-1, 1):
            data = bars(*[(n, n+1, n-1, n) for n in range(300, 300 + direction * 200, direction)])
            result = charts.indicators(data)
            for key in ['ADX', 'EMA_cross', 'OBV']:
                self.assertEqual(result['votes'][key], direction)
            self.assertEqual(result['votes']['RSI'], -direction)
            self.assertEqual(result['votes']['KDJ'], -direction)
            for size in [20, 50]:
                self.assertAlmostEqual(result['averages'][size]['level'], data[-1].close - direction * (size-1)/2)
                self.assertEqual(result['averages'][size]['slope'], direction)
        series = [300 + math.sin(i / 10) for i in range(200)]
        self.assertAlmostEqual(charts.momentum(series)[0][-1], self.exp(series, 12) - self.exp(series, 26))

    @staticmethod
    def exp(x, n):
        decay = 1 - 2 / (n + 1)
        return x[0] * decay**(len(x)-1) + sum(v * (1-decay) * decay**i for i, v in enumerate(reversed(x[1:])))

    def test_ohlcv_rejects_dirty_input_and_suppresses_stderr_echo(self):
        row = sample()[0]
        self.assertEqual(charts.read_bars([{**row, 'timestamp': row['timestamp'] * 1000}])[0].time, row['timestamp'])
        for data in [[], [row] * 2, [row, dict(row, timestamp=1)], [dict(row, volume=-1)],
                     [dict(row, close='nan')], [dict(row, high=False)], [dict(row, low=111)],
                     [dict(row, symbol='A.US'), dict(row, symbol='B.US', timestamp=row['timestamp'] + 1)]]:
            with self.assertRaises(ValueError):
                charts.read_bars(data)
        for body in ['', 'synthetic-private-detail', '[]\nsynthetic-private-detail', '{}']:
            result = run_mode('candles', body)
            self.assertNotEqual(result.returncode, 0)
            self.assertEqual(result.stdout, '')
            self.assertNotIn('synthetic-private-detail', result.stderr)
            self.assertNotIn('Traceback', result.stderr)
