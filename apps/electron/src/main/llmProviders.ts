import type { ApiError, CredentialInfo, LlmModel, ProviderStatus } from '@finagent/core';

// Evaluation and market credentials share the vault but are not Pi providers.
export function isLlmProvider(name: string): boolean {
  return !['runtime', 'unknown', 'langfuse', 'langsmith'].includes(name)
    && !name.startsWith('financial:') && !name.startsWith('custom:');
}

export function providerStatuses(
  models: LlmModel[],
  credentials: CredentialInfo[],
  defaultProvider?: string,
  error?: ApiError,
): ProviderStatus[] {
  const active = defaultProvider && isLlmProvider(defaultProvider) ? defaultProvider : undefined;
  if (error) {
    if (error.code === 'PI_UNKNOWN_PROVIDER') {
      const custom = credentials.find(info => info.provider === active && info.custom);
      // An incomplete custom definition is not registered until its key is saved.
      return [{
        provider: active ?? 'runtime',
        displayName: active ?? 'Pi Runtime',
        status: custom && !custom.configured ? 'missing_credential' : 'unavailable',
      }];
    }
    if (error.code === 'PI_LLM_ENV_MISSING') {
      return [{ provider: 'runtime', displayName: 'Pi Runtime', status: 'missing_credential', message: error.message }];
    }
    return [{ provider: 'runtime', displayName: 'Pi Runtime', status: 'runtime_error', message: error.message }];
  }

  // Pi returns only authenticated models. Keep the selected provider editable
  // even when its last key is removed and the registry becomes empty.
  const counts = new Map<string, number>();
  const authenticated = new Set<string>();
  for (const { provider, api } of models) {
    if (!isLlmProvider(provider)) continue;
    counts.set(provider, (counts.get(provider) ?? 0) + 1);
    // Pi can also resolve credentials from the shell or its own auth store.
    // The Windows setup-only transport has no remote API and is never ready.
    if (api && !api.startsWith('trail-local-setup-')) authenticated.add(provider);
  }
  if (active && !counts.has(active)) counts.set(active, 0);
  for (const { provider } of credentials) {
    if (!counts.has(provider)) counts.set(provider, 0);
  }

  return Array.from(counts, ([provider, modelCount]): ProviderStatus => {
    const configured = credentials.find(info => info.provider === provider)?.configured ?? authenticated.has(provider);
    return {
      provider,
      displayName: provider === 'deepseek' ? 'DeepSeek' : provider,
      modelCount,
      status: !configured ? 'missing_credential' : modelCount ? 'connected' : 'unavailable',
    };
  });
}
