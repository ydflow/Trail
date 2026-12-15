import { afterEach, expect, spyOn, test } from 'bun:test';
import { requestTushare } from './transport.ts';

const originalFetch = globalThis.fetch;
const marker = 'offline-private-marker';
const limit = 6 * 1024 * 1024;
const params = { ts_code: '600000.SH', limit: 1 };
const fields = ['ts_code', 'close'];
const empty = { code: 0, data: { fields, items: [] } };

afterEach(() => { globalThis.fetch = originalFetch; });

function intercept(respond: (init: RequestInit) => Response | Promise<Response>) {
  const calls: Array<{ url: string; init: RequestInit }> = [];
  globalThis.fetch = (async (input: unknown, init: RequestInit = {}) => {
    calls.push({ url: String(input), init });
    return respond(init);
  }) as typeof fetch;
  return calls;
}

function request(signal?: AbortSignal) {
  return requestTushare('daily', params, fields, marker, signal);
}

async function expectSafeFailure(pending: Promise<unknown>, code: string) {
  try {
    await pending;
  } catch (error) {
    expect(error).toBeInstanceOf(Error);
    expect(error).toMatchObject({ code });
    expect(String(error)).not.toContain(marker);
    expect(JSON.stringify(error)).not.toContain(marker);
    return;
  }
  throw new Error(`Expected ${code}`);
}

test('Tushare posts only to its HTTPS endpoint, keeping credentials inside the JSON body', async () => {
  const calls = intercept(() => Response.json(empty));
  const apis = ['stock_basic', 'daily', 'daily_basic', 'income', 'balancesheet', 'cashflow', 'moneyflow', 'anns_d'];
  for (const api of apis) {
    expect(await requestTushare(api, params, fields, marker)).toEqual([]);
  }
  expect(calls).toHaveLength(apis.length);
  calls.forEach(({ url, init }, i) => {
    expect(url).toBe('https://api.tushare.pro');
    expect(init).toMatchObject({ method: 'POST', credentials: 'omit', redirect: 'manual' });
    const headers = new Headers(init.headers);
    expect(headers.get('Content-Type')).toBe('application/json');
    expect(headers.get('Accept')).toBe('application/json');
    expect(headers.has('Authorization')).toBe(false);
    expect(headers.has('Cookie')).toBe(false);
    expect(JSON.stringify(init.headers)).not.toContain(marker);
    expect(JSON.parse(String(init.body))).toEqual({
      api_name: apis[i], token: marker, params, fields: 'ts_code,close',
    });
  });
});

test('Tushare refuses unsupported endpoints, malformed field lists and missing configuration before fetch', async () => {
  const calls = intercept(() => Response.json(empty));
  for (const api of ['daily_vip', 'DAILY', 'daily/other', 'https://example.invalid/', 'constructor']) {
    await expectSafeFailure(requestTushare(api, params, fields, marker), 'INVALID_INPUT');
  }
  for (const selection of [[], [''], ['ts_code,close'], ['ts_code', 'x.y'], ['__proto__'], ['1value']]) {
    await expectSafeFailure(requestTushare('daily', params, selection, marker), 'INVALID_INPUT');
  }
  await expectSafeFailure(requestTushare('daily', params, fields, '   '), 'CONFIG_MISSING');
  expect(calls).toHaveLength(0);
});

test('Tushare maps by returned field order and preserves zeros, nulls and numeric strings', async () => {
  intercept(() => Response.json({
    code: 0, msg: marker,
    data: { fields: ['close', 'ts_code'], items: [[0, '600000.SH'], [null, '600001.SH'], ['12.30', '600002.SH']] },
  }));
  expect(await request()).toEqual([
    { ts_code: '600000.SH', close: 0 },
    { ts_code: '600001.SH', close: null },
    { ts_code: '600002.SH', close: '12.30' },
  ]);
});

test('Tushare refuses an entire directory response if a successful row echoes the token', async () => {
  for (const name of [marker, 'unexpected prefix ' + marker + ' suffix']) {
    intercept(() => Response.json({
      code: 0, data: { fields: ['ts_code', 'name'], items: [['600000.SH', 'A'], ['600001.SH', name]] },
    }));
    await expectSafeFailure(requestTushare('stock_basic', {}, ['ts_code', 'name'], marker), 'PARSE_FAILURE');
  }
});

test('Tushare rejects malformed envelopes, duplicate or unsolicited columns, wrong widths and nested cells', async () => {
  for (const data of [
    null, [], {}, { fields: [], items: [] }, { fields, items: null },
    { fields: ['ts_code', 'ts_code'], items: [] }, { fields: [marker], items: [] },
    { fields: [null], items: [] }, { fields, items: [null] }, { fields, items: [[marker]] },
    { fields, items: [[marker, 1, 2]] }, { fields, items: [[marker, true]] },
    { fields, items: [[marker, {}]] }, { fields, items: [[marker, []]] },
  ]) {
    intercept(() => Response.json({ code: 0, data }));
    await expectSafeFailure(request(), 'PARSE_FAILURE');
  }
  for (const response of [
    new Response(marker), new Response(null, { status: 204 }), Response.json({ code: '0', data: empty.data }),
    Response.json({ code: 0.1 }), Response.json(null),
  ]) {
    intercept(() => response);
    await expectSafeFailure(request(), 'PARSE_FAILURE');
  }
});

