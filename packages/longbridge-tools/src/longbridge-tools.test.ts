import { afterEach, beforeEach, describe, expect, it, mock, spyOn } from 'bun:test';
import { QuoteQueue } from './quote-queue.ts';
import { LongBridgeError } from './errors.ts';

type ExecaResult = { stdout: string };
type ExecaHandler = (
  command: string,
  args: string[],
  options?: Record<string, unknown>
) => Promise<ExecaResult>;

let execaHandler: ExecaHandler = async () => ({ stdout: '' });

const execaMock = mock((command: string, args: string[], options?: Record<string, unknown>) =>
  execaHandler(command, args, options)
);

mock.module('execa', () => ({
  execa: execaMock,
}));

const tools = await import('./index');
const {
  executeLongBridge,
  getLongBridgeStatus,
  getKline,
  getPortfolio,
  getQuote,
  parseCalcIndexResponse,
  parseKlineResponse,
  parseMarketStatusResponse,
  parseNewsResponse,
  parseQuoteResponse,
  parseStaticInfoResponse,
} = tools;

const quoteJson = JSON.stringify({
  symbol: 'AAPL.US',
  last_price: 195.5,
  change: 1.25,
  change_ratio: 0.0064,
  volume: 123456,
  timestamp: 1710000000,
  high: 198,
  low: 193,
  open: 194,
  prev_close: 194.25,
});

const longBridgeQuoteArrayJson = JSON.stringify([
  {
    symbol: 'AAPL.US',
    last: '276.830',
    high: '280.630',
    low: '274.860',
    open: '279.655',
    prev_close: '280.140',
    volume: 46668401,
    timestamp: '2026-05-05 12:36:35',
  },
]);

const portfolioJson = JSON.stringify({
  overview: {
    total_asset: '23353.35',
    market_cap: '16309.36',
    total_cash: '7043.99',
    total_pl: '3871.06',
    total_today_pl: '255.33',
    risk_level: 0,
    currency: 'USD',
  },
  market_accounts: {
    US: {
      market: 'US',
      currency: 'USD',
      net_assets: '0',
      market_value: '12273.410',
      pl: '3826.715',
      today_pl: '0',
      balance: '0',
      frozen_cash: '0',
      withdraw_cash: '0',
      max_buy_limit: '0',
    },
  },
  holdings: [
    {
      symbol: 'TSLA.US',
      name: 'Tesla',
      currency: 'USD',
      quantity: '1',
      available_quantity: '1',
      cost_price: '-52.920',
      market_value: '341.510',
      market_value_usd: '341.510',
      market_price: '341.510',
      prev_close: '327.510',
    },
  ],
  cash_balances: [],
});

const klineJson = JSON.stringify([
  {
    symbol: 'AAPL.US',
    timestamp: 1710000000,
    open: 190,
    high: 200,
    low: 180,
    close: 195,
    volume: 12345,
  },
]);

const longBridgeKlineJson = JSON.stringify([
  {
    close: '278.780',
    high: '279.750',
    low: '276.440',
    open: '277.750',
    time: '2025-12-10 05:00:00',
    turnover: '9200505094.000',
    volume: '33038318',
  },
]);

let restoreQueue: () => void;
beforeEach(() => {
  // Exact CLI timeout assertions must not inherit a previous test's rolling rate limit.
  const run = QuoteQueue.prototype.run.bind(new QuoteQueue());
  const queue = spyOn(QuoteQueue.prototype, 'run').mockImplementation(run);
  restoreQueue = () => queue.mockRestore();
  execaMock.mockClear();
  execaHandler = async () => ({ stdout: '' });
});

afterEach(() => restoreQueue());

