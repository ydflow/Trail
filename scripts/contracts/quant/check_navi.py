"""Compile and replay the actual bundled indicator, with no Longbridge account or server."""
import json
from math import isclose
from pathlib import Path
import re
import subprocess
import sys
import tempfile


def replay(cli: Path, source: str, length: int):
    prices = [100 + i + i % 3 * 3 for i in range(90)]
    symbol = 'SHSE:600519'
    payload = {'type': 'bar', 'symbol': symbol, 'timeframe': 'D',
               'data': [dict(time=1700006400000 + 86400000 * i, open=c, high=c + 1, low=c - 1, close=c)
                        for i, c in enumerate(prices)]}
    with tempfile.TemporaryDirectory() as tmp:
        script = Path(tmp) / 'rsi.nv'
        script.write_text(source, encoding='utf8')
        subprocess.run([cli, 'check', script], check=True, cwd=tmp, timeout=15)
        flags = [] if length == 14 else ['--input', f'0={length}']
        process = subprocess.run(
            [cli, 'run', script, '--symbol', symbol, '--bars', 'all', *flags], cwd=tmp, timeout=15,
            input=json.dumps(payload) + '\n', check=True, stdout=subprocess.PIPE, text=True, encoding='utf8')
    events = [json.loads(line) for line in process.stdout.splitlines()]
    bars = [e for e in events if e['type'] == 'bar']
    if len(bars) != len(prices) or events[-1]['type'] != 'done' or events[-1]['bars'] != len(prices):
        raise ValueError('Incomplete chart replay')
    gain = loss = 0
    for i, bar in enumerate(bars):
        actual = bar['values']
        if bar['index'] != i or actual['OB'] != 70 or actual['OS'] != 30:
            raise ValueError(f'Unexpected plot at {i}')
        if i == 0:
            if actual['RSI'] is not None:
                raise ValueError('Unexpected initial RSI')
            continue
        delta = prices[i] - prices[i - 1]
        gain = gain * (1 - 1 / length) + max(delta, 0)
        loss = loss * (1 - 1 / length) + max(-delta, 0)
        if not isclose(actual['RSI'], 100 * gain / (gain + loss), abs_tol=1e-7):
            raise ValueError(f'Unexpected RSI at {i}')
    print(f'RSI({length}): {len(bars)} bars checked')


if __name__ == '__main__':
    ref = Path(__file__).resolve().parents[3] / 'skills/longbridge-quant/references/quant-cli.md'
    fence = chr(96) * 3
    source, = re.findall(rf'^{fence}nv\n(.*?)^{fence}', ref.read_text(encoding='utf8'), re.M | re.S)
    for period in (14, 7):
        replay(Path(sys.argv[1]).resolve(), source, period)
