// Adapted from yetone/magpie 93e105c (MIT, docs/third-party/magpie-LICENSE.txt):
// internal/provider/detect.go, internal/catalog/{live,gemini_list}.go.
import { modelApis, type ModelApi, type CustomProviderConfig, type CustomProviderModel,
  type ProviderCheckResult, type ProviderDraft } from '@finagent/core';
import { createCodeError } from '@finagent/shared';

export function invalid(code = 'INVALID_PROVIDER'): never {
  throw createCodeError(code, 'Invalid model service settings.');
}

export function isModelApi(api: unknown): api is ModelApi {
  return typeof api === 'string' && modelApis.some(x => x === api);
}

export function providerId(name: unknown): string {
  if (typeof name !== 'string' || !name.trim() || name.length > 120 || /[:\r\n\x00]/.test(name)
    || /^(runtime|unknown|langsmith|langfuse|massive|tushare|constructor|prototype|__proto__)$/i.test(name)
    || Object.hasOwn(Object.prototype, name)) invalid();
  return name;
}

function cleanUrl(raw: unknown) {
  if (typeof raw !== 'string' || raw.length > 2048 || !URL.canParse(raw) || /[?#\\\x00-\x1f]/.test(raw)) invalid('INVALID_MODEL_URL');
  const url = new URL(raw);
  const loopback = ['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname);
  if (url.username || url.password || (url.protocol !== 'https:' && !(loopback && url.protocol === 'http:'))) invalid('INVALID_MODEL_URL');
  return url;
}

export function inferApi(raw: string): ModelApi {
  const { hostname, pathname } = cleanUrl(raw);
  if (/\/chat\/completions\/?$|\/openai\/?$/.test(pathname)) return 'openai-completions';
  if (/\/responses\/?$/.test(pathname)) return 'openai-responses';
  if (hostname === 'generativelanguage.googleapis.com' || /\/v1beta\b|:generateContent$/.test(pathname)) return 'google-generative-ai';
  if (hostname === 'api.anthropic.com' || /\/(anthropic|messages)(\/|$)/.test(pathname)) return 'anthropic-messages';
  if (hostname === 'api.openai.com') return 'openai-responses';
  return 'openai-completions';
}

// Magpie DetectBase. Keep gateway prefixes, including explicitly versioned Google URLs.
export function detectBase(raw: string, api: ModelApi) {
  const url = cleanUrl(raw);
  let path = url.pathname.replace(/\/+$/, '')
    .replace(/\/(?:chat\/completions|responses|(?:v1\/)?messages|models(?:\/[^/]+:(?:streamG|g)enerateContent)?)$/, '');
  if (api === 'anthropic-messages') path = path.replace(/\/v1$/, '');
  else if (api === 'google-generative-ai') {
    if (path === '/v1' && url.hostname !== 'generativelanguage.googleapis.com') path = '/v1beta';
    else if (!/\/v\d+(?:alpha|beta)?\d*$/.test(path)) path += '/v1beta';
  } else if (!path && url.hostname !== 'api.deepseek.com') path = '/v1';
  return url.origin + path;
}

export function modelId(raw: unknown): string {
  if (typeof raw !== 'string' || raw.length > 300 || !raw.trim() || /[\x00-\x1f?#\\]|(?:^|\/)\.{1,2}(?:\/|$)/.test(raw)) invalid('INVALID_MODEL');
  return raw.trim();
}

function tokenCount(x: unknown) {
  return typeof x === 'number' && Number.isSafeInteger(x) && x > 0 && x <= 1_000_000_000 ? x : undefined;
}

function validateHeaders(input: unknown) {
  if (!input || Array.isArray(input) || typeof input !== 'object' || Object.keys(input).length > 20) invalid('INVALID_HEADERS');
  const headers: Record<string, string> = {};
  for (const [name, value] of Object.entries(input)) {
    if (!/^[a-zA-Z][\w-]{0,63}$/.test(name) || /^(host|content-length|transfer-encoding|connection|cookie|authorization|x-api-key|x-goog-api-key|proxy-.*|content-type|upgrade|constructor|prototype)$/i.test(name)
      || typeof value !== 'string' || value.length > 2048 || !/^[\x20-\x7e]+$/.test(value) || value.trim().startsWith('!')) invalid('INVALID_HEADERS');
    headers[name.toLowerCase()] = value.trim();
  }
  return headers;
}

export function validateDraft(input: ProviderDraft, existing?: CustomProviderConfig) {
  const name = providerId(input.name);
  const api = !input.api || input.api === 'auto' ? inferApi(input.baseUrl) : input.api;
  if (!isModelApi(api)) invalid();
  const baseUrl = detectBase(input.baseUrl, api);
  const origin = new URL(baseUrl).origin;
  const changed = existing && cleanUrl(existing.baseUrl).origin !== origin;
  if (changed && !input.apiKey?.trim()) invalid('REENTER_KEY');
  const apiKey = input.apiKey?.trim() || existing?.apiKey;
  if (!apiKey || !/^[\x21-\x7e]{1,8192}$/.test(apiKey) || apiKey.startsWith('!')) invalid('KEY_REQUIRED');
  const headers = input.headers === undefined ? (changed ? {} : existing?.headers ?? {}) : validateHeaders(input.headers);
  const endpoints: Partial<Record<ModelApi, string>> = {};
  for (const [kind, raw] of Object.entries(input.endpoints ?? {})) {
    if (!isModelApi(kind) || !raw || cleanUrl(raw).origin !== origin) invalid('INVALID_MODEL_URL');
    endpoints[kind] = detectBase(raw, kind);
  }
  return { name, baseUrl, api, apiKey, headers, endpoints };
}

export function validateConfig(input: CustomProviderConfig, existing?: CustomProviderConfig): CustomProviderConfig {
  const draft = validateDraft(input, existing);
  if (!Array.isArray(input.models) || !input.models.length || input.models.length > 2000) invalid('INVALID_MODEL');
  const seen = new Set<string>();
  const models: CustomProviderModel[] = input.models.map(raw => {
    const id = modelId(raw.id);
    if (seen.has(id) || (raw.api && !isModelApi(raw.api))) invalid('INVALID_MODEL');
    seen.add(id);
    const row: CustomProviderModel = { id, name: raw.name?.trim().slice(0, 300) || id };
    if (raw.api) row.api = raw.api;
    if (typeof raw.reasoning === 'boolean') row.reasoning = raw.reasoning;
    for (const key of ['contextWindow', 'maxTokens'] as const) {
      if (raw[key] != null) row[key] = tokenCount(raw[key]) ?? invalid('INVALID_MODEL');
    }
    if (row.contextWindow && row.maxTokens && row.maxTokens > row.contextWindow) invalid('INVALID_MODEL');
    if (raw.compat) {
      const { supportsDeveloperRole, supportsReasoningEffort, maxTokensField } = raw.compat;
      row.compat = {
        ...(typeof supportsDeveloperRole === 'boolean' && { supportsDeveloperRole }),
        ...(typeof supportsReasoningEffort === 'boolean' && { supportsReasoningEffort }),
        ...(maxTokensField === 'max_tokens' || maxTokensField === 'max_completion_tokens' ? { maxTokensField } : {}),
      };
    }
    return row;
  });
  return { ...draft, displayName: input.displayName?.trim().slice(0, 100) || draft.name,
    enabled: input.enabled !== false, models };
}

export function modelTransport(config: CustomProviderConfig, model: CustomProviderModel) {
  const api = model.api ?? config.api ?? 'openai-completions';
  if (!isModelApi(api)) invalid();
  const baseUrl = config.endpoints?.[api] ?? (model.api && model.api !== config.api
    ? detectBase(config.baseUrl, api) : config.baseUrl);
  return { api, baseUrl };
}

type Draft = ReturnType<typeof validateDraft>;
function requestHeaders(draft: Draft, api: ModelApi): Record<string, string> {
  const auth: Record<string, string> = api === 'anthropic-messages'
    ? { 'x-api-key': draft.apiKey, 'anthropic-version': '2023-06-01' }
    : api === 'google-generative-ai' ? { 'x-goog-api-key': draft.apiKey } : { authorization: 'Bearer ' + draft.apiKey };
  return { ...auth, ...draft.headers };
}

async function readBody(response: Response, limit = 4_194_304) {
  if (!response.ok || !response.body || Number(response.headers.get('content-length')) > limit) {
    await response.body?.cancel().catch(() => {});
    invalid(response.ok ? 'MODEL_BAD_RESPONSE' : 'MODEL_HTTP_' + response.status);
  }
  const reader = response.body.getReader();
  let size = 0;
  const chunks: Uint8Array[] = [];
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if ((size += value.byteLength) > limit) invalid('MODEL_BAD_RESPONSE');
      chunks.push(value);
    }
    return Buffer.concat(chunks).toString('utf8');
  } finally {
    await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}

function toModel(raw: unknown, gemini: boolean): CustomProviderModel | undefined {
  const item = typeof raw === 'string' ? { id: raw } : raw as Record<string, unknown>;
  if (!item) return;
  const key = item.id ?? item.name;
  if (typeof key !== 'string' || !key.trim()) return;
  const id = gemini ? key.replace(/^models\//, '') : key;
  try { modelId(id); } catch { return; }
  const methods = item.supportedGenerationMethods;
  const category = [id, item.type, item.task].join(' ');
  const kind = /embed|bge-(?:m3|large)/i.test(category) ? 'embedding'
    : /rerank/i.test(category) ? 'rerank'
    : /(?:^|[\/\- _])(image|audio|tts|whisper|imagen|veo|dall-e)(?:\b|\d)/i.test(category)
      || (Array.isArray(methods) && !methods.includes('generateContent')) ? 'media' : 'chat';
  const label = item.display_name ?? item.displayName ?? (item.id && item.name);
  return { id: id.trim(), name: typeof label === 'string' && label ? label.slice(0, 300) : id.trim(), kind,
    contextWindow: tokenCount(item.context_length ?? item.context_window ?? item.inputTokenLimit ?? item.max_input_tokens),
    maxTokens: tokenCount(item.max_output_tokens ?? item.outputTokenLimit),
    reasoning: typeof item.reasoning === 'boolean' ? item.reasoning : undefined };
}

function apiError(error: unknown) {
  const err = error as { code?: string; name?: string };
  if (err.name === 'TimeoutError' || err.name === 'AbortError') return 'MODEL_TIMEOUT';
  return /^MODEL_[A-Z0-9_]+$/.test(err.code ?? '') ? err.code! : 'MODEL_NETWORK';
}

// Magpie listURLs + Paged: only retry missing routes within the supplied prefix.
export async function listRemoteModels(draft: Draft, auto: boolean, signal: AbortSignal): Promise<ProviderCheckResult> {
  const options: ModelApi[] = [draft.api];
  if (auto && draft.api === 'openai-completions') options.push('anthropic-messages', 'google-generative-ai');
  let failure = 'MODEL_NO_LIST';
  for (const api of options) {
    const base = draft.endpoints[api] ?? detectBase(draft.baseUrl, api);
    // A catalog may be mounted beside the versioned completion endpoint.
    const routes = [{ baseUrl: base, at: base + (api === 'anthropic-messages' ? '/v1/models' : '/models') }];
    if (api === 'anthropic-messages') routes.push({ baseUrl: base, at: base + '/models' });
    if (api.startsWith('openai-')) {
      if (/\/v1$/.test(base)) routes.push({ baseUrl: base, at: base.slice(0, -3) + '/models' });
      else if (!/\/v\d+$/.test(base)) routes.push({ baseUrl: base + '/v1', at: base + '/v1/models' });
    }
    for (const { baseUrl, at } of routes) {
      const gemini = api === 'google-generative-ai';
      const found = new Map<string, CustomProviderModel>();
      const seen = new Set<string>();
      let cursor = '';
      try {
        for (let i = 0; i < 20; i++) {
          const target = new URL(at);
          if (cursor) target.searchParams.set(gemini ? 'pageToken' : 'after_id', cursor);
          const res = await fetch(target, { headers: requestHeaders(draft, api), signal, redirect: 'error', credentials: 'omit' });
          const body = await readBody(res);
          const page = JSON.parse(body);
          // A misconfigured or untrusted gateway may echo headers as a model label.
          const secrets = [draft.apiKey, ...Object.values(draft.headers)].filter(value => value.length >= 8);
          const rows = page?.data ?? page?.models ?? page;
          if (!Array.isArray(rows)) invalid('MODEL_BAD_RESPONSE');
          for (const raw of rows) {
            const item = toModel(raw, gemini);
            if (!item) continue;
            if (secrets.some(value => item.id.includes(value) || item.name.includes(value))) invalid('MODEL_BAD_RESPONSE');
            if (!found.has(item.id)) found.set(item.id, item);
            if (found.size > 10_000) invalid('MODEL_BAD_RESPONSE');
          }
          cursor = gemini ? page.nextPageToken : page.has_more ? page.last_id ?? rows.at(-1)?.id : '';
          if (!cursor) break;
          if (typeof cursor !== 'string' || seen.has(cursor) || i === 19) invalid('MODEL_BAD_RESPONSE');
          seen.add(cursor);
        }
        const models = [...found.values()].sort((a, b) => Number(b.kind === 'chat') - Number(a.kind === 'chat'));
        return { api, baseUrl, models };
      } catch (error) {
        const code = error instanceof SyntaxError ? 'MODEL_BAD_RESPONSE' : apiError(error);
        if (found.size || !['MODEL_HTTP_404', 'MODEL_HTTP_405'].includes(code)) invalid(code);
        failure = code;
      }
    }
  }
  return invalid(failure);
}

export function completionRequest(api: ModelApi, baseUrl: string, id: string, key: string, prompt: string,
  system?: string, headers?: Record<string, string>, maxTokens = 1024) {
  const common = { ...headers, 'content-type': 'application/json' };
  const base = baseUrl.replace(/\/+$/, '');
  if (api === 'google-generative-ai') return {
    url: base + '/models/' + encodeURIComponent(id.replace(/^models\//, '')) + ':generateContent',
    headers: { ...common, 'x-goog-api-key': key },
    body: { contents: [{ role: 'user', parts: [{ text: prompt }] }],
      systemInstruction: system ? { parts: [{ text: system }] } : undefined,
      generationConfig: { maxOutputTokens: maxTokens } },
  };
  if (api === 'anthropic-messages') return {
    url: base.replace(/\/v1$/, '') + '/v1/messages',
    headers: { ...common, 'x-api-key': key, 'anthropic-version': '2023-06-01' },
    body: { model: id, max_tokens: maxTokens, system, messages: [{ role: 'user', content: prompt }] },
  };
  const auth = { ...common, authorization: 'Bearer ' + key };
  if (api === 'openai-responses') return {
    url: base + '/responses', headers: auth,
    body: { model: id, input: prompt, instructions: system, store: false, max_output_tokens: maxTokens },
  };
  const maxField = new URL(base).hostname === 'api.openai.com' ? 'max_completion_tokens' : 'max_tokens';
  return { url: base + '/chat/completions', headers: auth,
    body: { model: id, [maxField]: maxTokens, messages: [{ role: 'user', content: prompt }] } };
}

export async function readCompletion(api: ModelApi, res: Response, test = false) {
  const raw = await readBody(res, 1_048_576);
  const data = JSON.parse(raw);
  if (!data || data.error) invalid('MODEL_BAD_RESPONSE');
  let text: unknown;
  if (api === 'openai-responses') {
    if (!test && data.status && data.status !== 'completed') invalid('MODEL_BAD_RESPONSE');
    text = data.output?.filter((x: {type:string}) => x.type === 'message')
      .flatMap((x: {content: unknown[]}) => x.content).filter((x: {type:string}) => x.type === 'output_text')
      .map((x: {text: string}) => x.text).join('') ?? data.output_text;
  } else if (api === 'google-generative-ai') {
    const candidate = data.candidates?.[0];
    if (!test && candidate?.finishReason && candidate.finishReason !== 'STOP') invalid('MODEL_BAD_RESPONSE');
    text = candidate?.content?.parts?.filter((p: {thought?:boolean}) => !p.thought).map((p: {text:string}) => p.text).join('');
  } else if (api === 'anthropic-messages') {
    if (!test && data.stop_reason && !['end_turn', 'stop_sequence'].includes(data.stop_reason)) invalid('MODEL_BAD_RESPONSE');
    text = data.content?.filter((x: {type:string}) => x.type === 'text').map((x: {text:string}) => x.text).join('');
  } else text = data.choices?.[0]?.message?.content;
  if (typeof text !== 'string' || !text.trim()) invalid('MODEL_BAD_RESPONSE');
  return text;
}

export async function checkRemoteModel(draft: Draft, id: string, detect: boolean, signal: AbortSignal): Promise<ProviderCheckResult> {
  const tests = await Promise.all((detect ? modelApis : [draft.api]).map(async api => {
    const start = Date.now();
    const base = draft.endpoints[api] ?? detectBase(draft.baseUrl, api);
    const request = completionRequest(api, base, id, draft.apiKey, 'Reply only OK.', undefined, draft.headers, 64);
    const item = { api, modelId: id, provider: draft.name };
    try {
      const res = await fetch(request.url, { method: 'POST', headers: request.headers, body: JSON.stringify(request.body),
        signal, redirect: 'error', credentials: 'omit' });
      await readCompletion(api, res, true);
      return { ...item, ok: true, latencyMs: Date.now() - start, message: 'OK' };
    } catch (error) {
      const code = error instanceof SyntaxError ? 'MODEL_BAD_RESPONSE' : apiError(error);
      return { ...item, ok: false, latencyMs: Date.now() - start, code, message: code };
    }
  }));
  const api = tests.find(t => t.ok && t.api === draft.api)?.api ?? tests.find(t => t.ok)?.api ?? draft.api;
  return { api, baseUrl: draft.endpoints[api] ?? detectBase(draft.baseUrl, api), tests };
}
