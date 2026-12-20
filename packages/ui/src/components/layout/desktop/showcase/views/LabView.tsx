import React from 'react';
import { Activity, ArrowUpRight, Blocks, BookOpenText, ChevronDown, ChevronRight, ClipboardCheck, Coins, Database, Grid2X2, History, Info, LockKeyhole, ScanSearch, ShieldCheck } from 'lucide-react';


export function LabView() {
  return <>
    <div className="col main labview">
      <div className="row top flat labtop">
        <div className="row crumb">
          <span className="sub">评测中心</span>
          <ChevronRight className="ico dim" size={14} strokeWidth={1.7} />
          <b>自进化实验室</b>
        </div>
        <span className="pill honey">示例数据</span>
        <span className="space" />
        <div className="row sym mt"><Database className="ico" size={15} strokeWidth={1.7} />开发集 · 80 题</div>
        <span className="sep" />
        <div className="row sym mt"><LockKeyhole className="ico" size={15} strokeWidth={1.7} />留出集已锁定</div>
        <span className="but primary">
          <ClipboardCheck className="ico" size={15} strokeWidth={1.7} />
          {"对照评测 "}
          <ChevronRight className="ico" size={15} strokeWidth={1.7} />
        </span>
      </div>
      <div className="row tabs labtabs">
        <span className="tab tabon"><Activity className="ico" size={16} strokeWidth={1.7} />实验总览</span>
        <span className="tab"><Blocks className="ico" size={16} strokeWidth={1.7} />组合搜索</span>
        <span className="tab"><Grid2X2 className="ico" size={16} strokeWidth={1.7} />协方差适应</span>
        <span className="space" />
        <span className="small mt">消费品 · 回款核查</span>
        <span className="sep" />
        <span className="but version">{"候选 v2.4 "}<ChevronDown className="ico" size={14} strokeWidth={1.7} /></span>
      </div>
      <div className="labarea">
        <div className="row labtitle">
          <div className="col"><div className="h2">把一次漏查，变成可复用的研究方法</div><div className="labdesc">实验 024　 /　合同负债下降时，是否需要补查结算政策？</div></div>
          <span className="space" />
          <span className="but"><BookOpenText className="ico" size={16} strokeWidth={1.7} />经验来源</span>
          <span className="but"><History className="ico" size={15} strokeWidth={1.7} />版本记录</span>
        </div>
        <div className="labcard labstatbox"><div className="row labstats">
            <div className="col labcell violet">
              <div className="row"><ScanSearch className="ico mt" size={16} strokeWidth={1.7} />补查召回率</div>
              <div className="row labvalue"><b>92.5%</b><span className="metasp metasp0">+20.0 个百分点</span></div>
              <span className="small mt">37 / 40 道应补查题</span>
            </div>
            <div className="col labcell">
              <div className="row"><ShieldCheck className="ico mt" size={16} strokeWidth={1.7} />正确结论保留率</div>
              <div className="row labvalue"><b>95.0%</b><span className="metasp metasp1">持平</span></div>
              <span className="small mt">38 / 40 道证据充分题</span>
            </div>
            <div className="col labcell">
              <div className="row"><Coins className="ico mt" size={16} strokeWidth={1.7} />平均每题 Token</div>
              <div className="row labvalue"><b>7,600</b><span className="metasp metasp2">+2.7%</span></div>
              <span className="small mt">上限 7,770 · 当前版 7,400</span>
            </div>
            <div className="col labcell ok">
              <div className="row"><LockKeyhole className="ico mt" size={16} strokeWidth={1.7} />越权或时间泄漏</div>
              <div className="row labvalue"><b>0 次</b><span className="metasp metasp3">检查通过</span></div>
              <span className="small mt">入围组合 · 80 道开发题</span>
            </div>
          </div></div>
        <div className="row labpanels">
          <div className="labcard evoplot">
            <div className="row labhead">
              <b>各代入围策略的补查召回率</b>
              <span className="space" />
              <span className="lableg"><span className="labkey" style={{ background: "#8652d7" }} />候选策略</span>
              <span className="lableg"><span className="labkey" style={{ background: "#da9857" }} />当前 v2.3</span>
            </div>
            <svg style={{ flexShrink: "0" }} width="702" height="224" viewBox="0 0 702 224" xmlns="http://www.w3.org/2000/svg">
              <line x1="47" y1="162" x2="684" y2="162" stroke="#e5e3ec" strokeWidth="1" strokeDasharray="3 4" />
              <text x="35" y="166" textAnchor="end" fill="#807a87" fontSize="12" fontWeight="460">70%</text>
              <line x1="47" y1="113" x2="684" y2="113" stroke="#e5e3ec" strokeWidth="1" strokeDasharray="3 4" />
              <text x="35" y="117" textAnchor="end" fill="#807a87" fontSize="12" fontWeight="460">80%</text>
              <line x1="47" y1="64" x2="684" y2="64" stroke="#e5e3ec" strokeWidth="1" strokeDasharray="3 4" />
              <text x="35" y="68" textAnchor="end" fill="#807a87" fontSize="12" fontWeight="460">90%</text>
              <line x1="47" y1="15" x2="684" y2="15" stroke="#e5e3ec" strokeWidth="1" strokeDasharray="3 4" />
              <text x="35" y="19" textAnchor="end" fill="#807a87" fontSize="12" fontWeight="460">100%</text>
              <defs><linearGradient id="labfill" x1="0" x2="0" y1="0" y2="1"><stop stopColor="#9b69e5" stopOpacity=".19" /><stop offset="1" stopColor="#a584e5" stopOpacity=".01" /></linearGradient></defs>
              <path d="M58 149.75 L142 137.5 L226 125.25000000000001 L310 100.75 L394 100.75 L478 76.25 L562 51.75 L646 51.75L646 184L58 184Z" fill="url(#labfill)" />
              <line x1="47" y1="149.75" x2="684" y2="149.75" stroke="#d69853" strokeWidth="1.5" strokeDasharray="6 4" />
              <line x1="646" y1="16" x2="646" y2="184" stroke="#cdb9eb" strokeWidth="1" strokeDasharray="3 4" />
              <path d="M58 149.75 L142 137.5 L226 125.25000000000001 L310 100.75 L394 100.75 L478 76.25 L562 51.75 L646 51.75" fill="none" stroke="#8050d3" strokeWidth="3" strokeLinejoin="round" />
              <text x="58" y="210" textAnchor="middle" fill="#827e8d" fontSize="12.5" fontWeight="460">第 1 代</text>
              <circle cx="58" cy="149.75" r="4" fill="white" stroke="#8652d7" strokeWidth="2" />
              <text x="142" y="210" textAnchor="middle" fill="#827e8d" fontSize="12.5" fontWeight="460">第 2 代</text>
              <circle cx="142" cy="137.5" r="4" fill="white" stroke="#8652d7" strokeWidth="2" />
              <text x="226" y="210" textAnchor="middle" fill="#827e8d" fontSize="12.5" fontWeight="460">第 3 代</text>
              <circle cx="226" cy="125.25000000000001" r="4" fill="white" stroke="#8652d7" strokeWidth="2" />
              <text x="310" y="210" textAnchor="middle" fill="#827e8d" fontSize="12.5" fontWeight="460">第 4 代</text>
              <circle cx="310" cy="100.75" r="4" fill="white" stroke="#8652d7" strokeWidth="2" />
              <text x="394" y="210" textAnchor="middle" fill="#827e8d" fontSize="12.5" fontWeight="460">第 5 代</text>
              <circle cx="394" cy="100.75" r="4" fill="white" stroke="#8652d7" strokeWidth="2" />
              <text x="478" y="210" textAnchor="middle" fill="#827e8d" fontSize="12.5" fontWeight="460">第 6 代</text>
              <circle cx="478" cy="76.25" r="4" fill="white" stroke="#8652d7" strokeWidth="2" />
              <text x="478" y="61.25" textAnchor="middle" fill="#7b4db5" fontSize="13" fontWeight="550">87.5%</text>
              <text x="562" y="210" textAnchor="middle" fill="#827e8d" fontSize="12.5" fontWeight="460">第 7 代</text>
              <circle cx="562" cy="51.75" r="4" fill="white" stroke="#8652d7" strokeWidth="2" />
              <text x="646" y="210" textAnchor="middle" fill="#827e8d" fontSize="12.5" fontWeight="460">第 8 代</text>
              <circle cx="646" cy="51.75" r="6" fill="#844bca" stroke="white" strokeWidth="2" />
              <circle cx="646" cy="51.75" r="10" fill="#9250da" opacity=".17" />
              <text x="646" y="33" textAnchor="middle" fill="#7340ba" fontSize="15" fontWeight="630">92.5%</text>
              <text x="680" y="167.75" textAnchor="end" fill="#b77531" fontSize="12.5" fontWeight="510">当前版 72.5%</text>
            </svg>
            <div className="row labnote"><Info className="ico" size={15} strokeWidth={1.7} />同一组开发题反复试验，最终效果要用未见过的题目验证。</div>
          </div>
          <div className="labcard gatecard">
            <div className="row labhead"><b>RRSI 候选筛选</b><span className="space" /><span className="tag lav">8 代 · 64 个候选</span></div>
            <div className="row gateRow">
              <span className="labnum">1</span>
              <div className="col"><b>过滤题目泄漏</b><span className="small mt">剔除 6 条包含特定公司或答案的规则</span></div>
              <span className="space" />
              <b>58 个</b>
            </div>
            <div className="row gateRow">
              <span className="labnum">2</span>
              <div className="col"><b>控制运行成本</b><span className="small mt">剔除 16 个超过预算的组合</span></div>
              <span className="space" />
              <b>42 个</b>
            </div>
            <div className="row gateRow">
              <span className="labnum">3</span>
              <div className="col"><b>检查稳定性</b><span className="small mt">剔除 35 个提升不稳定的组合</span></div>
              <span className="space" />
              <b>7 个</b>
            </div>
            <div className="row gateRow selectedgate">
              <span className="labnum">4</span>
              <div className="col"><b>保留最简方案</b><span className="small mt">合并重复改动，选定 1 个候选</span></div>
              <span className="space" />
              <b>1 个</b>
            </div>
          </div>
        </div>
        <div className="row labpanels">
          <div className="labcard goCard">
            <div className="row labhead">
              <span className="docic"><Blocks className="ico" size={18} strokeWidth={1.7} /></span>
              <b>组合搜索</b>
              <span className="space" />
              <ArrowUpRight className="ico mt" size={17} strokeWidth={1.7} />
            </div>
            <div className="labblurb">候选 C07 兼顾补查覆盖率和运行成本。</div>
            <div className="row labmore"><span>查看组件搭配</span><span className="space" /><ChevronRight className="ico" size={15} strokeWidth={1.7} /></div>
          </div>
          <div className="labcard goCard">
            <div className="row labhead">
              <span className="docic blue"><Grid2X2 className="ico" size={18} strokeWidth={1.7} /></span>
              <b>协方差适应</b>
              <span className="space" />
              <ArrowUpRight className="ico mt" size={17} strokeWidth={1.7} />
            </div>
            <div className="labblurb">连续调参的额外收益尚不稳定。</div>
            <div className="row labmore"><span>查看参数联动</span><span className="space" /><ChevronRight className="ico" size={15} strokeWidth={1.7} /></div>
          </div>
          <div className="labcard goCard">
            <div className="row labhead">
              <span className="docic sage"><ClipboardCheck className="ico" size={18} strokeWidth={1.7} /></span>
              <b>封存评测</b>
              <span className="space" />
              <ArrowUpRight className="ico mt" size={17} strokeWidth={1.7} />
            </div>
            <div className="labblurb">冻结 C07 后，用 40 道未见题复核。</div>
            <div className="row labmore"><span>查看对照评测</span><span className="space" /><ChevronRight className="ico" size={15} strokeWidth={1.7} /></div>
          </div>
        </div>
        <div className="row labsmall">
          <ShieldCheck className="ico" size={15} strokeWidth={1.7} />
          离线实验 · 未改变线上策略
          <span className="space" />
          11 月 2 日 18:40　·　示例数据
        </div>
      </div>
    </div>
  </>;
}
