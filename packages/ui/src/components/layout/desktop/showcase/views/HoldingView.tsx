import React from 'react';
import { ArrowUp, ArrowUpRight, AtSign, BellPlus, ChevronDown, ChevronRight, Copy, Ellipsis, Eye, FileDiff, FileUp, Mic, PanelRight, Plus, RotateCw, ScanLine, SlidersHorizontal, SquarePen, ThumbsDown, ThumbsUp, X } from 'lucide-react';
import { Gem } from './Gem';

export function HoldingView() {
  return <>
    <div className="col main holdingmode">
      <div className="row top widehead">
        <b>投资组合</b>
        <span className="but pickaccount">{"示例组合 "}<ChevronDown className="ico" size={14} strokeWidth={1.7} /></span>
        <span className="tag">只读</span>
        <span className="space" />
        <div className="row sym"><FileUp className="ico" size={15} strokeWidth={1.7} />导入持仓</div>
        <span className="sep" />
        <div className="row sym"><Eye className="ico" size={15} strokeWidth={1.7} />隐藏金额</div>
      </div>
      <div className="posall">
        <div className="row posgrid">
          <div className="alloc">
            <div className="row pTitle"><b>资产分布</b><span className="space" /><span className="small mt">按持仓权重</span></div>
            <div className="row allocbody">
              <svg style={{ flexShrink: "0" }} width="194" height="194" viewBox="0 0 194 194" xmlns="http://www.w3.org/2000/svg">
                <circle cx="97" cy="97" r="79" pathLength="100" fill="none" stroke="#8559d3" strokeWidth="22" strokeDasharray="25.52 74.48" strokeDashoffset="0" transform="rotate(-90 97 97)" />
                <circle cx="97" cy="97" r="79" pathLength="100" fill="none" stroke="#c29de8" strokeWidth="22" strokeDasharray="21.52 78.48" strokeDashoffset="-26" transform="rotate(-90 97 97)" />
                <circle cx="97" cy="97" r="79" pathLength="100" fill="none" stroke="#618dcf" strokeWidth="22" strokeDasharray="17.52 82.48" strokeDashoffset="-48" transform="rotate(-90 97 97)" />
                <circle cx="97" cy="97" r="79" pathLength="100" fill="none" stroke="#61b5a1" strokeWidth="22" strokeDasharray="13.52 86.48" strokeDashoffset="-66" transform="rotate(-90 97 97)" />
                <circle cx="97" cy="97" r="79" pathLength="100" fill="none" stroke="#efae71" strokeWidth="22" strokeDasharray="11.52 88.48" strokeDashoffset="-80" transform="rotate(-90 97 97)" />
                <circle cx="97" cy="97" r="79" pathLength="100" fill="none" stroke="#e5e1ea" strokeWidth="22" strokeDasharray="7.52 92.48" strokeDashoffset="-92" transform="rotate(-90 97 97)" />
                <text x="97" y="90" fontSize="13.5" fill="#7b7784" textAnchor="middle">股票仓位</text>
                <text x="97" y="122" fill="#322c3c" fontSize="26" fontWeight="635" textAnchor="middle">92%</text>
              </svg>
              <div className="col clegs">
                <div className="row cleg">
                  <span className="cdot" style={{ background: "#8559d3" }} />
                  <span>贵州茅台</span>
                  <span className="space" />
                  <b>26%</b>
                </div>
                <div className="row cleg">
                  <span className="cdot" style={{ background: "#c29de8" }} />
                  <span>宁德时代</span>
                  <span className="space" />
                  <b>22%</b>
                </div>
                <div className="row cleg">
                  <span className="cdot" style={{ background: "#618dcf" }} />
                  <span>恒瑞医药</span>
                  <span className="space" />
                  <b>18%</b>
                </div>
                <div className="row cleg">
                  <span className="cdot" style={{ background: "#61b5a1" }} />
                  <span>中芯国际</span>
                  <span className="space" />
                  <b>14%</b>
                </div>
                <div className="row cleg">
                  <span className="cdot" style={{ background: "#efae71" }} />
                  <span>腾讯控股</span>
                  <span className="space" />
                  <b>12%</b>
                </div>
                <div className="row cleg">
                  <span className="cdot" style={{ background: "#e5e1ea" }} />
                  <span>现金</span>
                  <span className="space" />
                  <b>8%</b>
                </div>
              </div>
            </div>
          </div>
          <div className="exposure">
            <div className="row pTitle">
              <Gem size={22} />
              <b>组合观察</b>
              <span className="space" />
              <Ellipsis className="ico mt" size={17} strokeWidth={1.7} />
            </div>
            <div className="conc">{"前三大持仓占 "}<b>66%</b></div>
            <div className="explainpos">贵州茅台权重最高，最近一份研究中有两条判断待复核。</div>
            <div className="row pLink">
              <FileDiff className="ico violet" size={15} strokeWidth={1.7} />
              <span>茅台的渠道回款 · v3</span>
              <span className="space" />
              <ArrowUpRight className="ico" size={15} strokeWidth={1.7} />
            </div>
            <div className="row expActions">
              <span className="but"><ScanLine className="ico" size={15} strokeWidth={1.7} />模拟波动</span>
              <span className="but">{"查看复核 "}<ChevronRight className="ico" size={15} strokeWidth={1.7} /></span>
            </div>
          </div>
        </div>
        <div className="allpositions">
          <div className="row pTitle">
            <b>持仓明细</b>
            <span className="mut">5 只证券</span>
            <span className="space" />
            <span className="small mt">11 月 2 日收盘快照</span>
            <span className="sep" />
            <SlidersHorizontal className="ico mt" size={15} strokeWidth={1.7} />
          </div>
          <div className="row poshead">
            <span className="pos0">证券</span>
            <span className="pos1">日内走势</span>
            <span className="pos2">当日涨跌</span>
            <span className="pos3">持仓权重 ↓</span>
            <span className="pos4">待复核</span>
            <span className="space" />
          </div>
          <div className="row posdetail">
            <span className="pos0">
              <span className="cdot" style={{ background: "#8559d3" }} />
              <div className="col"><b>贵州茅台</b><span className="small mt">600519.SH</span></div>
            </span>
            <span className="pos1"><svg style={{ flexShrink: "0" }} width="90" height="30" viewBox="0 0 90 30" xmlns="http://www.w3.org/2000/svg">
                <defs><linearGradient id="a2" x1="0" x2="0" y1="0" y2="1"><stop stopColor="#d65346" stopOpacity=".19" /><stop offset="1" stopColor="#d65346" stopOpacity="0" /></linearGradient></defs>
                <path fill="url(#a2)" d="M2.0,27.0 L5.3,25.6 L8.6,21.4 L11.9,22.8 L15.2,24.2 L18.5,27.0 L21.8,24.2 L25.2,21.4 L28.5,17.3 L31.8,20.1 L35.1,21.4 L38.4,20.1 L41.7,21.4 L45.0,20.1 L48.3,17.3 L51.6,20.1 L54.9,14.5 L58.2,10.3 L61.5,7.6 L64.8,4.8 L68.2,7.6 L71.5,6.2 L74.8,3.4 L78.1,6.2 L81.4,8.9 L84.7,4.8 L88.0,2.0L88 30L2 30Z" />
                <path d="M2.0,27.0 L5.3,25.6 L8.6,21.4 L11.9,22.8 L15.2,24.2 L18.5,27.0 L21.8,24.2 L25.2,21.4 L28.5,17.3 L31.8,20.1 L35.1,21.4 L38.4,20.1 L41.7,21.4 L45.0,20.1 L48.3,17.3 L51.6,20.1 L54.9,14.5 L58.2,10.3 L61.5,7.6 L64.8,4.8 L68.2,7.6 L71.5,6.2 L74.8,3.4 L78.1,6.2 L81.4,8.9 L84.7,4.8 L88.0,2.0" fill="none" stroke="#d65346" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.45" />
              </svg></span>
            <span className="pos2" style={{ color: "#d65346" }}>+1.26%</span>
            <span className="pos3">
              <span className="posline"><span className="posfill" style={{ background: "#8559d3", width: "86.66666666666667%" }} /></span>
              26%
            </span>
            <span className="pos4"><span className="pill honey">2 条</span></span>
            <span className="space" />
            <ChevronRight className="ico" size={15} strokeWidth={1.7} />
          </div>
          <div className="row posdetail">
            <span className="pos0">
              <span className="cdot" style={{ background: "#c29de8" }} />
              <div className="col"><b>宁德时代</b><span className="small mt">300750.SZ</span></div>
            </span>
            <span className="pos1"><svg style={{ flexShrink: "0" }} width="90" height="30" viewBox="0 0 90 30" xmlns="http://www.w3.org/2000/svg">
                <defs><linearGradient id="a3" x1="0" x2="0" y1="0" y2="1"><stop stopColor="#159277" stopOpacity=".19" /><stop offset="1" stopColor="#159277" stopOpacity="0" /></linearGradient></defs>
                <path fill="url(#a3)" d="M2.0,3.3 L5.3,4.5 L8.6,2.0 L11.9,7.0 L15.2,8.3 L18.5,4.5 L21.8,7.0 L25.2,8.3 L28.5,10.8 L31.8,9.5 L35.1,14.5 L38.4,12.0 L41.7,10.8 L45.0,10.8 L48.3,8.3 L51.6,9.5 L54.9,10.8 L58.2,14.5 L61.5,19.5 L64.8,20.8 L68.2,19.5 L71.5,23.3 L74.8,27.0 L78.1,24.5 L81.4,20.8 L84.7,22.0 L88.0,24.5L88 30L2 30Z" />
                <path d="M2.0,3.3 L5.3,4.5 L8.6,2.0 L11.9,7.0 L15.2,8.3 L18.5,4.5 L21.8,7.0 L25.2,8.3 L28.5,10.8 L31.8,9.5 L35.1,14.5 L38.4,12.0 L41.7,10.8 L45.0,10.8 L48.3,8.3 L51.6,9.5 L54.9,10.8 L58.2,14.5 L61.5,19.5 L64.8,20.8 L68.2,19.5 L71.5,23.3 L74.8,27.0 L78.1,24.5 L81.4,20.8 L84.7,22.0 L88.0,24.5" fill="none" stroke="#159277" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.45" />
              </svg></span>
            <span className="pos2" style={{ color: "#159277" }}>−0.83%</span>
            <span className="pos3">
              <span className="posline"><span className="posfill" style={{ background: "#c29de8", width: "73.33333333333333%" }} /></span>
              22%
            </span>
            <span className="pos4"><span className="mut">—</span></span>
            <span className="space" />
            <ChevronRight className="ico" size={15} strokeWidth={1.7} />
          </div>
          <div className="row posdetail">
            <span className="pos0">
              <span className="cdot" style={{ background: "#618dcf" }} />
              <div className="col"><b>恒瑞医药</b><span className="small mt">600276.SH</span></div>
            </span>
            <span className="pos1"><svg style={{ flexShrink: "0" }} width="90" height="30" viewBox="0 0 90 30" xmlns="http://www.w3.org/2000/svg">
                <defs><linearGradient id="a4" x1="0" x2="0" y1="0" y2="1"><stop stopColor="#d65346" stopOpacity=".19" /><stop offset="1" stopColor="#d65346" stopOpacity="0" /></linearGradient></defs>
                <path fill="url(#a4)" d="M2.0,27.0 L5.3,23.2 L8.6,27.0 L11.9,27.0 L15.2,23.2 L18.5,21.2 L21.8,15.5 L25.2,17.4 L28.5,9.7 L31.8,13.5 L35.1,15.5 L38.4,23.2 L41.7,21.2 L45.0,19.3 L48.3,21.2 L51.6,17.4 L54.9,13.5 L58.2,9.7 L61.5,15.5 L64.8,17.4 L68.2,13.5 L71.5,15.5 L74.8,11.6 L78.1,7.8 L81.4,5.8 L84.7,9.7 L88.0,2.0L88 30L2 30Z" />
                <path d="M2.0,27.0 L5.3,23.2 L8.6,27.0 L11.9,27.0 L15.2,23.2 L18.5,21.2 L21.8,15.5 L25.2,17.4 L28.5,9.7 L31.8,13.5 L35.1,15.5 L38.4,23.2 L41.7,21.2 L45.0,19.3 L48.3,21.2 L51.6,17.4 L54.9,13.5 L58.2,9.7 L61.5,15.5 L64.8,17.4 L68.2,13.5 L71.5,15.5 L74.8,11.6 L78.1,7.8 L81.4,5.8 L84.7,9.7 L88.0,2.0" fill="none" stroke="#d65346" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.45" />
              </svg></span>
            <span className="pos2" style={{ color: "#d65346" }}>+2.15%</span>
            <span className="pos3">
              <span className="posline"><span className="posfill" style={{ background: "#618dcf", width: "60%" }} /></span>
              18%
            </span>
            <span className="pos4"><span className="mut">—</span></span>
            <span className="space" />
            <ChevronRight className="ico" size={15} strokeWidth={1.7} />
          </div>
          <div className="row posdetail">
            <span className="pos0">
              <span className="cdot" style={{ background: "#61b5a1" }} />
              <div className="col"><b>中芯国际</b><span className="small mt">688981.SH</span></div>
            </span>
            <span className="pos1"><svg style={{ flexShrink: "0" }} width="90" height="30" viewBox="0 0 90 30" xmlns="http://www.w3.org/2000/svg">
                <defs><linearGradient id="a5" x1="0" x2="0" y1="0" y2="1"><stop stopColor="#159277" stopOpacity=".19" /><stop offset="1" stopColor="#159277" stopOpacity="0" /></linearGradient></defs>
                <path fill="url(#a5)" d="M2.0,7.8 L5.3,5.8 L8.6,9.7 L11.9,13.5 L15.2,9.7 L18.5,11.6 L21.8,7.8 L25.2,5.8 L28.5,5.8 L31.8,2.0 L35.1,7.8 L38.4,11.6 L41.7,13.5 L45.0,15.5 L48.3,11.6 L51.6,17.4 L54.9,21.2 L58.2,23.2 L61.5,19.3 L64.8,21.2 L68.2,19.3 L71.5,23.2 L74.8,25.1 L78.1,27.0 L81.4,27.0 L84.7,23.2 L88.0,21.2L88 30L2 30Z" />
                <path d="M2.0,7.8 L5.3,5.8 L8.6,9.7 L11.9,13.5 L15.2,9.7 L18.5,11.6 L21.8,7.8 L25.2,5.8 L28.5,5.8 L31.8,2.0 L35.1,7.8 L38.4,11.6 L41.7,13.5 L45.0,15.5 L48.3,11.6 L51.6,17.4 L54.9,21.2 L58.2,23.2 L61.5,19.3 L64.8,21.2 L68.2,19.3 L71.5,23.2 L74.8,25.1 L78.1,27.0 L81.4,27.0 L84.7,23.2 L88.0,21.2" fill="none" stroke="#159277" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.45" />
              </svg></span>
            <span className="pos2" style={{ color: "#159277" }}>−1.32%</span>
            <span className="pos3">
              <span className="posline"><span className="posfill" style={{ background: "#61b5a1", width: "46.666666666666664%" }} /></span>
              14%
            </span>
            <span className="pos4"><span className="pill honey">1 条</span></span>
            <span className="space" />
            <ChevronRight className="ico" size={15} strokeWidth={1.7} />
          </div>
          <div className="row posdetail">
            <span className="pos0">
              <span className="cdot" style={{ background: "#efae71" }} />
              <div className="col"><b>腾讯控股</b><span className="small mt">00700.HK</span></div>
            </span>
            <span className="pos1"><svg style={{ flexShrink: "0" }} width="90" height="30" viewBox="0 0 90 30" xmlns="http://www.w3.org/2000/svg">
                <defs><linearGradient id="a6" x1="0" x2="0" y1="0" y2="1"><stop stopColor="#d65346" stopOpacity=".19" /><stop offset="1" stopColor="#d65346" stopOpacity="0" /></linearGradient></defs>
                <path fill="url(#a6)" d="M2.0,27.0 L5.3,25.3 L8.6,20.3 L11.9,22.0 L15.2,18.7 L18.5,15.3 L21.8,17.0 L25.2,18.7 L28.5,22.0 L31.8,22.0 L35.1,20.3 L38.4,17.0 L41.7,15.3 L45.0,18.7 L48.3,17.0 L51.6,12.0 L54.9,10.3 L58.2,5.3 L61.5,8.7 L64.8,7.0 L68.2,3.7 L71.5,8.7 L74.8,10.3 L78.1,8.7 L81.4,3.7 L84.7,2.0 L88.0,3.7L88 30L2 30Z" />
                <path d="M2.0,27.0 L5.3,25.3 L8.6,20.3 L11.9,22.0 L15.2,18.7 L18.5,15.3 L21.8,17.0 L25.2,18.7 L28.5,22.0 L31.8,22.0 L35.1,20.3 L38.4,17.0 L41.7,15.3 L45.0,18.7 L48.3,17.0 L51.6,12.0 L54.9,10.3 L58.2,5.3 L61.5,8.7 L64.8,7.0 L68.2,3.7 L71.5,8.7 L74.8,10.3 L78.1,8.7 L81.4,3.7 L84.7,2.0 L88.0,3.7" fill="none" stroke="#d65346" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.45" />
              </svg></span>
            <span className="pos2" style={{ color: "#d65346" }}>+0.62%</span>
            <span className="pos3">
              <span className="posline"><span className="posfill" style={{ background: "#efae71", width: "40%" }} /></span>
              12%
            </span>
            <span className="pos4"><span className="mut">—</span></span>
            <span className="space" />
            <ChevronRight className="ico" size={15} strokeWidth={1.7} />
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
      <div className="col onchat holdchat">
        <div className="bubble">如果茅台单独跌了 10%，组合会怎样？</div>
        <div className="row bot"><Gem size={23} /><b>研迹</b></div>
        <div className="response"><div className="para">假设其他持仓的价格、汇率和现金余额都不变，组合总值将下降约 2.6%。</div></div>
        <div className="scenario">
          <div className="row pn">
            <b>单一持仓压力测试</b>
            <span className="space" />
            <SlidersHorizontal className="ico mt" size={15} strokeWidth={1.7} />
          </div>
          <div className="row scnval"><span>贵州茅台</span><span className="space" /><b>−10%</b></div>
          <div className="scnslider"><span /></div>
          <div className="row scnlabel">−20%<span className="space" />0%<span className="space" />+20%</div>
          <div className="line" />
          <div className="row scnend"><span>组合变动</span><span className="space" /><b>−2.60%</b></div>
          <div className="row scnexpr">26% × (−10%) = −2.60%</div>
        </div>
        <div className="response"><div className="para">这里只估算茅台这一只持仓的影响，未考虑其他标的同时波动。</div></div>
        <div className="row miniActions">
          <Copy className="ico" size={15} strokeWidth={1.7} />
          <ThumbsUp className="ico" size={15} strokeWidth={1.7} />
          <ThumbsDown className="ico" size={15} strokeWidth={1.7} />
          <RotateCw className="ico" size={15} strokeWidth={1.7} />
        </div>
        <span className="space" />
        <div className="row pick">同时模拟前三大持仓的波动<span className="space" /><ArrowUpRight className="ico mt" size={15} strokeWidth={1.7} /></div>
        <div className="row pick">设置持仓权重提醒<span className="space" /><BellPlus className="ico mt" size={15} strokeWidth={1.7} /></div>
      </div>
      <div className="col askfoot">
        <div className="askbox">
          <div className="row askctx">
            <AtSign className="ico" size={14} strokeWidth={1.7} />
            示例组合 · 5 只证券
            <X className="ico" size={16} strokeWidth={1.7} />
          </div>
          <div className="asktxt">继续模拟其他情景…</div>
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
