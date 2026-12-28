// Loaded from the packaged resources directory by the Windows beta. Trail owns credentials.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const effort = { minimal: 'low', low: 'low', medium: 'high', high: 'high', xhigh: 'max' };
const settings = {
  DeepSeek: { thinkingFormat: 'deepseek', requiresReasoningContentOnAssistantMessages: true },
  Qwen: { thinkingFormat: 'qwen' },
  Kimi: { supportsReasoningEffort: true, requiresReasoningContentOnAssistantMessages: true },
  GLM: { supportsReasoningEffort: false }
};
const compat = {
  supportsStore: false, supportsDeveloperRole: false, supportsReasoningEffort: false,
  maxTokensField: 'max_tokens'
};

export default function trailPresets(pi) {
  const presets = JSON.parse(readFileSync(join(process.cwd(), 'pi', 'llm-presets.json'), 'utf8'));
  const overrides = JSON.parse(process.env.FINAGENT_PROVIDER_OVERRIDES || '[]');
  for (const [provider, preset] of Object.entries(presets)) {
    const records = overrides.filter(row => row.provider === provider);
    // User-defined providers with their own endpoints always retain ownership.
    if (records.some(row => row.baseUrl || row.models || row.api)) continue;
    const key = records.find(row => row.apiKey)?.apiKey;
    const ready = Boolean(key?.trim());
    const variable = 'TRAIL_PI_PRESET_' + provider.toUpperCase();
    if (ready) process.env[variable] = key;
    const models = preset.models.map(model => ({
      id: model.id, name: model.name, input: ['text'], contextWindow: 128000, maxTokens: 8192,
      reasoning: provider !== 'GLM',
      ...(provider === 'DeepSeek' || provider === 'Kimi' ? { thinkingLevelMap: effort } : {}),
      compat: { ...compat, ...settings[provider] },
      cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 }
    }));
    // Pi lists only authenticated models. A separate, local-only API lets Trail
    // show the picker before setup. It has no HTTP transport and no remote URL.
    const transport = ready ? {
      api: 'openai-completions', apiKey: '$' + variable, baseUrl: preset.baseUrl
    } : {
      api: 'trail-local-setup-' + provider, apiKey: 'LOCAL_SETUP_ONLY', baseUrl: 'local://setup',
      streamSimple() {
        throw new Error('请先在「设置 → 模型服务」中保存 ' + provider + ' 的 API 密钥。');
      }
    };
    pi.registerProvider(provider, { ...transport, models });
  }
}
