import React, { useState } from 'react';
import { useSetAtom } from 'jotai';
import { ArrowRight, ArrowUpRight, ChevronRight, CircleCheck, Waypoints } from 'lucide-react';
import { desktopPageAtom } from '../../../atoms';
import { archive, examples } from './sampleCases';
import { Gem, QuarterChart, SampleList, SampleResearchButton, sampleDetail } from './SampleDesk';
import { useMode } from './DeskMode';
import { evidence, signed } from './sampleEvidence';

const pages = {
  archive: '研究档案', tasks: '研究任务', graph: '判断图谱', thesis: '跟踪复核', discover: '机会发现',
  portfolio: '投资组合', methods: '经验库', evaluation: '评测中心',
};
export type SamplePage = keyof typeof pages;
export const isSamplePage = (page: string): page is SamplePage => Object.hasOwn(pages, page);

const lessons = [
  ['交叉核对回款', '预收款下降时，同时查现金流量表和收入确认时点。', '现金流量表显示收现同比增长，调整了原先的需求判断。'],
  ['拆解毛利率', '区分产品价格、原料成本和业务结构变化。', '把海外业务单列后，能区分区域扩张和原料价格的影响。'],
  ['检查折旧压力', '将产能利用率与投产节奏放在同一条时间线上。', '新增产线的折旧可能抵消部分产能利用率改善。'],
];

function SampleGraph() {
  const show = useSetAtom(sampleDetail);
  return <div className="td-card ds-graph">
    <h2><Waypoints size={19}/>贵州茅台 · 需求走弱的判断，还成立吗？</h2>
    <div className="ds-branches">
      <button onClick={() => show('liability')}><small>证据 01 · 资产负债表</small><strong>合同负债同比 {signed(evidence.liability.rows.at(-1)!.yoy)}</strong>期末预收减少，支持原判断</button>
      <button onClick={() => show('receipts')}><small>证据 02 · 现金流量表</small><strong>销售收现同比 {signed(evidence.receipts.rows.at(-1)!.yoy)}</strong>现金流入增加，构成反证</button>
    </div>
    <button className="ds-verdict" onClick={() => show('compare')}><strong>v3　暂缓判断</strong>核对渠道库存和终端销量<ChevronRight size={16}/></button>
    <QuarterChart/>
  </div>;
}

export function SamplePageView({ page }: { page: SamplePage }) {
  const mode = useMode();
  const go = useSetAtom(desktopPageAtom);
  const show = useSetAtom(sampleDetail);
  const [reviewed, mark] = useState<string[]>([]);
  const rows = page === 'portfolio' ? examples : archive;
  return <div className="td-content ds-explore" data-testid={'sample-'+page}>
    <div className="ds-explore-head"><span><Gem/>{pages[page]}示例 · 仅本次预览</span>
      <button className="td-link" data-testid="exit-sample" onClick={() => mode?.setHidden(true)}>退出演示，使用{pages[page]}<ArrowRight size={15}/></button></div>
    {page === 'archive' || page === 'tasks' ? <SampleList full jobs={page==='tasks'}/> :
      page === 'graph' ? <SampleGraph/> :
      <section className="td-card ds-cases">
        <h2>{page === 'portfolio' ? '模拟组合 · 按持仓权重' : page === 'methods' ? '财报复核方法' :
          page === 'evaluation' ? '证据覆盖率 · 三个回放案例' : page === 'thesis' ? '待复核的判断' : '值得跟进的财报变化'}</h2>
        {page === 'portfolio' && <div className="ds-allocation" aria-label="模拟持仓分布">{[32,26,18,14,10].map((weight,i)=>
          <span style={{width:weight+'%'}} key={i}>{weight}%</span>)}</div>}
        {rows.map((row,i) => <div className="ds-case" key={row.name}>
          <button onClick={() => show(row)}>
            <strong>{page==='methods'? lessons[i][0] : row.name}</strong>
            <span>{page==='methods' ? lessons[i][1] : page==='evaluation' ? lessons[i][2] : row.summary}</span>
            {page === 'portfolio' && <b>{[32,26,18,14,10][i]}%</b>}
            {page === 'evaluation' && <b>{['6 / 8','7 / 8','5 / 8'][i]}</b>}
            <ArrowUpRight size={16}/>
          </button>
          {page === 'thesis' && <button className="td-outline" aria-pressed={reviewed.includes(row.name)}
            onClick={() => mark(old => old.includes(row.name) ? old.filter(v=>v!==row.name) : [...old,row.name])}>
            {reviewed.includes(row.name) ? <><CircleCheck size={15}/>已复核</> : '标记复核'}</button>}
        </div>)}
      </section>}
    <div className="td-actions">
      <button className="td-primary" onClick={() => go('desk')}>返回研究台</button>
      {page === 'graph' ? <SampleResearchButton/> :
        <button className="td-outline" onClick={() => go('entry')}>新建真实研究<ArrowRight size={15}/></button>}
    </div>
  </div>;
}
