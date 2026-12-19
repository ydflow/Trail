import React from 'react';
import { ArrowRight, ArrowRightLeft, ArrowUp, ArrowUpRight, AtSign, Calculator, ChevronRight, CircleCheck, Copy, Database, FileCheck2, FilePenLine, GitBranch, History, LockKeyhole, Mic, Minus, PanelRight, Plus, RotateCw, ShieldAlert, ShieldCheck, Sigma, SlidersHorizontal, ThumbsDown, ThumbsUp, X } from 'lucide-react';
import { Gem } from './Gem';

export function GuardView() {
  return <>
    <div className="col main readmode guardmode">
      <div className="row top flat">
        <div className="row crumb">
          <span className="sub">评测中心</span>
          <ChevronRight className="ico dim" size={14} strokeWidth={1.7} />
          <b>数字核验</b>
        </div>
        <span className="pill honey">模拟样本</span>
        <span className="space" />
        <div className="row sym"><History className="ico" size={15} strokeWidth={1.7} />核验记录</div>
        <span className="sep" />
        <span className="but"><RotateCw className="ico" size={15} strokeWidth={1.7} />重新核验</span>
      </div>
      <div className="stage">
        <div className="row caption">
          <div className="h2">这份估值报告为什么被拦截？</div>
          <span className="space" />
          <span className="pill blush"><ShieldAlert className="ico" size={14} strokeWidth={1.7} />已暂停发布</span>
        </div>
        <div className="row meta">
          样本 A · 估值快查
          <span className="sep" />
          2026.11.02 收盘
          <span className="sep" />
          <div className="row sym"><FileCheck2 className="ico" size={15} strokeWidth={1.7} />已核验 8 个数字</div>
        </div>
        <div className="row tabs">
          <span className="tab tabon">异常 1</span>
          <span className="tab">通过 7</span>
          <span className="tab">全部 8</span>
          <span className="space" />
          <div className="row sym mt"><SlidersHorizontal className="ico" size={15} strokeWidth={1.7} />核验规则</div>
        </div>
        <div className="mismatch">
          <div className="row mhead">
            <b>滚动市盈率（PE-TTM）</b>
            <span className="space" />
            <div className="row sym mt"><CircleCheck className="ico" size={15} strokeWidth={1.7} />日期、单位和口径一致</div>
          </div>
          <div className="row twonum">
            <div className="col vcell errnum">
              <div className="row vhead"><FilePenLine className="ico" size={17} strokeWidth={1.7} />AI 草稿</div>
              <div className="row vnum"><span className="bigprice">250.00</span><span className="unitx">倍</span></div>
              <span className="small vsub">报告第 2 段 · 引用 3</span>
            </div>
            <div className="col gapnum"><ArrowRightLeft className="ico mt" size={22} strokeWidth={1.7} /><span className="times10">原值 × 10</span></div>
            <div className="col vcell oknum">
              <div className="row vhead"><Database className="ico" size={17} strokeWidth={1.7} />原始证据</div>
              <div className="row vnum"><span className="bigprice">25.00</span><span className="unitx">倍</span></div>
              <span className="small vsub">行情快照 · 滚动市盈率</span>
            </div>
          </div>
          <div className="row guardnote">
            <ShieldCheck className="ico violet" size={16} strokeWidth={1.7} />
            <span>原始数据与独立计算结果一致。错误出现在生成报告时。</span>
            <span className="space" />
            <span className="act">{"查看证据 "}<ChevronRight className="ico" size={15} strokeWidth={1.7} /></span>
          </div>
        </div>
        <div className="correctblock">
          <div className="row fixhead"><b>建议修订</b><span className="space" /><span className="tag honey">等待确认</span></div>
          <div className="diffset">
            <div className="row change old">
              <Minus className="ico" size={16} strokeWidth={1.7} />
              <div>{"截至 11 月 2 日收盘，该公司滚动市盈率为 "}<span className="del">250.00 倍</span>。<span className="cite">3</span></div>
            </div>
            <div className="row change new">
              <Plus className="ico" size={16} strokeWidth={1.7} />
              <div>{"截至 11 月 2 日收盘，该公司滚动市盈率为 "}<span className="insert">25.00 倍</span>。<span className="cite sel">3</span></div>
            </div>
          </div>
          <div className="row impactfix">
            <GitBranch className="ico mt" size={16} strokeWidth={1.7} />
            2 处判断引用了这个数字
            <span className="space" />
            <span className="act">{"查看受影响的段落 "}<ChevronRight className="ico" size={15} strokeWidth={1.7} /></span>
          </div>
        </div>
      </div>
      <span className="space" />
      <div className="row footrev guardfooter">
        <LockKeyhole className="ico mt" size={16} strokeWidth={1.7} />
        复核通过后才能发布。
        <span className="space" />
        <span className="but">退回补查</span>
        <span className="but primary">{"采用原值并重新核验 "}<ArrowRight className="ico" size={15} strokeWidth={1.7} /></span>
      </div>
    </div>
    <div className="col advisor">
      <div className="row chatTop">
        <Calculator className="ico violet" size={18} strokeWidth={1.7} />
        <b>独立复算</b>
        <span className="space" />
        <PanelRight className="ico mt" size={17} strokeWidth={1.7} />
      </div>
      <div className="gpanel">
        <div className="numsource">
          <div className="row snaphead">
            <span className="docic blue"><Database className="ico" size={18} strokeWidth={1.7} /></span>
            <div className="col"><b>行情快照</b><span className="small mt">样本 A　·　2026.11.02  15:00</span></div>
          </div>
          <div className="line" />
          <div className="row vpair"><span className="mt">收盘价</span><span className="space" /><b>128.50 元</b></div>
          <div className="row vpair"><span className="mt">每股收益（TTM）</span><span className="space" /><b>5.14 元</b></div>
          <div className="row vpair"><span className="mt">滚动市盈率</span><span className="space" /><b>25.00 倍</b></div>
          <div className="row act">{"查看原始字段 "}<ArrowUpRight className="ico" size={15} strokeWidth={1.7} /></div>
        </div>
        <div className="mathguard">
          <div className="row mathlabel"><Sigma className="ico mt" size={16} strokeWidth={1.7} /><b>收盘价 ÷ 近四季每股收益</b></div>
          <div className="vpform">{"128.50 ÷ 5.14 = "}<b>25.00</b></div>
          <div className="row mathok"><CircleCheck className="ico" size={16} strokeWidth={1.7} />与行情快照一致</div>
        </div>
        <div className="line" />
        <div className="row bot"><Gem size={23} /><b>研迹</b></div>
        <div className="response"><div className="para">改正数字后，我会重新检查估值摘要和同业比较，避免旧数值继续影响结论。</div></div>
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
            引用 3 · 滚动市盈率
            <X className="ico" size={16} strokeWidth={1.7} />
          </div>
          <div className="asktxt">追问核验过程…</div>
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