describe('LongBridge command execution', () => {
  it('rejects non-argv input before execa can treat it as options', async () => {
    for (const args of ['quote 600519.SH', { shell: true }, ['quote', 600519]]) {
      // @ts-expect-error Exercise the public entry point from an untyped caller.
      await expect(executeLongBridge(args)).rejects.toMatchObject({ code: 'INVALID_ARGUMENT' });
    }
    expect(execaMock).not.toHaveBeenCalled();
  });

  it('passes each A-share symbol as a distinct argument with no shell', async () => {
    const symbols = ['600519.SH', '000001.SZ'];
    execaHandler = async () => ({ stdout: '[]' });
    await tools.getQuotes(symbols);
    expect(execaMock).toHaveBeenCalledWith('longbridge', ['quote', ...symbols, '--format', 'json'], {
      timeout: 30000, shell: false,
    });
  });

  it('passes quote command arguments as an execa args array', async () => {
    execaHandler = async () => ({ stdout: quoteJson });

    await getQuote('AAPL.US');

    expect(execaMock).toHaveBeenCalledWith('longbridge', ['quote', 'AAPL.US', '--format', 'json'], {
      timeout: 30000, shell: false,
    });
  });

  it('passes portfolio command arguments as an execa args array', async () => {
    execaHandler = async () => ({ stdout: portfolioJson });

    await getPortfolio();

    expect(execaMock).toHaveBeenCalledWith('longbridge', ['portfolio', '--format', 'json'], {
      timeout: 30000, shell: false,
    });
  });

  it('asks for the full daily history beyond the CLI default and preserves shorter provider histories', async () => {
    execaHandler = async (_, args) => {
      const index = args.indexOf('--count');
      const n = Math.min(270, index === -1 ? 100 : Number(args[index + 1]));
      return { stdout: JSON.stringify(Array.from({ length: n }, (_, i) => ({
        timestamp: 1700000000 + i * 86400, open: 10, high: 11, low: 9, close: 10, volume: 10,
      }))) };
    };
    for (const [limit, size] of [[252, 252], [253, 253], [500, 270]]) {
      const data = await getKline({ symbol: '600519.SH', period: '1d', limit });
      expect(data).toHaveLength(size);
      expect(data.at(-1)?.symbol).toBe('600519.SH');
    }
  });

  it('routes paired epoch dates through history and uses the supported weekly spelling', async () => {
    execaHandler = async () => ({ stdout: klineJson });
    await getKline({ symbol: '600519.SH', period: '1w', limit: 10,
      start: Date.parse('2026-02-01T16:00Z') / 1000, end: Date.parse('2026-03-01T16:00Z') / 1000 });
    expect(execaMock).toHaveBeenCalledWith('longbridge', ['kline', 'history', '600519.SH', '--period', 'week',
      '--start', '2026-02-02', '--end', '2026-03-02', '--format', 'json'], { timeout: 30000, shell: false });
    await getKline({ symbol: 'AAPL.US', start: Date.parse('2026-06-02T00:00Z'),
      end: Date.parse('2026-06-04T00:00Z') });
    expect(execaMock).toHaveBeenCalledWith('longbridge', ['kline', 'history', 'AAPL.US', '--period', '1d',
      '--start', '2026-06-01', '--end', '2026-06-03', '--format', 'json'], expect.any(Object));
  });

  it('rejects partial, reversed or impossible date ranges and invalid candle counts before the CLI', async () => {
    for (const invalid of [{ start: 1 }, { end: 1 }, { start: 5, end: 1 }, { start: NaN, end: 10 },
      { start: 1, end: Infinity }, { limit: NaN }, { limit: 0 }, { limit: 5.2 }]) {
      await expect(getKline({ symbol: '600519.SH', ...invalid })).rejects.toMatchObject({ code: 'INVALID_ARGUMENT' });
    }
    expect(execaMock).not.toHaveBeenCalled();
  });

  it('uses the supported count flag instead of an unsupported limit argument', async () => {
    execaHandler = async () => ({ stdout: klineJson });

    await getKline({ symbol: 'AAPL.US', period: '1d', limit: 5 });

    expect(execaMock).toHaveBeenCalledWith('longbridge', ['kline', 'AAPL.US', '--period', '1d', '--count', '5', '--format', 'json'], {
      timeout: 30000, shell: false,
    });
  });
});

