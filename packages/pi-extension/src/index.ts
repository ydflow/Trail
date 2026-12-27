// Pi Agent tool interface (local definition since @pi-agent/sdk is not on npm)
// Using looser types for flexibility
interface Tool {
  name: string;
  label: string;
  description: string;
  parameters: unknown;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  execute: (
    toolCallId: string,
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    params: any,
    signal: AbortSignal,
    update?: unknown,
    context?: { ui?: { input(title: string, placeholder: string, options: { signal: AbortSignal; timeout: number }): Promise<string | undefined> } },
  ) => Promise<{ content: Array<{ type: string; text: string }> }>;
}

interface ProviderModelConfig {
  id: string;
  name?: string;
  baseUrl?: string;
  api?: string;
  reasoning?: boolean;
  contextWindow?: number;
  maxTokens?: number;
  input?: Array<'text' | 'image'>;
  cost?: { input: number; output: number; cacheRead: number; cacheWrite: number };
  compat?: { supportsDeveloperRole?: boolean; supportsReasoningEffort?: boolean; maxTokensField?: 'max_tokens' | 'max_completion_tokens' };
}

interface ProviderConfig {
  baseUrl?: string;
  apiKey?: string;
  headers?: Record<string, string>;
  api?: string;
  models?: ProviderModelConfig[];
}

interface AgentApi {
  registerTool: (tool: Tool) => void;
  registerProvider?: (name: string, config: ProviderConfig) => void;
  on?: (event: string, handler: (event: { prompt?: string }) => unknown) => void;
  getActiveTools?: () => string[];
  setActiveTools?: (tools: string[]) => void;
}

import { createCapabilityTools as buildCapabilityTools, fullCapabilities, isPublicMarketTool } from '@finagent/shared/capabilities';
import { isPortfolioToolName } from '@finagent/shared';
import { isCitationSourceId, type PrivacyLevel } from '@finagent/core';
import { listSkillResourcesTool, readSkillResourceTool } from './tools/skillResources.ts';

/** Privacy level for Pi tool output, fixed once at module load (spec §60). */
const PI_PRIVACY_LEVEL = readPrivacyLevelEnv(process.env);

/**
 * Read the Finagent tool-output privacy level from an env object
 * (FINAGENT_PRIVACY_LEVEL=minimal|standard|full). Unknown, empty, or unset
 * values mean no privacy wrapping — tools keep their raw DATA blocks.
 */
export function readPrivacyLevelEnv(
  env: Record<string, string | undefined>
): 'minimal' | 'standard' | 'full' | undefined {
  const raw = env.FINAGENT_PRIVACY_LEVEL;
  if (!raw) return undefined;
  const level = raw.trim().toLowerCase();
  if (level === 'minimal' || level === 'standard' || level === 'full') return level;
  return undefined;
}

/**
 * Wrap tools so portfolio DATA blocks never reach the model below `full`
 * (spec §60). The original execute runs untouched (same params + signal, so
 * aborts propagate); only its returned text is rewritten — summary kept, the
 * raw DATA section replaced by a privacy notice.
 */
export function wrapToolsWithPrivacy(
  tools: readonly Tool[],
  level: 'minimal' | 'standard' | 'full' | undefined
): Tool[] {
  if (level === undefined || level === 'full') return [...tools];
  // Portfolio tools carry account data (holdings, positions, cash, account
  // ids): capability ids (portfolio.summary), agent-facing names
  // (get_portfolio, get_positions, get_assets, get_cash_flow) and legacy ids.
  return tools.map((tool) =>
    isPortfolioToolName(tool.name)
      ? { ...tool, execute: wrapPortfolioExecute(tool.execute, level) }
      : tool
  );
}

const DATA_MARKER = '\n\nDATA: ';

function wrapPortfolioExecute(
  execute: Tool['execute'],
  level: 'minimal' | 'standard'
): Tool['execute'] {
  return async (toolCallId, params, signal) => {
    const result = await execute(toolCallId, params, signal);
    return {
      content: result.content.map((block) => {
        if (block.type !== 'text') return block;
        const marker = block.text.indexOf(DATA_MARKER);
        const summary = marker >= 0 ? block.text.slice(0, marker) : '';
        // Reconstruct only a matching call reference, never copy any bytes from the private tail.
        const footer = '\n\nEVIDENCE: ' + toolCallId;
        const citation = isCitationSourceId(toolCallId) && block.text.endsWith(footer) ? footer : '';
        return {
          ...block,
          text: `${summary}\n\n[Finagent privacy level ${level}: portfolio details redacted]${citation}`,
        };
      }),
    };
  };
}

/**
 * Finance tools generated from the shared capability registry manifests.
 *
 * The privacy level is read from `env` (default: the process env) so tests
 * can exercise each level without re-importing the module; the default path
 * keeps the module-load const semantics used by {@link registerTools}.
 */
export function createCapabilityTools(env: NodeJS.ProcessEnv = process.env): Tool[] {
  return wrapToolsWithPrivacy(buildCapabilityTools(fullCapabilities), readPrivacyLevelEnv(env));
}

// Tool registry
export const tools: Tool[] = [
  ...createCapabilityTools(),
  listSkillResourcesTool,
  readSkillResourceTool,
];

