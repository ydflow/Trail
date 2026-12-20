/** A cloud selection pins one saved credential revision. No credentials or endpoint paths in reports. */
export interface DecisionRoute {
  provider: string;
  model: string;
  origin: string;
  revision: string;
}
export type DecisionProtocol = 'systemone' | 'decisions' | 'rerank' | 'voyage' | 'dashscope';
export interface DecisionPreset {
  id: string;
  label: string;
  protocol: DecisionProtocol;
  endpoint: string;
  models: string[];
}

export const decisionPresets: readonly DecisionPreset[] = [
  { id: 'zleap', label: 'Zleap', protocol: 'systemone', endpoint: 'https://api.zleap.com/v1/systemone', models: ['Zev-1'] },
  { id: 'dtmaas', label: 'Ant Digital DTMaaS', protocol: 'systemone', endpoint: 'https://maas-api.antdigital.com/v1/systemone',
    models: ['lingdt-decision-1.0', 'lingdt-decision-1.1-4b', 'lingdt-decision-1.1-27b'] },
  { id: 'typesafe', label: 'TypeSafe', protocol: 'systemone', endpoint: 'https://api.typesafe.ai/v1/systemone', models: ['jev-latest', 'jev-1.13'] },
  { id: 'openai', label: 'OpenAI Decisions', protocol: 'decisions', endpoint: 'https://api.openai.com/v1/decisions', models: ['gpt-6-luna'] },
  { id: 'siliconflow', label: 'SiliconFlow', protocol: 'rerank', endpoint: 'https://api.siliconflow.cn/v1/rerank',
    models: ['BAAI/bge-reranker-v2-m3', 'netease-youdao/bce-reranker-base_v1', 'Qwen/Qwen3-Reranker-8B', 'Qwen/Qwen3-Reranker-4B', 'Qwen/Qwen3-Reranker-0.6B'] },
  { id: 'aliyun', label: 'Alibaba Cloud', protocol: 'dashscope', endpoint: '',
    models: ['qwen3-rerank', 'gte-rerank-v2', 'qwen3.7-text-rerank'] },
  { id: 'jina', label: 'Jina AI', protocol: 'rerank', endpoint: 'https://api.jina.ai/v1/rerank',
    models: ['jina-reranker-v2-base-multilingual'] },
  { id: 'cohere', label: 'Cohere', protocol: 'rerank', endpoint: 'https://api.cohere.com/v2/rerank',
    models: ['rerank-v5.0-pro', 'rerank-v5.0-fast', 'rerank-v4.0-pro', 'rerank-v4.0-fast', 'rerank-v3.5'] },
  { id: 'voyage', label: 'Voyage AI', protocol: 'voyage', endpoint: 'https://api.voyageai.com/v1/rerank',
    models: ['rerank-2.5', 'rerank-2.5-lite'] },
  { id: 'custom', label: 'Custom', protocol: 'systemone', endpoint: '', models: [] },
];

export interface DecisionConfig {
  provider: string;
  endpoint: string;
  protocol: DecisionProtocol;
  model: string;
}
export interface DecisionStatus {
  preferred: string; // keyword, local or a configured provider
  local: 'ready' | 'manual' | 'missing' | 'downloading' | 'checking' | 'failed';
  percent: number;
  routes: Array<DecisionConfig & DecisionRoute>;
  secure: boolean;
}
export type DecisionCommand =
  | { action: 'status' | 'install' | 'cancel' | 'testLocal' }
  | { action: 'select' | 'remove'; provider: string }
  | { action: 'test' | 'save'; config: DecisionConfig; key?: string };
export const decisionLabel = (route: DecisionRoute) =>
  (decisionPresets.find(p => p.id === route.provider)?.label ?? route.provider) + ' · ' + route.model;
export function publicDecisionRoute({ provider, model, origin, revision }: DecisionRoute): DecisionRoute {
  return { provider, model, origin, revision };
}