describe('LongBridge errors', () => {
  for (const [name, call] of Object.entries({
    getKline: (symbol: string) => getKline({ symbol }),
    getQuotes: (symbol: string) => tools.getQuotes(['600519.SH', symbol]),
    getIntraday: tools.getIntraday,
    getCalcIndex: tools.getCalcIndex,
    getStaticInfo: tools.getStaticInfo,
    getNews: tools.getNews,
    getCapitalFlow: tools.getCapitalFlow,
    getTrades: tools.getTrades,
    getDividends: tools.getDividends,
    getEpsForecasts: tools.getEpsForecasts,
    getInstitutionRating: tools.getInstitutionRating,
    getFinancialReport: tools.getFinancialReport,
  })) {
    it(`${name} rejects invalid symbols before invoking the CLI`, async () => {
      await expect(call('--format')).rejects.toMatchObject({ code: 'INVALID_SYMBOL' });
      expect(execaMock).not.toHaveBeenCalled();
    });
  }

  it('normalizes invalid symbols into LongBridgeError', async () => {
    await expect(getQuote('AAPL; rm -rf /')).rejects.toMatchObject({
      name: 'LongBridgeError',
      code: 'INVALID_SYMBOL',
    });
    expect(execaMock).not.toHaveBeenCalled();
  });

  it('normalizes not installed failures', async () => {
    execaHandler = async () => {
      throw Object.assign(new Error('spawn longbridge ENOENT'), { code: 'ENOENT' });
    };

    await expect(executeLongBridge(['quote', 'AAPL.US'])).rejects.toMatchObject({
      name: 'LongBridgeError',
      code: 'LONGBRIDGE_NOT_INSTALLED',
    });
  });

  it('normalizes timeout failures', async () => {
    execaHandler = async () => {
      throw Object.assign(new Error('timed out'), { timedOut: true });
    };

    await expect(executeLongBridge(['quote', 'AAPL.US'])).rejects.toMatchObject({
      name: 'LongBridgeError',
      code: 'LONGBRIDGE_TIMEOUT',
    });
  });

  it('normalizes not authenticated failures', async () => {
    execaHandler = async () => {
      throw Object.assign(new Error('Command failed'), {
        stderr: 'not authenticated, please login',
      });
    };

    await expect(executeLongBridge(['portfolio', '--format', 'json'])).rejects.toMatchObject({
      name: 'LongBridgeError',
      code: 'LONGBRIDGE_NOT_AUTHED',
    });
  });

  it('normalizes OAuth authentication failures', async () => {
    execaHandler = async () => {
      throw Object.assign(new Error('Command failed'), {
        stderr: 'Authentication failed: OAuth failed: failed to bind callback server on port 60355',
      });
    };

    await expect(executeLongBridge(['quote', 'AAPL.US', '--format', 'json'])).rejects.toMatchObject({
      name: 'LongBridgeError',
      code: 'LONGBRIDGE_NOT_AUTHED',
    });
  });

  it('normalizes LongBridge rate limit failures', async () => {
    execaHandler = async () => {
      throw Object.assign(new Error('Command failed'), {
        stderr: 'Error: API error (code 429002): api request is limited, please slow down request frequency',
      });
    };

    await expect(executeLongBridge(['quote', 'AAPL.US', '--format', 'json'])).rejects.toMatchObject({
      name: 'LongBridgeError',
      code: 'LONGBRIDGE_RATE_LIMITED',
    });
  });

  it('normalizes parse failures', () => {
    expect(() => parseQuoteResponse('not json')).toThrow(LongBridgeError);
    try {
      parseQuoteResponse('not json');
    } catch (error) {
      expect(error).toMatchObject({
        name: 'LongBridgeError',
        code: 'LONGBRIDGE_PARSE_FAILURE',
      });
    }
  });

  it('never leaks raw CLI output into parse-failure messages (spec §64 blocker #1)', () => {
    const garbage = '<html><body>rate limited \u00b7 <script>window.x=1</script></body></html>';
    for (const parse of [
      () => parseQuoteResponse(garbage),
      () => parseKlineResponse(garbage),
      () => parseNewsResponse(garbage),
      () => parseStaticInfoResponse(garbage),
      () => parseCalcIndexResponse(garbage),
      () => parseMarketStatusResponse(garbage),
    ]) {
      try {
        parse();
        expect.unreachable?.('expected a parse failure');
      } catch (error) {
        const lbError = error as LongBridgeError;
        expect(lbError).toBeInstanceOf(LongBridgeError);
        expect(lbError.code).toBe('LONGBRIDGE_PARSE_FAILURE');
        expect(lbError.message).not.toContain('rate limited');
        expect(lbError.message).not.toContain('<html>');
        expect(lbError.debug).toContain('rate limited');
      }
    }
  });
});

