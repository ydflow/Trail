import React, { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ArrowRight, Grid2X2, Pause, Play, ShieldCheck, Sparkles } from 'lucide-react';
import type { LabRun, TuneInput, TuneSource, TuneView, TuningArm } from '@finagent/core';
import { useFinagentClient } from '../../client';
import { Dialog } from '../primitives/Dialog';
import { Distribution, fmt } from './Distribution';

type Props = {
  parent: LabRun | null; methodId?: string; selection: string; select: (id: string) => void;
  back: () => void; combos: () => void;
};

export function Tuning({ parent,methodId,selection,select,back,combos }: Props) {
  const { t } = useTranslation();
  const eligible = (['C04','C00'] as const).filter(id => parent?.state === 'complete' && parent.candidates.some(c =>
    c.id === id && ['baseline','selected','dominated','flat'].includes(c.reason) && c.metrics && c.config.expansion && c.config.counter));
  const combination = eligible.find(id => id === selection) ?? eligible[0];
  useEffect(() => {
    if (combination && selection !== combination) select(combination);
  }, [selection,combination,select]);
  if (!parent || !combination) return <section className="el-box el-intro" data-testid="tune-needed">
    <Grid2X2 size={30}/><h2>{t('tuning.need')}</h2><p>{t('tuning.why')}</p>
    <button className="td-primary" onClick={combos} data-testid="tune-combos">{t('navigation.labSearch')}<ArrowRight size={15}/></button>
  </section>;
  return <Experiment key={combination} source={{ combination, methodId, experiment: parent.id }} back={back}
    choices={eligible} select={select}/>;
}
const pct = (v: number) => (100*v).toFixed(1)+'%';
function Experiment({ source,back,choices,select }: {
  source: TuneSource; back: () => void; choices: string[]; select: Props['select'];
}) {
  const { t } = useTranslation();
  const { evaluation } = useFinagentClient();
  const [view,set] = useState<TuneView>();
  const [error,fail] = useState(false);
  const [busy,lock] = useState(false);
  const [stopping,stop] = useState(false);
  const [details,open] = useState(false);
  const [seed,setSeed] = useState(17);
  const [arm,setArm] = useState<TuningArm>('full');
  const [generation,change] = useState(3);
  const pause = useRef(false);
  const ticket = useRef(0);
  const run = view?.run;
  const comparisons = run?.comparisons;
  const complete = run?.state === 'complete';
  const last = run?.rounds.at(-1);
  const round = complete ? run?.rounds.find(r => r.seed === seed && r.arm === arm && r.before.generation+1 === generation) : last;
  const adaptive = round?.arm === 'full' || round?.arm === 'diagonal';
  const status = error ? 'error' : busy ? 'running' : !view ? 'load' : run?.state ?? 'empty';
  async function send(action: TuneInput['action']) {
    const current = ++ticket.current;
    const drive = action !== 'load';
    let state = run;
    lock(drive); stop(false); fail(false); pause.current = false;
    try {
      for (;;) {
        const res = await evaluation?.tuning?.(action === 'advance'
          ? { ...source, action, id: state!.id, revision: state!.revision } : { ...source, action });
        if (current !== ticket.current) return;
        if (!res?.ok) throw Error();
        set(res.data);
        state = res.data.run;
        if (!drive || pause.current || state?.state !== 'paused') break;
        action = 'advance';
      }
    } catch {
      if (ticket.current === current) { fail(true); set(undefined); }
    } finally { if (current === ticket.current) { lock(false); stop(false); } }
  }
  useEffect(() => { void send('load'); return () => { ++ticket.current; }; }, [evaluation]);
  const actions = busy ? <button className="td-primary" disabled={stopping} data-testid="tune-pause"
    onClick={() => { pause.current = true; stop(true); }}><Pause size={15}/>{t(stopping ? 'lab.stopping' : 'lab.pause')}</button>
    : <button className={complete ? 'td-outline' : 'td-primary'} data-testid="tune-run" disabled={!view && !error}
      onClick={() => void send(error ? 'load' : status === 'paused' ? 'advance' : 'start')}>
      <Play size={14}/>{t(error ? 'common.retry' : status === 'paused' ? 'lab.resume' : run ? 'tuning.again' : 'tuning.run')}</button>;
  const combo = source.combination;
  const delta = comparisons && (comparisons[3].mean-comparisons[0].mean)*100;
  return <div className="et" data-testid="tuning" data-state={status}>
    <header className="el-title"><div><h2>{t('tuning.title')}</h2>
      <p>CMA-ES　/　{complete || !run ? t('tuning.plan') : t('tuning.progress',{n:run.revision,total:view?.total})}</p></div>
      <select data-testid="tune-combination" aria-label={t('navigation.labSearch')} value={combo} disabled={busy}
        onChange={e => select(e.target.value)}>{choices.map(id => <option key={id} value={id}>{t('tuning.combo',{id})}</option>)}</select>
      {complete && view && <>
        <select data-testid="tune-arm" value={arm} aria-label={t('tuning.compare')} onChange={e => setArm(e.target.value as TuningArm)}>
          {comparisons?.map(c => <option key={c.arm} value={c.arm}>{t('tuning.'+c.arm)}</option>)}</select>
        <select data-testid="tune-seed" value={seed} aria-label={t('lab.seed')} onChange={e => setSeed(+e.target.value)}>
          {view.seeds.map(s => <option key={s} value={s}>{t('lab.seed')} {s}</option>)}</select>
        <select data-testid="tune-generation" value={generation} aria-label={t('tuning.generation',{n:generation})} onChange={e => change(+e.target.value)}>
          {Array.from({length:view.generations},(_,i) => <option key={i} value={i+1}>{t('tuning.generation',{n:i+1})} / {view.generations}</option>)}</select>
      </>}
      {actions}
    </header>
    {!view || !round || !run || status === 'failed' ? <section className="el-box el-intro">
      <Grid2X2 size={30}/><h2 role="status">{t(error ? 'tuning.error' : status === 'failed' ? 'tuning.failed' : !view ? 'lab.load' : 'tuning.compare')}</h2>
      <p>{t('tuning.why')}</p><strong>{t('tuning.intro')}</strong><p>{t('tuning.budget')}</p>
      {view?.bounds.map(([lo,hi],i) => <div key={i}>{t('tuning.a'+i)}　{fmt(i,lo)} – {fmt(i,hi)}</div>)}
    </section> : <>
      {!complete && <p data-testid="tune-progress" className="et-current">{t('tuning.'+round.arm)} · {t('lab.seed')} {round.seed} · {t('tuning.generation',{n:round.before.generation+1})}</p>}
      {adaptive ? <Distribution {...{ round, bounds:view.bounds, origin:run.rounds[0].before }}/> :
        <section className="el-box"><header><h3>{t('tuning.rounds')} · {t('tuning.'+round.arm)}</h3></header>
          <p>{t('tuning.budget')}</p>
          {round.samples.map((p,i) => <p key={i}>#{i+1}　{p.values.map((v,j) => t('tuning.a'+j)+' '+fmt(j,v)).join('　')}
           　·　{t('tuning.lowest')} {pct(p.recall)}　·　{t('tuning.units')} {p.units}</p>)}
        </section>}
      <div className="et-bottom">
        <section className="el-box">
          <header><h3>{t('tuning.compare')}</h3><small>{comparisons ? t('tuning.cost',{n:comparisons[0].units}) : t('tuning.pending')}</small></header>
          {comparisons && <div className="et-results" data-testid="tune-results">
            {comparisons.map(c => <button key={c.arm} aria-pressed={arm === c.arm} onClick={() => setArm(c.arm)}>
              {t('tuning.'+c.arm)}<div><b>{pct(c.mean)}</b> ± {(100*c.sd).toFixed(1)}</div></button>)}
          </div>}
          <p>{t('tuning.note')}</p>
        </section>
        <section className="el-box et-suggest">
          <header><Sparkles size={20}/><h3 data-testid="tune-decision">{t('tuning.'+(run.decision ?? 'pending'),{ id:combo })}</h3></header>
          <p>{delta !== undefined && run.decision === 'keep' && t('tuning.keepNote',{delta:delta.toFixed(2)})}</p>
          <footer><button className="td-link" data-testid="tune-details" onClick={() => open(true)}>{t('tuning.details')}</button>
            <div className="td-flex"/><button className="td-link" onClick={back}>{t('tuning.overview')}<ArrowRight size={14}/></button></footer>
        </section>
      </div>
      {details && <Dialog open onClose={() => open(false)} title={t('tuning.details')} className="mt-modal el-modal">
        <div className="et-detail" data-testid="tune-values"><h3>{t('tuning.rounds')} · {combo} · {round.seed} · {t('tuning.'+round.arm)}</h3>
          {adaptive && <p>{t('tuning.after')}</p>}
          <table><thead><tr><th>#</th>{view.bounds.map((_,i) => <th key={i}>{t('tuning.a'+i)}</th>)}
            <th>{t('tuning.lowest')}</th><th>{t('tuning.correct')}</th><th>{t('tuning.units')}</th></tr></thead>
            <tbody>{round.samples.map((p,j) => <tr key={j}><th>{j+1}</th>{p.values.map((v,i) => <td key={i}>{fmt(i,v)}</td>)}
              <td>{pct(p.recall)}</td><td>{p.correct}/8</td><td>{p.units}</td></tr>)}</tbody></table>
          {adaptive && [run.rounds[0].before,round.before,round.after].map((s,i) => s && <p key={i}>
            {t(i===0?'tuning.original':i===1?'tuning.mean':'tuning.center')}　{s.mean.map((v,j) => fmt(j,v)).join(' / ')}　σ {s.sigma.toFixed(5)}</p>)}
          {comparisons && <table><thead><tr><th>{t('lab.seed')}</th>{view.seeds.map(s => <th key={s}>{s}</th>)}
            <th>{t('tuning.minimum')}</th><th>{t('tuning.best')}</th></tr></thead>
            <tbody>{comparisons.map(c => <tr key={c.arm}><th>{t('tuning.'+c.arm)}</th>{c.means.map((v,i) => <td key={i}>{pct(v)}</td>)}
              <td>{pct(c.worst)}</td><td>{c.best.map(pct).join(' / ')}</td></tr>)}</tbody></table>}
          <p>{t('tuning.intro')} {t('tuning.budget')}</p>
        </div>
      </Dialog>}
    </>}
    <footer><ShieldCheck size={15}/>{t('tuning.safety')}<div className="td-flex"/>{t('trial.tag')}</footer>
  </div>;
}
