import { beforeEach, describe, expect, it, mock } from 'bun:test';
import { accountFixtures, loadFixture, loadFixtureText } from './testing/load-fixture.ts';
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

mock.module('execa', () => ({ execa: execaMock }));

const {
  getAccountPositions,
  getAssets,
  getCalendarEvents,
  getCapitalFlow,
  getCashFlow,
  getDepth,
  getFinancialReport,
  getMarketTemperature,
  getTrades,


  parseAssetsResponse,
  parseCalendarResponse,
  parseCapitalFlowResponse,
  parseCashFlowResponse,
  parseDepthResponse,
  parseDividendResponse,
  parseEpsForecastResponse,
  parseFinancialReportResponse,
  parseInstitutionRatingResponse,
  parseMarketTemperatureResponse,
  parsePositionsResponse,
  parseTradesResponse,
} = await import('./index');

beforeEach(() => {
  execaHandler = async () => ({ stdout: '' });
  execaMock.mockClear();
});

describe('phase-2 parser normalization', () => {
  it('parses depth fixture', () => {
    const depth = parseDepthResponse(JSON.stringify(loadFixture('depth')));
    expect(depth.symbol).toBe('NVDA.US');
    expect(depth.bids.length).toBeGreaterThan(0);
    expect(depth.asks.length).toBeGreaterThan(0);
    expect(typeof depth.bids[0].price).toBe('number');
    expect(depth.bids[0].position).toBe(1);
  });

  it('parses trades fixture', () => {
    const trades = parseTradesResponse(JSON.stringify(loadFixture('trades')));
    expect(trades.length).toBeGreaterThan(0);
    expect(typeof trades[0].price).toBe('number');
    expect(trades[0].timestamp).toBeGreaterThan(1_600_000_000);
    expect(['Up', 'Down', 'Neutral']).toContain(trades[0].direction);
  });

  it('parses capital snapshot fixture', () => {
    const flow = parseCapitalFlowResponse(JSON.stringify(loadFixture('capital')));
    expect(flow.symbol).toBe('NVDA.US');
    expect(typeof flow.capitalIn.large).toBe('number');
    expect(typeof flow.capitalOut.small).toBe('number');
    expect(flow.timestamp).toBeGreaterThan(1_600_000_000);
  });

  it('parses market-temp fixture into a flat object', () => {
    const temp = parseMarketTemperatureResponse(JSON.stringify(loadFixture('market-temp')));
    expect(temp.market).toBe('US');
    expect(typeof temp.temperature).toBe('number');
    expect(typeof temp.valuation).toBe('number');
    expect(typeof temp.sentiment).toBe('number');
  });

  it('parses financial-report fixture', () => {
    const report = parseFinancialReportResponse(
      JSON.stringify(loadFixture('financial-report')),
      'NVDA.US'
    );
    expect(report.symbol).toBe('NVDA.US');
    expect(report.report).toBe('qf');
    expect(report.statements.BS).toBeDefined();
    expect(report.statements.IS).toBeDefined();
    const first = report.statements.BS!.indicators[0];
    expect(first.accounts.length).toBeGreaterThan(0);
    expect(typeof first.accounts[0].values[0].value).toBe('number');

    const investments = report.statements.BS!.indicators
      .flatMap((indicator) => indicator.accounts)
      .find((account) => account.field === 'LTInvest')!;
    const debt = report.statements.CF!.indicators
      .flatMap((indicator) => indicator.accounts)
      .find((account) => account.field === 'TotalDebtIssued')!;
    const undisclosed = investments.values.find((entry) => entry.period === 'Q2 2021');
    expect(undisclosed?.fpEnd).toBe(1595736000);
    expect(undisclosed?.value).toBeUndefined();
    expect(debt.values.find((entry) => entry.period === 'Q4 2022')?.value).toBe(0);
    expect(investments.values.find((entry) => entry.period === 'Q4 2022')?.value).toBe(266000000);
  });

  it('parses institution-rating fixture', () => {
    const rating = parseInstitutionRatingResponse(
      JSON.stringify(loadFixture('institution-rating')),
      'NVDA.US'
    );
    expect(rating.symbol).toBe('NVDA.US');
    expect(rating.recommend).toBe('strong_buy');
    expect(rating.target).toBeGreaterThan(0);
    expect(rating.analyst).toBeDefined();
    expect(rating.institutional).toBeDefined();
  });

  it('parses dividend fixture', () => {
    const dividends = parseDividendResponse(JSON.stringify(loadFixture('dividend')));
    expect(dividends.length).toBeGreaterThan(0);
    expect(dividends[0].exDate).toBeGreaterThan(1_600_000_000);
    expect(dividends[0].description).toBeTruthy();
  });

  it('parses forecast-eps fixture', () => {
    const forecasts = parseEpsForecastResponse(JSON.stringify(loadFixture('forecast-eps')));
    expect(forecasts.length).toBeGreaterThan(0);
    expect(typeof forecasts[0].epsMean).toBe('number');
    expect(forecasts[0].endDate).toBeGreaterThan(1_700_000_000);
  });

  it('never invents a zero EPS mean for unavailable forecasts', () => {
    const parse = (...values: unknown[]) => parseEpsForecastResponse(JSON.stringify({
      items: values.map(forecast_eps_mean => ({ forecast_eps_mean, forecast_eps_median: '3' })),
    }));
    expect(parse(undefined, null)).toEqual([]);
    expect(parse(' ', 0, '-1.25').map(f => f.epsMean)).toEqual([0, -1.25]);
    expect(() => parse('oops')).toThrow();
  });

  it('parses calendar-events fixture', () => {
    const events = parseCalendarResponse(JSON.stringify(loadFixture('finance-calendar-events')));
    expect(events.length).toBeGreaterThan(0);
    expect(events[0].type).toBe('financial');
    expect(events[0].date).toBeGreaterThan(1_700_000_000);
    expect(events[0].symbol).toBe('NVDA.US');
  });

  it('parses an empty calendar response to an empty array', () => {
    const events = parseCalendarResponse(JSON.stringify(loadFixture('finance-calendar')));
    expect(events).toEqual([]);
  });

  for (const name of accountFixtures('positions')) {
    it(`parses ${name} fixture`, () => {
      const positions = parsePositionsResponse(loadFixtureText(name));
      expect(positions.length).toBeGreaterThan(0);
      expect(typeof positions[0].quantity).toBe('number');
      expect(typeof positions[0].costPrice).toBe('number');
      expect(positions[0].symbol).toBeTruthy();
      if (name === 'positions.sample') {
        expect(positions).toEqual([
          { symbol: 'DEMO.US', name: 'Demo', currency: 'USD', quantity: 3.5, availableQuantity: 2, costPrice: 12.25 },
          { symbol: '0001.HK', name: '示例', currency: 'HKD', quantity: 100, availableQuantity: 0, costPrice: undefined },
        ]);
      }
    });
  }

  for (const name of accountFixtures('assets')) {
    it(`parses ${name} fixture`, () => {
      const assets = parseAssetsResponse(loadFixtureText(name));
      expect(assets.length).toBeGreaterThan(0);
      expect(typeof assets[0].netAssets).toBe('number');
      expect(assets[0].cashInfos.length).toBeGreaterThan(0);
      if (name === 'assets.sample') {
        expect(assets).toMatchObject([{
          currency: 'USD', netAssets: 2500.75, totalCash: 500, buyPower: 700, initMargin: 50, maintenanceMargin: 25,
          cashInfos: [
            { currency: 'USD', availableCash: 480, frozenCash: 20, settlingCash: 0, withdrawCash: 450 },
            { currency: 'HKD', availableCash: 0, frozenCash: undefined, settlingCash: -10, withdrawCash: 0 },
          ],
        }]);
      }
    });
  }

  for (const name of accountFixtures('cash-flow')) {
    it(`parses ${name} fixture`, () => {
      const flows = parseCashFlowResponse(loadFixtureText(name));
      expect(flows.length).toBeGreaterThan(0);
      expect(typeof flows[0].amount).toBe('number');
      expect(flows[0].timestamp).toBeGreaterThan(1_600_000_000);
      if (name === 'cash-flow.sample') {
        expect(flows).toMatchObject([
          { timestamp: 1710000000, amount: -12.25, currency: 'USD', symbol: 'DEMO.US', businessType: 'trade' },
          { timestamp: 1710003600, amount: 8.5, currency: 'HKD', flowName: '股息' },
          { timestamp: undefined, amount: undefined },
        ]);
      }
    });
  }

  it('rejects a non-list account response instead of reporting an empty account', () => {
    for (const parse of [parsePositionsResponse, parseAssetsResponse, parseCashFlowResponse]) {
      expect(() => parse('{}')).toThrow(LongBridgeError);
      expect(parse('[]')).toEqual([]);
    }
  });
});

