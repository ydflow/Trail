import type { CustomProviderModel, ModelApi } from '@finagent/core';

export const presets: ReadonlyArray<[string, string, ModelApi]> = [
  ['蚂蚁百灵', 'https://maas-api.antdigital.com/v1', 'openai-completions'],
  ['DeepSeek', 'https://api.deepseek.com', 'openai-completions'],
  ['通义千问', 'https://dashscope.aliyuncs.com/compatible-mode/v1', 'openai-completions'],
  ['Kimi', 'https://api.moonshot.cn/v1', 'openai-completions'],
  ['智谱 GLM', 'https://open.bigmodel.cn/api/paas/v4', 'openai-completions'],
  ['OpenAI', 'https://api.openai.com/v1', 'openai-responses'],
  ['Anthropic', 'https://api.anthropic.com', 'anthropic-messages'],
  ['Gemini', 'https://generativelanguage.googleapis.com/v1beta', 'google-generative-ai'],
];

export const apiLabel: Record<ModelApi, string> = {
  'openai-completions': 'OpenAI Chat', 'openai-responses': 'Responses',
  'anthropic-messages': 'Anthropic', 'google-generative-ai': 'Gemini',
};

// Adapted from yetone/magpie internal/gui/assets/modelfind.js (MIT).
export function matchModel(query: string, ...values: Array<string | undefined>) {
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const hay = values.join(' ').toLowerCase();
  return words.every(w => hay.includes(w));
}

export function mergeCatalog(kept: CustomProviderModel[], incoming: CustomProviderModel[]) {
  const rows = new Map(kept.map(row => [row.id, row]));
  for (const model of incoming) {
    // A refresh never changes an existing alias, protocol, or user override.
    const old = rows.get(model.id);
    rows.set(model.id, old ? { ...model, ...old } : model);
  }
  return [...rows.values()];
}

export function headerValues(text: string, reset: boolean) {
  if (!text.trim()) return reset ? {} : undefined;
  const headers: Record<string, string> = {};
  for (const line of text.split(/\r?\n/).filter(x => x.trim())) {
    const i = line.indexOf(':');
    const name = line.slice(0, i).trim().toLowerCase();
    if (i < 1 || !/^[a-z][\w-]*$/.test(name) || Object.hasOwn(headers, name)) throw new Error('INVALID_HEADERS');
    headers[name] = line.slice(i + 1).trim();
  }
  return headers;
}

export function modelError(code: string) {
  const errors: Record<string, string> = {
    INVALID_MODEL_URL: 'invalidUrl', REENTER_KEY: 'newKey', KEY_REQUIRED: 'keyRequired',
    MODEL_BAD_RESPONSE: 'badResponse', INVALID_HEADERS: 'invalidHeaders', INVALID_MODEL: 'invalidModel', MODEL_BUSY: 'busy',
    MODEL_DUPLICATE: 'duplicate', MODEL_NETWORK: 'network', MODEL_TIMEOUT: 'timeout',
    MODEL_HTTP_401: 'auth', MODEL_HTTP_403: 'auth', MODEL_HTTP_429: 'rate',
    MODEL_HTTP_404: 'noList', MODEL_HTTP_405: 'noList', MODEL_NO_LIST: 'noList',
    RUNTIME_RESTART_UNSUPPORTED: 'restartUnsupported',
  };
  return 'settings.model.' + (errors[code] ?? 'requestFailed');
}
