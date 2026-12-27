import { afterAll, beforeAll, expect, it } from 'bun:test';
import React, { act } from 'react';
import { Provider } from 'jotai';
import type { EffectiveResearchPlan, ResearchRequestV1 } from '@finagent/core';
import { fallbackClient, FinagentClientProvider, type FinagentClient } from '../../client';
import { withI18n } from '../../test/i18n';
import { installHappyDom } from '../../test/setupHappyDom';

let restore: () => void;
beforeAll(() => { restore = installHappyDom().restore; });
afterAll(() => restore());

const initial: EffectiveResearchPlan = {
  version: 1, id: 'local', strategyVersion: 'v1', snapshotId: 'snapshot', capabilityIds: ['market.quote'],
  model: { provider: 'local', model: 'local-research-v1', config: 'test' },
  availableModel: { provider: 'test', model: 'ExampleModel' },
  request: {
    version: 1, symbol: '600519.SH', question: '收盘价是多少？', mode: 'quick', timeZone: 'Asia/Shanghai',
    strategyId: 'comprehensive', model: 'local', allowedSources: ['market'], options: { tools: ['market.quote'] },
    permissions: { portfolio: false, personalNotes: false, externalModel: false },
    budget: { toolCalls: 3, modelCalls: 1 },
  },
};

it('previews report review through the existing role picker without granting access or starting a run', async () => {
  const { createRoot } = await import('react-dom/client');
  const { PlanReview } = await import('./PlanReview');
  const container = document.body.appendChild(document.createElement('div'));
  const root = createRoot(container);
  const field = (id: string) => container.querySelector<HTMLInputElement>('[data-testid="' + id + '"]')!;
  const click = (id: string) => act(async () => field(id).click());
  const toggle = () => field('plan-review-report');
  const previews: ResearchRequestV1[] = [];
  let starts = 0;
  let reject = false;
  const client: FinagentClient = { ...fallbackClient, research: {
    ...fallbackClient.research!,
    preview: async request => {
      previews.push(request);
      if (reject) return { ok: false, error: { code: 'RESEARCH_MODEL_UNAVAILABLE', message: 'Unavailable' } };
      return { ok: true, data: { ...initial, id: 'preview-' + previews.length, request,
        externalModel: request.permissions.externalModel ? initial.availableModel : undefined } };
    },
  } };
  function Review({ busy }: { busy: boolean }) {
    const [plan, setPlan] = React.useState(initial);
    return <PlanReview plan={plan} suggestion="quick" busy={busy} error="" onChange={setPlan}
      onBack={() => {}} onStart={() => { starts++; }} />;
  }
  const render = (busy: boolean) => act(async () => root.render(withI18n(<Provider>
    <FinagentClientProvider client={client}><Review busy={busy} /></FinagentClientProvider>
  </Provider>, 'zh-CN')));
  try {
    await render(true);
    expect(toggle().disabled).toBe(true);
    await render(false);
    expect(toggle().checked).toBe(false);
    expect(toggle().closest('label')?.textContent).toContain('ExampleModel');
    expect(toggle().closest('label')?.textContent).toContain('可能计费');
    expect(toggle().closest('label')?.textContent).toContain('问题全文');
    expect(previews).toEqual([]);
    await click('plan-review-report');
    expect(previews[0]).toEqual({ ...initial.request, options: { ...initial.request.options, roles: { report: 'configured' } },
      budget: { toolCalls: 3, modelCalls: 2 }, permissions: { ...initial.request.permissions, externalModel: true } });
    expect(toggle().checked).toBe(true);
    await click('plan-permissions');
    expect(field('role-model-report').value).toBe('configured');
    await act(async () => {
      const market = field('role-model-market');
      market.value = 'configured';
      market.dispatchEvent(new Event('change', { bubbles: true }));
    });
    await click('permissions-back');
    await click('plan-review-report');
    expect(previews.at(-1)?.options?.roles).toEqual({ market: 'configured' });
    expect(previews.at(-1)?.permissions.externalModel).toBe(true);
    expect(previews.at(-1)?.budget.modelCalls).toBe(2);
    await click('plan-reset');
    expect(previews.at(-1)?.permissions.externalModel).toBe(false);
    expect(previews.at(-1)?.budget.modelCalls).toBe(1);
    reject = true;
    await click('plan-review-report');
    expect(toggle().checked).toBe(false);
    expect(field('plan-start').disabled).toBe(true);
    expect(starts).toBe(0);
  } finally {
    await act(async () => root.unmount());
    container.remove();
  }
});

