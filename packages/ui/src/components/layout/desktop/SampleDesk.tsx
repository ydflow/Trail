import React, { useId, useState } from 'react';
import { atom, useAtom, useAtomValue, useSetAtom } from 'jotai';
import { useTranslation } from 'react-i18next';
import { ArrowRight, ArrowUpRight, ChevronRight, CircleCheck, Cpu, FolderClosed, Globe2, LoaderCircle, Waypoints } from 'lucide-react';
import { desktopPageAtom, showcase } from '../../../atoms';
import { Dialog } from '../../primitives/Dialog';
import { Sparkline } from './Sparkline';
import { archive, benchmarks, examples, tasks } from './sampleCases';
import { metrics, quarters, receiptsChange, type EvidenceId } from './sampleEvidence';
import { SampleCitations, SampleEvidenceInspector } from './SampleEvidenceView';
import { sampleResearchAtom } from './NewResearch';
import { openTour, pendingReviews, tourSession } from './showcase/session';
import { useMode } from './DeskMode';

type Story = typeof examples[number];
type Index = typeof benchmarks[number];
type Detail = Story | Index | 'compare' | EvidenceId;
export const sampleDetail = atom<Detail | null>(null);

export function Gem() {
  const id = useId();
  return <svg className="ds-gem" viewBox="0 0 28 28" width="23" height="23" aria-hidden>
    <defs><linearGradient id={id} x1="0" y1=".3" x2="1" y2=".7">
      <stop stopColor="#8244f8"/><stop offset=".46" stopColor="#c38aff"/><stop offset=".78" stopColor="#ffaccd"/><stop offset="1" stopColor="#ffb66e"/>
    </linearGradient></defs>
    <g transform="rotate(10 14 14)">
      <path d="M1 14Q12 13 14 1Q15 13 27 14Q15 15 14 27Q13 15 1 14" fill={'url(#'+id+')'}/>
      <path fill="#6b26ce" opacity=".63" d="M1 14H14V27Q13 15 1 14"/>
      <path fill="white" opacity=".4" d="M14 1V14H27Q15 13 14 1"/>
    </g><path fill="#cd72ed" d="M20 4Q23 4 23 1Q23 4 26 4Q23 4 23 7Q23 4 20 4"/>
  </svg>;
}

export function QuarterChart() {
  const [selected, setSelected] = useState(5);
  const y = (n: number) => 33 - n * 2.16;
  return <div className="ds-chart">
    <div className="ds-legend">{metrics.map(m => <span key={m.label}><i style={{ background: m.color }}/>{m.label}</span>)}<span>同比</span></div>
    <svg viewBox="0 0 300 122" className="ds-plot" role="img" aria-label="六个季度的合同负债和销售收现同比变化">
      {[0,-10,-20,-30].map(n => <path key={n} d={'M5 '+y(n)+'h239'} stroke="var(--border-strong)" strokeDasharray="3 4" fill="none"/>)}
      {selected !== 5 && <path d={'M'+(11+selected*43)+' 10v105'} stroke="var(--border-strong)" strokeDasharray="3 3"/>}
      {metrics.map(m => <g key={m.label} stroke={m.color}>
        <polyline points={m.values.map((v,i) => (11+i*43)+','+y(v)).join(' ')} strokeWidth="2.4" strokeLinejoin="round" fill="none"/>
        {m.values.map((v,i) => <g key={i} transform={'translate('+(11+i*43)+','+y(v)+')'}>
          {i===selected && <circle r={9} stroke="none" fill={m.color} opacity=".12" />}
          <circle r={i===selected ? 4.4 : 3.1} fill={i===selected ? m.color : 'var(--surface)'} strokeWidth="1.7"/>
        </g>)}
        <text x={298} y={y(m.values[selected])+5} fill={m.color} stroke="none" textAnchor="end" fontSize={15} fontWeight="600">
          {m.values[selected]>0?'+':''}{m.values[selected]}%
        </text>
      </g>)}
    </svg>
    <div className="ds-quarters">{quarters.map((q,i) => <button key={q} onMouseEnter={() => setSelected(i)}
      onFocus={() => setSelected(i)} onClick={() => setSelected(i)} aria-pressed={i===selected}
      aria-label={q+' · '+metrics.map(m=>m.label+m.values[i]+'%').join('，')}>{q}</button>)}</div>
  </div>;
}

