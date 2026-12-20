import React from 'react';
import { ArrowRight, ArrowUpRight, BookOpenCheck, CalendarCheck2, ChevronDown, ChevronRight, CirclePause, ClipboardCheck, FileText, FileWarning, Files, FlaskConical, GitBranch, History, Info, ListChecks, ListFilter, Mic, PanelRight, SearchCheck, Store, ThumbsDown, ThumbsUp, Undo2, UserRoundCheck } from 'lucide-react';
import { Gem } from './Gem';

export function ReleaseView() {
  return <>
    <div className="col main readmode releasemode">
      <div className="row top flat">
        <div className="row crumb">
          <span className="sub">经验库</span>
          <ChevronRight className="ico dim" size={14} strokeWidth={1.7} />
          <b>应用记录</b>
        </div>
        <span className="space" />
        <span className="pill">示例记录</span>
        <span className="sep" />
        <div className="row sym lablaunch"><FlaskConical className="ico" size={15} strokeWidth={1.7} />自进化实验室</div>
        <span className="sep" />
        <div className="row sym"><History className="ico" size={15} strokeWidth={1.7} />版本历史</div>
        <span className="but"><CirclePause className="ico" size={15} strokeWidth={1.7} />暂停使用</span>
      </div>
      <div className="stage">
        <div className="row caption"><div className="h2">合同负债下降时，先核对打款方式</div><span className="pill mint">生效中</span></div>
        <div className="row meta">
          研究方法  v2.4
          <span className="sep" />
          消费品行业
          <span className="sep" />
          <div className="row sym"><CalendarCheck2 className="ico" size={15} strokeWidth={1.7} />11 月 3 日发布</div>
        </div>
        <div className="row cycle">
          <div className="row historypair">
            <span className="docic sage"><FileWarning className="ico" size={18} strokeWidth={1.7} /></span>
            <div className="col"><b>纠错</b><span className="small mt">茅台渠道回款</span></div>
          </div>
          <ArrowRight className="ico dim" size={17} strokeWidth={1.7} />
          <div className="row historypair">
            <span className="docic sage"><ClipboardCheck className="ico" size={18} strokeWidth={1.7} /></span>
            <div className="col"><b>对照评测</b><span className="small mt">120 道题</span></div>
          </div>
          <ArrowRight className="ico dim" size={17} strokeWidth={1.7} />
          <div className="row historypair">
            <span className="docic sage"><UserRoundCheck className="ico" size={18} strokeWidth={1.7} /></span>
            <div className="col"><b>人工审核</b><span className="small mt">已批准</span></div>
          </div>
          <ArrowRight className="ico dim" size={17} strokeWidth={1.7} />
          <div className="row historypair">
            <span className="docic"><BookOpenCheck className="ico" size={18} strokeWidth={1.7} /></span>
            <div className="col"><b>应用</b><span className="small mt">新任务命中</span></div>
          </div>
        </div>
        <div className="row tabs">
          <span className="tab tabon">应用记录</span>
          <span className="tab">经验内容</span>
          <span className="tab">实验报告</span>
          <span className="space" />
          <div className="row sym mt">
            <ListFilter className="ico" size={15} strokeWidth={1.7} />
            {"最近 7 天 "}
            <ChevronDown className="ico" size={14} strokeWidth={1.7} />
          </div>
        </div>
        <div className="application">
          <div className="row applTitle">
            <FileText className="ico violet" size={20} strokeWidth={1.7} />
            <b>海天味业合同负债下降，意味着需求走弱吗？</b>
            <span className="space" />
            <span className="small mt">11 月 4 日  09:42</span>
            <ArrowUpRight className="ico" size={15} strokeWidth={1.7} />
          </div>
          <div className="reasonlive">
            <div className="row applsub"><Gem size={21} /><b>为什么匹配这条经验？</b></div>
            公司属于消费品行业，问题涉及合同负债变化与终端需求。只沿用核查方法，所有数据重新获取。
          </div>
          <div className="checkflow">
            <div className="row checkflowrow">
              <SearchCheck className="ico mt" size={16} strokeWidth={1.7} />
              <b>实际补查</b>
              <div className="row detailappl">查阅当期现金流量表、经销商政策及业绩说明会记录。</div>
            </div>
            <div className="row checkflowrow">
              <ListChecks className="ico mt" size={16} strokeWidth={1.7} />
              <b>结论变化</b>
              <div className="row detailappl">保留合同负债下降的事实。付款政策变化缺少证据，列入待查。</div>
            </div>
            <div className="row checkflowrow">
              <Files className="ico mt" size={16} strokeWidth={1.7} />
              <b>保留依据</b>
              <div className="row detailappl">
                <span className="chip"><FileText className="ico" size={14} strokeWidth={1.7} />三季报</span>
                <span className="chip"><Mic className="ico" size={14} strokeWidth={1.7} />业绩说明会</span>
                <span className="chip"><Store className="ico" size={14} strokeWidth={1.7} />渠道政策</span>
              </div>
            </div>
          </div>
          <div className="row chooserating">
            <span>这条经验有帮助吗？</span>
            <span className="but"><ThumbsUp className="ico" size={15} strokeWidth={1.7} />有帮助</span>
            <span className="but"><ThumbsDown className="ico" size={15} strokeWidth={1.7} />需要改进</span>
            <span className="space" />
            <span className="act">{"查看完整研究 "}<ChevronRight className="ico" size={15} strokeWidth={1.7} /></span>
          </div>
        </div>
      </div>
    </div>
    <div className="col advisor">
      <div className="row chatTop">
        <GitBranch className="ico mt" size={18} strokeWidth={1.7} />
        <b>发布记录</b>
        <span className="space" />
        <PanelRight className="ico mt" size={17} strokeWidth={1.7} />
      </div>
      <div className="vhistory">
        <div className="row versionrow">
          <div className="col timebar"><span className="timepoint lav" /><span className="vpipe" /></div>
          <div className="col vhcontent">
            <div className="row versid">
              <b>v2.4</b>
              <span className="tag lav">当前</span>
              <span className="space" />
              <span className="small mt">11.03</span>
            </div>
            <span className="vcomment">合同负债下降时，先核对打款方式</span>
            <div className="vreason">审核通过。采用组合 C07，保留原参数，适用于消费品需求研究。</div>
            <div className="row act">{"查看审核详情 "}<ChevronRight className="ico" size={15} strokeWidth={1.7} /></div>
          </div>
        </div>
        <div className="row versionrow">
          <div className="col timebar"><span className="timepoint" /><span className="vpipe" /></div>
          <div className="col vhcontent">
            <div className="row versid">
              <b>v2.3</b>
              <span className="tag">可回滚</span>
              <span className="space" />
              <span className="small mt">10.24</span>
            </div>
            <span className="vcomment">合并同源转载</span>
            <div className="vreason">保留此前 8 条经验，未启用回款核查。</div>
            <div className="row"><span className="but"><Undo2 className="ico" size={14} strokeWidth={1.7} />回滚到此版本</span></div>
          </div>
        </div>
        <div className="row versionrow">
          <div className="col timebar"><span className="timepoint" /><span className="vpipe" /></div>
          <div className="col vhcontent">
            <div className="row versid">
              <b>v2.2</b>
              <span className="tag">历史</span>
              <span className="space" />
              <span className="small mt">10.12</span>
            </div>
            <span className="vcomment">按公开时间筛选资料</span>
            <div className="vreason">将公告的实际披露日用于研究截止日检查。</div>
          </div>
        </div>
        <div className="rollbacknote">
          <div className="row pn"><Info className="ico mt" size={16} strokeWidth={1.7} /><b>回滚影响范围</b></div>
          回滚只影响后续研究。已归档的报告仍保留当时的经验版本。
        </div>
      </div>
      <span className="space" />
      <div className="hint lastsamp">示例数据 · 版本可追溯</div>
    </div>
  </>;
}