describe('LongBridge parsing', () => {
  it('parses LongBridge quote array responses with string prices', () => {
    expect(parseQuoteResponse(longBridgeQuoteArrayJson)).toMatchObject({
      symbol: 'AAPL.US',
      lastPrice: 276.83,
      prevClose: 280.14,
      high: 280.63,
      low: 274.86,
      open: 279.655,
      volume: 46668401,
    });
  });

  it('parses LongBridge kline array responses with string prices', async () => {
    execaHandler = async () => ({ stdout: longBridgeKlineJson });

    await expect(getKline({ symbol: 'AAPL.US', period: '1d', limit: 1 })).resolves.toEqual([
      expect.objectContaining({
        symbol: 'AAPL.US',
        open: 277.75,
        high: 279.75,
        low: 276.44,
        close: 278.78,
        volume: 33038318,
      }),
    ]);
  });
});

describe('LongBridge status', () => {
  it('reports available when the CLI is installed and auth check succeeds', async () => {
    execaHandler = async (_command, args) => {
      if (args[0] === '--version') return { stdout: 'longbridge 1.0.0' };
      if (args[0] === 'quote') return { stdout: longBridgeQuoteArrayJson };
      throw new Error(`Unexpected args: ${args.join(' ')}`);
    };

    await expect(getLongBridgeStatus()).resolves.toEqual({
      installed: true,
      authed: true,
      available: true,
      status: 'available',
    });
    expect(execaMock).toHaveBeenNthCalledWith(1, 'longbridge', ['--version'], { timeout: 5000, shell: false });
    expect(execaMock).toHaveBeenNthCalledWith(2, 'longbridge', ['quote', '600519.SH', '--format', 'json'], {
      timeout: 5000, shell: false,
    });
  });

  it('reports not installed without running the auth check', async () => {
    execaHandler = async () => {
      throw Object.assign(new Error('spawn longbridge ENOENT'), { code: 'ENOENT' });
    };

    const status = await getLongBridgeStatus();

    expect(status).toMatchObject({
      installed: false,
      authed: false,
      available: false,
      status: 'not_installed',
      error: { code: 'LONGBRIDGE_NOT_INSTALLED' },
    });
    expect(execaMock).toHaveBeenCalledTimes(1);
  });

  it('reports not authenticated when install check passes but auth check fails', async () => {
    execaHandler = async (_command, args) => {
      if (args[0] === '--version') return { stdout: 'longbridge 1.0.0' };
      throw Object.assign(new Error('Command failed'), {
        stderr: 'auth required',
      });
    };

    await expect(getLongBridgeStatus()).resolves.toMatchObject({
      installed: true,
      authed: false,
      available: false,
      status: 'not_authed',
      error: { code: 'LONGBRIDGE_NOT_AUTHED' },
    });
  });

  it('reports rate limited without suggesting authentication is missing', async () => {
    execaHandler = async (_command, args) => {
      if (args[0] === '--version') return { stdout: 'longbridge 1.0.0' };
      throw Object.assign(new Error('Command failed'), {
        stderr: 'Error: API error (code 429002): api request is limited, please slow down request frequency',
      });
    };

    await expect(getLongBridgeStatus()).resolves.toMatchObject({
      installed: true,
      authed: true,
      available: false,
      status: 'rate_limited',
      error: { code: 'LONGBRIDGE_RATE_LIMITED' },
    });
  });
});

