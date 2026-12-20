import React from 'react';
import { ArrowUpRight, BookOpen, ChevronDown, FileText } from 'lucide-react';
import { CitationChip } from '../../chat/CitationChip';
import { CitationsContext } from '../../chat/citationsContext';
import { Dialog } from '../../primitives/Dialog';
import { answerFor, evidence, isEvidenceId, signed, type EvidenceId } from './sampleEvidence';

type Open = (id: EvidenceId) => void;
const sourceKeys = Object.keys(evidence).filter(isEvidenceId);
const numbers = new Map<string, number>(sourceKeys.map(key => [key, evidence[key].number]));
const sourceIds = new Set<string>(sourceKeys);

export function SampleCitations({ ids, open }: { ids: EvidenceId[]; open: Open }) {
  return <CitationsContext.Provider value={{ numbers, sourceIds, onOpenSource: key => {
    if (isEvidenceId(key)) open(key);
  } }}>
    {ids.map(key => <CitationChip key={key} sourceId={key}
      label={'查看依据 ' + evidence[key].number + ' · ' + evidence[key].title}/>)}
  </CitationsContext.Provider>;
}

// Keep the cited value, its markers and final punctuation on the same line in a narrow sidebar.
function CitedText({ text, ids, open }: { text: string; ids: EvidenceId[]; open: Open }) {
  if (!ids.length) return <>{text}</>;
  const tail = text.match(/(\d+(?:\.\d+)?%|[^，。！？]{1,2})([，。！？]?)$/u);
  if (!tail) return <>{text}<SampleCitations ids={ids} open={open}/></>;
  return <>{text.slice(0, tail.index)}<span className="whitespace-nowrap">{tail[1]}<SampleCitations ids={ids} open={open}/>{tail[2]}</span></>;
}

export function SampleAnswer({ prompt, open }: { prompt: string; open: Open }) {
  const claims = answerFor(prompt);
  const used = sourceKeys.filter(key => claims.some(c => c.sources.includes(key)));
  return <div className="ds-answer" data-testid="sample-answer">
    {claims.map(({ text, kind, sources }, i) => <span className="ds-claim" key={i} data-kind={kind}>
      {kind && <b>{kind}</b>}<CitedText text={text} ids={sources} open={open}/>
    </span>)}
    {used.length ? <details className="ds-origins" onToggle={e => {
      if (e.currentTarget.open) e.currentTarget.scrollIntoView({ block: 'nearest' });
    }}>
      <summary><BookOpen size={14}/>{used.length} 条依据<ChevronDown size={14}/></summary>
      {used.map(id => <button key={id} onClick={() => open(id)} aria-haspopup="dialog">
        <b>{evidence[id].number}</b><span>{evidence[id].title}</span><ArrowUpRight size={14}/>
      </button>)}
    </details> : <small className="ds-no-source">暂无可核验的依据</small>}
  </div>;
}

function Statement({ id }: { id: 'receipts' | 'liability' }) {
  const doc = evidence[id];
  const latest = doc.rows.at(-1)!;
  return <>
    <div className="ds-document-head">
      <small>{doc.category} · 单位为亿元</small>
      <h3>{doc.item}</h3>
      <div className="ds-amounts">
        <div><small>{latest.priorPeriod}</small><strong>{latest.previous.toFixed(2)}</strong></div>
        <div><small>{latest.period}</small><strong>{latest.current.toFixed(2)}</strong></div>
        <div><small>同比</small><strong>{signed(latest.yoy)}</strong></div>
      </div>
    </div>
    <section className="ds-proof"><h4>同比怎么算</h4>
      <p className="ds-equation">({latest.current.toFixed(2)} − {latest.previous.toFixed(2)}) ÷ {latest.previous.toFixed(2)} × 100% = <b>{signed(latest.yoy)}</b></p>
      <p>{doc.note}</p>
    </section>
    <details className="ds-sheet" onToggle={e => {
      if (e.currentTarget.open) e.currentTarget.scrollIntoView({ block: 'nearest' });
    }}>
      <summary><FileText size={16}/>查看样例底表 · 6 期<ChevronDown size={16}/></summary>
      <table><caption>{doc.item} · {id === 'receipts' ? '年初至各期末累计' : '各期末余额'}（亿元）</caption>
        <thead><tr><th>报告期</th><th>上年同期</th><th>本期</th><th>同比</th></tr></thead>
        <tbody>{doc.rows.map(row => <tr key={row.quarter} aria-current={row === latest ? 'true' : undefined}>
          <th scope="row">{row.quarter}</th><td>{row.previous.toFixed(2)}</td><td>{row.current.toFixed(2)}</td><td>{signed(row.yoy)}</td>
        </tr>)}</tbody>
      </table>
    </details>
  </>;
}

function ReviewRecord({ open }: { open: Open }) {
  const doc = evidence.review;
  return <>
    <div className="ds-document-head">
      <small>{doc.category} · 版本对照</small>
      <h3>{doc.item}</h3>
      {doc.versions.map(version => <div className="ds-version" key={version.version}>
        <strong>{version.version} · {version.title}</strong>
        <p>{version.note}</p>
        <div>采用的材料{version.sources.map(id => <button key={id} onClick={() => open(id)}>
          {evidence[id].number}　{evidence[id].title}<ArrowUpRight size={13}/>
        </button>)}</div>
      </div>)}
    </div>
    <section className="ds-proof"><h4>仍待核实</h4>
      <p>{doc.gaps.join('、')}。这些材料尚未收集，无法据此确认经销商延迟付款。</p>
    </section>
  </>;
}

export function SampleEvidenceInspector({ id, open, close, action }: {
  id: EvidenceId; open: Open; close: () => void; action?: React.ReactNode;
}) {
  const source = evidence[id];
  return <Dialog open onClose={close} title={'依据 ' + source.number + ' · ' + source.title} className="ds-dialog ds-evidence-dialog">
    <div data-testid="sample-evidence" data-source={id}>
      <div className="ds-proof-header"><span>离线演示 · 虚构数据</span>贵州茅台 · 2026 年三季度</div>
      {id === 'review' ? <ReviewRecord open={open}/> : <Statement key={id} id={id}/>}
      <nav aria-label="案例依据" className="ds-proof-tabs">{sourceKeys.map(key =>
        <button key={key} aria-current={id === key ? 'true' : undefined} onClick={() => open(key)}>
          <b>{evidence[key].number}</b>{evidence[key].title}
        </button>)}</nav>
      {action}
    </div>
  </Dialog>;
}
