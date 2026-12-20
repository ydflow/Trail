import React from 'react';
import { ArrowRight, ArrowUp, AtSign, Check, ChevronDown, ChevronLeft, ChevronRight, ChevronUp, Copy, Expand, FileClock, FileText, GitCompare, History, Link2, MessageCircle, Mic, Minus, PanelRight, PencilLine, Plus, RotateCw, Rows2, SquarePen, TextQuote, ThumbsDown, ThumbsUp, X } from 'lucide-react';
import { Gem } from './Gem';

export function RevView() {
  return <>
    <div className="col main readmode revmode">
      <div className="row top flat">
        <div className="row crumb">
          <span className="sub">跟踪复核</span>
          <ChevronRight className="ico dim" size={14} strokeWidth={1.7} />
          <b>贵州茅台</b>
        </div>
        <span className="space" />
        <div className="row sym"><History className="ico" size={15} strokeWidth={1.7} />复核记录</div>
        <span className="sep" />
        <div className="row sym pbjump"><GitCompare className="ico" size={15} strokeWidth={1.7} />补查对比</div>
        <span className="sep" />
        <div className="row stepper">
          <ChevronLeft className="ico dim" size={16} strokeWidth={1.7} />
          1 / 2
          <ChevronRight className="ico" size={15} strokeWidth={1.7} />
        </div>
      </div>
      <div className="stage">
        <div className="row caption"><div className="h2">茅台的渠道回款</div><span className="pill honey">2 条待复核</span></div>
        <div className="row meta">
          贵州茅台  600519.SH
          <span className="sep" />
          <div className="row sym"><FileClock className="ico" size={15} strokeWidth={1.7} />新增 1 份季报</div>
          <span className="sep" />
          11 月 2 日 10:24 更新
        </div>
        <div className="row verSwitch">
          <div className="row vselect">
            <span className="verid">v2</span>
            <div className="col"><b>半年报发布后</b><span className="small mt">2026.08.28</span></div>
            <span className="space" />
            <ChevronDown className="ico" size={14} strokeWidth={1.7} />
          </div>
          <ArrowRight className="ico mt" size={19} strokeWidth={1.7} />
          <div className="row vselect">
            <span className="verid current">v3</span>
            <div className="col"><b>三季报发布后</b><span className="small mt">2026.11.02</span></div>
            <span className="space" />
            <ChevronDown className="ico" size={14} strokeWidth={1.7} />
          </div>
        </div>
        <div className="row tabs">
          <span className="tab tabon">{"待复核 "}<span className="nt">2</span></span>
          <span className="tab">{"未受影响 "}<span className="nt">6</span></span>
          <span className="space" />
          <div className="row sym mt"><Rows2 className="ico" size={15} strokeWidth={1.7} />只看变化</div>
          <span className="switchOn" />
        </div>
        <div className="reviewopen">
          <div className="row rt">
            <span className="itemno">01</span>
            <b>终端需求</b>
            <span className="tag honey">证据不足</span>
            <span className="space" />
            <ChevronUp className="ico mt" size={17} strokeWidth={1.7} />
          </div>
          <div className="diffset">
            <div className="row change old">
              <Minus className="ico" size={18} strokeWidth={1.7} />
              <div className="chgwords">合同负债同比下降，<span className="del">说明终端需求持续走弱。</span></div>
            </div>
            <div className="row change new">
              <Plus className="ico" size={18} strokeWidth={1.7} />
              <div className="chgwords">合同负债同比下降，<span className="insert">但同期销售收现仍在增长。</span><br />现有证据还不足以判断终端需求是否走弱。</div>
            </div>
          </div>
          <div className="row refsRev">
            <Link2 className="ico mt" size={16} strokeWidth={1.7} />
            <span className="chip"><FileText className="ico" size={14} strokeWidth={1.7} />三季报 p.12</span>
            <span className="chip"><FileText className="ico" size={14} strokeWidth={1.7} />现金流量表 p.16</span>
            <span className="space" />
            <div className="row sym violet"><MessageCircle className="ico" size={15} strokeWidth={1.7} />追问此处</div>
          </div>
          <div className="row choose">
            <span className="but primary"><Check className="ico" size={16} strokeWidth={1.7} />采纳修订</span>
            <span className="but">保留原判断</span>
            <span className="space" />
            <div className="row sym mt"><PencilLine className="ico" size={15} strokeWidth={1.7} />编辑</div>
          </div>
        </div>
        <div className="row rt reviewclosed">
          <span className="itemno">02</span>
          <b>经销商结算政策</b>
          <span className="tag honey">待补证</span>
          <span className="space" />
          <ChevronDown className="ico" size={14} strokeWidth={1.7} />
        </div>
      </div>
      <span className="space" />
      <div className="row footrev">
        <span>已复核 0 / 2</span>
        <div className="revtrack" />
        <span className="space" />
        <span className="but">稍后处理</span>
        <span className="but disabledbtn">保存复核结果</span>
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
      <div className="col onchat revchat">
        <div className="askquote">
          <div className="row who"><TextQuote className="ico" size={15} strokeWidth={1.7} />终端需求 · 原判断</div>
          合同负债同比下降，说明终端需求持续走弱。
        </div>
        <div className="bubble">为什么要改掉这句话？</div>
        <div className="row bot"><Gem size={23} /><b>研迹</b></div>
        <div className="response"><div className="para">
            上次只看了合同负债，漏掉了半年报中增长 4% 的销售收现。三季报里，两项同比增速的差距从 25 扩大到 38 个百分点。
            <span className="cite">1</span>
            <span className="cite">2</span>
          </div></div>
        <div className="pairCompare">
          <div className="row revheading"><b>三季报 · 同比变化</b><span className="space" /><Expand className="ico mt" size={14} strokeWidth={1.7} /></div>
          <div className="row pairline">合同负债<span className="space" /><b>−32%</b></div>
          <div className="barrow"><div className="barleft" /></div>
          <div className="row pairline">销售收现<span className="space" /><b>+6%</b></div>
          <div className="barrow"><div className="barright" /></div>
        </div>
        <div className="response"><div className="para">仅仅推迟打款就可能使期末余额下降。判断需求还要核对渠道库存和终端销量。</div></div>
        <div className="row miniActions">
          <Copy className="ico" size={15} strokeWidth={1.7} />
          <ThumbsUp className="ico" size={15} strokeWidth={1.7} />
          <ThumbsDown className="ico" size={15} strokeWidth={1.7} />
          <RotateCw className="ico" size={15} strokeWidth={1.7} />
        </div>
        <span className="space" />
        <div className="row pick">把渠道库存加入跟踪<span className="space" /><Plus className="ico mt" size={15} strokeWidth={1.7} /></div>
      </div>
      <div className="col askfoot">
        <div className="askbox">
          <div className="row askctx">
            <AtSign className="ico" size={14} strokeWidth={1.7} />
            判断 01 · 终端需求
            <X className="ico" size={16} strokeWidth={1.7} />
          </div>
          <div className="asktxt">追问或补充修订…</div>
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
