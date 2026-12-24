import React, { useEffect, useRef, useState } from 'react';
import { atom, useAtom, useAtomValue, useSetAtom } from 'jotai';
import { ArrowUp, ArrowUpRight, AtSign, PanelRight, RefreshCw, Settings2, SquarePen } from 'lucide-react';
import { agentPanelVisibleAtom, showcase } from '../../../atoms';
import { openTour, pendingReviews, tourSession } from './showcase/session';
import { Gem, sampleDetail } from './SampleDesk';
import { useOpenSettings } from './DeskMode';
import { questions } from './sampleEvidence';
import { SampleAnswer } from './SampleEvidenceView';

// Keep example questions across panel collapse and small-window dialogs.
// Never attach them to a real conversation or persist them to disk.
const sampleDraft = atom('');
const sampleTurns = atom<string[]>([]);

export function SampleAssistant({ close }: { close?: () => void }) {
  const [group, setGroup] = useState(0);
  const [draft, setDraft] = useAtom(sampleDraft);
  const [turns, setTurns] = useAtom(sampleTurns);
  const panel = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const visible = useSetAtom(agentPanelVisibleAtom);
  const show = useSetAtom(sampleDetail);
  const settings = useOpenSettings();
  const launch = useSetAtom(openTour);
  const session = useAtomValue(tourSession);
  const pending = showcase ? pendingReviews(session) : 3;
  function sendDraft() {
    if (!draft.trim()) return;
    setTurns(previous => [...previous, draft.trim()]);
    setDraft('');
  }
  useEffect(() => { if (panel.current) panel.current.scrollTop = panel.current.scrollHeight; }, [turns]);
  return <section className="ds-chat" data-testid="sample-assistant">
    <header><Gem/><strong>研迹助手</strong><span className="td-flex"/>
      <button className="td-icon" title="新对话" aria-label="新对话" onClick={() => { setDraft(''); setTurns([]); input.current?.focus(); }}><SquarePen size={17}/></button>
      <button className="td-icon" title="收起助手" aria-label="收起助手" onClick={() => close ? close() : visible(false)}><PanelRight size={17}/></button>
    </header>
    <div className="ds-chat-scroll" ref={panel}>
      <button className="ds-chat-note" onClick={() => showcase ? launch('rev') : show('compare')}>
        <strong><Gem/><span>{pending ? '今天有 ' + pending + ' 条判断待复核' : '今日复核已完成'}</span><span className="td-flex"/><ArrowUpRight size={16}/></strong>
        <p>{pending < 2 ? '茅台三季报影响的 2 条判断已复核 ' + (2 - pending) + ' 条，点击查看记录。' : '茅台三季报影响了 2 条判断，另外 6 条暂时无需改动。'}</p>
        <span className="td-row">茅台的渠道回款<b>v2 → v3</b></span>
      </button>
      {!turns.length && <><div className="td-row ds-ask">接着问研迹
        <button className="td-icon" title="换一组" aria-label="换一组" onClick={() => setGroup(v => 1-v)}><RefreshCw size={15}/></button>
      </div>
      {questions.slice(group*3,group*3+3).map(({ question: q }) => <button key={q} className="ds-question" onClick={() => setTurns([q])}>{q}<ArrowUpRight size={15}/></button>)}</>}
      <div aria-live="polite">{turns.map((turn,i) => <div key={i} className="ds-turn"><p>{turn}</p><div><Gem/><SampleAnswer prompt={turn} open={show}/></div></div>)}</div>
    </div>
    <form onSubmit={e => { e.preventDefault(); sendDraft(); }} className="ds-compose">
      <span><AtSign size={13}/> 研究台 · 今日关注</span>
      <textarea ref={input} rows={2} maxLength={500} placeholder="追问今天的研究变化…" value={draft}
        onChange={e => setDraft(e.target.value)} onKeyDown={e => {
          if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); sendDraft(); }
        }}/>
      <div><button type="button" className="ds-connect" onClick={() => { close?.(); showcase ? launch('roles') : settings('llm'); }}><Settings2 size={15}/>连接 AI 模型</button>
        <button disabled={!draft.trim()} aria-label="发送" className="ds-send"><ArrowUp size={19}/></button></div>
    </form>
    <footer>离线演示 · 示例问答仅在本机运行</footer>
  </section>;
}
