import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { decisionLabel, publicDecisionRoute, type DecisionRoute, type DecisionStatus, type ResearchRequestV1 } from '@finagent/core';
import { useFinagentClient, type FinagentClient } from '../../client';

export async function decisionStatus(client: FinagentClient) {
  const result = await client.filings?.decisions?.({ action: 'status' });
  return result?.ok ? result.data : undefined;
}

export function useDecisionStatus(enabled: boolean) {
  const client = useFinagentClient();
  const [status, set] = useState<DecisionStatus>();
  useEffect(() => {
    if (!enabled) return;
    let active = true;
    void decisionStatus(client).then(data => { if (active) set(data); }).catch(() => undefined);
    return () => { active = false; };
  }, [enabled, client]);
  return status;
}

export function preferredRoute(state?: DecisionStatus) {
  const route = state?.routes.find(item => item.provider === state.preferred);
  return route && publicDecisionRoute(route);
}

/** Apply the explicit preference only on new plans with selected originals, never on resume or edits. */
export async function withDecisionDefault(client: FinagentClient, request: ResearchRequestV1) {
  if (!request.filingRefs?.length || request.options?.decision || !client.filings?.decisions) return request;
  const state = await decisionStatus(client);
  const route = preferredRoute(state);
  if (!route && state?.preferred !== 'local') return request;
  return { ...request, options: { ...request.options, decision: 'multi' as const, ...(route && { decisionRoute: route }) },
    budget: { ...request.budget, modelCalls: request.budget.modelCalls + 3 } };
}

export function DecisionPicker({ status, route, change, disabled }: {
  status?: DecisionStatus; route?: DecisionRoute; change: (route?: DecisionRoute) => void; disabled: boolean;
}) {
  const { t } = useTranslation();
  const current = status?.routes.some(r => r.revision === route?.revision);
  return <>
    <label className="td-row">{t('lookup.dmTitle')}
      <select data-testid="decision-picker" title={route && decisionLabel(route)} disabled={disabled} value={route?.revision ?? 'local'} onChange={event => {
        const item = status?.routes.find(r => r.revision === event.target.value);
        change(item && publicDecisionRoute(item));
      }}>
        <option value="local">{t('lookup.local')}</option>
        {route && !current && <option disabled value={route.revision}>{decisionLabel(route)}</option>}
        {status?.routes.map(r => <option key={r.revision} value={r.revision}>{decisionLabel(r)}</option>)}
      </select>
    </label>
    {route ? <small>{route.origin} · {t('lookup.dmSend')}</small> :
      <small>{status && !['ready', 'manual'].includes(status.local) ? t('lookup.dmMissing') : t('lookup.notice')}</small>}
  </>;
}
