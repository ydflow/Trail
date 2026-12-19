import React from 'react';
import { ArrowRight, ArrowUp, AtSign, BellPlus, BookOpenText, CalendarDays, ChartColumn, ChevronLeft, ChevronRight, CircleHelp, Cpu, ExternalLink, FileText, Files, History, Info, ListFilter, Maximize2, Mic, PanelRight, Plus, Waypoints, X } from 'lucide-react';
import { Gem } from './Gem';

export function TraceView() {
  return <>
    <div className="col main readmode traceMode">
      <div className="row top flat">
        <div className="row crumb">
          <span className="sub">研究任务</span>
          <ChevronRight className="ico dim" size={14} strokeWidth={1.7} />
          <b>多跳取证</b>
        </div>
        <span className="pill lav">SAG2</span>
        <span className="space" />
        <div className="row sym trAudit"><History className="ico" size={15} strokeWidth={1.7} />执行记录</div>
        <span className="sep" />
        <span className="but trReport"><FileText className="ico" size={15} strokeWidth={1.7} />查看报告</span>
      </div>
      <div className="stage">
        <div className="h2">经销商的付款条件变了吗？</div>
        <div className="row meta">
          贵州茅台  600519.SH
          <span className="sep" />
          <div className="row sym"><CalendarDays className="ico" size={15} strokeWidth={1.7} />截至 2026.11.02</div>
          <span className="sep" />
          <div className="row sym"><Files className="ico" size={15} strokeWidth={1.7} />去重后 12 份资料</div>
          <span className="space" />
          <div className="row sym"><Cpu className="ico" size={15} strokeWidth={1.7} />本地决策模型</div>
        </div>
        <div className="trMap">
          <div className="row trMapHd">
            <Gem size={22} />
            <b>从财务数字追查付款条款</b>
            <span className="space" />
            <div className="row sym trGraph"><Waypoints className="ico" size={15} strokeWidth={1.7} />判断图谱</div>
          </div>
          <div className="row trPath">
            <div className="trNode trN1"><div className="row">
                <span className="docic blue"><ChartColumn className="ico" size={18} strokeWidth={1.7} /></span>
                <div className="col"><span className="small">首轮 · BM25</span><b>三季报</b></div>
              </div></div>
            <div className="col trBridge">
              <span>合同负债</span>
              <svg style={{ flexShrink: "0" }} width="112" height="16" viewBox="0 0 112 16" xmlns="http://www.w3.org/2000/svg">
                <path d="M0 8H110 M105 3L110 8L105 13" stroke="#aa8ad7" fill="none" strokeWidth="1.45" strokeLinecap="round" />
                <circle cx="56" cy="8" r="4.5" stroke="#f1e9ff" strokeWidth="3" fill="#8b5ecd" />
              </svg>
              <span>预收货款</span>
            </div>
            <div className="trNode trN2"><div className="row">
                <span className="docic"><FileText className="ico" size={18} strokeWidth={1.7} /></span>
                <div className="col"><span className="small">第 2 轮</span><b>半年报附注</b></div>
              </div></div>
            <div className="col trBridge">
              <span>预付比例</span>
              <svg style={{ flexShrink: "0" }} width="112" height="16" viewBox="0 0 112 16" xmlns="http://www.w3.org/2000/svg">
                <path d="M0 8H110 M105 3L110 8L105 13" stroke="#aa8ad7" fill="none" strokeWidth="1.45" strokeLinecap="round" />
                <circle cx="56" cy="8" r="4.5" stroke="#f1e9ff" strokeWidth="3" fill="#8b5ecd" />
              </svg>
              <span>付款期限</span>
            </div>
            <div className="trNode trN3"><div className="row">
                <span className="docic amber"><Mic className="ico" size={18} strokeWidth={1.7} /></span>
                <div className="col"><span className="small">第 3 轮</span><b>业绩说明会</b></div>
              </div></div>
          </div>
          <div className="row trMapFt"><Info className="ico" size={15} strokeWidth={1.7} />连线标注了下一轮使用的检索词。</div>
        </div>
        <div className="row trListHd">
          <b>各轮发现</b>
          <span className="space" />
          <div className="row sym mt"><ListFilter className="ico" size={15} strokeWidth={1.7} />仅看选中轮次</div>
          <span className="switchOn off" />
        </div>
        <div className="trResults">
          <div className="row trRow trR0">
            <span className="trIdx">01</span>
            <div className="col trDoc">
              <div className="row trDocHd">
                <b>三季报</b>
                <span className="small mt">资产负债表 p.12　·　现金流量表 p.16</span>
                <span className="space" />
                <span className="tag mint">数字已核实</span>
              </div>
              <div className="trQuote">{"三季度末合同负债同比下降 "}<b>32%</b>{"，前三季度销售收现同比增长 "}<b>6%</b>。</div>
            </div>
            <ChevronRight className="ico" size={15} strokeWidth={1.7} />
          </div>
          <div className="row trRow trR1">
            <span className="trIdx">02</span>
            <div className="col trDoc">
              <div className="row trDocHd">
                <b>半年报</b>
                <span className="small mt">财务报表附注 p.35</span>
                <span className="space" />
                <span className="tag lav">找到条款线索</span>
              </div>
              <div className="trQuote">公司按合同收款，涉及<span className="trHit">预付比例</span>与<span className="trHit">付款期限</span>。沿这两个词继续查找变更说明。</div>
            </div>
            <ChevronRight className="ico" size={15} strokeWidth={1.7} />
          </div>
          <div className="row trRow trR2">
            <span className="trIdx">03</span>
            <div className="col trDoc">
              <div className="row trDocHd">
                <b>业绩说明会</b>
                <span className="small mt">渠道政策问答 · 第 6 问</span>
                <span className="space" />
                <span className="tag honey">未确认变更</span>
              </div>
              <div className="trQuote">公司提到按合同收款，但未披露预付比例或付款期限的调整记录。</div>
            </div>
            <ChevronRight className="ico" size={15} strokeWidth={1.7} />
          </div>
        </div>
        <div className="trVerdict">
          <div className="row trVerdictHd">
            <CircleHelp className="ico violet" size={19} strokeWidth={1.7} />
            <b>付款条件是否改变，仍待核实。</b>
            <span className="space" />
            <span className="but primary trProbe">{"查看补查对比 "}<ArrowRight className="ico" size={15} strokeWidth={1.7} /></span>
          </div>
          <div className="trText">没有找到条款变更的直接证据。判断需求还需要渠道库存和终端销量。</div>
        </div>
      </div>
    </div>
    <div className="col advisor">
      <div className="row chatTop srchead">
        <BookOpenText className="ico violet" size={18} strokeWidth={1.7} />
        <b>原文定位</b>
        <span className="space" />
        <Maximize2 className="ico mt" size={16} strokeWidth={1.7} />
        <PanelRight className="ico mt" size={17} strokeWidth={1.7} />
      </div>
      <div className="trPanel">
        <div className="row pdfname">
          <span className="docic pdf"><FileText className="ico" size={18} strokeWidth={1.7} /></span>
          <div className="col">
            <div className="row pdfgrade"><b>2026 年半年度报告</b><span className="tag mint">A 级</span></div>
            <span className="small mt">贵州茅台  ·  2026.08.28</span>
          </div>
        </div>
        <div className="trPaper">
          <div className="trLabel">贵州茅台酒股份有限公司　·　模拟原文</div>
          <div className="trSub">财务报表附注</div>
          <b>合同负债</b>
          <div className="trPara">合同负债主要为公司向经销商预收的货款。经销商按合同约定的<span className="trMark">预付比例</span>和<span className="trMark">付款期限</span>支付货款。</div>
          <div className="trPara">公司在商品控制权转移时确认收入，结转相应的合同负债。</div>
          <div className="trLabel">35</div>
        </div>
        <div className="row pager">
          <ChevronLeft className="ico" size={15} strokeWidth={1.7} />
          35 / 128
          <ChevronRight className="ico" size={15} strokeWidth={1.7} />
          <span className="space" />
          <div className="row sym violet"><ExternalLink className="ico" size={15} strokeWidth={1.7} />打开原文</div>
        </div>
        <div className="line" />
        <div className="row trWhy"><Gem size={21} /><b>这段话能证明什么？</b></div>
        <div className="trAnswer">它说明经销商按约定付款。要确认三季度是否有变化，还需要对比二、三季度的合同条款。</div>
        <div className="row trWatch">
          <BellPlus className="ico" size={16} strokeWidth={1.7} />
          跟踪付款政策变化
          <ChevronRight className="ico" size={15} strokeWidth={1.7} />
        </div>
      </div>
      <span className="space" />
      <div className="col askfoot">
        <div className="askbox">
          <div className="row askctx">
            <AtSign className="ico" size={14} strokeWidth={1.7} />
            第 2 轮 · 半年报 p.35
            <X className="ico" size={16} strokeWidth={1.7} />
          </div>
          <div className="asktxt">就这段原文追问…</div>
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
