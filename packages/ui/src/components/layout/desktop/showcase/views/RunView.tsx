import React from 'react';
import { ArrowUp, ArrowUpRight, AtSign, CalendarDays, ChartNoAxesCombined, Check, ChevronRight, Clock3, Copy, CornerDownRight, Ellipsis, FileText, Files, GitFork, History, ListChecks, ListCollapse, Mic, PanelRight, Pause, Plus, RotateCw, SquarePen, Store, ThumbsDown, ThumbsUp, X } from 'lucide-react';
import { Gem } from './Gem';

export function RunView() {
  return <>
    <div className="col main rundoc">
      <div className="row top flat">
        <div className="row crumb">
          <span className="sub">研究任务</span>
          <ChevronRight className="ico dim" size={14} strokeWidth={1.7} />
          <b>深度研究</b>
        </div>
        <span className="space" />
        <div className="row sym execution-link"><History className="ico" size={15} strokeWidth={1.7} />执行记录</div>
        <span className="sep" />
        <div className="row sym"><Clock3 className="ico" size={15} strokeWidth={1.7} />02:54</div>
        <span className="sep" />
        <span className="but"><Pause className="ico" size={14} strokeWidth={1.7} />暂停</span>
        <Ellipsis className="ico" size={18} strokeWidth={1.7} />
      </div>
      <div className="stage">
        <div className="h2">茅台的合同负债下降，能说明需求走弱吗？</div>
        <div className="row meta">
          <span className="pill lav"><span className="livedot" />研究中</span>
          <span>贵州茅台  600519.SH</span>
          <span className="sep" />
          <div className="row sym"><CalendarDays className="ico" size={15} strokeWidth={1.7} />截至 2026.11.02</div>
          <span className="sep" />
          <div className="row sym"><Files className="ico" size={15} strokeWidth={1.7} />12 份资料</div>
        </div>
        <div className="row tabs">
          <span className="tab tabon">研究进展</span>
          <span className="tab">{"多跳取证 "}<span className="nt">3 轮</span></span>
          <span className="tab">反证与裁决</span>
          <span className="tab">报告草稿</span>
          <span className="tab">补查对比</span>
          <span className="space" />
          <div className="row sym mt"><ListCollapse className="ico" size={15} strokeWidth={1.7} />收起已完成</div>
        </div>
        <div className="tl">
          <div className="row step done">
            <div className="col pipe">
              <span className="stepdot done"><Check className="ico" size={12} strokeWidth={2.6} /></span>
              <div className="stembg" />
            </div>
            <div className="col perstep">
              <div className="row stepLead"><b>拆解研究问题</b><span className="space" /><span className="when">12 秒</span></div>
              <div className="desc">区分终端动销、经销商打款节奏与结算政策三种可能的解释。</div>
            </div>
          </div>
          <div className="row step done">
            <div className="col pipe">
              <span className="stepdot done"><Check className="ico" size={12} strokeWidth={2.6} /></span>
              <div className="stembg" />
            </div>
            <div className="col perstep">
              <div className="row stepLead"><b>独立取证并合并同源报道</b><span className="space" /><span className="when">2 分 03 秒</span></div>
              <div className="row desc sec">
                <div className="row logos">
                  <span className="srclogo six">财</span>
                  <span className="srclogo one">上</span>
                  <span className="srclogo two">i</span>
                  <span className="srclogo nxt">+9</span>
                </div>
                <span>保留 12 份资料，合并 4 篇转载 · 查看检索路径</span>
                <ChevronRight className="ico" size={15} strokeWidth={1.7} />
              </div>
            </div>
          </div>
          <div className="row step going">
            <div className="col pipe"><span className="stepdot going" /><div className="stembg" /></div>
            <div className="col perstep">
              <div className="row stepLead">
                <b>对照补查，检验其他解释</b>
                <span className="sweep" />
                <span className="space" />
                <span className="when">已用 9 / 12 次检索</span>
              </div>
              <div className="workers">
                <div className="row worker">
                  <span className="docic blue"><ChartNoAxesCombined className="ico" size={18} strokeWidth={1.7} /></span>
                  <div className="col opn">
                    <div className="row"><b>财务分析</b><span className="pill mint">已核对</span></div>
                    <div className="insight">合同负债同比下降 32%，销售收现同比增长 6%。</div>
                    <div className="row references">
                      <span className="chip"><FileText className="ico" size={14} strokeWidth={1.7} />三季报 p.12</span>
                      <span className="chip"><FileText className="ico" size={14} strokeWidth={1.7} />现金流量表 p.16</span>
                    </div>
                  </div>
                  <ChevronRight className="ico dim" size={16} strokeWidth={1.7} />
                </div>
                <div className="row worker">
                  <span className="docic amber"><Store className="ico" size={18} strokeWidth={1.7} /></span>
                  <div className="col opn">
                    <div className="row"><b>渠道研究</b><span className="pill honey">待补证</span></div>
                    <div className="insight">未查到明确调整付款条款的公告，仍需核实打款时间。</div>
                    <div className="row references">
                      <span className="chip"><FileText className="ico" size={14} strokeWidth={1.7} />半年报 p.35</span>
                      <span className="chip"><Mic className="ico" size={14} strokeWidth={1.7} />业绩说明会</span>
                    </div>
                  </div>
                  <ChevronRight className="ico dim" size={16} strokeWidth={1.7} />
                </div>
                <div className="row worker">
                  <span className="docic"><GitFork className="ico" size={18} strokeWidth={1.7} /></span>
                  <div className="col opn">
                    <div className="row"><b>反证分析</b><span className="pill lav">核对中</span></div>
                    <div className="insight">检查回款时点变化能否解释两项指标的背离。</div>
                    <div className="row references"><div className="row livework"><span className="livedot" /><span>正在核对付款条款和销售收现…</span></div></div>
                  </div>
                  <ChevronRight className="ico dim" size={16} strokeWidth={1.7} />
                </div>
              </div>
            </div>
          </div>
          <div className="row step yet">
            <div className="col pipe"><span className="stepdot yet" /><div className="stembg" /></div>
            <div className="col perstep"><div className="row stepLead"><b>生成报告</b><span className="space" /><span className="when" /></div></div>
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
      <div className="col onchat">
        <div className="bubble">也查查经销商是不是晚打款了。</div>
        <div className="row bot"><Gem size={23} /><b>研迹</b></div>
        <div className="response"><div className="para">我会分别验证回款时间和终端需求。</div><div className="para">在本次预算内，我加了两项补查。</div></div>
        <div className="checknote">
          <div className="row planh"><ListChecks className="ico" size={17} strokeWidth={1.7} />两条补查路径</div>
          <div className="row"><Check className="ico violet" size={15} strokeWidth={1.7} />A　对照三季报的销售收现</div>
          <div className="row"><Check className="ico violet" size={15} strokeWidth={1.7} />B　核实付款期限和预付比例</div>
        </div>
        <div className="row miniActions">
          <Copy className="ico" size={15} strokeWidth={1.7} />
          <ThumbsUp className="ico" size={15} strokeWidth={1.7} />
          <ThumbsDown className="ico" size={15} strokeWidth={1.7} />
          <RotateCw className="ico" size={15} strokeWidth={1.7} />
        </div>
        <span className="space" />
        <div className="row followlabel"><CornerDownRight className="ico" size={15} strokeWidth={1.7} />继续追问</div>
        <div className="row pick">为什么要对比销售收现？<span className="space" /><ArrowUpRight className="ico mt" size={15} strokeWidth={1.7} /></div>
        <div className="row pick">还缺哪类渠道数据？<span className="space" /><ArrowUpRight className="ico mt" size={15} strokeWidth={1.7} /></div>
      </div>
      <div className="col askfoot">
        <div className="askbox">
          <div className="row askctx">
            <AtSign className="ico" size={14} strokeWidth={1.7} />
            茅台 · 深度研究
            <X className="ico" size={16} strokeWidth={1.7} />
          </div>
          <div className="asktxt">给研究任务补充要求…</div>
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
