import json
import math
from pathlib import Path
import subprocess
import sys
import unittest

import pandas as pd

SCRIPTS = Path(__file__).resolve().parents[3] / 'skills/longbridge-technical/scripts'
sys.path.insert(0, str(SCRIPTS))
import charts


def samples():
    for i in range(300):
        mid = 20 + math.sin(i/3) * 4
        yield dict(symbol='600519.SH', timestamp=1735689600 + i * 86400, open=mid, close=mid+.1,
                   low=mid-.2, high=mid+.3, volume=100, turnover=mid*100)


class PackageIndicators(unittest.TestCase):
    def test_real_czsc_daily_raw_bars_and_confirmed_structures(self):
        data = list(samples())
        result = subprocess.run([sys.executable, '-B', SCRIPTS / 'structure.py', 'chan'], text=True,
                                input=json.dumps(data), capture_output=True, timeout=60)
        self.assertEqual(result.returncode, 0, result.stderr)
        obj = json.loads(result.stdout)
        self.assertEqual(len(obj['fractals']), 31)
        self.assertEqual(len(obj['strokes']), 30)
        self.assertEqual(len(obj['centers']), 1)
        self.assertIsNone(obj['segments'])
        self.assertTrue(all(low < high and start < end for key in ('strokes', 'centers')
                            for start, end, low, high in obj[key]))

    def test_pandas_reference_macd_rsi_bands_and_moving_averages(self):
        data = list(samples())
        result = charts.indicators(charts.read_bars(data))
        c = pd.DataFrame(data).close
        line = c.ewm(span=12, adjust=False).mean() - c.ewm(span=26, adjust=False).mean()
        signal = line.ewm(span=9, adjust=False).mean()
        self.assertAlmostEqual(result['macd'], line.iloc[-1])
        self.assertAlmostEqual(result['signal'], signal.iloc[-1])
        self.assertAlmostEqual(result['histogram'], line.iloc[-1] - signal.iloc[-1])
        gains = c.diff().clip(lower=0).ewm(alpha=1/14, adjust=False).mean()
        losses = (-c.diff()).clip(lower=0).ewm(alpha=1/14, adjust=False).mean()
        self.assertAlmostEqual(result['rsi'], 100 - 100 / (1 + gains.iloc[-1]/losses.iloc[-1]))
        for n in [20, 50]:
            average = c.rolling(n).mean()
            self.assertAlmostEqual(result['averages'][n]['level'], average.iloc[-1])
            self.assertAlmostEqual(result['averages'][n]['slope'], average.diff().iloc[-1])
        for limit, sign in zip(result['bands'], [-1, 1]):
            self.assertAlmostEqual(limit, (c.rolling(20).mean() + sign*2*c.rolling(20).std()).iloc[-1])
