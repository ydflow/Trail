import type { ApiResult } from '@finagent/core';

export async function readSkill<T>(load: () => Promise<ApiResult<T>>, fallback: string): Promise<ApiResult<T>> {
  const unavailable: ApiResult<T> = { ok: false, error: { code: 'SKILL_READ_FAILED', message: fallback } };
  try {
    const result = await load();
    return result.ok || result.error.message.trim() ? result : unavailable;
  } catch {
    return unavailable;
  }
}