function Benchmarks() {
  const show = useSetAtom(sampleDetail);
  return <section className="td-market" aria-label="示例指数">
    {benchmarks.map(item => <button key={item.name} className="td-quote" data-direction={item.change.startsWith('+') ? 'up' : 'down'}
      onClick={() => show(item)}>
      <span className="td-row"><span>{item.name}</span><ChevronRight size={13}/></span>
      <strong>{item.price}</strong><small>{item.change}</small><Sparkline closes={item.points}/>
    </button>)}
  </section>;
}

const taskStates: Record<string, string> = { paused: '已暂停', blocked: '待确认', done: '已完成' };

export function SampleList({ jobs = false, full = false }: { jobs?: boolean; full?: boolean }) {
  const session = useAtomValue(tourSession);
  const run = showcase && jobs ? session.run : undefined;
  const status = run ? taskStates[session.values.runState] || '研究中' : '演示中';
  const launch = useSetAtom(openTour);
  const navigate = useSetAtom(desktopPageAtom);
  const show = useSetAtom(sampleDetail);
  return <section className="td-card td-list">
    <div className="td-row"><h2>{jobs ? '研究任务' : '研究档案'}</h2>
      {!full && <button className="td-link" onClick={() => navigate(jobs ? 'tasks' : 'archive')}>全部<ChevronRight size={15}/></button>}</div>
    {(jobs ? tasks : full ? [...archive, examples[2], examples[4]] : archive).map((v,i) => {
      const current = i === 0 ? run : undefined;
      const completed = i > 0 || status === '已完成';
      const open = () => {
        if (!showcase) return show(v);
        if (current) return launch('run');
        launch(v === examples[0] ? (jobs ? 'audit' : 'report') : 'stock', v.name);
      };
      return <button className="td-item" key={v.name} onClick={open} title={current?.question}>
        {!jobs && <FolderClosed size={18}/>}
        <div><strong>{current?.question ?? (jobs ? v.title : v.name)}{!jobs && <small>{v.version}</small>}</strong>
          <span>{jobs && <b className="td-badge" data-status={completed ? 'completed':'running'}>{completed ? '已完成' : status}</b>}
            {current?.depth ?? (jobs ? ['对比近三期财报','12 份资料','8 份资料'][i] : v.summary)}</span>
        </div>
        {!jobs && <time>{v.time}</time>}
        {jobs && completed && <CircleCheck className="td-done" size={16}/>}
        {jobs && !completed && (!run || status === '研究中') && <LoaderCircle size={16} className="ds-progress"/>}
      </button>;
    })}
  </section>;
}

export function SampleResearchButton() {
  const { t } = useTranslation();
  const mode = useMode();
  const [occupied, open] = useAtom(sampleResearchAtom);
  return <button type="button" className="td-outline" data-testid="sample-to-research"
    onClick={() => { if (showcase) mode?.setHidden(true); open(t('entry.exampleQuestion')); }}>
    {t(occupied ? 'entry.continueDraft' : 'entry.tryOwn')}<ArrowUpRight size={15}/>
  </button>;
}

