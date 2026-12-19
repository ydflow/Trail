import React from 'react';
import { ArrowRight, ArrowUp, ArrowUpRight, AtSign, BookmarkPlus, Check, ChevronDown, CircleHelp, Columns2, Copy, Folder, History, ListFilter, Mic, Minus, PanelRight, PencilLine, Plus, RotateCw, SquarePen, ThumbsDown, ThumbsUp, X } from 'lucide-react';
import { Gem } from './Gem';

export function DiscoverView() {
  return <>
    <div className="col main screenmode">
      <div className="row top widehead">
        <b>机会发现</b>
        <span className="sep" />
        <span className="mut">我的筛选</span>
        <span className="space" />
        <div className="row sym"><History className="ico" size={15} strokeWidth={1.7} />历史记录</div>
        <span className="but"><BookmarkPlus className="ico" size={15} strokeWidth={1.7} />保存筛选</span>
      </div>
      <div className="scr">
        <div className="scrQuery">
          <div className="row scrTitle">
            <Gem size={23} />
            <b>找出合同负债下降、销售收现却在增长的公司。</b>
            <span className="space" />
            <PencilLine className="ico mt" size={16} strokeWidth={1.7} />
          </div>
          <div className="row scrtags">
            <span className="but">
              <Folder className="ico" size={15} strokeWidth={1.7} />
              消费观察 · 12 家
              <ChevronDown className="ico" size={14} strokeWidth={1.7} />
            </span>
            <span className="but">2026 三季报<ChevronDown className="ico" size={14} strokeWidth={1.7} /></span>
            <span className="but lav">{"合同负债同比 < 0%"}<X className="ico" size={16} strokeWidth={1.7} /></span>
            <span className="but lav">{"销售收现同比 >"}{" 0%"}<X className="ico" size={16} strokeWidth={1.7} /></span>
            <Plus className="ico mt" size={16} strokeWidth={1.7} />
            <span className="space" />
            <span className="but primary">{"筛选 "}<ArrowRight className="ico" size={15} strokeWidth={1.7} /></span>
          </div>
        </div>
        <div className="scrChart">
          <div className="row scrhead">
            <b>三家公司的两项指标出现背离</b>
            <span className="space" />
            <span className="legcirc" />
            符合条件 3
            <span className="legcirc mutedcirc" />
            其他 7
          </div>
          <div className="row axisnote">销售收现同比 ↑<span className="space" /><span className="small mt">2 家缺少可比数据，未纳入图表</span></div>
          <svg className="scrplot" style={{ flexShrink: "0" }} width="787" height="236" viewBox="0 0 787 236" xmlns="http://www.w3.org/2000/svg">
            <rect x="83" y="19" width="430.4" height="90" rx="1" fill="#f5effe" />
            <line x1="83" y1="199" x2="771.64" y2="199" stroke="#e7e4ee" strokeDasharray="3 3" />
            <text x="65" y="203" fontWeight="435" fontSize="12" textAnchor="end" fill="#888393">-20%</text>
            <line x1="83" y1="154" x2="771.64" y2="154" stroke="#e7e4ee" strokeDasharray="3 3" />
            <text x="65" y="158" fontWeight="435" fontSize="12" textAnchor="end" fill="#888393">-10%</text>
            <line x1="83" y1="109" x2="771.64" y2="109" stroke="#c1bbca" strokeDasharray="0" />
            <text x="65" y="113" fontWeight="435" fontSize="12" textAnchor="end" fill="#888393">0%</text>
            <line x1="83" y1="64" x2="771.64" y2="64" stroke="#e7e4ee" strokeDasharray="3 3" />
            <text x="65" y="68" fontWeight="435" fontSize="12" textAnchor="end" fill="#888393">10%</text>
            <line x1="83" y1="19" x2="771.64" y2="19" stroke="#e7e4ee" strokeDasharray="3 3" />
            <text x="65" y="23" fontWeight="435" fontSize="12" textAnchor="end" fill="#888393">20%</text>
            <line y1="19" x1="83" y2="199" x2="83" stroke="#eceaf0" strokeDasharray="3 3" />
            <text x="83" y="221" fontWeight="435" fontSize="12" textAnchor="middle" fill="#817d8a">-40%</text>
            <line y1="19" x1="190.6" y2="199" x2="190.6" stroke="#eceaf0" strokeDasharray="3 3" />
            <text x="190.6" y="221" fontWeight="435" fontSize="12" textAnchor="middle" fill="#817d8a">-30%</text>
            <line y1="19" x1="298.2" y2="199" x2="298.2" stroke="#eceaf0" strokeDasharray="3 3" />
            <text x="298.2" y="221" fontWeight="435" fontSize="12" textAnchor="middle" fill="#817d8a">-20%</text>
            <line y1="19" x1="405.8" y2="199" x2="405.8" stroke="#eceaf0" strokeDasharray="3 3" />
            <text x="405.8" y="221" fontWeight="435" fontSize="12" textAnchor="middle" fill="#817d8a">-10%</text>
            <line y1="19" x1="513.4" y2="199" x2="513.4" stroke="#bdb6c7" strokeDasharray="0" />
            <text x="513.4" y="221" fontWeight="435" fontSize="12" textAnchor="middle" fill="#817d8a">0%</text>
            <line y1="19" x1="621" y2="199" x2="621" stroke="#eceaf0" strokeDasharray="3 3" />
            <text x="621" y="221" fontWeight="435" fontSize="12" textAnchor="middle" fill="#817d8a">10%</text>
            <line y1="19" x1="728.6" y2="199" x2="728.6" stroke="#eceaf0" strokeDasharray="3 3" />
            <text x="728.6" y="221" fontWeight="435" fontSize="12" textAnchor="middle" fill="#817d8a">20%</text>
            <circle cx="169.07999999999998" cy="82" r="11" fill="#ebdbfd" />
            <circle cx="169.07999999999998" cy="82" r="6.5" fill="#8754d4" stroke="white" strokeWidth="1.6" />
            <text x="184.07999999999998" y="86" fontWeight="550" fontSize="13" textAnchor="start" fill="#7643b9">贵州茅台</text>
            <circle cx="308.96000000000004" cy="59.5" r="11" fill="#ebdbfd" />
            <circle cx="308.96000000000004" cy="59.5" r="6.5" fill="#8754d4" stroke="white" strokeWidth="1.6" />
            <text x="323.96000000000004" y="63.5" fontWeight="550" fontSize="13" textAnchor="start" fill="#7643b9">海天味业</text>
            <circle cx="427.32" cy="41.5" r="11" fill="#ebdbfd" />
            <circle cx="427.32" cy="41.5" r="6.5" fill="#8754d4" stroke="white" strokeWidth="1.6" />
            <text x="442.32" y="45.5" fontWeight="550" fontSize="13" textAnchor="start" fill="#7643b9">伊利股份</text>
            <circle cx="599.48" cy="77.5" r="5.3" fill="#c5bfcb" stroke="white" strokeWidth="1.6" />
            <circle cx="577.96" cy="185.5" r="5.3" fill="#c5bfcb" stroke="white" strokeWidth="1.6" />
            <circle cx="642.52" cy="46" r="5.3" fill="#c5bfcb" stroke="white" strokeWidth="1.6" />
            <circle cx="685.56" cy="149.5" r="5.3" fill="#c5bfcb" stroke="white" strokeWidth="1.6" />
            <circle cx="470.36" cy="154" r="5.3" fill="#c5bfcb" stroke="white" strokeWidth="1.6" />
            <circle cx="330.48" cy="136" r="5.3" fill="#c5bfcb" stroke="white" strokeWidth="1.6" />
            <circle cx="244.4" cy="181" r="5.3" fill="#c5bfcb" stroke="white" strokeWidth="1.6" />
          </svg>
          <div className="row axisnote footaxis"><span className="space" />合同负债同比 →</div>
        </div>
        <div className="resultbox">
          <div className="row scrhead">
            <b>筛选结果</b>
            <span className="small mt">已选 2 家</span>
            <span className="space" />
            <div className="row sym mt"><CircleHelp className="ico" size={15} strokeWidth={1.7} />筛选口径</div>
            <span className="sep" />
            <span className="but primary"><Columns2 className="ico" size={15} strokeWidth={1.7} />对比研究</span>
          </div>
          <div className="row frow ishead">
            <span className="checkbox checked"><Minus className="ico" size={12} strokeWidth={1.7} /></span>
            <span className="foundName">公司</span>
            <span className="negval">合同负债同比</span>
            <span className="posval">销售收现同比</span>
            <span className="diffval">差值</span>
            <span className="space" />
          </div>
          <div className="row frow selectedf">
            <span className="checkbox checked"><Check className="ico" size={12} strokeWidth={1.7} /></span>
            <span className="foundName">贵州茅台</span>
            <span className="negval">−32%</span>
            <span className="posval">+6%</span>
            <span className="diffval">38 个百分点</span>
            <span className="space" />
            <ArrowUpRight className="ico" size={15} strokeWidth={1.7} />
          </div>
          <div className="row frow selectedf">
            <span className="checkbox checked"><Check className="ico" size={12} strokeWidth={1.7} /></span>
            <span className="foundName">海天味业</span>
            <span className="negval">−19%</span>
            <span className="posval">+11%</span>
            <span className="diffval">30 个百分点</span>
            <span className="space" />
            <ArrowUpRight className="ico" size={15} strokeWidth={1.7} />
          </div>
          <div className="row frow">
            <span className="checkbox" />
            <span className="foundName">伊利股份</span>
            <span className="negval">−8%</span>
            <span className="posval">+15%</span>
            <span className="diffval">23 个百分点</span>
            <span className="space" />
            <ArrowUpRight className="ico" size={15} strokeWidth={1.7} />
          </div>
        </div>
      </div>
    </div>
    <div className="col advisor">
      <div className="row chatTop">
        <Gem size={23} />
        <b>研迹助手</b>
        <span className="space" />
        <SquarePen className="ico mt" size={17} strokeWidth={1.7} />
        <PanelRight className="ico mt" size={17} strokeWidth={1.7} />
      </div>
      <div className="col onchat scrchat">
        <div className="bubble">“预收款少了，回款反而更多”应该怎么筛？</div>
        <div className="row bot"><Gem size={23} /><b>研迹</b></div>
        <div className="response"><div className="para">我先用合同负债筛选线索，再逐家公司核对预收款口径。两项指标都按同比计算。</div></div>
        <div className="queryrules">
          <div className="row pn"><ListFilter className="ico violet" size={16} strokeWidth={1.7} /><b>筛选口径</b></div>
          <div className="qry"><b>{"合同负债同比 < 0%"}</b><div className="sethint">比较今年和去年 9 月末的余额。</div></div>
          <div className="line" />
          <div className="qry"><b>{"销售收现同比 >"}{" 0%"}</b><div className="sethint">比较今年和去年 1 至 9 月的收现总额。</div></div>
        </div>
        <div className="response"><div className="para">3 家公司符合条件。它们的付款安排可能不同，建议先比较渠道政策。</div></div>
        <div className="row miniActions">
          <Copy className="ico" size={15} strokeWidth={1.7} />
          <ThumbsUp className="ico" size={15} strokeWidth={1.7} />
          <ThumbsDown className="ico" size={15} strokeWidth={1.7} />
          <RotateCw className="ico" size={15} strokeWidth={1.7} />
        </div>
        <span className="space" />
        <div className="row pick">增加经营现金流条件<span className="space" /><Plus className="ico mt" size={15} strokeWidth={1.7} /></div>
        <div className="row pick">查看缺少数据的两家公司<span className="space" /><ArrowUpRight className="ico mt" size={15} strokeWidth={1.7} /></div>
      </div>
      <div className="col askfoot">
        <div className="askbox">
          <div className="row askctx">
            <AtSign className="ico" size={14} strokeWidth={1.7} />
            消费观察 · 12 家公司
            <X className="ico" size={16} strokeWidth={1.7} />
          </div>
          <div className="asktxt">继续调整筛选条件…</div>
          <div className="row asktools">
            <Plus className="ico" size={17} strokeWidth={1.7} />
            <span className="sep" />
            <span className="modes"><span className="on">自动</span>快查　深研</span>
            <span className="space" />
            <Mic className="ico mt" size={17} strokeWidth={1.7} />
            <span className="send graysend"><ArrowUp className="ico" size={20} strokeWidth={2} /></span>
          </div>
        </div>
        <div className="hint">内容由 AI 生成，请核对来源 · 示例数据</div>
      </div>
    </div>
  </>;
}
