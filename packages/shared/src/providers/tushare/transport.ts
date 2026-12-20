import { createCodeError } from '../../agent/errors.ts';
import { isRecord } from '../../guards.ts';

const endpoints = new Set(['stock_basic', 'daily', 'daily_basic', 'income', 'balancesheet', 'cashflow', 'moneyflow', 'anns_d', 'adj_factor', 'index_daily']);
const maxBytes = 6 * 1024 * 1024;
const invalid = () => createCodeError('PARSE_FAILURE', 'Unexpected Tushare Pro response');
const authError = () => createCodeError('AUTH_EXPIRED', 'Check your Tushare Pro token');
const limited = () => createCodeError('RATE_LIMITED', 'Tushare Pro request limit reached');
const denied = () => createCodeError('PERMISSION_DENIED', 'Tushare Pro access is not granted for this dataset');
const aborted = () => createCodeError('ABORTED', 'Tushare Pro request cancelled');

function businessError(code: number, msg: unknown) {
  // Never expose upstream messages: some errors echo credential or input values.
  const reason = typeof msg === 'string' ? msg : '';
  if (/token|令牌|认证失败|登录失效/i.test(reason)) return authError();
  if (/每分钟|每天最多|每小时|频率|频次|限流|频繁|超过.*上限|rate limit/i.test(reason)) return limited();
  if (code === 2002 || /权限|积分|开通|访问受限|订阅|permission/i.test(reason)) return denied();
  if (/参数|字段|parameter/i.test(reason)) return createCodeError('INVALID_INPUT', 'Unsupported Tushare Pro parameters');
  return createCodeError('PROVIDER_ERROR', 'Tushare Pro rejected the query');
}

async function readPayload(response: Response): Promise<unknown> {
  if (!response.ok || !response.body || Number(response.headers.get('content-length')) > maxBytes) {
    await response.body?.cancel().catch(() => undefined);
    if (response.status === 401) throw authError();
    if (response.status === 429) throw limited();
    if (response.status === 403) throw denied();
    if (response.ok) throw invalid();
    throw createCodeError('NETWORK_ERROR', 'Tushare Pro is unavailable');
  }
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let bytes = 0;
  let body = '';
  try {
    while (true) {
      const part = await reader.read();
      if (part.done) break;
      bytes += part.value.byteLength;
      if (bytes > maxBytes) {
        await reader.cancel().catch(() => undefined);
        throw invalid();
      }
      body += decoder.decode(part.value, { stream: true });
    }
    return JSON.parse(body + decoder.decode());
  } catch (error) {
    if (error instanceof SyntaxError) throw invalid();
    throw error;
  } finally {
    reader.releaseLock();
  }
}

export async function requestTushare(
  apiName: string,
  params: Record<string, string | number>,
  fields: string[],
  token: string,
  signal?: AbortSignal,
): Promise<Record<string, unknown>[]> {
  if (signal?.aborted) throw aborted();
  if (!endpoints.has(apiName) || !fields.length || fields.some(key => !/^[a-z][a-z0-9_]*$/.test(key))) {
    throw createCodeError('INVALID_INPUT', 'Invalid Tushare Pro query');
  }
  if (!token.trim()) throw createCodeError('CONFIG_MISSING', 'Add a Tushare Pro token');
  const timeout = AbortSignal.timeout(15_000);
  const combined = signal ? AbortSignal.any([signal, timeout]) : timeout;
  let result: unknown;
  try {
    const response = await fetch('https://api.tushare.pro', {
      method: 'POST', redirect: 'manual', credentials: 'omit', signal: combined,
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ api_name: apiName, token, params, fields: fields.join(',') }),
    });
    result = await readPayload(response);
    if (combined.aborted) throw aborted();
  } catch (error) {
    if (signal?.aborted) throw aborted();
    if (timeout.aborted) throw createCodeError('TIMEOUT', 'Tushare Pro timed out');
    if (error instanceof Error && 'code' in error) {
      switch (error.code) {
        case 'AUTH_EXPIRED': throw authError();
        case 'PERMISSION_DENIED': throw denied();
        case 'RATE_LIMITED': throw limited();
        case 'PARSE_FAILURE': throw invalid();
      }
    }
    throw createCodeError('NETWORK_ERROR', 'Could not reach Tushare Pro');
  }
  if (!isRecord(result) || !Number.isInteger(result.code)) throw invalid();
  if (result.code !== 0) throw businessError(Number(result.code), result.msg);
  if (!isRecord(result.data)) throw invalid();
  const { fields: names, items } = result.data;
  if (!Array.isArray(names) || !Array.isArray(items) || !names.length || new Set(names).size !== names.length ||
      names.some(name => typeof name !== 'string' || !fields.includes(name))) throw invalid();
  return items.map(row => {
    if (!Array.isArray(row) || row.length !== names.length) throw invalid();
    // A successful response can also echo credentials into a cacheable field.
    for (const value of row) {
      if (value === null || typeof value === 'number') continue;
      if (typeof value !== 'string' || value.includes(token)) throw invalid();
    }
    return Object.fromEntries(names.map((key, i) => [key, row[i]]));
  });
}
