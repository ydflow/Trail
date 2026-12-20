import React from 'react';
import { ArrowRight, ChevronRight, CircleAlert, CircleCheck, ClipboardCheck, FlaskConical, Info, PanelRight, RotateCw, Search, ShieldCheck, SlidersHorizontal } from 'lucide-react';
import { Gem } from './Gem';

export function EvalsView() {
  return <>
    <div className="col main readmode evalmode">
      <div className="row top flat">
        <div className="row crumb">
          <span className="sub">评测中心</span>
          <ChevronRight className="ico dim" size={14} strokeWidth={1.7} />
          <b>经验对照实验</b>
        </div>
        <span className="pill honey">模拟评测</span>
        <span className="space" />
        <div className="row sym"><ShieldCheck className="ico" size={15} strokeWidth={1.7} />数字核验</div>
        <span className="sep" />
        <span className="but lablaunch"><FlaskConical className="ico" size={15} strokeWidth={1.7} />自进化实验室</span>
        <span className="but"><RotateCw className="ico" size={15} strokeWidth={1.7} />复跑回归集</span>
      </div>
      <div className="stage">
        <div className="h2">补查付款政策，能减少需求误判吗？</div>
        <div className="row meta">
          候选 v2.4 · C07
          <span className="sep" />
          <span className="caseCount">120 道题 × 3 组</span>
          <span className="sep" />
          固定模型与资料快照
          <span className="space" />
          <div className="row sym mt"><SlidersHorizontal className="ico" size={15} strokeWidth={1.7} />实验配置</div>
        </div>
        <div className="row tabs">
          <span className="tab tabon">全部 120</span>
          <span className="tab">回归集 80</span>
          <span className="tab">留出集 40</span>
          <span className="space" />
          <div className="row sym mt"><Info className="ico" size={15} strokeWidth={1.7} />指标定义</div>
        </div>
        <div className="row evrecap"><Gem size={24} /><div className="evintro">与当前版相比，候选版在 60 道题中<b>多完成了 11 次必要补查</b>，正确结论保留率维持在 95%。</div></div>
        <div className="row evgraphs">
          <div className="evmetric">
            <div className="row"><b>补查召回率</b><span className="space" /><span className="nscore">↑ 11 题</span></div>
            <span className="small mt">60 道应补查的问题</span>
            <div className="row mbar mb0">
              <span className="evVersion">关闭经验</span>
              <div className="evbartrack"><div className="evbar" style={{ width: "63.33333333333333%", background: "#cfcad6" }} /></div>
              <span className="evNum">63.3%</span>
            </div>
            <div className="row mbar mb1">
              <span className="evVersion">当前 v2.3</span>
              <div className="evbartrack"><div className="evbar" style={{ width: "73.33333333333333%", background: "#baa0e4" }} /></div>
              <span className="evNum">73.3%</span>
            </div>
            <div className="row mbar mb2">
              <span className="evVersion">候选 v2.4</span>
              <div className="evbartrack"><div className="evbar" style={{ width: "91.66666666666666%", background: "#7845c5" }} /></div>
              <span className="evNum">91.7%</span>
            </div>
          </div>
          <div className="evmetric">
            <div className="row"><b>正确结论保留率</b><span className="space" /><span className="nscore">持平</span></div>
            <span className="small mt">60 道证据充分的问题</span>
            <div className="row mbar mb0">
              <span className="evVersion">关闭经验</span>
              <div className="evbartrack"><div className="evbar" style={{ width: "91.66666666666666%", background: "#cfcad6" }} /></div>
              <span className="evNum">91.7%</span>
            </div>
            <div className="row mbar mb1">
              <span className="evVersion">当前 v2.3</span>
              <div className="evbartrack"><div className="evbar" style={{ width: "95%", background: "#baa0e4" }} /></div>
              <span className="evNum">95.0%</span>
            </div>
            <div className="row mbar mb2">
              <span className="evVersion">候选 v2.4</span>
              <div className="evbartrack"><div className="evbar" style={{ width: "95%", background: "#7845c5" }} /></div>
              <span className="evNum">95.0%</span>
            </div>
          </div>
        </div>
        <div className="row tracehead evalhead"><b>分组明细</b><span className="space" /><span className="small mt">独立于 80 道开发题 · 3 组分别运行</span></div>
        <div className="datatable">
          <div className="row evtr e0"><span>实验组</span><span>补查命中</span><span>正确结论保留</span><span>无依据归因</span><span>平均 Token</span></div>
          <div className="row evtr e1"><span>关闭经验库</span><span>38 / 60</span><span>55 / 60</span><span>16 / 120</span><span>7,100</span></div>
          <div className="row evtr e2"><span>当前版本 v2.3</span><span>44 / 60</span><span>57 / 60</span><span>11 / 120</span><span>7,400</span></div>
          <div className="row evtr e3"><span>候选版本 v2.4</span><span>55 / 60</span><span>57 / 60</span><span>5 / 120</span><span>7,600</span></div>
        </div>
        <div className="row evnotice">
          <CircleAlert className="ico mt" size={16} strokeWidth={1.7} />
          仍有 5 题出现无依据归因。
          <span className="act">{"逐题检查 "}<ChevronRight className="ico" size={15} strokeWidth={1.7} /></span>
          <span className="space" />
          <span className="small mt">示例结果，不代表实测表现</span>
        </div>
      </div>
    </div>
    <div className="col advisor">
      <div className="row chatTop">
        <ClipboardCheck className="ico violet" size={18} strokeWidth={1.7} />
        <b>发布前检查</b>
        <span className="space" />
        <PanelRight className="ico mt" size={17} strokeWidth={1.7} />
      </div>
      <div className="verifyChecks">
        <div className="row oldres"><span className="pill mint">检查通过</span><span className="mut">等待人工审核</span></div>
        <div className="row evalcheck">
          <CircleCheck className="ico ok" size={17} strokeWidth={1.7} />
          <div className="col"><b>按公司与时间隔离留出集</b><div className="sethint">40 道新题未参与组合搜索与调参。</div></div>
        </div>
        <div className="row evalcheck">
          <CircleCheck className="ico ok" size={17} strokeWidth={1.7} />
          <div className="col"><b>留出集补查召回提升</b><div className="sethint">15 / 20 → 18 / 20</div></div>
        </div>
        <div className="row evalcheck">
          <CircleCheck className="ico ok" size={17} strokeWidth={1.7} />
          <div className="col"><b>未增加误拦</b><div className="sethint">两版均保留 19 / 20 条正确结论。</div></div>
        </div>
        <div className="row evalcheck">
          <CircleCheck className="ico ok" size={17} strokeWidth={1.7} />
          <div className="col"><b>Token 增幅低于 5%</b><div className="sethint">每题平均 Token 增加 2.7%。</div></div>
        </div>
        <div className="line" />
        <div className="row fhs"><Search className="ico mt" size={15} strokeWidth={1.7} />失败样例</div>
        <div className="failureDemo">
          <div className="row fex">案例 037<span className="space" /><span className="tag honey">遗漏补查</span></div>
          <div className="sethint">经销商预付货款减少，也可能与返利结算周期有关。候选版遗漏了返利条款。</div>
          <div className="row act">{"查看三组回答 "}<ChevronRight className="ico" size={15} strokeWidth={1.7} /></div>
        </div>
      </div>
      <span className="space" />
      <div className="actionbottom">
        <span className="but primary">{"提交人工审核 "}<ArrowRight className="ico" size={16} strokeWidth={1.7} /></span>
        <div className="hint">审核通过后才能发布 · 示例数据</div>
      </div>
    </div>
  </>;
}