describe('phase-2 argv construction', () => {
  it('getDepth builds argv array without shell interpolation', async () => {
    execaHandler = async () => ({ stdout: JSON.stringify(loadFixture('depth')) });
    await getDepth('NVDA.US');
    expect(execaMock).toHaveBeenCalledWith(
      'longbridge',
      ['depth', 'NVDA.US', '--format', 'json'],
      expect.any(Object)
    );
  });

  it('rejects noninteger or out of range trade counts before a subprocess and accepts both endpoints', async () => {
    execaHandler = async () => ({ stdout: '[]' });
    for (const n of [-1, 0, 1.2, 1001, Infinity, NaN]) {
      await expect(getTrades('600519.SH', n)).rejects.toMatchObject({ code: 'INVALID_ARGUMENT' });
    }
    expect(execaMock).not.toHaveBeenCalled();
    for (const n of [1, 1000]) await getTrades('600519.SH', n);
    expect(execaMock).toHaveBeenCalledTimes(2);
  });

  it('keeps the type and timestamp from either tick field convention including zero', () => {
    const common = { price: '1.2', volume: '5', direction: 'Neutral' };
    const ticks = parseTradesResponse(JSON.stringify([
      { ...common, timestamp: 1710000000000, trade_type: 'block' },
      { ...common, time: '2025-06-05T15:00:00+08:00', type: 'I' },
      { ...common, timestamp: 0 },
    ]));
    expect(ticks.map(t => [t.timestamp, t.type])).toEqual([
      [1710000000, 'block'], [Date.parse('2025-06-05T07:00:00Z') / 1000, 'I'], [0, ''],
    ]);
  });

  it('requests capital for one symbol as JSON without historical parameters', async () => {
    execaHandler = async () => ({ stdout: JSON.stringify(loadFixture('capital')) });
    await getCapitalFlow('NVDA.US');
    expect(execaMock).toHaveBeenCalledWith('longbridge', ['capital', 'NVDA.US', '--format', 'json'], expect.any(Object));
    await expect(getCapitalFlow('NVDA.US AAPL.US')).rejects.toMatchObject({ code: 'INVALID_SYMBOL' });
    expect(execaMock).toHaveBeenCalledTimes(1);
  });

  it('getTrades passes --count', async () => {
    execaHandler = async () => ({ stdout: JSON.stringify(loadFixture('trades')) });
    await getTrades('NVDA.US', 50);
    expect(execaMock).toHaveBeenCalledWith(
      'longbridge',
      ['trades', 'NVDA.US', '--count', '50', '--format', 'json'],
      expect.any(Object)
    );
  });

  it('getFinancialReport passes --kind and --report', async () => {
    execaHandler = async () => ({ stdout: JSON.stringify(loadFixture('financial-report')) });
    await getFinancialReport('NVDA.US', 'IS', 'af');
    expect(execaMock).toHaveBeenCalledWith(
      'longbridge',
      ['financial-report', 'NVDA.US', '--kind', 'IS', '--report', 'af', '--format', 'json'],
      expect.any(Object)
    );
  });

  it('defaults to mainland sentiment and keeps the requested market when the CLI omits the label', async () => {
    execaHandler = async () => ({ stdout: JSON.stringify([{ field: 'Temperature', value: '55' }]) });
    expect((await getMarketTemperature()).market).toBe('CN');
    expect(execaMock).toHaveBeenCalledWith('longbridge', ['market-temp', 'CN', '--format', 'json'], expect.any(Object));
    expect((await getMarketTemperature('HK')).market).toBe('HK');
  });

  it('distinguishes absent or out of bounds temperature from a genuine zero on the live read path', async () => {
    for (const value of ['0', '100']) {
      execaHandler = async () => ({ stdout: JSON.stringify([{ field: 'Temperature', value }]) });
      expect((await getMarketTemperature('SH')).temperature).toBe(Number(value));
    }
    for (const value of ['-1', '100.01', '-', '', undefined]) {
      execaHandler = async () => ({ stdout: JSON.stringify(value ? [{ field: 'Temperature', value }] : []) });
      await expect(getMarketTemperature()).rejects.toMatchObject({ code: 'LONGBRIDGE_PARSE_FAILURE' });
    }
    await expect(getMarketTemperature('700.HK')).rejects.toMatchObject({ code: 'INVALID_SYMBOL' });
  });

  it('getMarketTemperature takes a market, not a symbol', async () => {
    execaHandler = async () => ({ stdout: JSON.stringify(loadFixture('market-temp')) });
    await getMarketTemperature('HK');
    expect(execaMock).toHaveBeenCalledWith(
      'longbridge',
      ['market-temp', 'HK', '--format', 'json'],
      expect.any(Object)
    );
  });

  it('getCalendarEvents maps options to argv flags', async () => {
    execaHandler = async () => ({ stdout: JSON.stringify(loadFixture('finance-calendar-events')) });
    await getCalendarEvents({
      eventType: 'dividend',
      symbols: ['NVDA.US', 'TSLA.US'],
      start: '2026-01-01',
      count: 10,
    });
    expect(execaMock).toHaveBeenCalledWith(
      'longbridge',
      [
        'finance-calendar',
        'dividend',
        '--symbol',
        'NVDA.US',
        '--symbol',
        'TSLA.US',
        '--start',
        '2026-01-01',
        '--count',
        '10',
        '--format',
        'json',
      ],
      expect.any(Object)
    );
  });

  it('maps the legacy financial calendar type to the CLI report command', async () => {
    execaHandler = async () => ({ stdout: JSON.stringify(loadFixture('finance-calendar-events')) });
    await getCalendarEvents({ eventType: 'financial', symbols: ['AAPL.US'] });
    expect(execaMock).toHaveBeenCalledWith(
      'longbridge', ['finance-calendar', 'report', '--symbol', 'AAPL.US', '--format', 'json'],
      expect.any(Object)
    );
  });

  it('rejects invalid calendar dates and more than ten symbols before CLI execution', async () => {
    execaHandler = async () => ({ stdout: '{"list":[]}' });
    for (const query of [{ start: '2026-02-29' }, { end: '2024-02-30' }, { start: '2026-06-02', end: '2026-06-01' },
      { symbols: Array(11).fill('600519.SH') }]) {
      await expect(getCalendarEvents({ eventType: 'report', ...query })).rejects.toMatchObject({ code: 'INVALID_ARGUMENT' });
    }
    expect(execaMock).not.toHaveBeenCalled();
    await getCalendarEvents({ eventType: 'report', start: '2024-02-29', end: '2024-02-29' });
    expect(execaMock).toHaveBeenCalledTimes(1);
  });

  it('getAccountPositions takes no symbol', async () => {
    execaHandler = async () => ({ stdout: JSON.stringify([
      { symbol: '600519.SH', currency: 'CNY', quantity: '100', cost_price: '1400' },
    ]) });
    expect(await getAccountPositions()).toMatchObject([{ symbol: '600519.SH', quantity: 100, costPrice: 1400 }]);
    expect(execaMock).toHaveBeenCalledWith('longbridge', ['positions', '--format', 'json'], expect.any(Object));
  });

  it('getAssets forwards optional currency', async () => {
    execaHandler = async () => ({ stdout: JSON.stringify([
      { currency: 'HKD', net_assets: '1230', cash_infos: [{ currency: 'HKD', available_cash: '20' }] },
    ]) });
    expect(await getAssets('HKD')).toMatchObject([{ netAssets: 1230, cashInfos: [{ availableCash: 20 }] }]);
    expect(execaMock).toHaveBeenCalledWith(
      'longbridge',
      ['assets', '--currency', 'HKD', '--format', 'json'],
      expect.any(Object)
    );
  });

  it('getCashFlow forwards date range and normalizes both timestamp fields without account fixtures', async () => {
    const entry = { symbol: '600519.SH', business_type: 'settlement', flow_name: 'test',
      currency: 'CNY', balance: '-12.34', description: 'synthetic', business_time: '2026-02-01T09:00:00+08:00' };
    execaHandler = async () => ({ stdout: JSON.stringify([
      entry, { ...entry, time: 1769907600 }, { ...entry, business_time: 1769907600000 },
    ]) });
    const flows = await getCashFlow({ start: '2026-01-01', end: '2026-03-31' });
    expect(flows).toHaveLength(3);
    for (const flow of flows) expect(flow).toEqual({
      timestamp: Date.parse('2026-02-01T01:00:00Z') / 1000, currency: 'CNY', amount: -12.34,
      symbol: '600519.SH', description: 'synthetic', flowName: 'test', businessType: 'settlement',
    });
    expect(execaMock).toHaveBeenCalledWith(
      'longbridge',
      ['cash-flow', '--start', '2026-01-01', '--end', '2026-03-31', '--format', 'json'],
      expect.any(Object)
    );
  });
});