test('Tushare separates application-level authentication, entitlement, rate and parameter errors on HTTP 200', async () => {
  for (const [code, reason, expected] of [
    [-1, '您的 token 不正确', 'AUTH_EXPIRED'],
    [2002, '令牌失效', 'AUTH_EXPIRED'],
    [2002, '请检查账户', 'PERMISSION_DENIED'],
    [-1, '没有接口访问权限，积分不足', 'PERMISSION_DENIED'],
    [2002, '抱歉，您每分钟最多访问该接口1次', 'RATE_LIMITED'],
    [-1, 'Rate limit exceeded', 'RATE_LIMITED'],
    [-1, '参数错误', 'INVALID_INPUT'],
    [-1, '未知错误', 'PROVIDER_ERROR'],
  ] as const) {
    intercept(() => Response.json({ code, msg: reason + marker, data: empty.data }));
    await expectSafeFailure(request(), expected);
  }
});

test('Tushare never follows redirects, retries HTTP failures or leaks upstream error bodies', async () => {
  for (const [status, code] of [
    [301, 'NETWORK_ERROR'], [302, 'NETWORK_ERROR'], [307, 'NETWORK_ERROR'], [308, 'NETWORK_ERROR'],
    [401, 'AUTH_EXPIRED'], [403, 'PERMISSION_DENIED'], [429, 'RATE_LIMITED'], [503, 'NETWORK_ERROR'],
  ] as const) {
    const calls = intercept(() => new Response(marker, {
      status, headers: { Location: 'https://example.invalid/' + marker },
    }));
    await expectSafeFailure(request(), code);
    expect(calls).toHaveLength(1);
    expect(calls[0].init.redirect).toBe('manual');
  }
  intercept(() => { throw new Error(marker); });
  await expectSafeFailure(request(), 'NETWORK_ERROR');
  intercept(() => new Response(new ReadableStream({ start(stream) { stream.error(new Error(marker)); } })));
  await expectSafeFailure(request(), 'NETWORK_ERROR');
});

test('Tushare cancels oversized responses with an excessive, missing or inaccurate content length', async () => {
  for (const length of [String(limit + 1), undefined, '1']) {
    let cancelled = false;
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new Uint8Array([32]));
        if (length !== String(limit + 1)) controller.enqueue(new Uint8Array(limit).fill(32));
      },
      cancel() { cancelled = true; },
    });
    intercept(() => new Response(stream, { headers: length ? { 'Content-Length': length } : {} }));
    await expectSafeFailure(request(), 'PARSE_FAILURE');
    expect(cancelled).toBe(true);
  }
});

test('Tushare accepts exactly 6 MiB and decodes UTF-8 split across chunks', async () => {
  const encoded = new TextEncoder().encode(JSON.stringify({ code: 0, data: { fields: ['name'], items: [['示例']] } }));
  const split = encoded.findIndex(byte => byte >= 128) + 1;
  intercept(() => new Response(new ReadableStream({
    start(controller) {
      controller.enqueue(encoded.slice(0, split));
      controller.enqueue(encoded.slice(split));
      controller.enqueue(new Uint8Array(limit - encoded.length).fill(32));
      controller.close();
    },
  }), { headers: { 'Content-Length': String(limit) } }));
  expect(await requestTushare('stock_basic', {}, ['name'], marker)).toEqual([{ name: '示例' }]);
});

test('Tushare honours pre-cancellation and aborts an active request without exposing the reason', async () => {
  const calls = intercept(({ signal }) => new Promise<Response>((_, reject) => {
    signal?.addEventListener('abort', () => reject(signal.reason), { once: true });
  }));
  await expectSafeFailure(request(AbortSignal.abort(new Error(marker))), 'ABORTED');
  expect(calls).toHaveLength(0);
  const controller = new AbortController();
  const pending = request(controller.signal);
  controller.abort(new Error(marker));
  await expectSafeFailure(pending, 'ABORTED');
  expect(calls[0].init.signal?.aborted).toBe(true);
});

test('Tushare distinguishes its own timeout from caller cancellation and discards late success', async () => {
  const timeout = new AbortController();
  const timer = spyOn(AbortSignal, 'timeout').mockReturnValue(timeout.signal);
  try {
    intercept(() => {
      timeout.abort(new Error(marker));
      return Response.json(empty);
    });
    await expectSafeFailure(request(new AbortController().signal), 'TIMEOUT');
    expect(timer).toHaveBeenCalledWith(15_000);
  } finally {
    timer.mockRestore();
  }
});
