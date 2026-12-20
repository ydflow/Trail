import React, { useEffect, useState } from 'react';
import { atom, useAtom, useSetAtom } from 'jotai';
import { useTranslation } from 'react-i18next';
import type { LabCandidate, LabRun, LabView } from '@finagent/core';
import { desktopPageAtom } from '../../atoms/workspaceAtoms';
import { useFinagentClient } from '../../client';
import { Dialog } from '../primitives/Dialog';

export const nomination = atom<{ combinations:boolean; methodId?:string; experiment:string } | null>(null);
export const labReview = atom<{ combinations: boolean; methodId?: string; id: string; candidate: string } | null>(null);
export const pct = (hit: number, total: number) => total ? (hit * 100 / total).toFixed(1) + '%' : '—';
export function Conditions({ view, setup }: { view: LabView; setup: boolean }) {
  const { t } = useTranslation();
  const m = view.manifest;
  return <section data-testid="lab-conditions">
    <p>{t('trial.isolation')}</p>
    <dl>{Object.entries({ 'lab.origin': (m.revision ? 'v' + m.revision : t('lab.builtin')) + ' · ' + m.source,
      'learning.trigger': t('learning.trigger_' + view.source.trigger), 'learning.target': t('learning.target_' + view.source.target),
      'learning.skip': t('learning.skip_' + view.source.skip), 'trial.dataset': m.dataset + ' · ' + m.size + ' × ' + m.repeats,
      'trial.source': m.snapshot, 'trial.engine': m.model, 'trial.judge': m.scorer + ' · ' + m.version,
      'trial.limit': t('trial.limits', { tools: m.limits.toolCalls, models: m.limits.modelCalls, search: m.limits.searchIterations }),
      'lab.cost': '≤ ' + m.limits.average + '　·　P95 ≤ ' + m.limits.p95 + ' ms　·　¥0',
      ...(!setup && { 'lab.seed': m.seed, 'trial.runId': view.run?.id ?? '—' }) }).map(([k,v]) =>
      <React.Fragment key={k}><dt>{t(k)}</dt><dd>{v}</dd></React.Fragment>)}</dl>
    {m.version === 'components-1' && <><p>{t('lab.plan')}</p><p>{t('lab.comboCost')}</p></>}
    <p>{t('lab.units')}</p><p>{t('lab.threshold')}</p><p>{t('trial.closed')}</p>
  </section>;
}

export function Details({ run, questions, initial, close }: {
  run: LabRun; questions: LabView['questions']; initial: string; close: () => void;
}) {
  const { t } = useTranslation();
  const [key, select] = useState(initial);
  const [index, setIndex] = useState(0);
  const candidate = run.candidates.find(c => c.id === key) ?? run.candidates[0];
  const parent = run.candidates.find(c => c.id === candidate.parent);
  const choose = (c: LabCandidate) => { select(c.id); setIndex(0); };
  const m = candidate.metrics;
  const ids = [...new Set(candidate.traces.map(r => r.id))];
  const id = ids[index];
  return <Dialog open onClose={close} title={t('lab.details')} className="mt-modal el-modal">
    <nav>{run.candidates.map(c => <button key={c.id} className="td-outline" aria-pressed={candidate === c}
      data-testid={'detail-' + c.id} onClick={() => choose(c)}>{c.id}</button>)}</nav>
    <div data-testid="lab-detail" data-id={candidate.id}>
      <h3>{t('lab.tick', { n: candidate.generation })}　{parent && <button className="td-link" onClick={() => choose(parent)}>{parent.id} → </button>}
        {' '}{candidate.id} · {t('lab.' + candidate.reason)}</h3>
      <dl><dt>{t('lab.hypothesis')}</dt><dd>{t('lab.' + candidate.hypothesis)}</dd>
        <dt>{t('lab.changes')}</dt><dd>{candidate.changes.map(k => <div key={k}>
          {t('lab.' + (k === 'trigger' ? 'route' : k))}　{t('lab.' + parent?.config[k])} → {t('lab.' + candidate.config[k])}
        </div>)}{!candidate.changes.length && t('lab.same')}</dd>
        <dt>{t('lab.seed')}</dt><dd>{run.manifest.seed} · {run.manifest.dataset} · {run.manifest.scorer}</dd>
        {m && <><dt>{t('trial.metric')}</dt><dd>{t('trial.correct')} {m.correct}/{m.count}　{t('trial.cited')} {m.cited}/{m.citations} · {t('trial.stable')} {m.stable}/{m.count}　{t('lab.noise')} {run.candidates[0].metrics?.noise}</dd>
          <dt>{t('lab.cost')}</dt><dd>{m.average.toFixed(2)} / {run.manifest.limits.average}　·　P95 {m.p95.toFixed(1)} ms</dd></>}
        {candidate.config.tool && <><dt>{t('lab.component')}</dt><dd>{t('lab.observed', { n: candidate.traces.length })} · {t('lab.' + candidate.config.trigger)} · {t('lab.' + candidate.config.tool)}
          {' · '}{t('lab.' + candidate.config.ranker)} · {t('lab.expansion')} {t('lab.' + candidate.config.expansion)} · {t('lab.counter')} {t('lab.' + candidate.config.counter)}</dd></>}
        {!!candidate.reserved && <><dt>{t('lab.reserve')}</dt><dd>{candidate.reserved}</dd></>}
      </dl>
      {!id ? <p>{t('lab.noTrace')}</p> : <>
        <h3>{t('lab.trace')}</h3>
        <nav>{ids.map((s,i) => <button className="td-outline" data-testid={'trace-' + s} key={s} onClick={() => setIndex(i)}
          aria-pressed={i === index}>{s}{!!candidate.issues[s]?.length && <i/>}</button>)}</nav>
        <p data-testid="lab-question">{questions[id]}</p>
        <div className="mt-case">{candidate.traces.filter(r => r.id === id).map(r =>
          <article key={r.runId} data-testid="lab-trace"><header><b>{r.id} · {r.symbol}</b> {r.units} · {r.latencyMs.toFixed(1)} ms · ¥{r.cost}
            {candidate.issues[r.id]?.map(k => <em key={k}>{t('trial.' + k)}</em>)}</header>
            <p>{r.answer}</p>
            {r.citation && <p>{r.citation.published} · {r.citation.segment} · {r.citation.quote}</p>}
            <p>{r.strategy} · {r.tool} → {r.targets.map(k => t('lab.' + k)).join(' + ')} · {r.model} × {r.ranks}　
              {t('lab.check')} {t(r.verified ? 'trial.passed' : 'trial.failed')}</p>
            {r.execution && <p data-testid="combo-execution">{t('lab.actual')} · {t('lab.' + r.execution.trigger)} / {r.execution.verdict}
              {' · '}{t('lab.' + r.execution.retrieval)} ({r.execution.method}) × {r.execution.searchIterations} · {r.steps.map(s => s.lane).join(' → ')}
              {' · '}{t('lab.models', { n: r.execution.modelCalls })}</p>}
            <details><summary>{t('trial.runId')} · {r.runId}</summary>
              <pre>{JSON.stringify(r, null, 2)}</pre></details></article>)}</div>
      </>}
    </div>
  </Dialog>;
}

