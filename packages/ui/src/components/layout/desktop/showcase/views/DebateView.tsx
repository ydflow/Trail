import React from 'react';
import { ArrowRight, ArrowUp, AtSign, BellPlus, BookmarkPlus, ChartNoAxesCombined, ChevronLeft, ChevronRight, FileText, Files, GitCompare, GitFork, History, LockKeyhole, MessageCircle, Mic, Newspaper, PanelRight, Plus, Search, ShieldCheck, Store, X } from 'lucide-react';
import { Gem } from './Gem';

export function DebateView() {
  return <>
    <div className="col main readmode deliberation">
      <div className="row top flat">
        <div className="row crumb">
          <span className="sub">研究任务</span>
          <ChevronRight className="ico dim" size={14} strokeWidth={1.7} />
          <b>反证与裁决</b>
        </div>
        <span className="space" />
        <div className="row sym"><History className="ico" size={15} strokeWidth={1.7} />执行记录</div>
        <span className="sep" />
        <div className="row sym pbjump"><GitCompare className="ico" size={15} strokeWidth={1.7} />补查对比</div>
        <span className="sep" />
        <span className="but primary">{"查看报告 "}<ArrowRight className="ico" size={15} strokeWidth={1.7} /></span>
      </div>
      <div className="stage">
        <div className="h2">合同负债下降，是否意味着需求走弱？</div>
        <div className="row meta">
          贵州茅台  600519.SH
          <span className="sep" />
          <span className="depth">争议深研</span>
          <span className="sep" />
          <div className="row sym"><Files className="ico" size={15} strokeWidth={1.7} />12 份资料</div>
          <span className="space" />
          <div className="row stepper">
            分歧 1 / 2
            <ChevronLeft className="ico dim" size={15} strokeWidth={1.7} />
            <ChevronRight className="ico" size={15} strokeWidth={1.7} />
          </div>
        </div>
        <div className="row debateTitle">
          <b>首轮独立取证</b>
          <span className="space" />
          <div className="row sym mt"><LockKeyhole className="ico" size={15} strokeWidth={1.7} />各角色提交前互不可见</div>
        </div>
        <div className="row faces">
          <div className="col roledoc">
            <div className="row roleh">
              <span className="docic blue"><ChartNoAxesCombined className="ico" size={18} strokeWidth={1.7} /></span>
              <b>财务分析</b>
              <span className="space" />
              <span className="pill blush">支持假设</span>
            </div>
            <div className="rp">期末合同负债同比下降 32%，可能意味着经销商拿货意愿减弱。这一解释仍需核实。</div>
            <div className="row rolerefs">
              <span className="chip"><FileText className="ico" size={14} strokeWidth={1.7} />三季报 p.12</span>
              <span className="cite">1</span>
            </div>
          </div>
          <div className="col roledoc">
            <div className="row roleh">
              <span className="docic sage"><Store className="ico" size={18} strokeWidth={1.7} /></span>
              <b>渠道研究</b>
              <span className="space" />
              <span className="pill honey">证据不足</span>
            </div>
            <div className="rp">两篇渠道报道引用同一份调研，缺少独立的终端销量数据，暂时无法确认。</div>
            <div className="row rolerefs">
              <span className="chip"><Newspaper className="ico" size={14} strokeWidth={1.7} />渠道调研</span>
              <span className="cite">3</span>
            </div>
          </div>
        </div>
        <div className="join"><svg style={{ flexShrink: "0" }} width="834" height="36" viewBox="0 0 834 36" xmlns="http://www.w3.org/2000/svg">
            <path d="M202 0 V6 Q202 17 214 17 H620 Q632 17 632 6 V0 M417 17 V35" fill="none" stroke="#d7cee3" strokeWidth="1.6" />
            <circle cx="417" cy="17" r="3.8" fill="#ae8cd7" />
          </svg></div>
        <div className="counter">
          <div className="row roleh">
            <span className="docic"><GitFork className="ico" size={18} strokeWidth={1.7} /></span>
            <b>反证分析</b>
            <span className="tag lav">替代解释</span>
            <span className="space" />
            <div className="row sym violet"><MessageCircle className="ico" size={15} strokeWidth={1.7} />追问</div>
          </div>
          <div className="countertext">同期销售收现增长 6%。如果经销商改变了打款时间，即使终端销量不变，也可能出现期末余额下降。仅凭这一项余额，如何排除这种解释？<span className="cite">2</span></div>
        </div>
        <div className="midjoin" />
        <div className="ruling">
          <div className="row roleh">
            <Gem size={24} />
            <b>裁决</b>
            <span className="pill mint">质疑成立</span>
            <span className="space" />
            <span className="act">{"查看依据 "}<ChevronRight className="ico" size={15} strokeWidth={1.7} /></span>
          </div>
          <div className="originalClaim">合同负债下降，<span className="del">说明终端需求走弱。</span></div>
          <div className="rulingline"><b>保留事实，暂缓因果判断。</b>将渠道库存和终端销量加入待查清单。</div>
          <div className="row rulingactions">
            <span className="but"><BookmarkPlus className="ico" size={15} strokeWidth={1.7} />提炼为经验</span>
            <span className="but"><BellPlus className="ico" size={15} strokeWidth={1.7} />跟踪待查项</span>
            <span className="space" />
            <span className="small mt">已写入研究档案 v3</span>
          </div>
        </div>
      </div>
    </div>
    <div className="col advisor">
      <div className="row chatTop">
        <Files className="ico mt" size={17} strokeWidth={1.7} />
        <b>本次引用</b>
        <span className="space" />
        <Search className="ico mt" size={17} strokeWidth={1.7} />
        <PanelRight className="ico mt" size={16} strokeWidth={1.7} />
      </div>
      <div className="evinspect">
        <div className="row evpart">
          <span className="cite">1</span>
          <div className="col evlines">
            <div className="row"><b>资产负债表</b><span className="space" /><span className="grade A">A 级</span></div>
            <span className="small mt">三季报　·　2026.10.30</span>
            <div className="evnote">合同负债较上年同期减少 73.60 亿元。</div>
            <span className="evcheck A">数字与报告期已核对</span>
          </div>
        </div>
        <div className="row evpart">
          <span className="cite">2</span>
          <div className="col evlines">
            <div className="row"><b>现金流量表</b><span className="space" /><span className="grade A">A 级</span></div>
            <span className="small mt">三季报　·　2026.10.30</span>
            <div className="evnote">前三季度销售收现同比增长 6%。</div>
            <span className="evcheck A">数字与报告期已核对</span>
          </div>
        </div>
        <div className="row evpart">
          <span className="cite">3</span>
          <div className="col evlines">
            <div className="row"><b>经销商调研摘要</b><span className="space" /><span className="grade B">B 级</span></div>
            <span className="small mt">行业媒体　·　2026.10.23</span>
            <div className="evnote">部分地区批价波动，样本范围有限。</div>
            <span className="evcheck B">合并两篇同源报道</span>
          </div>
        </div>
        <div className="row guardnote">
          <ShieldCheck className="ico mt" size={16} strokeWidth={1.7} />
          另有 3 条 C 级线索未用于结论
          <span className="space" />
          <ChevronRight className="ico" size={15} strokeWidth={1.7} />
        </div>
      </div>
      <span className="space" />
      <div className="col askfoot">
        <div className="askbox">
          <div className="row askctx">
            <AtSign className="ico" size={14} strokeWidth={1.7} />
            分歧 1 · 终端需求
            <X className="ico" size={16} strokeWidth={1.7} />
          </div>
          <div className="asktxt">对裁决提出异议…</div>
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