export function SampleDesk() {
  const session = useAtomValue(tourSession);
  const reviewed = showcase && !pendingReviews(session);
  const navigate = useSetAtom(desktopPageAtom);
  const launch = useSetAtom(openTour);
  const show = useSetAtom(sampleDetail);
  const reviews = <button className="td-link" onClick={() => navigate('thesis')}>{reviewed ? '查看复核记录' : '待复核的判断'}<ChevronRight size={15}/></button>;
  return <div className="td-content td-desk ds-home" data-testid="sample-desk">
    <Benchmarks/>
    <section className="td-card td-focus">
      <div className="td-row">
        <h2><Gem/>今日关注<small className="ds-count">3 条更新</small></h2>
        {showcase ? reviews : <div className="td-actions">{reviews}<SampleResearchButton/></div>}
      </div>
      <div className="td-highlight">
        <div><div className="td-meta"><b>贵州茅台</b>三季报 · 11 月 2 日复核</div>
          <h2>需求走弱的判断，还成立吗？</h2>
          <p>合同负债下降<SampleCitations ids={['liability']} open={show}/>，销售收现仍在增长<SampleCitations ids={['receipts']} open={show}/>。</p>
          <p>{reviewed ? '已保存两条判断的复核结果。' : '结合现金流量表，重新核对终端需求。'}</p>
          <div className="td-actions">
            <button className="td-primary" onClick={() => navigate('graph')}><Waypoints size={16}/>查看判断图谱</button>
            <button className="td-outline" onClick={() => showcase ? launch('rev') : show('compare')}>对比新旧判断<ArrowRight size={15}/></button>
          </div>
        </div>
        <QuarterChart/>
      </div>
      {[examples[1], examples[3]].map((v,i) => <button key={v.name} className="td-summary" onClick={() => showcase ? launch('stock', v.name) : show(v)}>
        <span className="td-tile">{i ? <Cpu size={17}/> : <Globe2 size={17}/>}</span>
        <strong>{v.name}</strong><span className="ds-line">{v.summary}</span><span className="td-flex"/>
        <span className="ds-kind">{i ? '业绩会' : '半年报'}</span><ChevronRight size={15}/>
      </button>)}
    </section>
    <div className="td-pair"><SampleList/><SampleList jobs/></div>
  </div>;
}

export function SampleInspector() {
  const [detail, show] = useAtom(sampleDetail);
  const navigate = useSetAtom(desktopPageAtom);
  if (!detail) return null;
  if (typeof detail === 'string' && detail !== 'compare') {
    return <SampleEvidenceInspector id={detail} open={show} close={() => show(null)} action={!showcase && <SampleResearchButton/>}/>;
  }
  const title = detail === 'compare' ? '茅台的渠道回款' : 'title' in detail ? detail.title : detail.name;
  return <Dialog open title={title} onClose={() => show(null)} className="ds-dialog">
    <div className="ds-inspect"><span className="ds-count">离线演示 · 虚构数据</span>
      {typeof detail === 'string' ? <>
        <h3>v2 · 原判断</h3><p>预收款减少<SampleCitations ids={['liability']} open={show}/>，推测经销商回款放缓、需求走弱。<SampleCitations ids={['review']} open={show}/></p>
        <h3>v3 · 加入现金流量表后</h3><p>销售收现{receiptsChange}<SampleCitations ids={['receipts']} open={show}/>，暂时无法确认回款放缓。下一步核对终端销量和库存。<SampleCitations ids={['review']} open={show}/></p>
        <QuarterChart/>
      </> : <div data-direction={detail.change.startsWith('+') ? 'up' : 'down'}>
        <h3>{detail.name}　{'price' in detail ? detail.price : ''}　{detail.change}</h3>
        <Sparkline closes={detail.points}/>
        {'note' in detail ? <p>{detail.note}</p> : <p>这里展示的是模拟日内走势。连接行情源后，研究台将展示自选证券的真实报价。</p>}
      </div>}
      {typeof detail === 'string' && <div className="td-actions">
        <button className="td-link" onClick={() => { show(null); navigate('graph'); }}>查看判断图谱<ArrowUpRight size={16}/></button>
        <SampleResearchButton/>
      </div>}
    </div>
  </Dialog>;
}