// Screen 19 reads the exact development run by key. This is never sent to the regression runner.
export function LabComparison() {
  const { t } = useTranslation();
  const [request, clear] = useAtom(labReview);
  const nominate = useSetAtom(nomination);
  const go = useSetAtom(desktopPageAtom);
  const { evaluation } = useFinagentClient();
  const [view, show] = useState<LabView | null>();
  const run = view?.run;
  const [detail, inspect] = useState('');
  useEffect(() => {
    if (!request) return;
    let active = true;
    void evaluation?.lab?.({ action: 'load', id: request.id, methodId: request.methodId, combinations: request.combinations }).then(r => {
      if (active) show(r.ok && r.data.run ? r.data : null);
    }).catch(() => { if (active) show(null); });
    return () => { active = false; };
  }, [request, evaluation]);
  if (!request) return null;
  return <Dialog open title={t('lab.compare') + ' · ' + t('trial.development')} className="mt-modal el-modal" onClose={() => clear(null)}>
    <div data-testid="lab-comparison"><p>{t('lab.sourceOnly')}</p>
      {!run && <p>{t(view === null ? 'lab.error' : 'lab.load')}</p>}
      {run?.candidates.filter(c => c.id === request.candidate || c.generation === 0).map(c =>
        <article key={c.id} className="lm-box"><strong>{c.id} · {t('lab.' + c.reason)}</strong>
          {c.metrics && <><p>{t('trial.recalled')} {c.metrics.recalled}/{c.metrics.required}　{t('trial.retained')} {c.metrics.retained}/{c.metrics.anchors} · {t('trial.correct')} {c.metrics.correct}/{c.metrics.count}　{t('lab.cost')} {c.metrics.average.toFixed(2)}</p>
            <p>{t('trial.stable')} {c.metrics.stable}/{c.metrics.count}　{t('lab.noise')} {run.candidates[0].metrics?.noise} · P95 {c.metrics.p95.toFixed(1)} ms</p></>}
          <button className="td-link" onClick={() => inspect(c.id)}>{t('lab.trace')}</button></article>)}
      <nav>{run?.state === 'complete' && run.candidates.some(c => c.reason === 'selected') &&
        <button className="td-outline" data-testid="lab-nominate" onClick={() => {
          nominate({experiment:run.id,combinations:request.combinations,methodId:request.methodId});
          clear(null); go('rollout');
        }}>{t('rollout.nominate')} · {run.candidates.find(c => c.reason === 'selected')?.id}</button>}
        <button className="td-primary" data-testid="lab-back" onClick={() => { clear(null); go('lab'); }}>{t('lab.back')}</button></nav>
    </div>
    {run && view && detail && <Details initial={detail} run={run} questions={view.questions} close={() => inspect('')}/>}
  </Dialog>;
}
