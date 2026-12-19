import React from 'react';
import { ArrowRight, BookOpenText, CalendarDays, ChartNoAxesCombined, ChevronDown, ChevronRight, ChevronUp, Clock, Cpu, Ellipsis, FileCheck2, GitCompare, GitFork, History, LockKeyhole, Newspaper, PencilLine, RotateCcw, Scale, SlidersHorizontal, Store } from 'lucide-react';
import { Gem } from './Gem';

export function PlanView() {
  return <>
    <div className="col main readmode planmode">
      <div className="row top flat">
        <div className="row crumb">
          <span className="sub">新研究</span>
          <ChevronRight className="ico dim" size={14} strokeWidth={1.7} />
          <b>确认计划</b>
        </div>
        <span className="space" />
        <div className="row sym"><History className="ico" size={15} strokeWidth={1.7} />历史记录</div>
        <span className="sep" />
        <Ellipsis className="ico" size={18} strokeWidth={1.7} />
      </div>
      <div className="stage">
        <div className="h2">茅台的合同负债下降，能说明需求走弱吗？</div>
        <div className="row meta">
          贵州茅台  600519.SH
          <span className="sep" />
          <div className="row sym"><CalendarDays className="ico" size={15} strokeWidth={1.7} />研究截至 2026.11.02</div>
          <span className="sep" />
          <div className="row sym"><LockKeyhole className="ico" size={15} strokeWidth={1.7} />仅用公开资料</div>
        </div>
        <div className="routeReason">
          <div className="row routetitle">
            <Gem size={24} />
            <b>建议用争议深研</b>
            <span className="space" />
            <span className="explain">{"收起 "}<ChevronUp className="ico" size={14} strokeWidth={1.7} /></span>
          </div>
          <div className="reasontext">需求变化、打款时间和结算方式都可能影响期末余额。<br />先独立取证。遇到分歧时，分别补查其他指标和付款条款，再对照结果。</div>
        </div>
        <div className="mapPlan">
          <div className="row titleplan">
            <b>研究路径</b>
            <span className="space" />
            <span className="but"><PencilLine className="ico" size={14} strokeWidth={1.7} />编辑计划</span>
          </div>
          <div className="planflow">
            <div className="row flowstart"><GitFork className="ico violet" size={17} strokeWidth={1.7} />首轮独立取证</div>
            <svg className="connector" style={{ flexShrink: "0" }} width="832" height="47" viewBox="0 0 832 47" xmlns="http://www.w3.org/2000/svg">
              <path d="M416 0 V9 Q416 22 401 22 H151 Q136 22 136 37 V47" fill="none" stroke="#cdc5d7" strokeWidth="1.3" />
              <circle cx="136" cy="43" r="3" fill="#cdc5d7" />
              <path d="M416 0 V47" fill="none" stroke="#b599db" strokeWidth="1.3" />
              <circle cx="416" cy="43" r="3" fill="#b599db" />
              <path d="M416 0 V9 Q416 22 431 22 H681 Q696 22 696 37 V47" fill="none" stroke="#cdc5d7" strokeWidth="1.3" />
              <circle cx="696" cy="43" r="3" fill="#cdc5d7" />
            </svg>
            <div className="row rownodes">
              <div className="col nbox">
                <div className="row">
                  <span className="docic blue"><ChartNoAxesCombined className="ico" size={18} strokeWidth={1.7} /></span>
                  <b>财务分析</b>
                </div>
                <span className="nodepara">对照近三期财务报表，核算期末余额和销售收现。</span>
              </div>
              <div className="col nbox">
                <div className="row"><span className="docic amber"><Newspaper className="ico" size={18} strokeWidth={1.7} /></span><b>公告检索</b></div>
                <span className="nodepara">核对公告的披露日期，提取与回款有关的说明。</span>
              </div>
              <div className="col nbox">
                <div className="row"><span className="docic sage"><Store className="ico" size={18} strokeWidth={1.7} /></span><b>渠道研究</b></div>
                <span className="nodepara">对比经销商库存及批发价，核实终端销量变化。</span>
              </div>
            </div>
            <svg className="connector flip" style={{ flexShrink: "0" }} width="832" height="47" viewBox="0 0 832 47" xmlns="http://www.w3.org/2000/svg">
              <path d="M416 0 V9 Q416 22 401 22 H151 Q136 22 136 37 V47" fill="none" stroke="#cdc5d7" strokeWidth="1.3" />
              <circle cx="136" cy="43" r="3" fill="#cdc5d7" />
              <path d="M416 0 V47" fill="none" stroke="#b599db" strokeWidth="1.3" />
              <circle cx="416" cy="43" r="3" fill="#b599db" />
              <path d="M416 0 V9 Q416 22 431 22 H681 Q696 22 696 37 V47" fill="none" stroke="#cdc5d7" strokeWidth="1.3" />
              <circle cx="696" cy="43" r="3" fill="#cdc5d7" />
            </svg>
            <div className="row flowend">
              <GitCompare className="ico violet" size={17} strokeWidth={1.7} />
              对照补查
              <ArrowRight className="ico dim" size={16} strokeWidth={1.7} />
              <Scale className="ico violet" size={18} strokeWidth={1.7} />
              反证与裁决
              <ArrowRight className="ico dim" size={16} strokeWidth={1.7} />
              <FileCheck2 className="ico violet" size={17} strokeWidth={1.7} />
              核验后生成报告
            </div>
          </div>
        </div>
        <div className="row methodline">
          <BookOpenText className="ico violet" size={17} strokeWidth={1.7} />
          <span>沿用经验库 v2.3</span>
          <span className="sep" />
          <span style={{ color: "var(--soft)" }}>同源转载只计一次，超出截止日期的资料不采用。</span>
          <span className="space" />
          <ChevronRight className="ico" size={15} strokeWidth={1.7} />
        </div>
      </div>
    </div>
    <div className="col advisor">
      <div className="row chatTop configtitle">
        <SlidersHorizontal className="ico mt" size={17} strokeWidth={1.7} />
        <b>研究设置</b>
        <span className="space" />
        <div className="row sym mt"><RotateCcw className="ico" size={15} strokeWidth={1.7} />重置</div>
      </div>
      <div className="sets">
        <b>研究深度</b>
        <div className="row segplan"><span>快查</span><span>标准研究</span><span className="picked">争议深研</span></div>
        <div className="sethint">适合存在多种解释、需要独立取证的问题。</div>
        <div className="line" />
        <b>资料与预算</b>
        <div className="row fieldplan">
          截止日期
          <span className="space" />
          <span className="but">2026.11.02<ChevronDown className="ico" size={14} strokeWidth={1.7} /></span>
        </div>
        <div className="row fieldplan">
          原文检索
          <span className="space" />
          <span className="but">SAG2 多跳<ChevronDown className="ico" size={14} strokeWidth={1.7} /></span>
        </div>
        <div className="row fieldplan">
          最多检索
          <span className="space" />
          <span className="but">12 次<ChevronDown className="ico" size={14} strokeWidth={1.7} /></span>
        </div>
        <div className="row fieldplan">
          最长用时
          <span className="space" />
          <span className="but">5 分钟<ChevronDown className="ico" size={14} strokeWidth={1.7} /></span>
        </div>
        <div className="line" />
        <div className="row togplan">
          <div className="col"><b>证据不足时补查</b><div className="sethint">最多 1 轮，两条路径共享总预算。</div></div>
          <span className="space" />
          <span className="switchOn" />
        </div>
        <div className="row togplan">
          <div className="col"><b>使用个人笔记</b><div className="sethint">仅限贵州茅台的已存笔记。</div></div>
          <span className="space" />
          <span className="switchOn off" />
        </div>
        <div className="line" />
        <div className="row roleLink">
          <Cpu className="ico" size={16} strokeWidth={1.7} />
          模型与资料权限
          <span className="space" />
          <ChevronRight className="ico" size={15} strokeWidth={1.7} />
        </div>
      </div>
      <span className="space" />
      <div className="actionbottom">
        <div className="row">
          <div className="row sym"><Clock className="ico" size={15} strokeWidth={1.7} />约 3–5 分钟</div>
          <span className="space" />
          <span className="small mt">可随时暂停</span>
        </div>
        <span className="but primary">{"按计划开始研究 "}<ArrowRight className="ico" size={16} strokeWidth={1.7} /></span>
        <div className="hint">只读研究 · 示例数据</div>
      </div>
    </div>
  </>;
}
