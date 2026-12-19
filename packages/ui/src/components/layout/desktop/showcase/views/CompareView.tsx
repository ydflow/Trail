import React from 'react';
import { ArrowUp, ArrowUpRight, AtSign, BellPlus, BookOpenText, CalendarDays, ChevronDown, ChevronRight, Columns2, Copy, FolderPlus, Info, Mic, PanelRight, Plus, RotateCw, Scale, Settings2, SquarePen, ThumbsDown, ThumbsUp, X } from 'lucide-react';
import { Gem } from './Gem';

export function CompareView() {
  return <>
    <div className="col main readmode comparemode">
      <div className="row top flat">
        <div className="row crumb">
          <span className="sub">机会发现</span>
          <ChevronRight className="ico dim" size={14} strokeWidth={1.7} />
          <b>对比研究</b>
        </div>
        <span className="space" />
        <div className="row sym"><Columns2 className="ico" size={15} strokeWidth={1.7} />编辑对比项</div>
        <span className="sep" />
        <span className="but"><FolderPlus className="ico" size={15} strokeWidth={1.7} />存入档案</span>
      </div>
      <div className="stage">
        <div className="h2">两家公司的回款变化，能说明同一件事吗？</div>
        <div className="row comparelist">
          <div className="row selectname">
            <span className="cdot" style={{ background: "#8350d1" }} />
            <b>贵州茅台</b>
            <span className="small mt">600519.SH</span>
            <X className="ico" size={16} strokeWidth={1.7} />
          </div>
          <div className="row selectname">
            <span className="cdot" style={{ background: "#318fac" }} />
            <b>海天味业</b>
            <span className="small mt">603288.SH</span>
            <X className="ico" size={16} strokeWidth={1.7} />
          </div>
          <span className="but"><Plus className="ico" size={16} strokeWidth={1.7} />添加公司</span>
          <span className="space" />
          <div className="row sym mt">
            <CalendarDays className="ico" size={15} strokeWidth={1.7} />
            {"2026 三季报 "}
            <ChevronDown className="ico" size={14} strokeWidth={1.7} />
          </div>
        </div>
        <div className="row tabs">
          <span className="tab tabon">合同负债与收现</span>
          <span className="tab">盈利能力</span>
          <span className="tab">估值水平</span>
          <span className="tab">渠道政策</span>
          <span className="space" />
          <div className="row sym mt"><Settings2 className="ico" size={15} strokeWidth={1.7} />自定义</div>
        </div>
        <div className="row twinplots">
          <div className="multiplot">
            <div className="row mphead"><b>合同负债同比</b><span className="space" /><span className="small mt">各季末余额</span></div>
            <svg style={{ flexShrink: "0" }} width="369" height="183" viewBox="0 0 369 183" xmlns="http://www.w3.org/2000/svg">
              <line x1="37" y1="141" x2="328" y2="141" stroke="#eae7ef" strokeDasharray="3 3" />
              <text x="28" y="145" fill="#8a8491" textAnchor="end" fontSize="11.8" fontWeight="430">-40%</text>
              <line x1="37" y1="108.75" x2="328" y2="108.75" stroke="#eae7ef" strokeDasharray="3 3" />
              <text x="28" y="112.75" fill="#8a8491" textAnchor="end" fontSize="11.8" fontWeight="430">-30%</text>
              <line x1="37" y1="76.5" x2="328" y2="76.5" stroke="#eae7ef" strokeDasharray="3 3" />
              <text x="28" y="80.5" fill="#8a8491" textAnchor="end" fontSize="11.8" fontWeight="430">-20%</text>
              <line x1="37" y1="44.25" x2="328" y2="44.25" stroke="#eae7ef" strokeDasharray="3 3" />
              <text x="28" y="48.25" fill="#8a8491" textAnchor="end" fontSize="11.8" fontWeight="430">-10%</text>
              <line x1="37" y1="12" x2="328" y2="12" stroke="#d4cfda" strokeDasharray="0" />
              <text x="28" y="16" fill="#8a8491" textAnchor="end" fontSize="11.8" fontWeight="430">0%</text>
              <text x="41" y="169" fill="#817d88" textAnchor="middle" fontSize="11.8" fontWeight="430">25Q2</text>
              <text x="96.3" y="169" fill="#817d88" textAnchor="middle" fontSize="11.8" fontWeight="430">25Q3</text>
              <text x="151.6" y="169" fill="#817d88" textAnchor="middle" fontSize="11.8" fontWeight="430">25Q4</text>
              <text x="206.89999999999998" y="169" fill="#817d88" textAnchor="middle" fontSize="11.8" fontWeight="430">26Q1</text>
              <text x="262.2" y="169" fill="#817d88" textAnchor="middle" fontSize="11.8" fontWeight="430">26Q2</text>
              <text x="317.5" y="169" fill="#817d88" textAnchor="middle" fontSize="11.8" fontWeight="430">26Q3</text>
              <path d="M41 21.675L96.3 37.8L151.6 28.125L206.89999999999998 66.825L262.2 79.725L317.5 115.2" fill="none" stroke="#8350d1" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round" />
              <circle cx="41" cy="21.675" r="3.4" fill="white" stroke="#8350d1" strokeWidth="1.6" />
              <circle cx="96.3" cy="37.8" r="3.4" fill="white" stroke="#8350d1" strokeWidth="1.6" />
              <circle cx="151.6" cy="28.125" r="3.4" fill="white" stroke="#8350d1" strokeWidth="1.6" />
              <circle cx="206.89999999999998" cy="66.825" r="3.4" fill="white" stroke="#8350d1" strokeWidth="1.6" />
              <circle cx="262.2" cy="79.725" r="3.4" fill="white" stroke="#8350d1" strokeWidth="1.6" />
              <circle cx="317.5" cy="115.2" r="4.4" fill="#8350d1" stroke="white" strokeWidth="1.6" />
              <text x="327.5" y="120.2" fill="#8350d1" textAnchor="start" fontSize="13.2" fontWeight="620">-32%</text>
              <path d="M41 50.7L96.3 57.15L151.6 76.5L206.89999999999998 50.7L262.2 89.4L317.5 73.275" fill="none" stroke="#318fac" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round" />
              <circle cx="41" cy="50.7" r="3.4" fill="white" stroke="#318fac" strokeWidth="1.6" />
              <circle cx="96.3" cy="57.15" r="3.4" fill="white" stroke="#318fac" strokeWidth="1.6" />
              <circle cx="151.6" cy="76.5" r="3.4" fill="white" stroke="#318fac" strokeWidth="1.6" />
              <circle cx="206.89999999999998" cy="50.7" r="3.4" fill="white" stroke="#318fac" strokeWidth="1.6" />
              <circle cx="262.2" cy="89.4" r="3.4" fill="white" stroke="#318fac" strokeWidth="1.6" />
              <circle cx="317.5" cy="73.275" r="4.4" fill="#318fac" stroke="white" strokeWidth="1.6" />
              <text x="327.5" y="78.275" fill="#318fac" textAnchor="start" fontSize="13.2" fontWeight="620">-19%</text>
            </svg>
          </div>
          <div className="multiplot">
            <div className="row mphead"><b>销售收现同比</b><span className="space" /><span className="small mt">年初至各季末累计</span></div>
            <svg style={{ flexShrink: "0" }} width="369" height="183" viewBox="0 0 369 183" xmlns="http://www.w3.org/2000/svg">
              <line x1="37" y1="141" x2="328" y2="141" stroke="#d4cfda" strokeDasharray="0" />
              <text x="28" y="145" fill="#8a8491" textAnchor="end" fontSize="11.8" fontWeight="430">0%</text>
              <line x1="37" y1="108.75" x2="328" y2="108.75" stroke="#eae7ef" strokeDasharray="3 3" />
              <text x="28" y="112.75" fill="#8a8491" textAnchor="end" fontSize="11.8" fontWeight="430">4%</text>
              <line x1="37" y1="76.5" x2="328" y2="76.5" stroke="#eae7ef" strokeDasharray="3 3" />
              <text x="28" y="80.5" fill="#8a8491" textAnchor="end" fontSize="11.8" fontWeight="430">8%</text>
              <line x1="37" y1="44.25" x2="328" y2="44.25" stroke="#eae7ef" strokeDasharray="3 3" />
              <text x="28" y="48.25" fill="#8a8491" textAnchor="end" fontSize="11.8" fontWeight="430">12%</text>
              <line x1="37" y1="12" x2="328" y2="12" stroke="#eae7ef" strokeDasharray="3 3" />
              <text x="28" y="16" fill="#8a8491" textAnchor="end" fontSize="11.8" fontWeight="430">16%</text>
              <text x="41" y="169" fill="#817d88" textAnchor="middle" fontSize="11.8" fontWeight="430">25Q2</text>
              <text x="96.3" y="169" fill="#817d88" textAnchor="middle" fontSize="11.8" fontWeight="430">25Q3</text>
              <text x="151.6" y="169" fill="#817d88" textAnchor="middle" fontSize="11.8" fontWeight="430">25Q4</text>
              <text x="206.89999999999998" y="169" fill="#817d88" textAnchor="middle" fontSize="11.8" fontWeight="430">26Q1</text>
              <text x="262.2" y="169" fill="#817d88" textAnchor="middle" fontSize="11.8" fontWeight="430">26Q2</text>
              <text x="317.5" y="169" fill="#817d88" textAnchor="middle" fontSize="11.8" fontWeight="430">26Q3</text>
              <path d="M41 116.8125L96.3 108.75L151.6 132.9375L206.89999999999998 100.6875L262.2 108.75L317.5 92.625" fill="none" stroke="#8350d1" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round" />
              <circle cx="41" cy="116.8125" r="3.4" fill="white" stroke="#8350d1" strokeWidth="1.6" />
              <circle cx="96.3" cy="108.75" r="3.4" fill="white" stroke="#8350d1" strokeWidth="1.6" />
              <circle cx="151.6" cy="132.9375" r="3.4" fill="white" stroke="#8350d1" strokeWidth="1.6" />
              <circle cx="206.89999999999998" cy="100.6875" r="3.4" fill="white" stroke="#8350d1" strokeWidth="1.6" />
              <circle cx="262.2" cy="108.75" r="3.4" fill="white" stroke="#8350d1" strokeWidth="1.6" />
              <circle cx="317.5" cy="92.625" r="4.4" fill="#8350d1" stroke="white" strokeWidth="1.6" />
              <text x="327.5" y="97.625" fill="#8350d1" textAnchor="start" fontSize="13.2" fontWeight="620">+6%</text>
              <path d="M41 92.625L96.3 84.5625L151.6 68.4375L206.89999999999998 84.5625L262.2 44.25L317.5 52.3125" fill="none" stroke="#318fac" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round" />
              <circle cx="41" cy="92.625" r="3.4" fill="white" stroke="#318fac" strokeWidth="1.6" />
              <circle cx="96.3" cy="84.5625" r="3.4" fill="white" stroke="#318fac" strokeWidth="1.6" />
              <circle cx="151.6" cy="68.4375" r="3.4" fill="white" stroke="#318fac" strokeWidth="1.6" />
              <circle cx="206.89999999999998" cy="84.5625" r="3.4" fill="white" stroke="#318fac" strokeWidth="1.6" />
              <circle cx="262.2" cy="44.25" r="3.4" fill="white" stroke="#318fac" strokeWidth="1.6" />
              <circle cx="317.5" cy="52.3125" r="4.4" fill="#318fac" stroke="white" strokeWidth="1.6" />
              <text x="327.5" y="57.3125" fill="#318fac" textAnchor="start" fontSize="13.2" fontWeight="620">+11%</text>
            </svg>
          </div>
        </div>
        <div className="row compevh">
          <b>逐项核对</b>
          <span className="space" />
          <div className="row sym violet"><BookOpenText className="ico" size={15} strokeWidth={1.7} />查看原始报表</div>
        </div>
        <div className="comptable">
          <div className="row ctr ctr0"><span>指标</span><span>贵州茅台</span><span>海天味业</span><span>可比性</span></div>
          <div className="row ctr ctr1"><span>合同负债同比</span><span>−32%</span><span>−19%</span><span><span className="tag mint">口径一致</span></span></div>
          <div className="row ctr ctr2"><span>销售收现同比</span><span>+6%</span><span>+11%</span><span><span className="tag mint">口径一致</span></span></div>
          <div className="row ctr ctr3"><span>两项增速差</span><span>38 个百分点</span><span>30 个百分点</span><span><span className="tag">仅供观察</span></span></div>
          <div className="row ctr ctr4"><span>付款条款变化</span><span>未确认</span><span>未确认</span><span><span className="tag honey">需补证</span></span></div>
        </div>
        <div className="row cfoot"><Info className="ico mt" size={15} strokeWidth={1.7} />增速差 = 销售收现同比 − 合同负债同比。两项指标的统计时段不同。</div>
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
      <div className="col onchat comparechat">
        <div className="bubble">茅台的差值更大，是不是需求更弱？</div>
        <div className="row bot"><Gem size={23} /><b>研迹</b></div>
        <div className="response">
          <div className="para"><b>仅凭这个差值，无法比较需求强弱。</b></div>
          <div className="para">两家的销售收现都在增长。合同负债看的是期末余额，付款时间也会影响它。</div>
        </div>
        <div className="cvwarn">
          <div className="row cvrow"><Scale className="ico violet" size={17} strokeWidth={1.7} /><b>还需分别核对</b></div>
          <div className="cvcompany">
            <div className="row"><span className="cdot" style={{ background: "#8350d1" }} /><b>贵州茅台</b></div>
            <div className="cpara">对照批价、渠道库存和经销商打款时间。</div>
          </div>
          <div className="line" />
          <div className="cvcompany">
            <div className="row"><span className="cdot" style={{ background: "#318fac" }} /><b>海天味业</b></div>
            <div className="cpara">核对经销商返利周期和终端动销数据。</div>
          </div>
        </div>
        <div className="row miniActions">
          <Copy className="ico" size={15} strokeWidth={1.7} />
          <ThumbsUp className="ico" size={15} strokeWidth={1.7} />
          <ThumbsDown className="ico" size={15} strokeWidth={1.7} />
          <RotateCw className="ico" size={15} strokeWidth={1.7} />
        </div>
        <span className="space" />
        <div className="row pick">对比两家公司的付款政策<span className="space" /><ArrowUpRight className="ico mt" size={15} strokeWidth={1.7} /></div>
        <div className="row pick">把这两家加入持续跟踪<span className="space" /><BellPlus className="ico mt" size={15} strokeWidth={1.7} /></div>
      </div>
      <div className="col askfoot">
        <div className="askbox">
          <div className="row askctx">
            <AtSign className="ico" size={14} strokeWidth={1.7} />
            贵州茅台 + 海天味业
            <X className="ico" size={16} strokeWidth={1.7} />
          </div>
          <div className="asktxt">继续比较这两家公司…</div>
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
