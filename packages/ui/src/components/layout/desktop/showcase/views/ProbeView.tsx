import React from 'react';
import { ArrowLeftRight, ArrowRight, ArrowUp, ArrowUpRight, AtSign, BellPlus, BookOpenCheck, CalendarDays, Check, ChevronRight, CircleHelp, Copy, CopyCheck, FileText, Files, GitCompare, History, Mic, PanelRight, Plus, RotateCw, SlidersHorizontal, TextQuote, ThumbsDown, ThumbsUp, Waypoints, X } from 'lucide-react';
import { Gem } from './Gem';

export function ProbeView() {
  return <>
    <div className="col main readmode probeMode">
      <div className="row top flat">
        <div className="row crumb">
          <span className="sub">研究任务</span>
          <ChevronRight className="ico dim" size={14} strokeWidth={1.7} />
          <b>补查对比</b>
        </div>
        <span className="space" />
        <div className="row sym"><History className="ico" size={15} strokeWidth={1.7} />执行记录</div>
        <span className="sep" />
        <span className="but primary">{"查看裁决 "}<ArrowRight className="ico" size={15} strokeWidth={1.7} /></span>
      </div>
      <div className="stage">
        <div className="h2">补查之后，还能说终端需求走弱吗？</div>
        <div className="row meta">
          贵州茅台  600519.SH
          <span className="sep" />
          <div className="row sym"><CalendarDays className="ico" size={15} strokeWidth={1.7} />截至 2026.11.02</div>
          <span className="sep" />
          <div className="row sym"><Files className="ico" size={15} strokeWidth={1.7} />12 份资料</div>
          <span className="space" />
          <div className="row sym violet"><Waypoints className="ico" size={15} strokeWidth={1.7} />取证路径</div>
        </div>
        <div className="row pbFirst">
          <span className="docic"><TextQuote className="ico" size={18} strokeWidth={1.7} /></span>
          <div className="col">
            <b>首轮判断</b>
            <div className="pbCue">{"茅台期末合同负债同比下降 "}<b>32%</b>，<span className="pbUnder">可能说明终端需求走弱。</span><span className="cite">1</span></div>
          </div>
          <span className="space" />
          <span className="pill honey">因果关系待核实</span>
        </div>
        <svg className="pbEdge" style={{ flexShrink: "0" }} width="843" height="54" viewBox="0 0 843 54" xmlns="http://www.w3.org/2000/svg">
          <path d="M421.5 0 C421.5 45 205 9 205 54" stroke="#8556d5" strokeOpacity=".07" strokeWidth="7" fill="none" />
          <path d="M421.5 0 C421.5 45 205 9 205 54" stroke="#8556d5" strokeOpacity=".72" strokeWidth="1.7" fill="none" />
          <circle cx="205" cy="50" r="3.5" fill="white" stroke="#8556d5" strokeWidth="1.45" />
          <path d="M421.5 0 C421.5 45 638 9 638 54" stroke="#d89c52" strokeOpacity=".07" strokeWidth="7" fill="none" />
          <path d="M421.5 0 C421.5 45 638 9 638 54" stroke="#d89c52" strokeOpacity=".72" strokeWidth="1.7" fill="none" />
          <circle cx="638" cy="50" r="3.5" fill="white" stroke="#d89c52" strokeWidth="1.45" />
          <circle cx="421.5" cy="3.6" r="3.4" fill="#faf6ff" stroke="#a275dd" strokeWidth="1.5" />
        </svg>
        <div className="row pbBranches">
          <div className="col pbBranch pbA">
            <div className="row pbBranchHead">
              <span className="pbLetter">A</span>
              <b>核对另一项指标</b>
              <span className="space" />
              <span className="small mt">通用补查</span>
            </div>
            <div className="pbMethod">对照资产负债表与现金流量表，检查销售回款是否也比去年同期减少。</div>
            <div className="row pbFacts">
              <div className="col"><span className="small mt">期末合同负债同比</span><b>−32%</b></div>
              <ArrowLeftRight className="ico dim" size={18} strokeWidth={1.7} />
              <div className="col"><span className="small mt">前三季度销售收现同比</span><b>+6%</b></div>
            </div>
            <div className="row pbSources">
              <span className="chip"><FileText className="ico" size={14} strokeWidth={1.7} />三季报 p.12</span>
              <span className="chip"><FileText className="ico" size={14} strokeWidth={1.7} />现金流量表 p.16</span>
            </div>
            <div className="row pbRetain"><Check className="ico" size={15} strokeWidth={1.7} />保留事实，两项指标变化方向相反</div>
          </div>
          <div className="col pbBranch pbB">
            <div className="row pbBranchHead">
              <span className="pbLetter">B</span>
              <b>核对付款条款</b>
              <span className="space" />
              <span className="small mt">渠道补查</span>
            </div>
            <div className="pbMethod">检查经销商的付款期限或预付比例是否调整，寻找另一种解释。</div>
            <div className="col pbTerms">
              <div className="row pbTerm"><span>付款期限</span><span className="space" /><CircleHelp className="ico" size={14} strokeWidth={1.7} />未确认变动</div>
              <div className="row pbTerm"><span>预付比例</span><span className="space" /><CircleHelp className="ico" size={14} strokeWidth={1.7} />未确认变动</div>
            </div>
            <div className="row pbSources">
              <span className="chip"><FileText className="ico" size={14} strokeWidth={1.7} />半年报 p.35</span>
              <span className="chip"><Mic className="ico" size={14} strokeWidth={1.7} />业绩说明会</span>
            </div>
            <div className="row pbRetain"><Check className="ico" size={15} strokeWidth={1.7} />保留待查事项，暂不认定付款政策已变</div>
          </div>
        </div>
        <svg className="pbEdge pbReverse" style={{ flexShrink: "0" }} width="843" height="54" viewBox="0 0 843 54" xmlns="http://www.w3.org/2000/svg">
          <path d="M421.5 0 C421.5 45 205 9 205 54" stroke="#8556d5" strokeOpacity=".07" strokeWidth="7" fill="none" />
          <path d="M421.5 0 C421.5 45 205 9 205 54" stroke="#8556d5" strokeOpacity=".72" strokeWidth="1.7" fill="none" />
          <circle cx="205" cy="50" r="3.5" fill="white" stroke="#8556d5" strokeWidth="1.45" />
          <path d="M421.5 0 C421.5 45 638 9 638 54" stroke="#d89c52" strokeOpacity=".07" strokeWidth="7" fill="none" />
          <path d="M421.5 0 C421.5 45 638 9 638 54" stroke="#d89c52" strokeOpacity=".72" strokeWidth="1.7" fill="none" />
          <circle cx="638" cy="50" r="3.5" fill="white" stroke="#d89c52" strokeWidth="1.45" />
          <circle cx="421.5" cy="3.6" r="3.4" fill="#faf6ff" stroke="#a275dd" strokeWidth="1.5" />
        </svg>
        <div className="pbLast">
          <div className="row pbLastTitle">
            <Gem size={23} />
            <b>合并后的判断</b>
            <span className="pill mint">已复核</span>
            <span className="space" />
            <span className="act">{"查看报告 v3 "}<ArrowUpRight className="ico" size={15} strokeWidth={1.7} /></span>
          </div>
          <div className="pbSummary">合同负债下降，销售收现却仍在增长。<b>仅凭这两项数据，无法判断终端需求是否走弱。</b><br />目前缺少终端销量和渠道库存数据，打款时点变化也有待核实。</div>
          <div className="row pbActions">
            <span className="but pbSave"><BookOpenCheck className="ico" size={15} strokeWidth={1.7} />提炼为经验</span>
            <span className="but pbWatch"><BellPlus className="ico" size={15} strokeWidth={1.7} />跟踪付款政策</span>
            <span className="space" />
            <div className="row sym violet"><Waypoints className="ico" size={15} strokeWidth={1.7} />查看判断图谱</div>
          </div>
        </div>
      </div>
    </div>
    <div className="col advisor">
      <div className="row chatTop">
        <GitCompare className="ico violet" size={18} strokeWidth={1.7} />
        <b>补查记录</b>
        <span className="space" />
        <PanelRight className="ico mt" size={17} strokeWidth={1.7} />
      </div>
      <div className="pbStatus">
        <div className="row pbUsage"><b>本次检索</b><span className="space" /><span className="pbCount"><b>9</b>{" / 12 次"}</span></div>
        <div className="row pbMeter">
          <span className="pbSegment" style={{ background: "#c2b9d0" }} />
          <span className="pbSegment" style={{ background: "#c2b9d0" }} />
          <span className="pbSegment" style={{ background: "#c2b9d0" }} />
          <span className="pbSegment" style={{ background: "#c2b9d0" }} />
          <span className="pbSegment" style={{ background: "#c2b9d0" }} />
          <span className="pbSegment" style={{ background: "#9669df" }} />
          <span className="pbSegment" style={{ background: "#9669df" }} />
          <span className="pbSegment" style={{ background: "#e7a55c" }} />
          <span className="pbSegment" style={{ background: "#e7a55c" }} />
          <span className="pbSegment" style={{ background: "#ebe8ef" }} />
          <span className="pbSegment" style={{ background: "#ebe8ef" }} />
          <span className="pbSegment" style={{ background: "#ebe8ef" }} />
        </div>
        <div className="row pbCost"><span className="pbDot" style={{ background: "#c2b9d0" }} />首轮检索<span className="space" /><span>5 次</span></div>
        <div className="row pbCost">
          <span className="pbDot" style={{ background: "#9669df" }} />
          A　核对指标
          <span className="space" />
          <span>2 次</span>
        </div>
        <div className="row pbCost">
          <span className="pbDot" style={{ background: "#e7a55c" }} />
          B　核对条款
          <span className="space" />
          <span>2 次</span>
        </div>
        <div className="row pbCost"><span className="pbDot" style={{ background: "#ebe8ef" }} />剩余预算<span className="space" /><span>3 次</span></div>
        <div className="row pbHint"><CopyCheck className="ico" size={15} strokeWidth={1.7} />合并时复用已有资料，未增加检索。</div>
        <div className="line" />
        <div className="row pbConditions">
          <SlidersHorizontal className="ico violet" size={16} strokeWidth={1.7} />
          <b>对照条件</b>
          <span className="space" />
          <span className="small mt">Harness²</span>
        </div>
        <div className="pbRule">两条路径使用同一模型、同一批资料和相同的只读权限，各有 2 次检索机会。</div>
        <div className="line" />
        <div className="row bot"><Gem size={23} /><b>研迹</b></div>
        <div className="response"><div className="para">合同负债看季末余额，销售收现看一段时间内收到的现金。即使销量不变，经销商晚几天打款，也可能改变季末余额。</div></div>
        <div className="row miniActions">
          <Copy className="ico" size={15} strokeWidth={1.7} />
          <ThumbsUp className="ico" size={15} strokeWidth={1.7} />
          <ThumbsDown className="ico" size={15} strokeWidth={1.7} />
          <RotateCw className="ico" size={15} strokeWidth={1.7} />
        </div>
      </div>
      <span className="space" />
      <div className="col askfoot">
        <div className="askbox">
          <div className="row askctx">
            <AtSign className="ico" size={14} strokeWidth={1.7} />
            本次补查 · A 和 B
            <X className="ico" size={16} strokeWidth={1.7} />
          </div>
          <div className="asktxt">追问这两条补查路径…</div>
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
