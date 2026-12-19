import React from 'react';
import { ArrowRight, ArrowUp, AtSign, Bell, BellDot, BellPlus, BellRing, BookOpen, CalendarClock, CalendarDays, ChevronDown, ChevronRight, Clock3, Copy, FileSearch, FileText, GitCompareArrows, History, Info, Link2, Mic, Monitor, Newspaper, PanelRight, PencilLine, Play, Plus, RotateCw, SquarePen, Store, ThumbsDown, ThumbsUp, X } from 'lucide-react';
import { Gem } from './Gem';

export function WatchView() {
  return <>
    <div className="col main readmode watchmode">
      <div className="row top flat">
        <div className="row crumb">
          <span className="sub">跟踪复核</span>
          <ChevronRight className="ico dim" size={14} strokeWidth={1.7} />
          <b>新建跟踪</b>
        </div>
        <span className="space" />
        <div className="row sym"><History className="ico" size={15} strokeWidth={1.7} />提醒记录</div>
        <span className="sep" />
        <span className="but"><BookOpen className="ico" size={15} strokeWidth={1.7} />查看原判断</span>
      </div>
      <div className="stage">
        <div className="h2">经销商付款条款有变化时，提醒我</div>
        <div className="row meta">
          贵州茅台  600519.SH
          <span className="sep" />
          <div className="row sym"><Link2 className="ico" size={15} strokeWidth={1.7} />茅台的渠道回款 · v3</div>
          <span className="sep" />
          <span className="pill honey">草稿</span>
        </div>
        <div className="row wtopic">
          <span className="docic"><BellRing className="ico" size={18} strokeWidth={1.7} /></span>
          <div className="col"><b>只在公司确认变化后提醒</b><div className="wex">跟踪预付比例、付款期限和结算方式。相同内容只提醒一次。</div></div>
          <span className="space" />
          <span className="but"><PencilLine className="ico" size={14} strokeWidth={1.7} />编辑条件</span>
        </div>
        <div className="wflow">
          <div className="row wftitle">
            <b>从新披露到复核</b>
            <span className="space" />
            <div className="row sym mt">
              <CalendarClock className="ico" size={15} strokeWidth={1.7} />
              {"每个交易日收盘后 "}
              <ChevronDown className="ico" size={14} strokeWidth={1.7} />
            </div>
          </div>
          <div className="row wnodes">
            <div className="col wnode">
              <div className="row"><span className="docic blue"><FileSearch className="ico" size={18} strokeWidth={1.7} /></span><b>查找新披露</b></div>
              <div className="routet">公司公告、定期报告和业绩说明会原文。</div>
            </div>
            <ArrowRight className="ico dim" size={18} strokeWidth={1.7} />
            <div className="col wnode">
              <div className="row"><span className="docic"><GitCompareArrows className="ico" size={18} strokeWidth={1.7} /></span><b>核对变化</b></div>
              <div className="routet">对照上次条款，合并转载和重复披露。</div>
            </div>
            <ArrowRight className="ico dim" size={18} strokeWidth={1.7} />
            <div className="col wnode">
              <div className="row"><span className="docic sage"><BellDot className="ico" size={18} strokeWidth={1.7} /></span><b>仅提醒相关判断</b></div>
              <div className="routet">附原文与变化摘要，等你确认是否修订。</div>
            </div>
          </div>
        </div>
        <div className="wtests">
          <div className="row wtestlabel">
            <b>先试一下提醒规则</b>
            <span className="tag">模拟情景</span>
            <span className="space" />
            <div className="row sym violet"><Play className="ico" size={15} strokeWidth={1.7} />重新测试</div>
          </div>
          <div className="wcases">
            <div className="row wcase">
              <div className="row wsource"><FileText className="ico mt" size={16} strokeWidth={1.7} />公司公告</div>
              <span>经销商预付比例由 40% 调整为 30%。</span>
              <span className="space" />
              <span className="tag mint">提醒复核</span>
            </div>
            <div className="row wcase">
              <div className="row wsource"><Newspaper className="ico mt" size={16} strokeWidth={1.7} />媒体转载</div>
              <span>重复转述同一份公告。</span>
              <span className="space" />
              <span className="tag lav">合并同源</span>
            </div>
            <div className="row wcase">
              <div className="row wsource"><Store className="ico mt" size={16} strokeWidth={1.7} />行业调研</div>
              <span>部分地区批价下跌，未提及打款条款。</span>
              <span className="space" />
              <span className="tag">不提醒</span>
            </div>
          </div>
          <div className="row wfoot"><Info className="ico mt" size={15} strokeWidth={1.7} />以上 3 条均为测试材料，不写入公司档案。</div>
        </div>
      </div>
      <span className="space" />
      <div className="row footrev wbtm">
        <Clock3 className="ico mt" size={16} strokeWidth={1.7} />
        观察 90 天
        <ChevronDown className="ico" size={14} strokeWidth={1.7} />
        <span className="sep" />
        <Monitor className="ico mt" size={16} strokeWidth={1.7} />
        桌面提醒
        <ChevronDown className="ico" size={14} strokeWidth={1.7} />
        <span className="space" />
        <span className="but">保存草稿</span>
        <span className="but primary"><BellPlus className="ico" size={16} strokeWidth={1.7} />开启跟踪</span>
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
      <div className="col onchat watchchat">
        <div className="bubble">付款条件真的变了再告诉我，重复的新闻不用发。</div>
        <div className="row bot"><Gem size={23} /><b>研迹</b></div>
        <div className="response"><div className="para">我会核对公司原文，把转载合并。遇到符合条件的新披露，只提示你复核相关判断。</div></div>
        <div className="wpreview">
          <div className="row wpheader">
            <Bell className="ico violet" size={16} strokeWidth={1.7} />
            <b>通知预览</b>
            <span className="space" />
            <span className="small mt">模拟</span>
          </div>
          <div className="wntitle">贵州茅台 · 付款条件变更</div>
          <div className="wbod">预付比例从 40% 降到 30%，可能影响对期末合同负债的解读。</div>
          <div className="row wchange">
            <span className="wold">40%</span>
            <ArrowRight className="ico mt" size={16} strokeWidth={1.7} />
            <span className="wnew">30%</span>
            <span className="space" />
            <span className="tag lav">−10 个百分点</span>
          </div>
          <div className="line" />
          <div className="row act">{"查看受影响的判断 "}<span className="space" /><ChevronRight className="ico" size={15} strokeWidth={1.7} /></div>
        </div>
        <div className="row miniActions">
          <Copy className="ico" size={15} strokeWidth={1.7} />
          <ThumbsUp className="ico" size={15} strokeWidth={1.7} />
          <ThumbsDown className="ico" size={15} strokeWidth={1.7} />
          <RotateCw className="ico" size={15} strokeWidth={1.7} />
        </div>
        <span className="space" />
        <div className="row pick">也跟踪渠道库存<span className="space" /><Plus className="ico mt" size={15} strokeWidth={1.7} /></div>
        <div className="row pick">只在每周五汇总提醒<span className="space" /><CalendarDays className="ico mt" size={15} strokeWidth={1.7} /></div>
      </div>
      <div className="col askfoot">
        <div className="askbox">
          <div className="row askctx">
            <AtSign className="ico" size={14} strokeWidth={1.7} />
            判断 02 · 经销商结算政策
            <X className="ico" size={16} strokeWidth={1.7} />
          </div>
          <div className="asktxt">描述你想收到的提醒…</div>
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
