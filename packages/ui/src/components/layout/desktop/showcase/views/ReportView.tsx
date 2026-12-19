import React from 'react';
import { ArrowUp, ArrowUpRight, AtSign, BellPlus, BookOpenText, Bookmark, Calculator, ChevronDown, ChevronLeft, ChevronRight, CircleCheck, Ellipsis, ExternalLink, FileText, Files, GitCompare, History, Maximize2, Mic, PanelRight, Plus, Share, ShieldCheck, X } from 'lucide-react';
import { Gem } from './Gem';

export function ReportView() {
  return <>
    <div className="col main readmode">
      <div className="row top flat">
        <div className="row crumb">
          <span className="sub">研究档案</span>
          <ChevronRight className="ico dim" size={14} strokeWidth={1.7} />
          <b>贵州茅台</b>
        </div>
        <span className="space" />
        <div className="row sym pbjump"><GitCompare className="ico" size={15} strokeWidth={1.7} />补查对比</div>
        <span className="sep" />
        <span className="but"><BellPlus className="ico" size={15} strokeWidth={1.7} />加入跟踪</span>
        <span className="sep" />
        <Bookmark className="ico" size={17} strokeWidth={1.7} />
        <Share className="ico" size={17} strokeWidth={1.7} />
        <Ellipsis className="ico" size={18} strokeWidth={1.7} />
      </div>
      <div className="stage">
        <div className="row caption">
          <div className="h2">茅台的渠道回款</div>
          <span className="but version">{"v3 "}<ChevronDown className="ico" size={14} strokeWidth={1.7} /></span>
        </div>
        <div className="row meta">
          <span>贵州茅台  600519.SH</span>
          <span className="sep" />
          2026 年 11 月 2 日
          <span className="sep" />
          <div className="row sym"><Files className="ico" size={15} strokeWidth={1.7} />12 份资料</div>
          <span className="sep" />
          <div className="row sym"><History className="ico" size={15} strokeWidth={1.7} />3 个版本</div>
        </div>
        <div className="row tabs">
          <span className="tab tabon">研究结论</span>
          <span className="tab">判断图谱</span>
          <span className="tab">研究过程</span>
          <span className="tab">取证路径</span>
          <span className="tab">版本对比</span>
          <span className="space" />
          <div className="row sym violet"><PanelRight className="ico" size={15} strokeWidth={1.7} />证据核验</div>
        </div>
        <div className="leadpara">
          <div className="row"><Gem size={22} /><b>合同负债下降，还不能证明终端需求走弱。</b></div>
          <div className="leadtext">期末合同负债下降，销售收现却在增长。回款时点或结算政策变化都可能造成这种差异。<br />要判断终端需求，还需核对渠道库存和实际销量。</div>
        </div>
        <div className="diagram">
          <div className="row diaghead">
            <b>合同负债与销售收现</b>
            <span className="sub">同比变化</span>
            <span className="space" />
            <span className="lilacdot" />
            合同负债
            <span className="golddot" />
            销售收现
            <span className="but">{"近 6 季 "}<ChevronDown className="ico" size={14} strokeWidth={1.7} /></span>
          </div>
          <svg className="plot" style={{ flexShrink: "0" }} width="790" height="218" viewBox="0 0 790 218" xmlns="http://www.w3.org/2000/svg">
            <defs><linearGradient id="area" x1="0" x2="0" y1="0" y2="1"><stop stopColor="#9760ee" stopOpacity=".15" /><stop offset="1" stopColor="#8651e0" stopOpacity=".01" /></linearGradient></defs>
            <line x1="51" x2="778" y1="9" y2="9" stroke="#e9e7ef" strokeWidth="1" strokeDasharray="3 4" />
            <text x="36" y="13" textAnchor="end" fontSize="12" fill="#827e8c">10%</text>
            <line x1="51" x2="778" y1="44" y2="44" stroke="#cbc7d5" strokeWidth="1" strokeDasharray="0" />
            <text x="36" y="48" textAnchor="end" fontSize="12" fill="#827e8c">0%</text>
            <line x1="51" x2="778" y1="79" y2="79" stroke="#e9e7ef" strokeWidth="1" strokeDasharray="3 4" />
            <text x="36" y="83" textAnchor="end" fontSize="12" fill="#827e8c">-10%</text>
            <line x1="51" x2="778" y1="114" y2="114" stroke="#e9e7ef" strokeWidth="1" strokeDasharray="3 4" />
            <text x="36" y="118" textAnchor="end" fontSize="12" fill="#827e8c">-20%</text>
            <line x1="51" x2="778" y1="149" y2="149" stroke="#e9e7ef" strokeWidth="1" strokeDasharray="3 4" />
            <text x="36" y="153" textAnchor="end" fontSize="12" fill="#827e8c">-30%</text>
            <line x1="51" x2="778" y1="184" y2="184" stroke="#e9e7ef" strokeWidth="1" strokeDasharray="3 4" />
            <text x="36" y="188" textAnchor="end" fontSize="12" fill="#827e8c">-40%</text>
            <text x="64" y="211" textAnchor="middle" fontSize="12" fill="#8a8791">25Q2</text>
            <text x="193" y="211" textAnchor="middle" fontSize="12" fill="#8a8791">25Q3</text>
            <text x="322" y="211" textAnchor="middle" fontSize="12" fill="#8a8791">25Q4</text>
            <text x="451" y="211" textAnchor="middle" fontSize="12" fill="#8a8791">26Q1</text>
            <text x="580" y="211" textAnchor="middle" fontSize="12" fill="#8a8791">26Q2</text>
            <text x="709" y="211" textAnchor="middle" fontSize="12" fill="#8a8791">26Q3</text>
            <path fill="url(#area)" d="M64 54.5 L193 72 L322 61.5 L451 103.5 L580 117.5 L709 156 L709 184 L64 184Z" />
            <path d="M709 8 V184" stroke="#c9bfdb" strokeDasharray="4 4" />
            <path d="M64 54.5 L193 72 L322 61.5 L451 103.5 L580 117.5 L709 156" fill="none" stroke="#8354d9" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
            <circle cx="64" cy="54.5" r="3.6" fill="white" stroke="#8354d9" strokeWidth="2" />
            <circle cx="193" cy="72" r="3.6" fill="white" stroke="#8354d9" strokeWidth="2" />
            <circle cx="322" cy="61.5" r="3.6" fill="white" stroke="#8354d9" strokeWidth="2" />
            <circle cx="451" cy="103.5" r="3.6" fill="white" stroke="#8354d9" strokeWidth="2" />
            <circle cx="580" cy="117.5" r="3.6" fill="white" stroke="#8354d9" strokeWidth="2" />
            <circle cx="709" cy="156" r="10" fill="#8354d9" fillOpacity=".12" />
            <circle cx="709" cy="156" r="4.7" fill="#8354d9" stroke="#fff" strokeWidth="2" />
            <text x="729" y="161" fill="#8354d9" fontSize="16" fontWeight="660">−32%</text>
            <path d="M64 33.5 L193 30 L322 40.5 L451 26.5 L580 30 L709 23" fill="none" stroke="#dc8c48" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
            <circle cx="64" cy="33.5" r="3.6" fill="white" stroke="#dc8c48" strokeWidth="2" />
            <circle cx="193" cy="30" r="3.6" fill="white" stroke="#dc8c48" strokeWidth="2" />
            <circle cx="322" cy="40.5" r="3.6" fill="white" stroke="#dc8c48" strokeWidth="2" />
            <circle cx="451" cy="26.5" r="3.6" fill="white" stroke="#dc8c48" strokeWidth="2" />
            <circle cx="580" cy="30" r="3.6" fill="white" stroke="#dc8c48" strokeWidth="2" />
            <circle cx="709" cy="23" r="10" fill="#dc8c48" fillOpacity=".12" />
            <circle cx="709" cy="23" r="4.7" fill="#dc8c48" stroke="#fff" strokeWidth="2" />
            <text x="729" y="28" fill="#dc8c48" fontSize="16" fontWeight="660">+6%</text>
          </svg>
        </div>
        <div className="facts">
          <div className="row factshead"><b>判断依据</b><span className="space" /><span className="mut">2 项已核实，1 项待补证</span></div>
          <div className="row fact">
            <span className="tag mint">已核实</span>
            <span className="textsel">三季度末合同负债从上年同期的 230 亿元降至 156.40 亿元，降幅为 32%。</span>
            <span className="cite sel">1</span>
            <span className="space" />
            <ArrowUpRight className="ico violet" size={15} strokeWidth={1.7} />
          </div>
          <div className="row fact">
            <span className="tag mint">已核实</span>
            前三季度销售商品、提供劳务收到的现金同比增长 6%。
            <span className="cite">2</span>
            <span className="space" />
            <ChevronRight className="ico" size={15} strokeWidth={1.7} />
          </div>
          <div className="row fact">
            <span className="tag honey">待补证</span>
            经销商付款条款是否调整，尚缺少公司披露或渠道访谈。
            <span className="space" />
            <ChevronRight className="ico" size={15} strokeWidth={1.7} />
          </div>
        </div>
      </div>
    </div>
    <div className="col advisor">
      <div className="row chatTop srchead">
        <BookOpenText className="ico violet" size={18} strokeWidth={1.7} />
        <b>证据核验</b>
        <span className="space" />
        <Maximize2 className="ico mt" size={16} strokeWidth={1.7} />
        <X className="ico mt" size={18} strokeWidth={1.7} />
      </div>
      <div className="citbody">
        <div className="row pdfname">
          <span className="docic pdf"><FileText className="ico" size={18} strokeWidth={1.7} /></span>
          <div className="col">
            <div className="row pdfgrade"><b>2026 年第三季度报告</b><span className="tag mint">A 级</span></div>
            <span className="small mt">贵州茅台  ·  2026.10.30</span>
          </div>
        </div>
        <div className="pdfpage">
          <div className="printtop">贵州茅台酒股份有限公司　2026 年第三季度报告</div>
          <div className="printname">资产负债表同期对比</div>
          <div className="printunit">两期报告对照 · 模拟数据 · 单位：亿元</div>
          <div className="row pr"><span>项目</span><span>2026.09</span><span>2025.09</span></div>
          <div className="row pr"><span>应付账款</span><span>28.40</span><span>25.30</span></div>
          <div className="row pr mark"><span>合同负债</span><span>156.40</span><span>230.00</span></div>
          <div className="row pr"><span>其他应付款</span><span>31.12</span><span>29.63</span></div>
          <div className="row pr"><span>应交税费</span><span>20.40</span><span>21.50</span></div>
          <div className="pno">12</div>
        </div>
        <div className="row pager">
          <ChevronLeft className="ico" size={15} strokeWidth={1.7} />
          12 / 26
          <ChevronRight className="ico" size={15} strokeWidth={1.7} />
          <span className="space" />
          <div className="row sym violet"><ExternalLink className="ico" size={15} strokeWidth={1.7} />查看两期原文</div>
        </div>
        <div className="calc">
          <div className="row">
            <Calculator className="ico mt" size={16} strokeWidth={1.7} />
            <b>数据核算</b>
            <span className="space" />
            <div className="row sym ok"><CircleCheck className="ico" size={15} strokeWidth={1.7} />核对一致</div>
          </div>
          <div className="formula">{"(156.40 − 230) ÷ 230 = "}<b>−32%</b></div>
          <div className="desc">同比口径 · 每期均取 9 月 30 日余额。</div>
        </div>
        <div className="row stampcheck"><ShieldCheck className="ico" size={16} strokeWidth={1.7} />两份报告均在研究截止日前公开</div>
      </div>
      <span className="space" />
      <div className="col askfoot">
        <div className="askbox">
          <div className="row askctx">
            <AtSign className="ico" size={14} strokeWidth={1.7} />
            引用 1 · 合同负债
            <X className="ico" size={16} strokeWidth={1.7} />
          </div>
          <div className="asktxt">就这条证据追问…</div>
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
