from pathlib import Path
import sys
import unittest
from types import SimpleNamespace
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / 'skills/longbridge-technical/scripts'))
from charts import Bar
from structure import chan, structure


def sequence(prices):
    return [Bar(i+1, p - .1 if i % 2 else p + .1, p + .25, p - .25, p, 100) for i, p in enumerate(prices)]


class StructureCheck(unittest.TestCase):
    def test_invalid_center_is_not_reported(self):
        engine = SimpleNamespace(fx_list=[], finished_bis=[], zs_list=[SimpleNamespace(is_valid=lambda: False)])
        api = SimpleNamespace(CZSC=lambda raw: engine, Freq=SimpleNamespace(D='D'), RawBar=lambda **kwargs: kwargs)
        data = sequence([10, 11, 10])
        with patch.dict(sys.modules, {'czsc': api}):
            self.assertEqual(chan([dict(symbol='600519.SH', amount=100)] * len(data), data)['centers'], [])

    def test_close_breaks_once_and_reversal_takes_last_opposite_candle(self):
        values = [10] * 42 + [10, 12, 9, 13, 14, 10, 11, 8]
        bars = sequence(values)
        result = structure(bars)
        self.assertEqual(result['breaks'], [
            dict(index=45, direction=1, price=12.25, kind='BOS', orderBlock=44),
            dict(index=49, direction=-1, price=9.75, kind='ChoCH', orderBlock=47),
        ])
        reverse = structure(sequence([30 - p for p in values]))['breaks']
        self.assertEqual([e['direction'] for e in reverse], [-1, 1])
        self.assertEqual([e['kind'] for e in reverse], ['BOS', 'ChoCH'])
        bars[-1] = bars[-1]._replace(close=9.75, open=9.75, high=9.8)
        self.assertEqual(len(structure(bars)['breaks']), 1)

    def test_gaps_need_three_candles_and_strict_separation(self):
        bars = sequence([10] * 47 + [12, 10.5, 9])
        with self.assertRaises(ValueError):
            structure(bars[1:])
        self.assertEqual(structure(bars)['gaps'], [(47, 1, 10.25, 11.75), (49, -1, 9.25, 11.75)])

    def test_no_czsc_or_missing_turnover_yields_only_local_fractals(self):
        bars = sequence([10, 12, 9, 13, 10])
        rows = [dict(symbol='600519.SH', turnover=1000)] * len(bars)
        with patch.dict(sys.modules, {'czsc': None, 'smartmoneyconcepts': None}):
            self.assertEqual(chan(rows, bars), dict(reason='czsc unavailable', localFractals=[
                (1, 'high', 12.25), (2, 'low', 8.75), (3, 'high', 13.25),
            ], strokes=None, centers=None, segments=None))
            self.assertEqual(chan([{}] * len(bars), bars)['reason'], 'missing symbol or turnover')
            self.assertEqual(structure(sequence([10] * 50)), dict(breaks=[], gaps=[]))
