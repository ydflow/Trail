import json
from pathlib import Path
import subprocess
import sys
import unittest

SCRIPTS = Path(__file__).resolve().parents[2] / 'skills/longbridge-technical/scripts'
sys.path.insert(0, str(SCRIPTS))
from charts import read_bars, true_ranges
from turtle_signal import analyze, exposure, liquidity, previous_result, render, volatility


def history(close=104):
    data = [dict(timestamp=1700000000 + i*86400, open=100, high=101, low=99, close=100,
                 volume=1_000_000, turnover=50_000_000) for i in range(60)]
    data[-1].update(high=max(101, close), low=min(99, close), close=close)
    return data


def payload(**kw):
    return dict({'symbol': '600519.SH', 'bars': history(), 'confirmedClose': True, 'currency': 'CNY',
                 'equity': 500_000, 'lastEntry': 100, 'shares': 100, 'inPool': True}, **kw)


class TurtleChecks(unittest.TestCase):
    def test_gaps_20_true_ranges_and_recursive_smoothing(self):
        data = history()
        data[20].update(open=105, high=106, low=104, close=105)
        bars = read_bars(data)
        tr = true_ranges(bars)
        self.assertEqual(tr[19:21], [6, 6])
        self.assertIsNone(volatility(bars[:20]))
        self.assertAlmostEqual(volatility(bars[:21]), (2 * 19 + 6) / 20)
        expected = sum(tr[:20]) / 20 * .95**(len(tr) - 20)
        expected += sum(v * .05 * .95**i for i, v in enumerate(reversed(tr[20:])))
        self.assertAlmostEqual(volatility(bars), expected)
        self.assertEqual(exposure(0, 500_000), {})

    def test_risk_sizing_truncates_and_models_long_short_symmetrically(self):
        for side in [-1, 1]:
            size = exposure(18.6, 500_000, 100, side, 536)
            self.assertEqual(size['unit'], 268)
            self.assertAlmostEqual(size['modeledRisk'], 9969.60)
            self.assertLess(size['modeledRisk'], 500_000 * .02)
            self.assertAlmostEqual(size['stop'], 100 - side * 37.2)
            self.assertAlmostEqual(size['increment'], 100 + side * 9.3)
            self.assertEqual(size['approxUnits'], 2)
        self.assertNotIn('unit', exposure(18.6, reference=100))
        self.assertNotIn('unit', analyze(payload(currency='USD'))['sizing'])
        self.assertNotIn('stop', analyze(payload(lastEntry=None))['sizing'])
        estimate = analyze(payload(lastEntry=None, averageCost=90))['sizing']
        self.assertTrue(estimate['estimatedBasis'])
        exact = analyze(payload(averageCost=90))['sizing']
        self.assertFalse(exact['estimatedBasis'])
        self.assertTrue(exact['atIncrement'])
        self.assertEqual(exact['stop'] - estimate['stop'], 10)

    def test_unit_caps_reserve_room_for_the_next_unit_and_preserve_unknowns(self):
        limits = dict(symbol=4, sector=6, direction=10, total=12)
        self.assertEqual(exposure(1)['limitsUnknown'], list(limits))
        self.assertEqual(exposure(1, used=limits)['overLimit'], list(limits))
        self.assertEqual(exposure(1, used={k: v-1 for k, v in limits.items()})['overLimit'], [])
        self.assertEqual(exposure(1, 1000, shares=31)['overLimit'], ['symbol'])
        with self.assertRaises(ValueError):
            exposure(1, used={'total': -1})

    def test_strict_20_55_entries_and_10_20_exits_exclude_today(self):
        for side, direction in [('long', 1), ('short', -1)]:
            for delta, expected in [(0, 0), (1, 0), (2, direction)]:
                checks = analyze(payload(bars=history(100 + direction * delta), side=side))['systems']
                self.assertEqual([c['breakout'] for c in checks.values()], [expected, expected])
                self.assertFalse(any(c['exit'] for c in checks.values()))
            for index, expected in [(-57, [direction, direction]), (-56, [direction, 0]),
                                    (-22, [direction, 0]), (-21, [0, 0])]:
                rows = history(100 + direction * 2)
                rows[index]['high' if direction == 1 else 'low'] = 100 + direction * 4
                checks = analyze(payload(bars=rows, side=side))['systems']
                self.assertEqual([c['breakout'] for c in checks.values()], expected)
            for index, expected in [(-22, [True, True]), (-21, [True, False]),
                                    (-12, [True, False]), (-11, [False, False])]:
                rows = history(100 - direction * 2)
                rows[index]['low' if direction == 1 else 'high'] = 100 - direction * 4
                checks = analyze(payload(bars=rows, side=side))['systems']
                self.assertEqual([c['exit'] for c in checks.values()], expected)

    def test_only_a_labeled_profitable_trade_supersedes_s1(self):
        win = dict(symbol='600519.SH', system='S1', side='long', entry=85, exit=90)
        for record, status in [(win, 'win'), (dict(win, side='short'), 'loss'), (dict(win, exit=85), 'flat'),
                               (dict(win, symbol='700.HK'), 'unchecked'), (dict(win, system='S2'), 'unchecked'),
                               (None, 'unchecked'), ('none', 'none')]:
            self.assertEqual(previous_result(record, '600519.SH'), status)
            report = analyze(payload(previous=record))
            self.assertEqual(report['systems']['S1']['skipped'], status == 'win')
            self.assertFalse(report['systems']['S2']['skipped'])
            self.assertEqual('未检查' in render(report), status == 'unchecked')
        self.assertFalse(analyze(payload(bars=history(100), previous=win))['systems']['S1']['skipped'])
        for system in ['S1', 'S2']:
            self.assertEqual(list(analyze(payload(system=system))['systems']), [system])

    def test_history_eligibility_and_regular_session_only(self):
        self.assertEqual(analyze(dict(mode='explain'))['status'], 'explain')
        for state in ('suspended', 'delisted'):
            self.assertEqual(analyze(dict(status=state))['status'], state)
        with self.assertRaises(ValueError):
            analyze(payload(confirmedClose=False))
        self.assertEqual(analyze(payload(bars=history()[:-1]))['status'], 'short history')
        rows = history()
        extras = [dict(rows[-1], close=1, session=s) for s in ['pre', 'post']]
        extras.append(dict(rows[-1], close=1, closed=False))
        self.assertEqual(analyze(payload(bars=rows + extras)), analyze(payload()))
        with self.assertRaises(ValueError):
            analyze(payload(symbol='FAKE.US\nsecret'))

    def test_liquidity_uses_market_units_and_keeps_warning_separate_from_breakouts(self):
        for code, value in [('SH', 50e6), ('SZ', 50e6), ('SG', 5e6), ('HK', 10e6), ('US', 1e6)]:
            key = 'volume' if code == 'US' else 'turnover'
            rows = history()
            for row in rows[-20:]:
                row[key] = value
            rows[-21][key] = 0
            self.assertFalse(liquidity(code, rows, True, None, 10)['low'])
            rows[-20][key] -= 1
            self.assertTrue(liquidity(code, rows, True, None, 10)['low'])
        rows = [dict(r, turnover=8_000_000) for r in history()]
        self.assertFalse(liquidity('SH', rows, True, 800, 100)['impact'])
        self.assertTrue(liquidity('SH', rows, True, 801, 100)['impact'])
        result = analyze(payload(bars=rows, inPool=False))
        self.assertEqual(result['liquidity'], dict(average=8e6, low=True, outside=True, impact=True))
        self.assertEqual(result['systems'], analyze(payload())['systems'])
        self.assertIn('警告', render(result).splitlines()[1])
        rows[-1].pop('turnover')
        self.assertIsNone(liquidity('SH', rows, None, 801, 100)['impact'])

    def test_market_cards_have_limits_timestamps_disclosures_and_no_instructions(self):
        for symbol, market, unit, prefix in [('600519.SH', 'A股', 'CNY', '¥'), ('000001.SZ', 'A股', 'CNY', '¥'),
                                            ('700.HK', '港股', 'HKD', 'HK$'), ('NVDA.US', '美股', 'USD', 'US$'),
                                            ('D05.SG', '新加坡股', 'SGD', 'S$')]:
            result = analyze(payload(symbol=symbol, currency=unit, bars=history(96), equity=1_200_000, inPool=False, used={'total': 12}))
            for brief, length in [(True, 300), (False, 1500)]:
                text = render(result, brief)
                self.assertLessEqual(len(text), length)
                self.assertTrue(text.startswith(market + ' ' + symbol))
                self.assertIn('收盘数据截至 2024-01-12 22:13 UTC', text)
                self.assertIn(prefix + '96.00', text)
                self.assertIn('真实波幅均值 ATR', text)
                self.assertIn('|---|---|', text)
                self.assertIn('1.0%', text)
                self.assertIn('不构成投资建议', text)
                self.assertIn('来源 输入样本', text)
                self.assertEqual(market == 'A股', 'T+1' in text)
                self.assertNotRegex(text, r'开空|做空|一定会|很有潜力|再等等|放宽|跳过止损|private-note-canary')
        self.assertIn('来源 Longbridge', render(analyze(payload(source='longbridge'))))
        for state in ('explain', 'delisted', 'suspended', 'short history'):
            self.assertIn('不构成投资建议', render(dict(status=state)))

    def test_cli_rejects_mixed_output_and_never_echoes_unknown_fields(self):
        def call(raw):
            return subprocess.run([sys.executable, '-B', '-X', 'utf8', SCRIPTS / 'turtle_signal.py', '--brief'],
                                  input=raw, capture_output=True, encoding='utf8', timeout=10)
        raw = json.dumps(payload(systemPrompt='private-note-canary'))
        result = call(raw)
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertIn('600519.SH', result.stdout)
        self.assertNotIn('private-note-canary', result.stdout)
        for invalid in ['', raw + '\nwarning', json.dumps(payload(bars=[])) + ' extra']:
            result = call(invalid)
            self.assertNotEqual(result.returncode, 0)
            self.assertEqual(result.stdout, '')
            self.assertNotIn('private-note-canary', result.stderr)
            self.assertNotIn('Traceback', result.stderr)