it('narrows only the current selection to Tushare data and removes roles with no remaining inputs', async () => {
  const { createRoot } = await import('react-dom/client');
  const { PlanReview } = await import('./PlanReview');
  const element = document.body.appendChild(document.createElement('div'));
  const root = createRoot(element);
  const previews: ResearchRequestV1[] = [];
  const client: FinagentClient = {
    ...fallbackClient,
    tushare: { ...fallbackClient.tushare!, status: async () => ({ ok: true, data: { enabled: true, configured: true } }) },
    research: { ...fallbackClient.research!, preview: async req => {
      previews.push(req);
      return { ok: true, data: { ...initial, request: req } };
    } },
  };
  const plan: EffectiveResearchPlan = {
    ...initial, capabilityIds: ['market.quote', 'research.news'], availableTools: ['market.quote', 'market.kline', 'research.news'],
    request: { ...initial.request, allowedSources: ['market', 'research'], options: {
      tools: ['market.quote', 'research.news'], roles: { research: 'configured', report: 'configured' },
    }, permissions: { ...initial.request.permissions, externalModel: true }, budget: { toolCalls: 3, modelCalls: 3 } },
  };
  try {
    await act(async () => root.render(withI18n(<Provider><FinagentClientProvider client={client}>
      <PlanReview plan={plan} suggestion="quick" busy={false} error="" onChange={() => {}} onBack={() => {}} onStart={() => {}} />
    </FinagentClientProvider></Provider>)));
    await act(async () => element.querySelector<HTMLButtonElement>('[data-testid="plan-tushare"]')!.click());
    expect(previews[0].options?.tools).toEqual(['market.quote']);
    expect(previews[0].options?.roles).toEqual({ report: 'configured' });
    expect(previews[0].budget.modelCalls).toBe(2);
  } finally {
    await act(async () => root.unmount());
    element.remove();
  }
});

it.each(['keyword', 'reset'])('withdraws probe authorization and its budget on %s', async action => {
  const { createRoot } = await import('react-dom/client');
  const { PlanReview } = await import('./PlanReview');
  const container = document.body.appendChild(document.createElement('div'));
  const root = createRoot(container);
  const field = (id: string) => container.querySelector<HTMLInputElement>('[data-testid="' + id + '"]')!;
  const click = (id: string) => act(async () => field(id).click());
  const original: EffectiveResearchPlan = { ...initial, request: { ...initial.request,
    filingRefs: [{ documentId: '00000000-0000-4000-8000-000000000001', segmentId: 'p1-s1' }],
    allowedSources: ['company'], options: { decision: 'multi' }, budget: { toolCalls: 3, modelCalls: 4 },
  } };
  const previews: ResearchRequestV1[] = [];
  const client: FinagentClient = { ...fallbackClient, research: { ...fallbackClient.research!,
    preview: async request => {
      previews.push(request);
      return { ok: true, data: { ...original, request, id: String(previews.length) } };
    },
  } };
  function Review() {
    const [plan, setPlan] = React.useState(original);
    return <PlanReview plan={plan} suggestion="quick" busy={false} error="" onChange={setPlan}
      onBack={() => {}} onStart={() => { throw Error('Unexpected dispatch'); }} />;
  }
  try {
    await act(async () => root.render(withI18n(<Provider>
      <FinagentClientProvider client={client}><Review /></FinagentClientProvider>
    </Provider>, 'zh-CN')));
    await click('plan-probe');
    expect(previews.at(-1)?.options?.probe).toBe(true);
    expect(previews.at(-1)?.budget.modelCalls).toBe(6);
    if (action === 'keyword') {
      await act(async () => {
        const select = field('plan-decision');
        select.value = '';
        select.dispatchEvent(new Event('change', { bubbles: true }));
      });
    } else {
      await click('plan-permissions');
      await click('permission-reset');
    }
    expect(previews.at(-1)?.options?.probe).toBeUndefined();
    expect(previews.at(-1)?.options?.decision).toBeUndefined();
    expect(previews.at(-1)?.budget.modelCalls).toBe(1);
    expect(field('plan-probe')).toBeNull();
  } finally {
    await act(async () => root.unmount());
    container.remove();
  }
});

