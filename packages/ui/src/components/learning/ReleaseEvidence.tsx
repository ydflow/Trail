import React from 'react';
import { useTranslation } from 'react-i18next';
import {
  ArrowRight, BookOpenCheck, ClipboardCheck, FileText, Files, ListChecks, SearchCheck, Sparkles,
  ThumbsDown, ThumbsUp, UserRoundCheck,
} from 'lucide-react';
import type { ReleaseVersion, ReleaseView, RolloutTask, ReleaseInput } from '@finagent/core';
import { display, metrics } from './TrialDetails';

export function Milestones({ v, count }: { v: ReleaseVersion; count: number }) {
  const { t } = useTranslation();
  const track = [
    [FileText,t('rollout.source'),t('rollout.'+v.source),true],
    [ClipboardCheck,t('navigation.methodTrial'),v.holdout?.dataset ?? v.regression?.dataset ?? v.dev.dataset,
      !!v.regression && v.stage !== 'blocked' && v.stage !== 'checking'],
    [UserRoundCheck,t('rollout.review'),v.approval ? t('trial.passed') : t('rollout.'+v.stage),!!v.approval],
    [BookOpenCheck,t('rollout.usage'),t('rollout.used',{n:count}),false],
  ] as const;
  return <div className="mr-track">{track.map(([Icon,label,detail,done],i) => <React.Fragment key={label}>
    {i > 0 && <ArrowRight size={15}/>}<div data-done={done}><Icon size={19}/><div><b>{label}</b><small>{detail}</small></div></div>
  </React.Fragment>)}</div>;
}

export function Evidence({v}: {v:ReleaseVersion}) {
  const { t } = useTranslation();
  return <section data-testid="release-evidence">
    <p>{t('rollout.hint')}</p>
    {(['holdout','regression','dev'] as const).map(k => {
      const data = v[k];
      if (!data) return null;
      return <article className="lm-box" key={k} data-testid={'release-'+k}>
        <header><h2>{t(k==='holdout'?'rollout.holdout':k==='dev'?'trial.development':'trial.regression')}</h2>
          <small>{data.dataset}</small><span className="lm-status" data-pass={Object.values(data.checks).every(Boolean)}>
            {t('rollout.'+(Object.values(data.checks).every(Boolean)?'passed':'denied'))}</span>
          <strong>{data.failed.join(' · ')}</strong></header>
        <div className="mt-table"><table><thead><tr><th>{t('trial.metric')}</th>
          {data.metrics.map(row => <th key={row.arm}>{t('trial.'+row.arm)}</th>)}</tr></thead>
          <tbody>{metrics.map(m => <tr key={m}><th>{t('trial.'+m)}</th>
            {data.metrics.map(row => <td key={row.arm}>{display(row,m)}</td>)}</tr>)}</tbody></table></div>
        <div className="mr-checks">{Object.entries(data.checks).map(([name,pass]) =>
          <span data-pass={pass} key={name}>{pass?'✓':'✕'} {t('trial.'+name)}</span>)}</div>
        <details><summary>{t('rollout.data')} · {data.id.slice(0,8)}</summary><p>{data.snapshot}</p><p>{data.digest}</p></details>
      </article>;
    })}
  </section>;
}

export function Identity({v,view}: {v:ReleaseVersion; view:ReleaseView}) {
  const { t,i18n } = useTranslation();
  return <section className="lm-box" data-testid="release-identity"><h2>{t('rollout.recipe')}</h2>
    {(['trigger','target','skip','counter'] as const).map(k => <p key={k}><b>{t('learning.'+k)}</b>　{t('learning.'+k+'_'+v.recipe[k])}</p>)}
    <p>{t('rollout.scope')}</p>
    <p>{t('rollout.source')}　{v.sourceId} · {v.model} · {v.scorer}</p>
    <p>{t('rollout.parent')}　{v.parent}</p><p>{t('rollout.hash')}　{v.id}</p>
    {v.freeze && <p>{t('rollout.frozenHash')}　{v.freeze}</p>}
    {v.approval && <p>{t('rollout.review')}　{v.approval}</p>}
    <h2>{t('rollout.ledger')}</h2>
    {view.events.filter(e => e.version === v.version).map((e,i) => <p key={i}>
      {new Date(e.at).toLocaleString(i18n.language)}　{t('rollout.'+e.action)}　{e.task?.slice(0,8)}</p>)}
  </section>;
}

export function Application({task,send,busy}: {task:RolloutTask;send:(input:ReleaseInput)=>void;busy:boolean}) {
  const {t,i18n} = useTranslation();
  return <article className="lm-box mr-task" data-testid="release-task" data-status={task.state} data-version={task.version}>
    <header><FileText size={18}/><h2>{task.question}</h2><span className="td-flex"/><small>{new Date(task.at).toLocaleString(i18n.language)}</small></header>
    <p>{task.symbol}　{task.pin ? 'v'+task.version+' · '+task.pin.slice(0,12) : t('rollout.baseline')}　{t('rollout.'+task.state)}</p>
    <section><b><Sparkles size={15}/>{t('rollout.match')}</b><p>{t(task.pin?'rollout.reason':'rollout.skipped')}</p></section>
    {task.state === 'paused' && <button className="td-primary" data-testid="release-continue" disabled={busy}
      onClick={() => send({action:'continue',task:task.id})}>{t('rollout.continue')}</button>}
    {task.state === 'complete' && <>
      <dl><dt><SearchCheck size={15}/>{t('rollout.actual')}</dt><dd>{task.targets?.map(key => t('lab.'+key)).join(' · ') || '—'}</dd>
        <dt><ListChecks size={15}/>{t('rollout.change')}</dt><dd>{t(task.confirmed?'rollout.found':'rollout.unknown')}</dd>
        <dt><Files size={15}/>{t('rollout.refs')}</dt><dd>{t('rollout.added',{n:task.added ?? 0})} · {task.reportId?.slice(-12)}</dd></dl>
      <footer>{task.pin && (task.feedback ? <span>{t(task.feedback==='helpful'?'rollout.helpful':'rollout.revision')}</span> :
        <><span>{t('rollout.help')}</span>{(['helpful','revise'] as const).map(value =>
          <button className="td-outline" key={value} data-testid={'release-'+value} disabled={busy}
            onClick={() => send({action:'feedback',task:task.id,value})}>
            {value === 'helpful' ? <ThumbsUp size={14}/> : <ThumbsDown size={14}/>}{t('rollout.'+value)}</button>)}</>)}
        <div className="td-flex"/><button className="td-link" data-testid="release-report" disabled={busy}
          onClick={() => send({action:'report',task:task.id})}>{t('rollout.report')}<ArrowRight size={15}/></button></footer>
    </>}
  </article>;
}