describe('Longbridge CLI diagnostics from skill workflows', () => {
  for (const [stderr, code] of [
    ['not logged in', 'LONGBRIDGE_NOT_AUTHED'],
    ['Error: NOT LOGGED IN. Run longbridge auth login', 'LONGBRIDGE_NOT_AUTHED'],
    ['zsh: command not found: longbridge', 'LONGBRIDGE_NOT_INSTALLED'],
    ['bash: line 4: longbridge: command not found', 'LONGBRIDGE_NOT_INSTALLED'],
    ['spawn longbridge.exe ENOENT', 'LONGBRIDGE_NOT_INSTALLED'],
    ['Command failed with ENOENT: longbridge auth status', 'LONGBRIDGE_NOT_INSTALLED'],
    ['ENOENT: no such file or directory, open accounts.csv', 'LONGBRIDGE_UNKNOWN'],
    ['spawn jq ENOENT', 'LONGBRIDGE_UNKNOWN'],
    ['command not found: jq', 'LONGBRIDGE_UNKNOWN'],
    ['topic command not found: longbridge-extra', 'LONGBRIDGE_UNKNOWN'],
    ['403308: not logged in', 'LONGBRIDGE_PERMISSION_DENIED'],
    ['429002: not logged in', 'LONGBRIDGE_RATE_LIMITED'],
  ]) {
    it('classifies ' + stderr, async () => {
      execaHandler = async () => { throw Object.assign(new Error('Command failed'), { stderr }); };
      const failure: unknown = await tools.getNews('600519.SH').catch(error => error);
      expect(failure).toMatchObject({ code });
      if (!(failure instanceof Error)) throw new TypeError('Expected a LongBridge error');
      expect(failure.message.includes('longbridge auth login')).toBe(code === 'LONGBRIDGE_NOT_AUTHED');
      expect(failure.message.includes('Install the CLI')).toBe(code === 'LONGBRIDGE_NOT_INSTALLED');
      expect(failure.message.includes('authorized Longbridge MCP')).toBe(code === 'LONGBRIDGE_NOT_INSTALLED');
    });
  }

  it('distinguishes a missing executable from an unavailable input file, without echoing paths', async () => {
    execaHandler = async () => {
      throw Object.assign(new Error('open accounts.csv'), { code: 'ENOENT', syscall: 'open', path: 'accounts.csv' });
    };
    const failure = await executeLongBridge(['news', '700.HK']).catch(e => e as Error);
    expect(failure).toMatchObject({ code: 'LONGBRIDGE_UNKNOWN' });
    expect(String(failure)).not.toContain('accounts.csv');
  });

  it('uses the symbol and count as separate arguments and reads the exchange lot per instrument', async () => {
    execaHandler = async (_binary, args) => {
      if (args[0] === 'news') {
        expect(args).toEqual(['news', '600519.SH', '--count', '3', '--format', 'json']);
        return { stdout: '[]' };
      }
      expect(args).toEqual(['static', '700.HK', '--format', 'json']);
      return { stdout: JSON.stringify([{ symbol: '700.HK', lot_size: '500' }]) };
    };
    expect(await tools.getNews('600519.SH', 3)).toEqual([]);
    expect((await tools.getStaticInfo('700.HK')).lotSize).toBe(500);
  });
});

it('reports an unknown CLI exit without relaying raw output or implicitly retrying the command', async () => {
  const marker = 'synthetic-private-record';
  execaHandler = async () => {
    throw Object.assign(new Error('command failed: ' + marker), {
      exitCode: 17, stderr: 'stderr ' + marker, stdout: 'profile ' + marker,
    });
  };
  const error: unknown = await tools.getNews('600519.SH').catch(e => e);
  expect(execaMock).toHaveBeenCalledTimes(1);
  expect(error).toMatchObject({ code: 'LONGBRIDGE_UNKNOWN' });
  expect(String(error)).not.toContain(marker);
  expect(String(error)).toContain('17');
  const status = await getLongBridgeStatus();
  expect(execaMock).toHaveBeenCalledTimes(2);
  expect(status.status).toBe('unknown');
  expect(JSON.stringify(status)).not.toContain(marker);
});

it('keeps diagnostics out of a successful JSON response', async () => {
  execaHandler = async () => ({ stdout: '[]', stderr: 'non-JSON version notice' });
  expect(await tools.getNews('600519.SH')).toEqual([]);
  expect(execaMock).toHaveBeenCalledTimes(1);
});