it('leaves the ordinary local and offline sample plans unchanged', async () => {
  const { createRoot } = await import('react-dom/client');
  const { PlanReview } = await import('./PlanReview');
  const { DeskMode } = await import('../layout/desktop/DeskMode');
  const container = document.body.appendChild(document.createElement('div'));
  const root = createRoot(container);
  try {
    for (const sample of [false, true]) {
      const mode = { sample, setHidden: () => {}, feed: null, label: '', feedLabel: '', ai: false };
      const plan = sample ? initial : { ...initial, availableModel: undefined };
      await act(async () => root.render(withI18n(<Provider><DeskMode.Provider value={mode}>
        <PlanReview plan={plan} suggestion="quick" busy={false} error="" onChange={() => {}} onBack={() => {}} onStart={() => {}} />
      </DeskMode.Provider></Provider>)));
      expect(container.querySelector('[data-testid="plan-review-report"]')).toBeNull();
      expect(container.querySelector('[data-testid="plan-start"]')).toBeTruthy();
    }
  } finally {
    await act(async () => root.unmount());
    container.remove();
  }
});

it('preselects multi-hop only for new plans with originals and a usable preference', async () => {
  const { withDecisionDefault } = await import('../filings/DecisionPicker');
  const route = { provider: 'custom', model: 'test', revision: 'rev1', origin: 'https://example.invalid' };
  let preferred = route.provider;
  let reads = 0;
  const client: FinagentClient = { ...fallbackClient, filings: {
    ...fallbackClient.filings!,
    decisions: async command => {
      expect(command).toEqual({ action: 'status' });
      reads++;
      return { ok: true, data: {
        preferred, local: 'ready', percent: 100, secure: true,
        routes: [{ ...route, protocol: 'rerank', endpoint: route.origin + '/private/path' }],
      } };
    },
  } };
  const draft: ResearchRequestV1 = { ...initial.request,
    filingRefs: [{ documentId: '00000000-0000-4000-8000-000000000001', segmentId: 'p1-s1' }],
  };
  const explicit = { ...draft, options: { ...draft.options, decision: 'single' as const } };
  expect(await withDecisionDefault(client, initial.request)).toBe(initial.request);
  expect(await withDecisionDefault(client, explicit)).toBe(explicit);
  expect(reads).toBe(0);

  const plan = await withDecisionDefault(client, draft);
  expect(plan.options).toEqual({ ...draft.options, decision: 'multi', decisionRoute: route });
  expect(plan.budget).toEqual({ ...draft.budget, modelCalls: 4 });
  expect(plan.permissions.externalModel).toBe(false);
  expect(await withDecisionDefault(client, plan)).toBe(plan);
  expect(reads).toBe(1);
  preferred = 'local';
  const local = await withDecisionDefault(client, draft);
  expect(local.options).toEqual({ ...draft.options, decision: 'multi' });
  expect(local.budget).toEqual(plan.budget);
  for (preferred of ['keyword', 'removed-provider']) {
    expect(await withDecisionDefault(client, draft)).toBe(draft);
  }
  expect(draft.budget.modelCalls).toBe(1);
  expect(draft.options?.decision).toBeUndefined();
});
