import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { MethodReplay, TrialCase, TrialMetrics } from '@finagent/core';
import { Dialog } from '../primitives/Dialog';

export const metrics = ['recalled', 'retained', 'cited', 'correct', 'missed', 'blocked', 'unsupported', 'stable', 'p95', 'cost', 'invalid'] as const;
export type Metric = typeof metrics[number];
export type Detail = 'configuration' | 'rules' | Metric | TrialCase;
export function ratio(m: TrialMetrics, key: Metric): [number, number] {
  switch (key) {
    case 'invalid': return [m.invalid, m.invalid + m.valid];
    case 'cited': return [m.cited, m.citations];
    case 'recalled': case 'missed': return [m[key], m.required];
    case 'blocked': return [m.blocked, m.supported];
    case 'retained': return [m.retained, m.anchors];
    case 'p95': return [m.p95 ?? 0, 2 * m.valid];
    case 'cost': return [m.cost, 2 * m.valid];
    default: return [m[key], m.valid];
  }
}
export function display(m: TrialMetrics, key: Metric) {
  const [a, b] = ratio(m, key);
  if (!b) return '—';
  if (key === 'cost') return '¥' + a.toFixed(2);
  if (key === 'p95') return a.toFixed(1) + ' ms';
  return a + ' / ' + b;
}

function CaseAnswers({ item }: { item: TrialCase }) {
  const { t } = useTranslation();
  return <section className="mt-case" data-testid="trial-answers">
    <h3>{item.id} · {item.symbol}　{item.question}</h3>
    <p>{item.cutoff}　{item.event} · {item.template}</p>
    <p>{t('trial.expected')}　{t('trial.' + item.expected)}　{item.evidence}</p>
    {item.observations.map(o => <article key={o.arm} data-testid="trial-answer">
      <header><b>{t('trial.' + o.arm)}</b>
        {o.risks.map(r => <em key={r}>{t('trial.' + r)}</em>)}
        {o.issues.map(r => <em key={r}>{t('trial.' + r)}</em>)}
        {!o.issues.length && !o.risks.length && <small>{t('trial.passed')}</small>}
      </header>
      <p>{t('trial.requested')}　{o.requested.slice(0, 14)}</p>
      {!o.runs.length && <p>{t('trial.noRuns')}</p>}
      {o.runs.map((run, i) => <details key={i} open={i === 0}>
        <summary>{t('trial.times', { n: i + 1 })} · {t('trial.' + run.verdict)} · {run.latencyMs.toFixed(1)} ms · ¥{run.cost.toFixed(2)}</summary>
        <p>{t('trial.observed')}　{run.strategy} · {run.calls.join(' / ')} · {run.method ? run.method.slice(0, 12) + ' · ' : ''}
          {run.targets.map(k => t('trial.' + (k === 'revenue' ? 'targetRevenue' : k))).join(' → ') || t('trial.noProbe')}
          {' · '}{t('trial.rank')} {run.ranks}</p>
        <div>{run.answer}</div>
        {run.citation && <blockquote>{run.citation.published} · {run.citation.segment}　{run.citation.quote}</blockquote>}
        <small>{t('trial.runId')}　{run.runId}<br/>{run.plan.slice(0, 20)} · {run.snapshot.slice(0, 12)} · {run.model} · {run.scorer}</small>
      </details>)}
    </article>)}
  </section>;
}

export function TrialDetails({ report, detail, close }: { report: MethodReplay; detail: Detail; close: () => void }) {
  const { t, i18n } = useTranslation();
  const [selected, choose] = useState(typeof detail === 'object' ? detail : report.cases[0]);
  const { config } = report;
  const metric = typeof detail === 'string' && detail !== 'configuration' && detail !== 'rules' ? detail : undefined;
  return <Dialog open onClose={close} title={t('trial.' + (typeof detail === 'object' ? 'cases' : detail))} className="mt-modal">
    {detail === 'configuration' ? <section data-testid="trial-config">
      <p>{t('trial.policy')}</p><p>{t('trial.isolation')}</p>
      <dl>{Object.entries({ runId: report.id + ' · ' + new Date(report.at).toLocaleString(i18n.language),
        dataset: config.dataset, engine: config.model, current: config.baseline, version: config.candidate,
        source: config.snapshot, judge: config.scorer, limit: t('trial.limits', { tools: config.budget.toolCalls,
          models: config.budget.modelCalls, search: config.budget.searchIterations }) }).map(([key, value]) =>
        <React.Fragment key={key}><dt>{t('trial.' + key)}</dt><dd>{value}</dd></React.Fragment>)}</dl>
      <p>{t('trial.closed')}</p>
    </section> : detail === 'rules' ? <dl>{metrics.map(key => <React.Fragment key={key}>
      <dt>{t('trial.' + key)}</dt><dd>{t('trial.def_' + key)}</dd></React.Fragment>)}</dl> : <>
      {metric && <section data-testid="trial-definition"><p>{t('trial.def_' + metric)}</p>
        {report.metrics.map(m => <b key={m.arm}>{t('trial.' + m.arm)}　{display(m, metric)}
          {' · '}{t('trial.denom')} {ratio(m, metric)[1]}　</b>)}</section>}
      <nav>{report.cases.map(c => {
        const flagged = c.observations.some(o => o.risks.length || o.issues.length);
        return <button className="td-outline" key={c.id} aria-pressed={selected.id === c.id}
          aria-label={flagged ? c.id + ' · ' + t('trial.attention') : undefined}
          data-testid={'trial-case-' + c.id} onClick={() => choose(c)}>{c.id}
          {flagged && <i/>}</button>;
      })}</nav>
      <CaseAnswers key={selected.id} item={selected}/>
    </>}
  </Dialog>;
}
