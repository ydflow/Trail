import { useEffect, useState } from 'react';
import { useAtomValue } from 'jotai';
import type { ApiResult, CalcIndex, StaticInfo } from '@finagent/core';
import { workspaceRefreshAtom } from '../../atoms';
import { useFinagentClient } from '../../client';

// The quote, valuation and company profile have independent data entitlements.
export function useSecurityFundamentals(symbol: string | null) {
  const client = useFinagentClient();
  const revision = useAtomValue(workspaceRefreshAtom);
  const [valuation, setValuation] = useState<ApiResult<CalcIndex> | null>(null);
  const [profile, setProfile] = useState<ApiResult<StaticInfo> | null>(null);

  useEffect(() => {
    setValuation(null);
    setProfile(null);
    if (!symbol) return;
    let cancelled = false;
    const failure = { ok: false, error: { code: 'NETWORK_ERROR', message: '' } } as const;
    void client.market.getCalcIndex(symbol).catch(() => failure).then(result => {
      if (!cancelled) setValuation(result);
    });
    void client.market.getStaticInfo(symbol).catch(() => failure).then(result => {
      if (!cancelled) setProfile(result);
    });
    return () => { cancelled = true; };
  }, [client, symbol, revision]);

  return {
    calcIndex: valuation?.ok && valuation.data.symbol === symbol ? valuation.data : null,
    valuationError: valuation && !valuation.ok ? valuation.error.code : null,
    staticInfo: profile?.ok && profile.data.symbol === symbol ? profile.data : null,
    profileError: profile && !profile.ok ? profile.error.code : null,
  };
}