describe('phase-2 error handling', () => {
  it('rejects invalid symbols before invoking the CLI', async () => {
    await expect(getDepth('not-a-symbol')).rejects.toMatchObject({ code: 'INVALID_SYMBOL' });
    expect(execaMock).not.toHaveBeenCalled();
  });

  it('maps a missing CLI to LONGBRIDGE_NOT_INSTALLED', async () => {
    execaHandler = async () => {
      const error = new Error('spawn longbridge ENOENT') as Error & { code?: string };
      error.code = 'ENOENT';
      throw error;
    };
    await expect(getCapitalFlow('NVDA.US')).rejects.toMatchObject({
      code: 'LONGBRIDGE_NOT_INSTALLED',
    });
  });

  it('maps timeouts to LONGBRIDGE_TIMEOUT', async () => {
    execaHandler = async () => {
      const error = new Error('Command timed out') as Error & { timedOut?: boolean };
      error.timedOut = true;
      throw error;
    };
    await expect(getTrades('NVDA.US')).rejects.toMatchObject({ code: 'LONGBRIDGE_TIMEOUT' });
  });

  it('rejects malformed JSON as a parse failure', () => {
    expect(() => parseDepthResponse('not json')).toThrow(LongBridgeError);
    expect(() => parseDepthResponse('not json')).toThrowError(
      /parse depth response/
    );
  });

  it('rejects invalid calendar symbols before invoking the CLI', async () => {
    await expect(
      getCalendarEvents({ eventType: 'dividend', symbols: ['NVDA.US', 'not-a-symbol'] })
    ).rejects.toMatchObject({ code: 'INVALID_SYMBOL' });
    expect(execaMock).not.toHaveBeenCalled();
  });

  it('rejects calendar dates that are not YYYY-MM-DD', async () => {
    await expect(
      getCalendarEvents({ eventType: 'dividend', start: '--symbol' })
    ).rejects.toMatchObject({ code: 'INVALID_ARGUMENT' });
    await expect(
      getCalendarEvents({ eventType: 'dividend', end: '2026/01/01' })
    ).rejects.toMatchObject({ code: 'INVALID_ARGUMENT' });
    expect(execaMock).not.toHaveBeenCalled();
  });

  it('rejects a non-positive or non-integer calendar count', async () => {
    await expect(
      getCalendarEvents({ eventType: 'dividend', count: -1 })
    ).rejects.toMatchObject({ code: 'INVALID_ARGUMENT' });
    await expect(
      getCalendarEvents({ eventType: 'dividend', count: 1.5 })
    ).rejects.toMatchObject({ code: 'INVALID_ARGUMENT' });
    expect(execaMock).not.toHaveBeenCalled();
  });
});