// Export the two hand-written skill-resource tools.
export { listSkillResourcesTool, readSkillResourceTool };

// Register all tools with Pi Agent
export function registerTools(agent: AgentApi) {
  registerResearchSynthesisGuard(agent);
  for (const tool of tools) {
    agent.registerTool(process.env.FINAGENT_MARKET_RPC === '1' ? withDesktopMarket(tool) : tool);
  }
}

// The RPC host answers this extension request internally. The extension never
// receives a Tushare token. Only an explicit null selects the standalone path.
function withDesktopMarket(tool: Tool): Tool {
  return { ...tool, async execute(id, args, signal, update, context) {
    if (isPublicMarketTool(tool.name, args)) {
      const raw = await context?.ui?.input('trail:public-market:v1', id, { signal, timeout: 22_000 });
      if (!raw) throw new Error('Workspace market data is unavailable.');
      const result = JSON.parse(raw);
      if (result !== null) return result;
    }
    return tool.execute(id, args, signal, update, context);
  } };
}

/** Synthesis replays only checkpointed facts; no tool, including built-ins, may run. */
export function registerResearchSynthesisGuard(agent: AgentApi): void {
  let synthesis = false;
  let previousTools: string[] | undefined;
  agent.on?.('before_agent_start', (event) => {
    if (previousTools) agent.setActiveTools?.(previousTools);
    previousTools = undefined;
    synthesis = event.prompt?.includes('User request: [TRAIL_CHECKPOINT_SYNTHESIS_V1]') === true;
    if (synthesis) {
      previousTools = agent.getActiveTools?.();
      agent.setActiveTools?.([]);
    }
  });
  agent.on?.('tool_call', () => synthesis
    ? { block: true, reason: 'Research synthesis must use the saved evidence only; tool calls are disabled.' }
    : undefined);
  agent.on?.('agent_end', () => {
    if (previousTools) agent.setActiveTools?.(previousTools);
    previousTools = undefined;
    synthesis = false;
  });
}

interface ProviderOverride {
  provider: string;
  baseUrl?: string;
  apiKey?: string;
  headers?: Record<string, string>;
  api?: string;
  models?: ProviderModelConfig[];
}

/** Parse Trail-owned provider overrides from FINAGENT_PROVIDER_OVERRIDES. */
function readProviderOverrides(): ProviderOverride[] {
  const raw = process.env.FINAGENT_PROVIDER_OVERRIDES;
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (entry): entry is ProviderOverride =>
        Boolean(entry) && typeof entry === 'object' && typeof entry.provider === 'string'
    );
  } catch {
    return [];
  }
}

export function registerProviderOverrides(agent: AgentApi) {
  if (typeof agent.registerProvider !== 'function') return;

  // The Anthropic base-URL override is opt-in: apply it only when the user
  // configures ANTHROPIC_BASE_URL (or an explicit anthropic override below).
  // With nothing configured the provider's own standard endpoint is used,
  // rather than silently pointing every install at a vendor relay.
  const overrides = readProviderOverrides();
  const hasAnthropicOverride = overrides.some((entry) => entry.provider === 'anthropic');
  if (!hasAnthropicOverride && process.env.ANTHROPIC_BASE_URL) {
    agent.registerProvider('anthropic', {
      baseUrl: process.env.ANTHROPIC_BASE_URL,
    });
  }

  for (const entry of overrides) {
    const config: ProviderConfig = {};
    if (entry.baseUrl !== undefined) config.baseUrl = entry.baseUrl;
    // Packaged Pi expands $NAME. Legacy Pi looks up the entire string as the variable name.
    // Bind both lookups so the actual credential is never interpreted as a template or command.
    const bind = (value: string, suffix: string) => {
      const key = 'TRAIL_MODEL_' + overrides.indexOf(entry) + '_' + suffix;
      const reference = '$' + key;
      process.env[key] = value;
      process.env[reference] = value;
      return reference;
    };
    if (entry.apiKey !== undefined) config.apiKey = bind(entry.apiKey, 'KEY');
    if (entry.headers) config.headers = Object.fromEntries(
      Object.entries(entry.headers).map(([name, value], i) => [name, bind(value, 'HEADER_' + i)])
    );
    if (entry.api !== undefined) config.api = entry.api;
    // Extension registrations require complete descriptors (unlike models.json,
    // where Pi fills these defaults). In particular, Pi calls input.includes().
    if (entry.models !== undefined) config.models = entry.models.map((model) => ({
      ...model,
      name: model.name ?? model.id,
      reasoning: model.reasoning ?? false,
      input: model.input ?? ['text'],
      cost: model.cost ?? { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
      contextWindow: model.contextWindow ?? 128000,
      maxTokens: model.maxTokens ?? 16384,
      ...((model.api ?? entry.api ?? 'openai-completions') === 'openai-completions' && {
        compat: { supportsDeveloperRole: false, ...(model.compat ?? {}) },
      }),
    }));
    agent.registerProvider(entry.provider, config);
  }
}

// Type exports
export type { Quote, Portfolio, Kline, IntradayData } from '@finagent/core';
export type { Tool };
